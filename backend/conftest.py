"""Shared pytest setup: keep every test offline."""
import pytest


@pytest.fixture(autouse=True)
def no_full_text_downloads(monkeypatch):
    """lookup_paper() tries to download open-access PDFs; tests must never touch the network.
    Tests that exercise backend/fulltext.py patch its download helpers themselves."""
    monkeypatch.setenv("FULL_TEXT", "0")
