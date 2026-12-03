"""Offline tests (no internet needed). Run with:  pytest backend -v"""
from backend import lookup
from backend.lookup import parse_reference, rebuild_abstract, score_candidate
from backend.schemas import Paper

APA = "Lee, J., & Tan, K. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101–118. https://doi.org/10.1234/jys.2021.55."
IEEE = '[3] J. Lee and K. Tan, "Social media use and adolescent anxiety," Journal of Youth Studies, vol. 24, no. 3, pp. 101–118, 2021.'


def test_parse_apa():
    p = parse_reference(APA)
    assert p["title"] == "Social media use and adolescent anxiety"
    assert p["surnames"] == ["Lee", "Tan"]
    assert p["year"] == 2021
    assert p["doi"] == "10.1234/jys.2021.55"


def test_parse_apa_title_with_abbreviation():
    # Real reference (Twenge et al., 2018): title used to be cut at "U.S."
    ref = ("Twenge, J. M., & Martin, G. N. (2018). Increases in depressive symptoms among U.S. adolescents "
           "after 2010. Clinical Psychological Science, 6(1), 3–17.")
    assert parse_reference(ref)["title"] == "Increases in depressive symptoms among U.S. adolescents after 2010"


def test_parse_apa_title_without_journal():
    ref = "Lee, J. (2021). Social media and sleep."
    assert parse_reference(ref)["title"] == "Social media and sleep"


def test_parse_ieee():
    p = parse_reference(IEEE)
    assert p["title"] == "Social media use and adolescent anxiety"
    assert p["surnames"] == ["Lee", "Tan"]
    assert p["year"] == 2021
    assert p["doi"] is None


def test_rebuild_abstract():
    assert rebuild_abstract({"We": [0], "surveyed": [1], "students": [3], "200": [2]}) == "We surveyed 200 students"
    assert rebuild_abstract(None) is None


def test_score_flags_year_mismatch():
    paper = Paper(title="Social media use and adolescent anxiety", authors=["Jane Lee"], year=2019)
    conf, problems = score_candidate(parse_reference(APA), APA, paper)
    assert problems == ["year_mismatch"]
    assert 0.6 < conf < 0.9


def _fake_openalex_work():
    return {
        "id": "https://openalex.org/W123",
        "doi": "https://doi.org/10.1234/jys.2021.55",
        "display_name": "Social media use and adolescent anxiety",
        "publication_year": 2021,
        "authorships": [{"author": {"display_name": "Jane Lee"}}, {"author": {"display_name": "Kim Tan"}}],
        "primary_location": {"source": {"display_name": "Journal of Youth Studies"}},
        "abstract_inverted_index": {"No": [0], "significant": [1], "association": [2], "was": [3], "found.": [4]},
        "open_access": {"oa_url": None},
        "best_oa_location": None,
    }


def test_lookup_by_doi(monkeypatch):
    def fake_get_json(url, params=None, headers=None, **kw):
        return _fake_openalex_work() if "doi.org/10.1234" in url else None

    monkeypatch.setattr(lookup, "get_json", fake_get_json)
    m = lookup.lookup_paper(APA)
    assert m.matched and m.match_confidence > 0.9
    assert m.paper.openalex_id == "W123"
    assert m.paper.abstract == "No significant association was found."
    assert m.problems == []


def test_lookup_not_found(monkeypatch):
    monkeypatch.setattr(lookup, "get_json", lambda *a, **k: None)
    m = lookup.lookup_paper("Nobody, A. (2020). A paper that does not exist. Nowhere.")
    assert not m.matched and m.paper is None and "not_found" in m.problems


def test_lookup_missing_reference():
    m = lookup.lookup_paper(None)
    assert not m.matched and "no_reference_entry" in m.problems



def test_similar_but_different_title_is_not_a_match(monkeypatch):
    """Regression: a fake 'Lee (2021)' reference used to match a different 2022 book chapter."""
    ref = "Lee, J. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101–118."

    def fake_get_json(url, params=None, headers=None, **kw):
        if "crossref" in url:
            return {"message": {"items": [{
                "title": ["The Impact of Social Media Use on Youth and Adolescent Health"],
                "DOI": "10.4324/9780367198459-reprw60-0", "issued": {"date-parts": [[2022]]},
            }]}}
        return None

    monkeypatch.setattr(lookup, "get_json", fake_get_json)
    m = lookup.lookup_paper(ref)
    assert not m.matched and "not_found" in m.problems