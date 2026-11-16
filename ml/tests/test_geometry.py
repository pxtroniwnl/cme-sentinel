import numpy as np

from cmeimpact.geometry import angle_to_earth, hits_earth, transit_hours


def test_angle_and_hit():
    assert angle_to_earth(0, 0) == 0
    assert round(float(angle_to_earth(0, 90))) == 90
    assert hits_earth(10, 10, 30)
    assert not hits_earth(0, 120, 30)


def test_transit_monotonic():
    t = transit_hours(np.array([500.0, 1000.0, 2000.0]))
    assert t[0] > t[1] > t[2] > 0
