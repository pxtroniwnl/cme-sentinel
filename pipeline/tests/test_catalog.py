import json
import urllib.request
from pathlib import Path

import pytest

from sentinel.catalog import OMM_KEYS, build_catalog
from sentinel.http import SourceError, get_json

FIX = Path(__file__).parent / "fixtures"
OMMS = json.loads((FIX / "gp_active.json").read_text())
SATCAT = (FIX / "satcat.csv").read_text()


def by_id(cat, i):
    return next(o for o in cat if o["id"] == i)


def test_iss_enriched():
    iss = by_id(build_catalog(OMMS, SATCAT), 25544)
    assert iss["regime"] == "LEO"
    assert iss["type"] == "PAY"
    assert iss["owner"] == "ISS"
    assert set(iss["omm"]) == set(OMM_KEYS)


def test_missing_satcat_row_gives_unk():
    omm = dict(OMMS[0], NORAD_CAT_ID=99999)
    obj = build_catalog([omm], SATCAT)[0]
    assert obj["type"] == obj["owner"] == "UNK"


def test_omm_with_bad_mean_motion_is_dropped():
    omm = dict(OMMS[0], MEAN_MOTION=0)
    assert build_catalog([omm], SATCAT) == []


def test_get_json_html_raises(monkeypatch):
    class R:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return b"<html>"

    monkeypatch.setattr(urllib.request, "urlopen", lambda *a, **k: R())
    with pytest.raises(SourceError):
        get_json("http://x")
