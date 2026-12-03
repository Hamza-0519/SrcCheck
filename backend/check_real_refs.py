"""Day 2 Step 9: run lookup_paper on real references against the live APIs.

Usage:  python -m backend.check_real_refs [path]   (default: data/mocks/real_refs.txt)
Delete backend/cache.sqlite to force fresh API calls.
"""
from __future__ import annotations

import sys

from backend.lookup import lookup_paper, parse_reference


def main(path: str = "data/mocks/real_refs.txt") -> None:
    refs = [line.strip() for line in open(path, encoding="utf-8") if line.strip()]
    good = 0
    for i, ref in enumerate(refs, 1):
        parsed = parse_reference(ref)
        m = lookup_paper(ref)
        ok = m.matched and m.paper is not None and bool(m.paper.abstract)
        good += ok
        print(f"\n{'✅' if ok else '❌'} [{i}] conf={m.match_confidence:.2f} problems={m.problems}")
        print(f"   cited : {parsed['title']} ({parsed['year']}) surnames={parsed['surnames'][:3]} doi={parsed['doi']}")
        if m.paper:
            print(f"   found : {m.paper.title} ({m.paper.year}) doi={m.paper.doi}")
            print(f"   abstract: {'yes, ' + str(len(m.paper.abstract)) + ' chars' if m.paper.abstract else 'NO'}")
    print(f"\n{good}/{len(refs)} matched with an abstract (target: ≥ 8)")


if __name__ == "__main__":
    main(*sys.argv[1:])
