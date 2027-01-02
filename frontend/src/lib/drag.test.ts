import { describe, expect, it } from "vitest";
import { dragFactor } from "./drag";
import table from "./dragTable.json";

describe("dragFactor", () => {
  it("is 1 on a quiet day at every height and grows with Kp", () => {
    for (const h of [200, 350, 400, 550, 800, 1000]) {
      expect(dragFactor(1, h)).toBeCloseTo(1, 10);
      expect(dragFactor(0, h)).toBeLessThan(1);
      for (let i = 1; i < table.kp.length; i++) expect(dragFactor(table.kp[i], h)).toBeGreaterThan(dragFactor(table.kp[i - 1], h));
    }
  });

  it("matches NRLMSIS 2.1 at heights and Kp outside the table nodes", () => {
    expect(dragFactor(5, 550) / 1.51).toBeCloseTo(1, 1);
    expect(dragFactor(7, 550) / 2.07).toBeCloseTo(1, 1);
    expect(dragFactor(9, 550) / 4.89).toBeCloseTo(1, 1);
  });

  it("does not keep growing with height once helium and hydrogen dominate", () => {
    expect(dragFactor(9, 700)).toBeGreaterThan(dragFactor(9, 400));
    expect(dragFactor(9, 1000)).toBeLessThan(dragFactor(9, 700));
    expect(Math.max(...table.ratio.flat())).toBeLessThan(10);
  });

  it("clamps outside the table instead of extrapolating", () => {
    expect(dragFactor(7, 150)).toBe(dragFactor(7, 200));
    expect(dragFactor(7, 1500)).toBe(dragFactor(7, 1000));
    expect(dragFactor(12, 400)).toBe(dragFactor(9, 400));
  });

  it("has one row per Kp and one column per height", () => {
    expect(table.ratio).toHaveLength(table.kp.length);
    for (const row of table.ratio) expect(row).toHaveLength(table.alt_km.length);
  });
});
