"""Offline tests for pipeline helpers. Run with:  python -m pytest backend -v"""
import pytest

from backend import pipeline


@pytest.fixture(autouse=True)
def no_pacing(monkeypatch):
    monkeypatch.setattr(pipeline, "LLM_RPM", 0)  # tests mustn't wait between calls


class FakeRateLimit(Exception):
    status_code = 429


def test_rate_limited_retries_429_then_succeeds(monkeypatch):
    monkeypatch.setattr(pipeline.time, "sleep", lambda s: None)  # don't actually wait
    calls = []

    def judge(x):
        calls.append(x)
        if len(calls) < 3:
            raise FakeRateLimit("Error code: 429")
        return "ok"

    assert pipeline.rate_limited(judge)("claim") == "ok"
    assert len(calls) == 3


def test_rate_limited_does_not_retry_other_errors(monkeypatch):
    monkeypatch.setattr(pipeline.time, "sleep", lambda s: None)
    calls = []

    def judge(x):
        calls.append(x)
        raise ValueError("bad JSON")

    with pytest.raises(ValueError):
        pipeline.rate_limited(judge)("claim")
    assert len(calls) == 1


def test_rate_limited_gives_up_after_max_retries(monkeypatch):
    monkeypatch.setattr(pipeline.time, "sleep", lambda s: None)

    def judge(x):
        raise FakeRateLimit("Error code: 429")

    with pytest.raises(FakeRateLimit):
        pipeline.rate_limited(judge)("claim")


def test_pacing_spaces_calls(monkeypatch):
    waits = []
    monkeypatch.setattr(pipeline, "LLM_RPM", 30)  # one call every 2 s
    monkeypatch.setattr(pipeline, "_next_call_at", 0.0)
    monkeypatch.setattr(pipeline.time, "sleep", lambda s: waits.append(s))
    clock = iter([100.0, 100.0, 100.0])
    monkeypatch.setattr(pipeline.time, "monotonic", lambda: next(clock))
    for _ in range(3):
        pipeline._wait_for_turn()
    assert [round(w) for w in waits] == [2, 4]  # 1st call immediately, then 2 s apart


@pytest.fixture
def temp_cache(monkeypatch, tmp_path):
    from backend import http_cache
    monkeypatch.setattr(http_cache, "CACHE_PATH", tmp_path / "cache.sqlite")
    monkeypatch.setattr(pipeline, "LLM_CACHE", True)


def test_judge_cache_reuses_answer(temp_cache):
    calls = []

    def judge(sentence, evidence):
        calls.append(sentence)
        return {"label": "SUPPORTS", "confidence": 0.9}

    cached = pipeline.cached_judge("candidate_llm", judge)
    ev = [{"text": "x", "score": 1.0, "source": "abstract"}]
    assert cached("claim", ev) == cached("claim", ev) == {"label": "SUPPORTS", "confidence": 0.9}
    assert len(calls) == 1                     # 2nd call came from the cache
    cached("another claim", ev)
    assert len(calls) == 2                     # different input -> real call


def test_judge_cache_never_stores_errors(temp_cache):
    calls = []

    def judge(sentence, evidence):
        calls.append(sentence)
        raise RuntimeError("Error code: 503")

    cached = pipeline.cached_judge("candidate_llm", judge)
    for _ in range(2):
        with pytest.raises(RuntimeError):
            cached("claim", [])
    assert len(calls) == 2


def test_judge_cache_returns_verdict_objects(temp_cache):
    from backend.schemas import CitedSentence, EvidenceSet, Verdict

    def judge(cited, evidence):
        return Verdict(sentence_id=cited.sentence_id, label="OVERSTATES", confidence=0.8,
                       evidence_quote="q", explanation="e", judge="llm")

    cached = pipeline.cached_judge("llm", judge)
    cited = CitedSentence(sentence_id="s1", sentence="S", citation_marker="(A, 2020)", paragraph_index=0)
    ev = EvidenceSet(sentence_id="s1", evidence=[])
    cached(cited, ev)
    again = cached(cited, ev)
    assert isinstance(again, Verdict) and again.label == "OVERSTATES"


def test_judge_cache_invalidated_when_model_changes(temp_cache, monkeypatch):
    calls = []

    def judge(sentence, evidence):
        calls.append(1)
        return {"label": "SUPPORTS", "confidence": 0.9}

    cached = pipeline.cached_judge("candidate_llm", judge)
    monkeypatch.setenv("LLM_MODEL", "model-a")
    cached("claim", [])
    monkeypatch.setenv("LLM_MODEL", "model-b")
    cached("claim", [])
    assert len(calls) == 2



def test_breaker_stops_llm_calls_after_persistent_429(monkeypatch):
    calls = []

    def always_429(*a):
        calls.append(1)
        raise RuntimeError("Error code: 429")

    monkeypatch.setattr(pipeline, "LLM_RPM", 0)
    monkeypatch.setattr(pipeline, "LLM_RATE_LIMIT_RETRIES", 1)
    monkeypatch.setattr(pipeline, "_quota_out_until", 0.0)
    monkeypatch.setattr(pipeline.time, "sleep", lambda s: None)
    judge = pipeline.rate_limited(always_429)
    with pytest.raises(RuntimeError):
        judge("x")
    assert len(calls) == 2 and pipeline.llm_quota_exhausted()
    with pytest.raises(pipeline.LLMQuotaExhausted):
        judge("y")
    assert len(calls) == 2  # no new API call while the breaker is open


def test_get_json_remembers_a_url_that_keeps_failing(monkeypatch, tmp_path):
    from backend import http_cache

    calls = []

    class Resp:
        status_code = 429

    monkeypatch.setattr(http_cache, "CACHE_PATH", tmp_path / "cache.sqlite")
    monkeypatch.setattr(http_cache, "_failed", {})
    monkeypatch.setattr(http_cache.time, "sleep", lambda s: None)
    monkeypatch.setattr(http_cache.requests, "get", lambda *a, **k: calls.append(1) or Resp())
    assert http_cache.get_json("https://api.example.org/search", {"q": "x"}) is None
    assert len(calls) == 3
    assert http_cache.get_json("https://api.example.org/search", {"q": "x"}) is None
    assert len(calls) == 3  # skipped: failed recently
