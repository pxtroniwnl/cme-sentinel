import { describe, expect, it } from "vitest";
import { isLive, rateKey, stepRate } from "./rates";

describe("stepRate", () => {
  it("sube y baja por la escala", () => {
    expect(stepRate(1, 1)).toBe(60);
    expect(stepRate(1, -1)).toBe(-60);
    expect(stepRate(3600, 1)).toBe(86400);
    expect(stepRate(-60, -1)).toBe(-3600);
  });
  it("se queda en los extremos", () => {
    expect(stepRate(604800, 1)).toBe(604800);
    expect(stepRate(-86400, -1)).toBe(-86400);
  });
  it("parte del valor más cercano", () => {
    expect(stepRate(2, 1)).toBe(60);
  });
});

describe("isLive y rateKey", () => {
  it("en vivo solo a ritmo real y cerca de ahora", () => {
    expect(isLive(1000, 30_000, 1, true)).toBe(true);
    expect(isLive(0, 120_000, 1, true)).toBe(false);
    expect(isLive(0, 0, 60, true)).toBe(false);
    expect(isLive(0, 0, 1, false)).toBe(false);
  });
  it("etiqueta por unidad", () => {
    expect(rateKey(1)).toBe("rateReal");
    expect(rateKey(-3600)).toBe("rateHour");
    expect(rateKey(604800)).toBe("rateWeek");
  });
});
