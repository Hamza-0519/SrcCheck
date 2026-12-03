"""Warm the cache before a demo, so /check and /fix answer in seconds without hitting any API.

Usage:  python -m backend.warm_cache [file ...]
        (default: every .txt/.pdf/.docx in data/demo_examples/, else data/mocks/real_assignment.txt)

Runs the full check WITH fixes on each file: that caches every lookup/search (backend/cache.sqlite)
and every judge answer, including the ones "Fix it for me" (POST /fix) needs later. Then runs each
file again and prints the time, which should be a few seconds.
Re-run after changing judge_llm.py, LLM_MODEL or a demo file (old judge answers stop matching).
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

from backend.extract import read_upload
from backend.pipeline import run_check

DEMO_DIR = Path("data/demo_examples")
FALLBACK = Path("data/mocks/real_assignment.txt")


def demo_files(args: list[str]) -> list[Path]:
    if args:
        return [Path(a) for a in args]
    files = sorted(p for p in DEMO_DIR.glob("*") if p.suffix.lower() in (".txt", ".pdf", ".docx"))
    return files or [FALLBACK]


def main(*args: str) -> None:
    for path in demo_files(list(args)):
        text = read_upload(path.read_bytes(), path.name)
        t = time.time()
        out = run_check(text, judge="llm", find_fixes=True)
        first = time.time() - t
        t = time.time()
        run_check(text, judge="llm", find_fixes=True)
        print(f"{path}: {out['summary']['total']} citations | warming {first:.0f}s -> warm re-run {time.time() - t:.1f}s")
        if out["summary"]["CANT_TELL"] == out["summary"]["total"]:
            print("   ⚠ every citation is CANT_TELL: check the references are real and the APIs/key work")


if __name__ == "__main__":
    main(*sys.argv[1:])
