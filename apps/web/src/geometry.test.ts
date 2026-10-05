import { describe, expect, it } from "vitest";

import {
  angularSeparationDeg,
  coneFrontDistanceAu,
  coneRing,
  isEarthDirected,
  latLonToVector,
  uncertaintyOpacityRamp,
} from "./geometry";
import type { CmeAnalysis } from "./api";

function analysis(overrides: Partial<CmeAnalysis> = {}): CmeAnalysis {
  return {
    latitude: 0,
    longitude: 0,
    half_angle: 30,
    speed_kms: 800,
    type: "S",
    feature_code: "LE",
    measurement_technique: "SWPC_CAT",
    note: null,
    link: null,
    ...overrides,
  };
}

function point(p: { lat: number; lon: number }): [number, number] {
  return [p.lat, p.lon];
}

describe("latLonToVector", () => {
  it("maps lat 0 lon 0 to +x", () => {
    const v = latLonToVector(0, 0);
    expect(v.x).toBeCloseTo(1);
    expect(v.y).toBeCloseTo(0);
    expect(v.z).toBeCloseTo(0);
  });

  it("maps the north pole to +z", () => {
    const v = latLonToVector(90, 0);
    expect(v.z).toBeCloseTo(1);
  });

  it("produces unit vectors", () => {
    for (const lat of [-89, -45, 0, 37, 89]) {
      const v = latLonToVector(lat, 123);
      expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1);
    }
  });
});

describe("angularSeparationDeg", () => {
  it("is zero for identical vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(0);
  });

  it("is 180 for opposite vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 })).toBeCloseTo(180);
  });

  it("is 90 for orthogonal vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toBeCloseTo(90);
  });

  it("is symmetric", () => {
    const a = latLonToVector(20, 30);
    const b = latLonToVector(-40, 100);
    expect(angularSeparationDeg(a, b)).toBeCloseTo(angularSeparationDeg(b, a));
  });
});

describe("isEarthDirected", () => {
  it("is true when the cone covers Earth", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 0, half_angle: 30 }))).toBe(true);
  });

  it("is false when the cone is far from Earth", () => {
    expect(isEarthDirected(analysis({ latitude: -70, longitude: 120, half_angle: 5 }))).toBe(false);
  });

  it("is false when the cone only grazes Earth and no margin is given", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 40, half_angle: 30 }))).toBe(false);
  });

  it("becomes true with a margin wide enough to cover the separation", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 40, half_angle: 30 }), 15)).toBe(true);
  });

  it("is false with null geometry instead of throwing", () => {
    expect(isEarthDirected(null)).toBe(false);
    expect(isEarthDirected(analysis({ longitude: null }))).toBe(false);
    expect(isEarthDirected(analysis({ half_angle: null }))).toBe(false);
  });
});

describe("coneRing", () => {
  it("returns an empty ring for missing geometry", () => {
    expect(coneRing(analysis({ half_angle: null }), 1)).toEqual([]);
    expect(coneRing(analysis({ longitude: null }), 1)).toEqual([]);
  });

  it("closes the ring by repeating the first point at the end", () => {
    const ring = coneRing(analysis(), 1, 16);
    expect(ring).toHaveLength(17);
    expect(ring[0].lat).toBeCloseTo(ring[16].lat);
    expect(ring[0].lon).toBeCloseTo(ring[16].lon);
  });

  it("widens with distance because the cone expands", () => {
    const center = latLonToVector(0, 0);
    const radius = (ring: { lat: number; lon: number }[]) =>
      angularSeparationDeg(center, latLonToVector(ring[0].lat, ring[0].lon));
    const near = coneRing(analysis({ half_angle: 30 }), 0.2, 32);
    const far = coneRing(analysis({ half_angle: 30 }), 1.0, 32);
    expect(radius(far)).toBeGreaterThan(radius(near));
  });

  it("cuts a circle whose radius is the cone slant angle, 90 - halfAngle", () => {
    const center = latLonToVector(0, 0);
    for (const halfAngle of [5, 15, 30, 45, 60]) {
      const ring = coneRing(analysis({ half_angle: halfAngle }), 1, 16);
      const separations = ring
        .slice(0, 16)
        .map((p) => angularSeparationDeg(center, latLonToVector(p.lat, p.lon)));
      const avg = separations.reduce((a, b) => a + b, 0) / separations.length;
      expect(avg).toBeCloseTo(90 - halfAngle, 1);
    }
  });

  it("a more divergent cone (smaller half-angle) sweeps a wider circle", () => {
    const center = latLonToVector(0, 0);
    const radius = (halfAngle: number) =>
      angularSeparationDeg(center, latLonToVector(...point(coneRing(analysis({ half_angle: halfAngle }), 1, 8)[0])));
    expect(radius(15)).toBeGreaterThan(radius(45));
  });

  it("keeps the ring inside the solar surface, wrapping to the far side when it is wide", () => {
    for (const halfAngle of [1, 15, 30, 60, 89]) {
      for (const point of coneRing(analysis({ latitude: 0, longitude: 0, half_angle: halfAngle }), 1)) {
        expect(Math.abs(point.lat)).toBeLessThanOrEqual(90.0001);
        expect(Math.abs(point.lon)).toBeLessThanOrEqual(180.0001);
      }
    }
  });
});

describe("uncertaintyOpacityRamp", () => {
  it("returns an empty ramp for zero rings", () => {
    expect(uncertaintyOpacityRamp(0)).toEqual([]);
  });

  it("returns the inner opacity for a single ring", () => {
    expect(uncertaintyOpacityRamp(1)).toEqual([0.85]);
  });

  it("decreases monotonically from inner to outer", () => {
    const ramp = uncertaintyOpacityRamp(6);
    for (let i = 1; i < ramp.length; i += 1) {
      expect(ramp[i]).toBeLessThan(ramp[i - 1]);
    }
  });

  it("never makes the outer edge fully opaque", () => {
    expect(Math.max(...uncertaintyOpacityRamp(12))).toBeLessThan(0.9);
  });
});

describe("coneFrontDistanceAu", () => {
  it("is zero at the start", () => {
    expect(coneFrontDistanceAu(800, 0)).toBe(0);
  });

  it("advances linearly with time", () => {
    expect(coneFrontDistanceAu(1000, 3600)).toBeCloseTo(coneFrontDistanceAu(1000, 7200) / 2, 6);
  });

  it("is zero for non-positive speed rather than negative", () => {
    expect(coneFrontDistanceAu(0, 3600)).toBe(0);
    expect(coneFrontDistanceAu(-5, 3600)).toBe(0);
  });
});