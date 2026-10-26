import pytest
from sentinel.orbit import perigee_apogee_km, regime

def test_iss_like():
    p, a = perigee_apogee_km(15.5, 0.0005)
    assert p == pytest.approx(413, abs=5) and a == pytest.approx(420, abs=5)
    assert regime(p, a) == "LEO"

@pytest.mark.parametrize("n,e,expected", [
    (1.0027, 0.0002, "GEO"),
    (2.0056, 0.005, "MEO"),
    (2.0, 0.74, "HEO"),
])
def test_regimes(n, e, expected):
    assert regime(*perigee_apogee_km(n, e)) == expected

def test_regime_edge_cases():
    assert regime(None, 500) == "UNKNOWN"
    assert regime(300, 20000) == "HEO"
    assert regime(36000, 50000) == "UNKNOWN"
