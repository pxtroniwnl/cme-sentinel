"""Physical invariants of the SGP4 propagation chain (pure, no data/).

The bug these guard against: SGP4 returns TEME (inertial) coordinates. A
subpoint computed straight from them shows the satellite over the wrong
longitude -- it still "moves", just above the wrong continent. The lon shift
per orbit (~360/revs per day degrees, westward) only comes out right when the
GMST rotation is applied, so it is the test that fails if that step is lost.
"""

from __future__ import annotations

import datetime as dt
import math

import pytest
from cme_sentinel_core.propagation.sgp4 import (
    GeoPoint,
    kepler_altitudes_km,
    propagate_tle,
    teme_to_geodetic,
)

# Starlink from the downloaded Feb-2022 catalogue (incl 52.99 deg, 15.2065 rev/day).
LINE1 = "1 44238U 19029D   22036.29398251  .00040160  00000-0  18115-2 0  9993"
LINE2 = "2 44238  52.9916   3.0242 0001282 108.7810 251.3324 15.20647768148047"

INCLINATION_DEG = 52.9916
REVS_PER_DAY = 15.20647768

T0 = dt.datetime(2022, 2, 5, 12, 0, 0, tzinfo=dt.timezone.utc)


def _at(seconds: float) -> dt.datetime:
    return T0 + dt.timedelta(seconds=seconds)


def test_propagates_without_error() -> None:
    point, err = propagate_tle(LINE1, LINE2, T0)
    assert err is None
    assert isinstance(point, GeoPoint)


def test_latitude_stays_within_inclination() -> None:
    for step in range(12):
        point, err = propagate_tle(LINE1, LINE2, _at(step * 300.0))
        assert err is None
        assert abs(point.lat) <= INCLINATION_DEG + 1.0, f"lat fuera de rango: {point}"


def test_longitude_is_normalized_to_plus_minus_180() -> None:
    for step in range(12):
        point, _ = propagate_tle(LINE1, LINE2, _at(step * 300.0))
        assert -180.0 <= point.lon <= 180.0, f"longitud fuera de rango: {point.lon}"


def test_altitude_sits_between_perigee_and_apogee() -> None:
    bounds = kepler_altitudes_km(LINE2)
    assert bounds is not None
    perigee, apogee = bounds
    assert apogee > perigee > 0
    for step in range(12):
        point, _ = propagate_tle(LINE1, LINE2, _at(step * 300.0))
        assert perigee - 20.0 <= point.alt_km <= apogee + 20.0, f"altitud fuera de banda: {point}"


def test_ground_track_shifts_west_by_one_earth_rotation_per_orbit() -> None:
    period_s = 86400.0 / REVS_PER_DAY
    expected_west_deg = 360.98564736629 / REVS_PER_DAY

    start, _ = propagate_tle(LINE1, LINE2, T0)
    later, _ = propagate_tle(LINE1, LINE2, _at(period_s))

    assert abs(later.lat - start.lat) < 2.0, "tras una orbita la latitud debe repetirse"

    delta = (later.lon - start.lon + 180.0) % 360.0 - 180.0
    assert delta == pytest.approx(-expected_west_deg, abs=3.0), (
        f"el track terrestre debe correr {expected_west_deg:.1f} deg al oeste por orbita; "
        f"delta observado {delta:.1f} deg"
    )


def test_moving_forward_changes_position() -> None:
    a, _ = propagate_tle(LINE1, LINE2, T0)
    b, _ = propagate_tle(LINE1, LINE2, _at(600.0))
    assert (a.lat, a.lon) != (b.lat, b.lon)


def test_unknown_tle_is_reported_not_raised() -> None:
    point, err = propagate_tle("not a tle", "nope", T0)
    assert point is None
    assert err is not None
    assert err.code != 0
    assert err.message


def test_naive_datetime_is_treated_as_utc() -> None:
    naive, _ = propagate_tle(LINE1, LINE2, T0.replace(tzinfo=None))
    aware, _ = propagate_tle(LINE1, LINE2, T0)
    assert naive == aware


def test_gmtime_reference_matches_independent_linear_formula() -> None:
    from sgp4.api import jday
    from sgp4.propagation import gstime

    epoch_j2000 = dt.datetime(2000, 1, 1, 12, 0, 0, tzinfo=dt.timezone.utc)
    days = (T0 - epoch_j2000).total_seconds() / 86400.0
    linear_deg = (280.46061837 + 360.98564736629 * days) % 360.0

    jd, fr = jday(T0.year, T0.month, T0.day, T0.hour, T0.minute, T0.second)
    sgp4_deg = math.degrees(gstime(jd + fr)) % 360.0

    diff = abs(sgp4_deg - linear_deg) % 360.0
    diff = min(diff, 360.0 - diff)
    assert diff < 0.05, f"GMST {sgp4_deg:.4f} vs formula independiente {linear_deg:.4f}"


def test_rotation_of_equatorial_point_moves_longitude_only() -> None:
    jd, fr = 2459616.0, 0.0
    point = teme_to_geodetic(7000.0, 0.0, 0.0, jd, fr)
    assert point.lat == pytest.approx(0.0, abs=1e-6)
    assert point.alt_km == pytest.approx(7000.0 - 6378.137, abs=1.0)
