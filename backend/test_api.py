"""End-to-end API test with the internet and judges faked. Run with:  pytest backend -v"""
from pathlib import Path

from fastapi.testclient import TestClient

from backend import api, fix, lookup, pipeline
from backend.schemas import CheckResponse, Paper, Verdict

SAMPLE = (Path(__file__).resolve().parents[1] / "data" / "mocks" / "sample_input.txt").read_text()


def fake_lookup_json(url, params=None, headers=None, **kw):
    """Pretend every DOI exists on OpenAlex with a short abstract."""
    if "doi.org/10.0000/mock" in url:
        return {
            "id": "https://openalex.org/W1", "doi": url.split("works/")[1],
            "display_name": "A mock paper", "publication_year": 2021,
            "authorships": [], "primary_location": {}, "open_access": {}, "best_oa_location": None,
            "abstract_inverted_index": {"No": [0], "significant": [1], "association": [2], "was": [3], "found": [4], "here.": [5]},
        }
    return None


def fake_judge_llm(cited, evidence):
    return Verdict(sentence_id=cited.sentence_id, label="CONTRADICTS", confidence=0.8,
                   evidence_quote=evidence.evidence[0].text, explanation="fake",
                   reworded_sentence="fake rewrite", judge="llm")


def fake_candidate(sentence, evidence):
    return {"label": "SUPPORTS", "confidence": 0.9}


def fake_search(query, n=20):
    return [Paper(title=f"Candidate {i}", abstract="Higher use was associated with more anxiety in teens.", doi=f"10.9/{i}") for i in range(4)]


def setup(monkeypatch):
    monkeypatch.setattr(lookup, "get_json", fake_lookup_json)
    monkeypatch.setattr(fix, "search_papers", fake_search)
    monkeypatch.setitem(pipeline.JUDGES, "llm", fake_judge_llm)
    monkeypatch.setitem(pipeline.JUDGES, "candidate_llm", fake_candidate)


def test_health():
    assert TestClient(api.app).get("/health").json() == {"status": "ok"}


def test_check_end_to_end(monkeypatch):
    setup(monkeypatch)
    r = TestClient(api.app).post("/check", json={"text": SAMPLE, "judge": "llm", "find_fixes": True})
    assert r.status_code == 200
    body = CheckResponse.model_validate(r.json())
    assert body.summary["total"] == 7
    osman = [x for x in body.results if x.cited_sentence.citation_marker == "(Osman, 2017)"][0]
    assert osman.verdict.label == "CANT_TELL" and osman.verdict.explanation == "Source not found"
    lee = [x for x in body.results if x.cited_sentence.citation_marker == "(Lee, 2021)"][0]
    assert lee.fix.status == "found" and len(lee.fix.alternative_sources) == 3


def test_fix_never_suggests_non_supports(monkeypatch):
    setup(monkeypatch)
    monkeypatch.setitem(pipeline.JUDGES, "candidate_llm", lambda s, e: {"label": "NOT_MENTIONED", "confidence": 0.99})
    r = TestClient(api.app).post("/check", json={"text": SAMPLE})
    for res in r.json()["results"]:
        assert res["fix"]["status"] in ("skipped", "none_found")


def test_find_fixes_false_leaves_fix_empty(monkeypatch):
    setup(monkeypatch)
    r = TestClient(api.app).post("/check", json={"text": SAMPLE, "find_fixes": False})
    lee = [x for x in r.json()["results"] if x["cited_sentence"]["citation_marker"] == "(Lee, 2021)"][0]
    assert lee["fix"] is None


def test_fix_endpoint(monkeypatch):
    setup(monkeypatch)
    client = TestClient(api.app)
    first = client.post("/check", json={"text": SAMPLE, "find_fixes": False}).json()["results"][0]
    r = client.post("/fix", json={"cited_sentence": first["cited_sentence"], "verdict": first["verdict"]})
    assert r.status_code == 200 and r.json()["status"] == "found"


def test_check_file_txt(monkeypatch):
    setup(monkeypatch)
    r = TestClient(api.app).post(
        "/check-file", files={"file": ("a.txt", SAMPLE.encode(), "text/plain")}, data={"judge": "llm", "find_fixes": "false"}
    )
    assert r.status_code == 200 and r.json()["summary"]["total"] == 7
