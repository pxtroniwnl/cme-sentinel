import { describe, expect, test } from "vitest";

import fixtures from "./fixtures.json";
import { propagateTle } from "./propagate";

const LAT_TOL_DEG = 0.01;
const LON_TOL_DEG = 0.01;
const ALT_TOL_KM = 0.1;

function lonDelta(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

describe("propagateTle reproduce la cadena Python validada", () => {
  for (const cse of fixtures.cases) {
    for (const sample of cse.samples) {
      const label = `${cse.name} @ ${sample.at}`;
      if ("lat" in sample && sample.ok) {
        test(label, () => {
          const point = propagateTle(cse.line1, cse.line2, sample.at_ms);
          expect(point, `${label}: esperaba propagación, llegó null`).not.toBeNull();
          expect(Math.abs(point!.lat - sample.lat!)).toBeLessThan(LAT_TOL_DEG);
          expect(lonDelta(point!.lon, sample.lon!)).toBeLessThan(LON_TOL_DEG);
          expect(Math.abs(point!.altKm - sample.alt_km!)).toBeLessThan(ALT_TOL_KM);
        });
      } else {
        test(`${label}: falla igual que Python`, () => {
          expect(propagateTle(cse.line1, cse.line2, sample.at_ms)).toBeNull();
        });
      }
    }
  }

  test("normaliza la longitud a ±180 (Starlink cruza el antimeridiano)", () => {
    const cse = fixtures.cases.find((c) => c.name === "starlink_44238")!;
    for (let h = 0; h < 96; h += 7) {
      const point = propagateTle(
        cse.line1,
        cse.line2,
        Date.UTC(2022, 1, 4) + h * 3_600_000,
      );
      expect(point).not.toBeNull();
      expect(point!.lon).toBeGreaterThanOrEqual(-180);
      expect(point!.lon).toBeLessThan(180);
    }
  });
});
