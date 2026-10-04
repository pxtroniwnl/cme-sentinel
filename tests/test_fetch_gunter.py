"""Gunter's crawler: URL canonicalisation, resume and corpus safety."""

from __future__ import annotations

from collections import deque

import fetch_gunter
import pandas as pd
import pytest


class TestUrlNormalisation:
    def test_duplicate_path_segments_are_collapsed(self):
        got = fetch_gunter.normalize_url(
            "https://space.skyrocket.de/doc_sdat/doc_sdat/star.htm"
        )
        assert got == "https://space.skyrocket.de/doc_sdat/star.htm"

    def test_fragment_is_dropped(self):
        assert (
            fetch_gunter.normalize_url("https://space.skyrocket.de/doc_sdat/x.htm#top")
            == "https://space.skyrocket.de/doc_sdat/x.htm"
        )

    def test_page_key_is_stable_and_namespaced(self):
        key = fetch_gunter.page_key("https://space.skyrocket.de/doc_sdat/x.htm")
        assert key == fetch_gunter.page_key("https://space.skyrocket.de/doc_sdat/x.htm")
        assert key.startswith("gunter:page:")

    def test_different_urls_get_different_keys(self):
        assert fetch_gunter.page_key("https://a/x.htm") != fetch_gunter.page_key(
            "https://a/y.htm"
        )


class TestFrontier:
    def test_completed_pages_are_dropped(self):
        url = "https://space.skyrocket.de/doc_sdat/x.htm"
        frontier = deque([url])
        rebuilt = fetch_gunter.rebuild_frontier({fetch_gunter.page_key(url)}, frontier)
        assert len(rebuilt) == 0

    def test_alias_duplicates_are_removed(self):
        canonical = "https://space.skyrocket.de/doc_sdat/x.htm"
        alias = "https://space.skyrocket.de/doc_sdat/doc_sdat/x.htm"
        rebuilt = fetch_gunter.rebuild_frontier(set(), deque([canonical, alias]))
        assert list(rebuilt) == [canonical]


class TestCorpusSafety:
    """N5: an unreadable corpus must abort, never be silently overwritten."""

    def test_missing_file_is_not_an_error(self, tmp_path):
        assert fetch_gunter.load_existing(tmp_path / "absent.parquet") == []

    def test_empty_file_returns_no_rows(self, tmp_path):
        path = tmp_path / "empty.parquet"
        pd.DataFrame().to_parquet(path)
        assert fetch_gunter.load_existing(path) == []

    def test_readable_file_returns_records(self, tmp_path):
        path = tmp_path / "ok.parquet"
        pd.DataFrame({"a": [1, 2]}).to_parquet(path)
        assert len(fetch_gunter.load_existing(path)) == 2

    def test_corrupt_file_aborts_instead_of_returning_empty(self, tmp_path):
        path = tmp_path / "corrupt.parquet"
        path.write_bytes(b"this is not parquet at all")

        with pytest.raises(fetch_gunter.CorpusUnreadableError, match="refusing"):
            fetch_gunter.load_existing(path)

    def test_flush_does_not_shrink_the_existing_corpus(self, tmp_path, monkeypatch):
        tables = tmp_path / "tables.parquet"
        monkeypatch.setattr(fetch_gunter, "TABLES_PATH", tables)
        pd.DataFrame({"name": ["a", "b", "c"]}).to_parquet(tables)

        existing = fetch_gunter.load_existing(tables)
        fetch_gunter.flush(existing + [{"name": "d"}], [], [])

        assert len(pd.read_parquet(tables)) == 4


class TestResume:
    def test_progress_roundtrip_keeps_both_fields(self, progress_file):
        frontier = deque(["https://space.skyrocket.de/doc_sdat/a.htm"])
        fetch_gunter.save_progress({"gunter:page:x"}, frontier)

        completed, restored = fetch_gunter.load_progress()
        assert completed == {"gunter:page:x"}
        assert list(restored) == list(frontier)

    def test_duplicate_frontier_entries_are_collapsed(self, progress_file):
        url = "https://space.skyrocket.de/doc_sdat/a.htm"
        fetch_gunter.save_progress(set(), deque([url, url]))

        _, frontier = fetch_gunter.load_progress()
        assert list(frontier) == [url]

    def test_corrupt_progress_yields_empty_state(self, progress_file):
        progress_file.write_text("nope", encoding="utf-8")
        assert fetch_gunter.load_progress() == (set(), deque())


class TestFixtures:
    def test_synthetic_page_parses(self, fixtures_dir):
        html = (fixtures_dir / "gunter_sat.html").read_text(encoding="utf-8")
        soup = fetch_gunter.BeautifulSoup(html, "html.parser")

        assert soup.find(id="satdescription") is not None
        assert "46500" in soup.get_text()
