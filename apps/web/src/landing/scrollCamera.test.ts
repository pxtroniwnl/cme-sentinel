import { describe, expect, it } from "vitest";

import { STOPS } from "./content";
import {
  LANDING_KEYS,
  clamp01,
  lerp,
  lerpAngleDeg,
  sampleCamera,
  scrollProgress,
  smoothstep,
} from "./scrollCamera";

describe("clamp01", () => {
  it("bounds values to [0,1]", () => {
    expect(clamp01(-3)).toBe(0);
    expect(clamp01(0.25)).toBe(0.25);
    expect(clamp01(4)).toBe(1);
  });
});

describe("smoothstep", () => {
  it("pins the ends and is symmetric", () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 10);
    expect(smoothstep(0.25)).toBeCloseTo(0.15625, 10);
  });
});

describe("lerp", () => {
  it("interpolates linearly", () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});

describe("lerpAngleDeg", () => {
  it("takes the short way around the circle", () => {
    expect(lerpAngleDeg(350, 10, 0.5)).toBeCloseTo(0, 10);
    expect(lerpAngleDeg(0, 90, 0.5)).toBe(45);
  });

  it("goes backwards when the target is behind", () => {
    expect(lerpAngleDeg(10, 350, 0.5)).toBeCloseTo(0, 10);
  });
});

describe("sampleCamera", () => {
  it("returns the first keyframe exactly at p=0", () => {
    const sample = sampleCamera(LANDING_KEYS, 0);
    expect(sample.longitudeDeg).toBeCloseTo(LANDING_KEYS[0].longitudeDeg, 10);
    expect(sample.latitudeDeg).toBeCloseTo(LANDING_KEYS[0].latitudeDeg, 10);
    expect(sample.heightM).toBe(LANDING_KEYS[0].heightM);
    expect(sample.narrativeMs).toBe(LANDING_KEYS[0].narrativeMs);
  });

  it("returns the last keyframe exactly at p=1", () => {
    const last = LANDING_KEYS[LANDING_KEYS.length - 1];
    const sample = sampleCamera(LANDING_KEYS, 1);
    expect(sample.longitudeDeg).toBeCloseTo(last.longitudeDeg, 10);
    expect(sample.heightM).toBe(last.heightM);
    expect(sample.narrativeMs).toBe(last.narrativeMs);
  });

  it("clamps out-of-range progress", () => {
    expect(sampleCamera(LANDING_KEYS, -1).narrativeMs).toBe(LANDING_KEYS[0].narrativeMs);
    const last = LANDING_KEYS[LANDING_KEYS.length - 1];
    expect(sampleCamera(LANDING_KEYS, 9).narrativeMs).toBe(last.narrativeMs);
  });

  it("keeps narrative time strictly increasing", () => {
    let previous = -Infinity;
    for (let i = 0; i <= 200; i += 1) {
      const { narrativeMs } = sampleCamera(LANDING_KEYS, i / 200);
      expect(narrativeMs).toBeGreaterThan(previous);
      previous = narrativeMs;
    }
  });

  it("never jumps the heading by more than 180 degrees", () => {
    let previous = sampleCamera(LANDING_KEYS, 0).headingDeg;
    for (let i = 1; i <= 400; i += 1) {
      const { headingDeg } = sampleCamera(LANDING_KEYS, i / 400);
      const delta = Math.abs(((headingDeg - previous + 540) % 360) - 180);
      expect(delta).toBeLessThanOrEqual(180);
      previous = headingDeg;
    }
  });

  it("interpolates height between the bracketing keys", () => {
    const a = LANDING_KEYS[0];
    const b = LANDING_KEYS[1];
    const mid = (a.scroll + b.scroll) / 2;
    const sample = sampleCamera(LANDING_KEYS, mid);
    expect(sample.heightM).toBeGreaterThan(b.heightM);
    expect(sample.heightM).toBeLessThan(a.heightM);
  });
});

describe("LANDING_KEYS", () => {
  /**
   * Cada seccion del DOM es un tramo de scroll de altura igual, asi que las
   * anclas tienen que estar repartidas en multiplos de `1 / (secciones - 1)`.
   * Si se inserta o saca una seccion (por ejemplo la de tagline de B11) sin
   * tocar esto, la camara deja de estar alineada con el copy y el desajuste es
   * invisible a ojo.
   */
  const sections = STOPS.length + 1;

  it("has one anchor per rendered section", () => {
    expect(LANDING_KEYS).toHaveLength(sections);
    expect(sections).toBe(8);
  });

  it("spreads the anchors evenly across the scroll", () => {
    // 8 anclas de 0 a 1 son 7 tramos: el denominador es `sections - 1`.
    LANDING_KEYS.forEach((key, i) => {
      expect(key.scroll).toBeCloseTo(i / (sections - 1), 10);
    });
  });

  it("starts at zero and ends at one", () => {
    expect(LANDING_KEYS[0].scroll).toBe(0);
    expect(LANDING_KEYS[sections - 1].scroll).toBeCloseTo(1, 10);
  });

  it("keeps every keyframe inside the camera envelope", () => {
    for (const key of LANDING_KEYS) {
      expect(key.heightM).toBeGreaterThan(0);
      expect(key.latitudeDeg).toBeGreaterThanOrEqual(-90);
      expect(key.latitudeDeg).toBeLessThanOrEqual(90);
      expect(Number.isFinite(key.narrativeMs)).toBe(true);
    }
  });
});

describe("scrollProgress", () => {
  it("returns 0 when the page cannot scroll (mobile URL bar collapse)", () => {
    expect(scrollProgress(0, 800, 900)).toBe(0);
    expect(scrollProgress(500, 800, 800)).toBe(0);
  });

  it("normalises and clamps", () => {
    expect(scrollProgress(0, 2000, 1000)).toBe(0);
    expect(scrollProgress(500, 2000, 1000)).toBeCloseTo(0.5, 10);
    expect(scrollProgress(1000, 2000, 1000)).toBe(1);
    expect(scrollProgress(5000, 2000, 1000)).toBe(1);
  });

  it("never returns a negative or NaN value", () => {
    for (let top = -100; top <= 2000; top += 97) {
      const p = scrollProgress(top, 2000, 800);
      expect(Number.isFinite(p)).toBe(true);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });
});