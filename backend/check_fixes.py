"""Day 4: run "Fix it for me" on 10 flagged citations against the live APIs + LLM judge.

Usage:  python -m backend.check_fixes [out.json] [judgments.csv]
Prints the search query and every suggested paper (with DOI + evidence) so a human can open each
DOI and check it really supports the claim. Saves the fixes to out.json, and EVERY candidate the
judge saw (accepted or not) to judgments.csv with an empty `human_label` column: fill it in
(SUPPORTS / NOT) to tune FIX_CONFIDENCE_THRESHOLD.
"""
from __future__ import annotations

import csv
import json
import sys
import threading
import time

from backend import fix as fix_module
from backend.fix import find_fixes
from backend.lookup import lookup_paper
from backend.pipeline import JUDGES
from backend.schemas import CitedSentence, Verdict

REFS = {line.split(",")[0]: line.strip() for line in open("data/mocks/real_refs.txt", encoding="utf-8") if line.strip()}

# (sentence, label the cited source got, real reference to exclude or None if the source wasn't found)
CASES = [
    ("Social media use increases anxiety among teenagers (Lee, 2021).", "CANT_TELL", None),
    ("Heavy phone use late at night is linked to poorer sleep in adolescents (Tan & Wong, 2020).", "CANT_TELL", None),
    ("Limiting screen time improves students' exam results (Ahmad, 2022).", "CANT_TELL", None),
    ("Online peer support groups reduce loneliness in first-year university students (Rahman, 2018).", "CANT_TELL", None),
    ("Short daily mindfulness sessions lower stress in university students during exams (Chen, 2023).", "CANT_TELL", None),
    ("Regular physical exercise reduces symptoms of depression in university students (Smith, 2019).", "CANT_TELL", None),
    ("Students who sleep fewer than six hours a night get lower grades (Lim, 2020).", "CANT_TELL", None),
    ("Active learning also improves students' mental health (Freeman et al., 2014).", "NOT_MENTIONED", "Freeman"),
    ("Facebook use causes depression in young adults (Kross et al., 2013).", "OVERSTATES", "Kross"),
    ("Smartphones are the main cause of teenage suicide (Twenge et al., 2018).", "OVERSTATES", "Twenge"),  # should find nothing
]


def main(out_path: str = "fix_check.json", csv_path: str = "fix_judgments.csv") -> None:
    judgments: list[dict] = []
    lock = threading.Lock()
    paper_of: dict[str, dict] = {}  # first evidence sentence -> the paper it came from
    real_retrieve = fix_module.retrieve_evidence

    def retrieve_and_remember(sentence: str, paper: dict, *args, **kwargs) -> list[dict]:
        evidence = real_retrieve(sentence, paper, *args, **kwargs)
        if evidence:
            with lock:
                paper_of[evidence[0]["text"]] = paper
        return evidence

    fix_module.retrieve_evidence = retrieve_and_remember

    def judge_fn(sentence: str, evidence: list[dict]) -> dict:  # records every judgment
        result = JUDGES["candidate_llm"](sentence, evidence)
        with lock:
            paper = paper_of.get(evidence[0]["text"], {}) if evidence else {}
            judgments.append({"claim": sentence, "paper": paper.get("title"), "year": paper.get("year"),
                              "doi": paper.get("doi"), "evidence": evidence[0]["text"] if evidence else "",
                              "label": result.get("label"), "confidence": result.get("confidence"),
                              "human_label": ""})
        return result

    report = []
    t0 = time.time()
    for n, (sentence, label, ref_key) in enumerate(CASES, 1):
        sid = f"s{n}"
        match = lookup_paper(REFS[ref_key]) if ref_key else None
        cited = CitedSentence(sentence_id=sid, sentence=sentence, citation_marker="", paragraph_index=0,
                              reference_raw=REFS.get(ref_key) if ref_key else None)
        verdict = Verdict(sentence_id=sid, label=label, confidence=0.9, explanation="", judge="llm")
        t = time.time()
        fix = find_fixes(cited, verdict, judge_fn, paper_found=bool(match and match.matched),
                         exclude=match.paper if match else None)
        print(f"\n[{sid}] {sentence}\n   query: {fix.search_query!r} -> {fix.status} ({time.time() - t:.0f}s)")
        for a in fix.alternative_sources:
            p = a.paper
            print(f"   ✓ {a.confidence:.2f} {p.title[:80]} ({p.year}) doi={p.doi}")
            print(f"        evidence: {a.evidence_quote[:150]}")
        report.append({"sentence": sentence, "fix": fix.model_dump()})
    found = sum(r["fix"]["status"] == "found" for r in report)
    print(f"\n{found}/{len(CASES)} found suggestions, total {time.time() - t0:.0f}s")
    json.dump(report, open(out_path, "w"), indent=1)
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(judgments[0]) if judgments else ["claim"])
        w.writeheader()
        w.writerows(judgments)
    print(f"{len(judgments)} judge calls saved to {csv_path}")


if __name__ == "__main__":
    main(*sys.argv[1:])
