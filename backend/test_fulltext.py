"""Offline tests for open-access full text. Run with:  python -m pytest backend -v"""
import pytest

from backend import fulltext, http_cache, retrieve

BODY = ("Participants who limited social media use to 30 minutes a day reported less loneliness. " * 20)


@pytest.fixture
def temp_cache(monkeypatch, tmp_path):
    monkeypatch.setattr(http_cache, "CACHE_PATH", tmp_path / "cache.sqlite")
    monkeypatch.setattr(fulltext, "get_json", lambda *a, **k: None)  # no OpenAlex/Unpaywall calls


def test_strip_references_cuts_bibliography_only_near_the_end():
    text = "Contents\nReferences\n" + "Body sentence here.\n" * 50 + "References\nLee, J. (2021). Title.\n"
    out = fulltext.strip_references(text)
    assert "Lee, J. (2021)" not in out and out.startswith("Contents\nReferences")


def test_clean_text_joins_hyphenated_words():
    assert fulltext.clean_text("the experi-\nment showed\nresults") == "the experiment showed results"


def test_landing_page_meta_tag_leads_to_pdf(temp_cache, monkeypatch):
    pages = {
        "https://journal.org/article": (b'<html><meta name="citation_pdf_url" content="/article.pdf"></html>', "text/html"),
        "https://journal.org/article.pdf": (b"%PDF-1.7 ...", "application/pdf"),
    }
    monkeypatch.setattr(fulltext, "_download", lambda url: pages.get(url, (None, "")))
    monkeypatch.setattr(fulltext, "pdf_to_text", lambda data: BODY)
    paper = {"doi": "10.1/x", "open_access_url": "https://journal.org/article"}
    assert fulltext.fetch_full_text(paper) == BODY


def test_results_and_failures_are_cached(temp_cache, monkeypatch):
    calls = []

    def download(url):
        calls.append(url)
        return None, ""  # paywalled / timed out

    monkeypatch.setattr(fulltext, "_download", download)
    paper = {"doi": "10.1/paywalled", "open_access_url": "https://journal.org/p"}
    assert fulltext.fetch_full_text(paper) is None
    assert fulltext.fetch_full_text(paper) is None
    assert len(calls) == 1  # second call answered by the cached failure


def test_never_raises(temp_cache, monkeypatch):
    def boom(url):
        raise RuntimeError("network exploded")

    monkeypatch.setattr(fulltext, "_download", boom)
    assert fulltext.fetch_full_text({"doi": "10.1/y", "open_access_url": "https://x.org"}) is None


def test_non_pdf_is_rejected(temp_cache, monkeypatch):
    monkeypatch.setattr(fulltext, "_download", lambda url: (b"<html>no pdf here</html>", "text/html"))
    assert fulltext.fetch_full_text({"doi": "10.1/z", "open_access_url": "https://x.org"}) is None


def test_retrieve_uses_full_text_and_tags_source(monkeypatch):
    monkeypatch.setattr(retrieve, "get_embedder", lambda: None)  # fuzzy fallback: fast + offline
    paper = {"abstract": "We studied students. The design was a survey of habits.", "full_text_available": True}
    full = ("Table 2 12.3 45.6 78.9 0.01 0.02. "
            "Limiting social media use to thirty minutes a day reduced loneliness and depression over three weeks. "
            "The weather during the study was mild and unremarkable for the season.")
    ev = retrieve.retrieve_evidence("Limiting social media use reduces loneliness (Hunt et al., 2018).", paper,
                                    full_text=full)
    assert ev[0]["source"] == "full_text" and "reduced loneliness" in ev[0]["text"]
    assert not any("Table 2" in e["text"] for e in ev)  # table junk filtered out


def test_unquoted_meta_tag_acl_style():
    page = '<meta content="https://aclanthology.org/N19-1423.pdf" name=citation_pdf_url>'
    m = fulltext._PDF_META.search(page)
    assert (m.group(1) or m.group(2)) == "https://aclanthology.org/N19-1423.pdf"


def test_pmc_open_access_xml_used_when_pdfs_fail(temp_cache, monkeypatch):
    xml = ("<article><body><sec><title>Results</title><p>" + BODY + "<xref>12</xref></p></sec></body>"
           "<back><ref-list>Lee 2021</ref-list></back></article>").encode()
    monkeypatch.setattr(fulltext, "get_json", lambda *a, **k: {"ids": {"pmcid": "https://www.ncbi.nlm.nih.gov/pmc/articles/123"}})
    monkeypatch.setattr(fulltext, "_download", lambda url: (xml, "text/xml") if "efetch" in url else (None, ""))
    text = fulltext.fetch_full_text({"doi": "10.1/pmc"})
    assert text.startswith("Results Participants") and "Lee 2021" not in text and "12" not in text


def test_pmc_article_outside_open_access_subset_is_none(temp_cache, monkeypatch):
    monkeypatch.setattr(fulltext, "_download", lambda url: (b"<article><front>metadata only</front></article>", "text/xml"))
    assert fulltext.pmc_text("4060654") is None


def test_front_matter_and_title_header_are_noise():
    assert retrieve._is_noise("Citation: Kross E, Verduyn P, Demiralp E, et al. (2013) Facebook use predicts declines.")
    assert retrieve._is_noise("Facebook Use Predicts Declines Ethan Kross1*, Philippe Verduyn2, Emre Demiralp1 study")
    assert retrieve._is_noise("Distributed under a Creative Commons CC BY-NC 4.0 International License for this work")
    assert not retrieve._is_noise("First, interacting with other people directly did not predict declines in well-being.")
