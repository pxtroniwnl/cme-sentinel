"""The resume contract shared by all four collectors.

`data/.progress.json` is a single file written by four different scripts, each of
which owns a different key namespace:

    omni:YYYY                  fetch_omni
    donki:ENDPOINT:YYYY        fetch_donki
    <iso>|<iso>                fetch_gp_history
    gunter:page:<sha1>         fetch_gunter   (+ a "frontier" list)

The contract is that a collector only ever rewrites its own keys and preserves
everything else verbatim. Losing a foreign key is not recoverable: the crawl
that owned it would either restart from scratch or skip rows it never fetched.
"""

from __future__ import annotations

import importlib
import json
from collections import deque
from pathlib import Path

import pytest

COLLECTORS = ["fetch_omni", "fetch_donki", "fetch_gp_history"]


def _read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _seed(progress_file: Path, fixtures_dir: Path) -> None:
    progress_file.write_text(
        (fixtures_dir / "progress_mixed.json").read_text(encoding="utf-8"),
        encoding="utf-8",
    )


class TestForeignKeyPreservation:
    def test_omni_preserves_the_gunter_frontier(self, progress_file, fixtures_dir):
        _seed(progress_file, fixtures_dir)
        import fetch_omni

        fetch_omni.save_progress({"omni:2020", "omni:2021", "donki:CME:2022"})

        saved = _read(progress_file)
        assert "frontier" in saved, "omni.save_progress dropped the gunter frontier"
        assert len(saved["frontier"]) == 2

    def test_omni_preserves_foreign_completed_keys(self, progress_file, fixtures_dir):
        _seed(progress_file, fixtures_dir)
        import fetch_omni

        fetch_omni.save_progress({"omni:2020"})

        saved = _read(progress_file)
        assert "donki:CME:2022" in saved["completed"]
        assert "omni:2021" in saved["completed"]

    def test_donki_preserves_omni_keys(self, progress_file, fixtures_dir):
        _seed(progress_file, fixtures_dir)
        import fetch_donki

        fetch_donki.save_progress({"donki:GST:2022"})

        saved = _read(progress_file)
        assert "omni:2020" in saved["completed"]
        assert "frontier" in saved

    def test_gp_history_preserves_omni_keys(self, progress_file, fixtures_dir):
        _seed(progress_file, fixtures_dir)
        import fetch_gp_history

        fetch_gp_history.save_progress({"2022-01-01T00:00:00|2022-12-31T23:59:59"})

        saved = _read(progress_file)
        assert "omni:2020" in saved["completed"]
        assert "frontier" in saved

    def test_gunter_preserves_omni_keys(self, progress_file, fixtures_dir):
        _seed(progress_file, fixtures_dir)
        import fetch_gunter

        fetch_gunter.save_progress(
            {"gunter:page:abc"}, deque(["https://space.skyrocket.de/doc_sdat/x.htm"])
        )

        saved = _read(progress_file)
        assert "omni:2020" in saved["completed"]
        assert saved["frontier"] == ["https://space.skyrocket.de/doc_sdat/x.htm"]

    @pytest.mark.parametrize("module_name", COLLECTORS)
    def test_reset_only_clears_own_namespace(
        self, progress_file, fixtures_dir, module_name
    ):
        _seed(progress_file, fixtures_dir)
        module = importlib.import_module(module_name)
        module.save_progress({"own:key"})

        saved = _read(progress_file)
        assert "omni:2020" in saved["completed"]
        assert "frontier" in saved


class TestRoundTrip:
    @pytest.mark.parametrize("module_name", COLLECTORS)
    def test_save_then_load_is_stable(self, progress_file, module_name):
        module = importlib.import_module(module_name)
        keys = {"a:1", "b:2", "c:3"}

        module.save_progress(keys)

        assert module.load_progress() == keys

    def test_corrupt_progress_does_not_crash(self, progress_file):
        import fetch_omni

        progress_file.write_text("{not json", encoding="utf-8")

        assert fetch_omni.load_progress() == set()

    def test_progress_file_is_created_with_parents(self, tmp_path, monkeypatch):
        import fetch_omni

        target = tmp_path / "nested" / "dir" / ".progress.json"
        monkeypatch.setattr(fetch_omni, "PROGRESS_FILE", target)

        fetch_omni.save_progress({"omni:2020"})

        assert target.exists()

    def test_write_is_atomic(self, progress_file):
        import fetch_omni

        fetch_omni.save_progress({"omni:2020"})

        assert not list(progress_file.parent.glob("*.tmp"))
