"""Offline tests for pipeline helpers. Run with:  python -m pytest backend -v"""
import pytest

from backend import pipeline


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
