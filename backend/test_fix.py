"""Offline tests for the fix step. Run with:  python -m pytest backend -v"""
from backend import lookup
from backend.fix import build_query


def test_build_query_drops_narrative_author_names():
    # Author names used to leak into the search ('ahmad limiting screen time ...')
    assert build_query("Ahmad (2022) proves that limiting screen time improves exam results.") == \
        "limiting screen time exam results"
    assert "hunt" not in build_query("According to Hunt and Marx (2018), limiting social media decreases loneliness.")


def test_build_query_keeps_topic_words_not_filler():
    # 'heavy'/'poorer' used to push 'sleep' and 'adolescents' past the term limit
    q = build_query("Heavy phone use late at night is linked to poorer sleep in adolescents (Tan & Wong, 2020).")
    assert "sleep" in q and "adolescents" in q and "heavy" not in q


def test_build_query_keeps_numbers_in_terms():
    assert build_query("COVID-19 lockdowns increased screen time among children [3].").startswith("covid-19")


def test_search_papers_requires_citations(monkeypatch):
    calls = {}

    def fake_oa(query, n=5, need_abstract=False, min_citations=0):
        calls["oa"] = min_citations
        return []

    def fake_s2(query, n=5, min_citations=0):
        calls["s2"] = min_citations
        return []

    monkeypatch.setattr(lookup, "openalex_search", fake_oa)
    monkeypatch.setattr(lookup, "s2_search", fake_s2)
    monkeypatch.delenv("FIX_MIN_CITATIONS", raising=False)
    lookup.search_papers("sleep adolescents")
    assert calls == {"oa": 5, "s2": 5}


def test_search_papers_dedupes_same_title_different_doi(monkeypatch):
    from backend.schemas import Paper

    a = Paper(title="The association of sleep and late-night cell phone use among adolescents",
              doi="10.1016/j.jped.2016.12.004", abstract="x")
    b = Paper(title="The association of sleep and late‐night cell phone use among adolescents",  # other hyphen
              doi="10.1016/j.jpedp.2017.03.001", abstract="x")
    monkeypatch.setattr(lookup, "openalex_search", lambda *a_, **k: [a, b])
    monkeypatch.setattr(lookup, "s2_search", lambda *a_, **k: [])
    assert [p.doi for p in lookup.search_papers("sleep")] == [a.doi]
