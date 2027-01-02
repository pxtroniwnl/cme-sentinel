import { describe, expect, it } from "vitest";
import iss from "../orbits/fixtures/iss.json";
import { buildSatrecs } from "../orbits/propagate";
import type { OMM } from "../data/types";
import { L_OPEN, cutoffLatitude, exposureFraction, exposureProfile, lOpen, lShell, satelliteRisk } from "./exposure";

const RE = 6371.2;
const geo = (lat: number, lon: number, altKm: number) => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  const r = (RE + altKm) * 1000;
  return lShell(r * Math.cos(la) * Math.cos(lo), r * Math.cos(la) * Math.sin(lo), r * Math.sin(la));
};

const omm = iss as unknown as OMM;
const at = new Date(omm.EPOCH + "Z").getTime();
const fraction = (o: OMM) => exposureFraction(exposureProfile(buildSatrecs([{ omm: o }])[0], at))!;

describe("lShell", () => {
  it("matches the Python dipole implementation (cmeimpact.exposure.l_shell_geo)", () => {
    expect(geo(0, 0, 400)).toBeCloseTo(1.0651634, 5);
    expect(geo(60, -72.8, 700)).toBeCloseTo(8.8014354, 5);
    expect(geo(45, 10, 550)).toBeCloseTo(2.2043971, 5);
    expect(geo(0, 0, 35786)).toBeCloseTo(6.6316615, 5);
  });
});

describe("exposure over one day", () => {
  it("keeps geostationary orbit always exposed", () => {
    const g = { ...omm, MEAN_MOTION: 1.00273791, ECCENTRICITY: 0.0001, INCLINATION: 0.05 };
    expect(fraction(g)).toBeGreaterThan(0.99);
  });

  it("gives the ISS a small exposed fraction and a polar orbit a larger one", () => {
    const issFrac = fraction(omm);
    const polarFrac = fraction({ ...omm, INCLINATION: 97.5, MEAN_MOTION: 15.2 });
    expect(issFrac).toBeGreaterThanOrEqual(0);
    expect(issFrac).toBeLessThan(0.3);
    expect(polarFrac).toBeGreaterThan(0.15);
    expect(polarFrac).toBeLessThan(0.5);
    expect(polarFrac).toBeGreaterThan(issFrac);
  });
});

describe("lOpen", () => {
  it("follows the 29-64 MeV proton cutoff measured by SAMPEX (Smart & Shea 2003)", () => {
    expect(cutoffLatitude(1)).toBe(65);
    expect(cutoffLatitude(6)).toBe(60);
    expect(lOpen(6)).toBeCloseTo(4, 10);
    expect(L_OPEN).toBeCloseTo(5.6, 2);
  });

  it("widens the exposed region with Kp and treats unknown Kp as quiet", () => {
    expect(lOpen(5)).toBeLessThan(lOpen(3));
    expect(lOpen(9)).toBeCloseTo(3.37, 2);
    expect(lOpen(0)).toBe(L_OPEN);
    expect(lOpen(null)).toBe(L_OPEN);
  });
});

describe("satelliteRisk", () => {
  it("combines the current radiation level with the exposed fraction", () => {
    expect(satelliteRisk("high", 0.05)).toBe("low");
    expect(satelliteRisk("high", 0.6)).toBe("high");
    expect(satelliteRisk("high", 0.3)).toBe("medium");
    expect(satelliteRisk("medium", 1)).toBe("medium");
    expect(satelliteRisk("low", 1)).toBe("low");
    expect(satelliteRisk(null, 1)).toBeNull();
    expect(satelliteRisk("high", null)).toBeNull();
  });
});
