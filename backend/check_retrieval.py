"""Day 3: hand-check retrieval. Is the top evidence sentence the relevant one?

Usage:  python -m backend.check_retrieval [model-name ...]
        (default: the current retrieve.EMBED_MODEL; pass several names to compare models)

Each claim has the abstract sentence(s) a human picked as correct BEFORE running the model
("gold"). Papers come from data/mocks/real_refs.txt (cached lookups). English only (team decision).
"""
from __future__ import annotations

import sys

from backend import retrieve
from backend.extract import split_sentences
from backend.lookup import lookup_paper

# (line in real_refs.txt, claim, gold sentence indexes in the abstract)
CASES = [
    (0, "Adolescents who spend more time on social media and smartphones report more mental health problems (Twenge et al., 2018).",
        {1}),
    (1, "Using Facebook more leads to lower life satisfaction over time (Kross et al., 2013).",
        {4, 5}),
    (2, "Limiting social media use reduces loneliness and depression (Hunt et al., 2018).",
        {2, 4}),  # Results + Discussion (0 = Introduction, about other studies)
    (4, "Students in traditional lecture classes are more likely to fail than those in active learning classes (Freeman et al., 2014).",
        {1, 2}),
    (9, "SciFact contains about 1,400 expert-written scientific claims (Wadden et al., 2020).",
        {1}),
]


def _use_model(name: str) -> None:
    retrieve.EMBED_MODEL = name
    retrieve.get_embedder.cache_clear()


def main(*models: str) -> None:
    refs = [line.strip() for line in open("data/mocks/real_refs.txt", encoding="utf-8") if line.strip()]
    papers = {i: lookup_paper(refs[i]).paper.model_dump() for i, *_ in CASES}
    for model in models or [retrieve.EMBED_MODEL]:
        _use_model(model)
        hits = 0
        print(f"\n===== {model}")
        for i, claim, gold in CASES:
            sents = [s for s in split_sentences(papers[i]["abstract"]) if len(s.split()) >= 4]
            top = retrieve.retrieve_evidence(claim, papers[i], k=3)[0]
            idx = sents.index(top["text"])
            ok = idx in gold
            hits += ok
            print(f"  {'✅' if ok else '❌'} paper {i}: top = sentence {idx} (score {top['score']:.2f}), want {sorted(gold)}")
            print(f"       {top['text'][:110]}")
        print(f"  {hits}/{len(CASES)} correct (target 5/5)")


if __name__ == "__main__":
    main(*sys.argv[1:])
