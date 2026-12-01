import { describe, expect, it } from "vitest";
import { auroraAlpha, MAG_NORTH, ovalColatitudes, ringPoints } from "./aurora";

const DEG = Math.PI / 180;
const angle = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.acos(
    Math.min(1, Math.sin(a.lat * DEG) * Math.sin(b.lat * DEG) + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.cos((a.lon - b.lon) * DEG)),
  ) / DEG;

describe("aurora geometry", () => {
  it("grows the oval toward the equator as Kp rises", () => {
    const quiet = ovalColatitudes(0);
    const storm = ovalColatitudes(9);
    expect(quiet.outer).toBe(23);
    expect(90 - storm.outer).toBe(49);
    expect(storm.outer - storm.inner).toBeGreaterThan(quiet.outer - quiet.inner);
    expect(ovalColatitudes(20)).toEqual(storm);
  });

  it("places every ring point at the requested distance from the pole", () => {
    for (const p of ringPoints(MAG_NORTH, 25, 24)) {
      expect(angle(p, MAG_NORTH)).toBeCloseTo(25, 6);
      expect(p.lon).toBeGreaterThanOrEqual(-180);
      expect(p.lon).toBeLessThan(180);
    }
  });

  it("brightens with Kp but stays translucent", () => {
    expect(auroraAlpha(0)).toBeLessThan(auroraAlpha(5));
    expect(auroraAlpha(9)).toBeLessThanOrEqual(0.36);
  });
});
