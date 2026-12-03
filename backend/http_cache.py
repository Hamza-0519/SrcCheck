"""Polite, cached HTTP GET for scholarly APIs. Owner: Helya.

- Caches every successful JSON response in backend/cache.sqlite (gitignored),
  so repeated demos are instant and don't burn API quota.
- Retries on 429 / 5xx with exponential backoff; a URL that still fails is remembered (in memory)
  for FAILURE_TTL seconds, so e.g. a rate-limited Semantic Scholar doesn't cost every check 8 s.
- Spaces out requests a little per host.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

import requests

CACHE_PATH = Path(os.getenv("CACHE_PATH") or Path(__file__).resolve().parent / "cache.sqlite")
_lock = threading.Lock()
_last_call: dict[str, float] = {}
MIN_INTERVAL = 0.2  # seconds between calls to the same host
FAILURE_TTL = 600   # seconds to skip a URL after it failed every retry
_failed: dict[str, float] = {}  # cache key -> time it failed

# Params that must not affect the cache key (secrets)
_SECRET_PARAMS = {"api_key", "mailto", "email"}


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(CACHE_PATH, timeout=30)
    conn.execute("CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT, ts REAL)")
    return conn


def _key(url: str, params: Optional[dict]) -> str:
    clean = {k: v for k, v in (params or {}).items() if k not in _SECRET_PARAMS}
    raw = url + "?" + json.dumps(clean, sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()


def cache_get(key: str) -> Optional[Any]:
    with _lock, _conn() as c:
        row = c.execute("SELECT value FROM cache WHERE key = ?", (key,)).fetchone()
    return json.loads(row[0]) if row else None


def cache_set(key: str, value: Any) -> None:
    with _lock, _conn() as c:
        c.execute("INSERT OR REPLACE INTO cache VALUES (?, ?, ?)", (key, json.dumps(value), time.time()))


def _throttle(url: str) -> None:
    host = url.split("/")[2]
    with _lock:
        wait = MIN_INTERVAL - (time.time() - _last_call.get(host, 0))
        _last_call[host] = time.time() + max(wait, 0)
    if wait > 0:
        time.sleep(wait)


def get_json(
    url: str,
    params: Optional[dict] = None,
    headers: Optional[dict] = None,
    retries: int = 3,
    timeout: int = 20,
) -> Optional[Any]:
    """GET a JSON URL with caching + retries. Returns None on 404 or repeated failure."""
    key = _key(url, params)
    cached = cache_get(key)
    if cached is not None:
        return cached
    if time.time() - _failed.get(key, 0) < FAILURE_TTL:
        return None

    email = os.getenv("CONTACT_EMAIL", "")
    hdrs = {"User-Agent": f"citecheck-hackathon/0.1 (mailto:{email})"}
    hdrs.update(headers or {})

    for attempt in range(retries):
        _throttle(url)
        try:
            r = requests.get(url, params=params, headers=hdrs, timeout=timeout)
        except requests.RequestException:
            if attempt < retries - 1:
                time.sleep(2 ** attempt)
            continue
        if r.status_code == 200:
            data = r.json()
            cache_set(key, data)
            return data
        if r.status_code == 404:
            return None
        if r.status_code in (429, 500, 502, 503, 504):
            if attempt < retries - 1:
                time.sleep(2 ** attempt)
            continue
        # 401/403 etc: usually a missing or wrong API key
        print(f"[http_cache] {r.status_code} from {url}: {r.text[:200]}")
        return None
    _failed[key] = time.time()  # rate-limited / down: don't retry this URL for a while
    return None
