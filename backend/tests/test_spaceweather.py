import json
from pathlib import Path

import pytest

from sentinel.spaceweather import (
    aggregate_wind,
    build_spaceweather,
    g_scale,
    kp_series,
    protons10_series,
    s_scale,
)

FX = Path(__file__).parent / "fixtures"


def load(name):
    return json.loads((FX / name).read_text())


def test_bz_uses_min_and_ignores_null_and_inactive():
    wind = [{"time_tag": "2026-10-26T18:0%d:00" % m, "active": True,
             "proton_speed": 400.0, "proton_density": None if m == 1 else 5.0} for m in range(3)]
    mag = [{"time_tag": "2026-10-26T18:0%d:00" % m, "active": True, "bt": 5.0, "bz_gsm": bz}
           for m, bz in [(0, 2.0), (1, -7.5), (2, 1.0)]]
    mag.append({"time_tag": "2026-10-26T18:03:00", "active": False, "bt": 99.0, "bz_gsm": -99.0})
    [row] = aggregate_wind(wind, mag)
    assert row["t"] == "2026-10-26T18:00:00Z"
    assert row["bz_min"] == -7.5 and row["bt_max"] == 5.0
    assert row["density"] == 5.0 and row["speed"] == 400.0


def test_block_without_valid_values_is_none_and_sorted_ascending():
    wind = [{"time_tag": "2026-10-26T18:10:00", "active": True, "proton_speed": None, "proton_density": None},
            {"time_tag": "2026-10-26T18:00:00Z", "active": True, "proton_speed": 300.0, "proton_density": 4.0}]
    rows = aggregate_wind(wind, [])
    assert [r["t"] for r in rows] == ["2026-10-26T18:00:00Z", "2026-10-26T18:10:00Z"]
    assert rows[1]["speed"] is None and rows[1]["bz_min"] is None


@pytest.mark.parametrize("kp,g", [(None, 0), (4.67, 0), (5.0, 1), (6.33, 2), (8.67, 4), (9.0, 5)])
def test_g_scale(kp, g):
    assert g_scale(kp) == g


@pytest.mark.parametrize("f,s", [(None, 0), (9.9, 0), (10, 1), (150, 2), (1e5, 5)])
def test_s_scale(f, s):
    assert s_scale(f) == s


def test_protons_only_10mev():
    raw = load("protons.json")
    assert len({r["energy"] for r in raw}) > 1
    out = protons10_series(raw)
    expected = sorted(r["time_tag"] for r in raw if r["energy"] == ">=10 MeV")
    assert [p["t"] for p in out] == expected
    assert all(p["t"].endswith("Z") for p in out)


def test_kp_series_iso_z():
    out = kp_series(load("kp.json"))
    assert out[-1] == {"t": "2026-10-26T15:00:00Z", "kp": 1.33}


def test_build_spaceweather_from_fixtures():
    kp = load("kp.json")
    protons = load("protons.json")
    sw = build_spaceweather(load("rtsw_wind_1m.json"), load("rtsw_mag_1m.json"), kp, protons)
    assert set(sw["series"]) == {"wind", "kp", "protons10"}
    last_kp = kp_series(kp)[-1]
    last_p = protons10_series(protons)[-1]
    assert sw["latest"]["kp"] == last_kp["kp"] and sw["latest"]["t_kp"] == last_kp["t"]
    assert sw["latest"]["protons10"] == last_p["flux"] and sw["latest"]["t_protons"] == last_p["t"]
    assert sw["latest"]["t_wind"] == sw["series"]["wind"][-1]["t"]
    assert sw["status"] == {"g": g_scale(last_kp["kp"]), "s": s_scale(last_p["flux"]),
                            "storm": g_scale(last_kp["kp"]) >= 1, "sep": s_scale(last_p["flux"]) >= 1}


def test_build_spaceweather_empty_sources():
    sw = build_spaceweather([], [], load("kp.json"), [])
    assert sw["series"]["wind"] == [] and sw["series"]["protons10"] == []
    assert sw["latest"]["speed"] is None and sw["latest"]["t_wind"] is None
    assert sw["latest"]["protons10"] is None
    assert sw["status"]["s"] == 0 and sw["status"]["sep"] is False
    empty = build_spaceweather([], [], [], [])
    assert empty["status"] == {"g": 0, "s": 0, "storm": False, "sep": False}
    assert empty["latest"]["kp"] is None


def test_latest_wind_falls_back_to_previous_block_per_field():
    wind = [{"time_tag": "2026-10-26T18:00:00", "active": True, "proton_speed": 400.0, "proton_density": 5.0}]
    mag = [{"time_tag": "2026-10-26T18:10:00", "active": True, "bt": 6.0, "bz_gsm": -3.0}]
    sw = build_spaceweather(wind, mag, [], [])
    assert sw["latest"]["speed"] == 400.0 and sw["latest"]["density"] == 5.0
    assert sw["latest"]["bz_min"] == -3.0 and sw["latest"]["bt_max"] == 6.0
    assert sw["latest"]["t_wind"] == "2026-10-26T18:10:00Z"
