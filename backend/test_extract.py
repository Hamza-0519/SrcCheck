"""Run with:  pytest backend/test_extract.py -v"""
from pathlib import Path

from backend.extract import (
    expand_numbers,
    extract_cited_sentences,
    split_sentences,
    strip_citations,
)

MOCK = Path(__file__).resolve().parents[1] / "data" / "mocks" / "sample_input.txt"


def test_sample_input_finds_every_citation():
    cited = extract_cited_sentences(MOCK.read_text())
    markers = [c.citation_marker for c in cited]
    assert markers == [
        "(Lee, 2021)", "(Tan & Wong, 2020)", "(Kumar et al., 2019)",
        "Ahmad (2022)", "(Rahman, 2018)", "(Chen, 2023)", "(Osman, 2017)",
    ]


def test_multiple_citations_get_letter_suffixes():
    cited = extract_cited_sentences(MOCK.read_text())
    ids = [c.sentence_id for c in cited if "sleep" in c.sentence]
    assert ids == ["s4a", "s4b"]


def test_links_to_reference_entries():
    cited = {c.citation_marker: c for c in extract_cited_sentences(MOCK.read_text())}
    assert cited["(Lee, 2021)"].reference_raw.startswith("Lee, J. (2021)")
    assert cited["(Kumar et al., 2019)"].reference_raw.startswith("Kumar, R.")
    assert cited["(Osman, 2017)"].reference_raw is None   # missing from the list


def test_fuzzy_surname_typo():
    text = "Sleep matters (Kumr et al., 2019).\n\nReferences\nKumar, R. (2019). Sleep. J, 1, 1."
    assert extract_cited_sentences(text)[0].reference_raw.startswith("Kumar")


def test_apa_variants():
    text = (
        "A holds (Lee & Tan, 2021). Lee et al. (2020) say B. "
        "C is true (Wong, 2018; Ali, 2019).\n\nReferences\n"
        "Ali, B. (2019). X. J.\nLee, J., & Tan, K. (2021). Y. J.\n"
        "Lee, J., Tan, K., & Ng, P. (2020). Z. J.\nWong, M. (2018). W. J."
    )
    got = [(c.citation_marker, c.reference_raw[:14]) for c in extract_cited_sentences(text)]
    assert got == [
        ("(Lee & Tan, 2021)", "Lee, J., & Tan"),
        ("Lee et al. (2020)", "Lee, J., Tan, "),
        ("(Wong, 2018)", "Wong, M. (2018"),
        ("(Ali, 2019)", "Ali, B. (2019)"),
    ]


def test_numeric_ieee():
    text = (
        "Results vary [1, 3]. Others agree [2–3].\n\nReferences\n"
        '[1] J. Lee, "A," 2020.\n[2] K. Tan, "B," 2021.\n[3] M. Wong, "C," 2019.'
    )
    got = [(c.sentence_id, c.citation_marker, c.reference_raw[:3]) for c in extract_cited_sentences(text)]
    assert got == [("s1a", "[1]", "[1]"), ("s1b", "[3]", "[3]"), ("s2a", "[2]", "[2]"), ("s2b", "[3]", "[3]")]


def test_sentence_splitter_keeps_et_al_together():
    s = split_sentences("Lee et al. (2021) found an effect. Then Y happened.")
    assert s == ["Lee et al. (2021) found an effect.", "Then Y happened."]


def test_expand_numbers():
    assert expand_numbers("1, 4") == [1, 4]
    assert expand_numbers("2–5") == [2, 3, 4, 5]


def test_strip_citations():
    assert strip_citations("Use increases anxiety (Lee, 2021).") == "Use increases anxiety."
