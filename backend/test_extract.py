"""Run with:  pytest backend/test_extract.py -v"""
from pathlib import Path

import pytest

from backend.extract import (
    expand_numbers,
    extract_cited_sentences,
    read_upload,
    split_reference_entries,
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


def test_sentence_splitter_abbreviations_are_whole_words():
    # "p." (page) used to match the end of "group." and merge two sentences into one claim.
    text = "The limited use group showed less loneliness. Both groups felt less anxious (Hunt et al., 2018, p. 5)."
    assert split_sentences(text) == [
        "The limited use group showed less loneliness.",
        "Both groups felt less anxious (Hunt et al., 2018, p. 5).",
    ]


def test_expand_numbers():
    assert expand_numbers("1, 4") == [1, 4]
    assert expand_numbers("2–5") == [2, 3, 4, 5]


def test_strip_citations():
    assert strip_citations("Use increases anxiety (Lee, 2021).") == "Use increases anxiety."


def test_pdf_reference_list_split_into_entries():
    # PDF text: one entry per wrapped line group, blank line only at the page break,
    # which falls in the middle of the Kross entry.
    refs = (
        "Hunt, M. G., Marx, R., Lipson, C., & Young, J. (2018). No more FOMO: Limiting social media\n"
        "decreases loneliness and depression. Journal of Social and Clinical Psychology, 37(10), 751–768.\n"
        "Kross, E., Verduyn, P., Demiralp, E., Park, J., Lee, D. S., Lin, N., Shablack, H., Jonides, J., &\n"
        "Ybarra, O. (2013). Facebook use predicts declines in subjective well-being in young\n"
        "\n"
        "adults. PLoS ONE, 8(8), e69841. https://doi.org/10.1371/journal.pone.0069841\n"
        "Orben, A., & Przybylski, A. K. (2019). The association between adolescent well-being and\n"
        "digital technology use. Nature Human Behaviour, 3(2), 173–182.\n"
    )
    entries = split_reference_entries(refs)
    assert [e.split(",")[0] for e in entries] == ["Hunt", "Kross", "Orben"]
    assert entries[1].endswith("10.1371/journal.pone.0069841")


def test_typed_reference_list_with_wrapped_authors():
    # Blank line between entries; the second entry's author list wraps onto a "Name, X." line.
    refs = (
        "Lee, J. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101–118.\n"
        "\n"
        "Tan, K., Wong, M.,\n"
        "Kumar, R., & Lim, S. (2020). Late-night phone use and sleep. Sleep Health, 6(2), 1–9.\n"
    )
    entries = split_reference_entries(refs)
    assert len(entries) == 2
    assert entries[1].startswith("Tan, K., Wong, M., Kumar, R.")


def test_scanned_pdf_gives_clear_error():
    from pypdf import PdfWriter
    import io

    buf = io.BytesIO()
    w = PdfWriter()
    w.add_blank_page(width=595, height=842)  # a page with no text, like a scanned image
    w.write(buf)
    with pytest.raises(ValueError, match="scanned"):
        read_upload(buf.getvalue(), "essay.pdf")


def test_group_author_acronym_links_to_full_name():
    text = (
        "Most adults need more physical activity (WHO, 2020). Students over-cite secondary sources (APA, 2019).\n\n"
        "References\n\n"
        "American Psychological Association. (2019). Publication manual of the American Psychological "
        "Association (7th ed.).\n\n"
        "World Health Organization. (2020). WHO guidelines on physical activity and sedentary behaviour.\n"
    )
    linked = {c.citation_marker: c.reference_raw for c in extract_cited_sentences(text)}
    assert linked["(WHO, 2020)"].startswith("World Health Organization")
    assert linked["(APA, 2019)"].startswith("American Psychological Association")


def test_acronym_needs_matching_year():
    text = "Activity matters (WHO, 2015).\n\nReferences\n\nWorld Health Organization. (2020). Guidelines.\n"
    assert extract_cited_sentences(text)[0].reference_raw is None


def test_inline_per_section_reference_apa_blocks():
    text = (
        "Variable: Benefit per order\n"
        "Supporting Evidence:\n"
        "Delays in cross-system data integration cause incomplete business data "
        "(Haug, Zachariassen, & van Liempd, 2011).\n"
        "Reference (APA):\n"
        "Haug, A., Zachariassen, F., & van Liempd, D. (2011). The costs of poor data quality. "
        "Journal of Industrial Engineering and Management, 4(2), 168–193.\n\n"
        "Variable: Order item product price\n"
        "Supporting Evidence:\n"
        "Large retail platforms rely on distributed replication across regions (Bollam, 2025).\n"
        "Reference in APA format:\n"
        "Bollam, A. (2025). Synchronizing data at scale in e-commerce and retail platforms. "
        "World Journal of Advanced Engineering Technology and Sciences, 15(3), 239–247.\n"
        "https://doi.org/10.30574/wjaets.2025.15.3.0888\n"
    )
    cited = extract_cited_sentences(text)
    assert len(cited) == 2
    assert cited[0].citation_marker == "(Haug, Zachariassen, & van Liempd, 2011)"
    assert cited[0].reference_raw is not None and cited[0].reference_raw.startswith("Haug, A.")
    assert cited[1].citation_marker == "(Bollam, 2025)"
    assert cited[1].reference_raw is not None and "10.30574/wjaets.2025.15.3.0888" in cited[1].reference_raw
