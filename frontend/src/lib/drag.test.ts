import { describe, expect, it } from "vitest";
import { dragFactor, exosphericTemperature, scaleHeightKm } from "./drag";
import { L_OPEN, lOpen } from "./exposure";

describe("dragFactor", () => {
  it("is 1 on a quiet day and grows with Kp and altitude", () => {
    expect(dragFactor(1, 400)).toBeCloseTo(1, 10);
    expect(dragFactor(5, 400)).toBeGreaterThan(dragFactor(3, 400));
    expect(dragFactor(7, 550)).toBeGreaterThan(dragFactor(7, 350));
    expect(dragFactor(0, 400)).toBeLessThan(1);
  });

  it("gives storm enhancements in the range observed at ~400 km", () => {
    expect(dragFactor(6, 400)).toBeGreaterThan(1.5);
    expect(dragFactor(6, 400)).toBeLessThan(5);
    expect(dragFactor(9, 400)).toBeGreaterThan(3);
    expect(dragFactor(9, 400)).toBeLessThan(10);
  });

  it("uses Jacchia's exospheric temperature and an O-dominated scale height", () => {
    expect(exosphericTemperature(0, 150, 150)).toBeCloseTo(379 + 486 + 0.03, 6);
    expect(scaleHeightKm(1000, 400)).toBeGreaterThan(55);
    expect(scaleHeightKm(1000, 400)).toBeLessThan(65);
  });
});

describe("lOpen", () => {
  it("keeps L >= 4 for quiet conditions and widens the exposed region with Kp", () => {
    expect(lOpen(0)).toBeCloseTo(L_OPEN, 10);
    expect(lOpen(2)).toBeCloseTo(L_OPEN, 10);
    expect(lOpen(5)).toBeLessThan(lOpen(3));
    expect(lOpen(9)).toBeCloseTo(2.37, 2);
    expect(lOpen(null)).toBeCloseTo(L_OPEN, 10);
  });
});
