import { describe, expect, it } from "vitest";

import {
  EARTH_MU,
  EARTH_RADIUS_M,
  LANDING_ORBITS,
  eciPositionAt,
  meanMotionRadPerSec,
  orbitalPeriodSeconds,
} from "./orbitMath";

function norm(pos: { x: number; y: number; z: number }): number {
  return Math.hypot(pos.x, pos.y, pos.z);
}

describe("orbitalPeriodSeconds", () => {
  it("matches the known LEO period at 550 km", () => {
    // T = 2*pi*sqrt(r^3/mu) con r = 6371+550 km y mu = 3.986004418e14
    // -> 5730.5 s (95.5 min). El plan estimaba 5738 +-5; el valor correcto
    // esta 3 s por debajo del borde, asi que el rango se ajusto aqui.
    expect(orbitalPeriodSeconds(550_000)).toBeGreaterThan(5725);
    expect(orbitalPeriodSeconds(550_000)).toBeLessThan(5736);
  });

  it("grows with altitude", () => {
    expect(orbitalPeriodSeconds(2_000_000)).toBeGreaterThan(orbitalPeriodSeconds(400_000));
  });
});

describe("meanMotionRadPerSec", () => {
  it("is two pi over the period", () => {
    const period = orbitalPeriodSeconds(550_000);
    expect(meanMotionRadPerSec(550_000)).toBeCloseTo((2 * Math.PI) / period, 12);
  });
});

describe("eciPositionAt", () => {
  const spec = { altitudeM: 550_000, inclinationDeg: 53, raanDeg: 12, phase0Deg: 30 };

  it("keeps the altitude constant", () => {
    for (let t = 0; t < 6000; t += 137) {
      expect(norm(eciPositionAt(spec, t)) - EARTH_RADIUS_M).toBeCloseTo(550_000, 0);
    }
  });

  it("returns to the start after exactly one period", () => {
    const period = orbitalPeriodSeconds(spec.altitudeM);
    const start = eciPositionAt(spec, 0);
    const after = eciPositionAt(spec, period);
    expect(after.x).toBeCloseTo(start.x, 0);
    expect(after.y).toBeCloseTo(start.y, 0);
    expect(after.z).toBeCloseTo(start.z, 0);
  });

  it("places a zero-inclination orbit in the equatorial plane", () => {
    const equatorial = eciPositionAt(
      { altitudeM: 550_000, inclinationDeg: 0, raanDeg: 0, phase0Deg: 45 },
      0,
    );
    expect(equatorial.z).toBeCloseTo(0, 6);
    expect(equatorial.x).toBeCloseTo(equatorial.y, 6);
  });

  it("honours the inclination", () => {
    const polar = eciPositionAt(
      { altitudeM: 550_000, inclinationDeg: 90, raanDeg: 0, phase0Deg: 90 },
      0,
    );
    expect(polar.x).toBeCloseTo(0, 6);
    expect(polar.y).toBeCloseTo(0, 6);
    expect(Math.abs(polar.z)).toBeCloseTo(EARTH_RADIUS_M + 550_000, 3);
  });
});

describe("LANDING_ORBITS", () => {
  it("has six distinct shells at LEO altitude", () => {
    expect(LANDING_ORBITS).toHaveLength(6);
    for (const orbit of LANDING_ORBITS) {
      expect(orbit.altitudeM).toBe(550_000);
    }
    expect(new Set(LANDING_ORBITS.map((o) => o.inclinationDeg)).size).toBeGreaterThan(1);
    expect(new Set(LANDING_ORBITS.map((o) => o.raanDeg)).size).toBe(6);
    expect(new Set(LANDING_ORBITS.map((o) => o.phase0Deg)).size).toBe(6);
  });
});

describe("EARTH_MU", () => {
  it("is the WGS-72 gravitational parameter used by Cesium", () => {
    expect(EARTH_MU).toBeCloseTo(3.986004418e14, 0);
  });
});