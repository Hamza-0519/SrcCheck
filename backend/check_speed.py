"""Day 4: time a full /check on a ~16-citation document.

Usage:  python -m backend.check_speed [fixes|nofixes|both]   (default: both)
The document = data/mocks/real_assignment.txt + data/mocks/sample_input.txt (bodies, then both
reference lists), i.e. 16 citations: 9 to real papers, 7 to made-up ones.
"""
from __future__ import annotations

import sys
import time

from backend.extract import split_body_and_references
from backend.pipeline import run_check


def build_document() -> str:
    parts = [split_body_and_references(open(p, encoding="utf-8").read())
             for p in ("data/mocks/real_assignment.txt", "data/mocks/sample_input.txt")]
    bodies = "\n\n".join(b.strip() for b, _ in parts)
    refs = "\n\n".join(r.strip() for _, r in parts)
    return f"{bodies}\n\nReferences\n\n{refs}\n"


def time_check(text: str, find_fixes: bool) -> None:
    t = time.time()
    out = run_check(text, judge="llm", find_fixes=find_fixes)
    s = out["summary"]
    print(f"find_fixes={find_fixes}: {time.time() - t:.0f}s for {s['total']} citations | {s}")


def main(mode: str = "both") -> None:
    text = build_document()
    if mode in ("nofixes", "both"):
        time_check(text, find_fixes=False)
    if mode in ("fixes", "both"):
        time_check(text, find_fixes=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
