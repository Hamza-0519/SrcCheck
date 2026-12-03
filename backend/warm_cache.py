"""Warm the cache before a demo, so /check, /fix and /chat answer in seconds without hitting any API.

Usage:  python -m backend.warm_cache [--judge llm|nli|both] [file ...]
        (default judge: both; default files: every .txt/.pdf/.docx in data/demo_examples/,
         else data/mocks/real_assignment.txt)

Runs the full check WITH fixes on each file: that caches every lookup/search, every open-access
full-text PDF (fulltext:<doi>) and every judge answer (backend/cache.sqlite), including the ones
"Fix it for me" (POST /fix) needs later. judge="both" runs the LLM and NLI judges, so the demo can
switch between them. Then runs each file again and prints the time, which should be a few seconds.
Re-run after changing judge_llm.py / judge_nli.py, LLM_MODEL, the NLI model or a demo file
(old judge answers stop matching).
"""
from __future__ import annotations

import argparse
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


def warm(path: Path, judge: str) -> None:
    text = read_upload(path.read_bytes(), path.name)
    t = time.time()
    out = run_check(text, judge=judge, find_fixes=True)
    first = time.time() - t
    t = time.time()
    run_check(text, judge=judge, find_fixes=True)
    again = time.time() - t

    papers = {r["paper_match"]["paper"]["title"]: r["paper_match"]["paper"]["full_text_available"]
              for r in out["results"] if (r.get("paper_match") or {}).get("paper")}
    s = out["summary"]
    print(f"{path} [{judge}]: {s['total']} citations | {sum(papers.values())}/{len(papers)} papers with "
          f"full text | warming {first:.0f}s -> warm re-run {again:.1f}s")
    if s["total"] and s["CANT_TELL"] == s["total"]:
        print("   ⚠ every citation is CANT_TELL: check the references are real and the APIs/key work")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--judge", choices=["llm", "nli", "both"], default="both")
    ap.add_argument("files", nargs="*")
    args = ap.parse_args(argv)
    for path in demo_files(args.files):
        warm(path, args.judge)


if __name__ == "__main__":
    main()
