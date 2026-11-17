import numpy as np
import pandas as pd

from cmeimpact.exposure import exposure_fraction, orbit_l_shells, risk_level

T0 = pd.Timestamp("2024-01-01", tz="UTC")


def _omm(mean_motion, inc, ecc=0.0001):
    return pd.DataFrame({"MEAN_MOTION": [mean_motion], "ECCENTRICITY": [ecc], "INCLINATION": [inc], "RA_OF_ASC_NODE": [0.0],
                         "ARG_OF_PERICENTER": [0.0], "MEAN_ANOMALY": [0.0], "EPOCH": [T0.isoformat()]})


def test_geo_is_always_exposed_and_equatorial_leo_never():
    geo, _ = orbit_l_shells(_omm(1.0027, 0.05), T0)
    leo_eq, _ = orbit_l_shells(_omm(15.5, 0.0), T0)
    assert exposure_fraction(geo)[0] == 1.0
    assert exposure_fraction(leo_eq)[0] == 0.0
    assert 6.0 < np.median(geo) < 7.5


def test_polar_leo_is_partially_exposed():
    polar, lam = orbit_l_shells(_omm(15.2, 97.5), T0)
    f = exposure_fraction(polar)[0]
    assert 0.2 < f < 0.45 and np.abs(lam).max() > 80


def test_risk_level_rules():
    lvl = risk_level(0.5, 0.03, np.array([1.0, 0.3, 0.0]), 500)
    assert lvl.tolist() == ["alto", "medio", "bajo"]
    assert risk_level(0.01, 0.03, np.array([1.0]), 500).tolist() == ["bajo"]
