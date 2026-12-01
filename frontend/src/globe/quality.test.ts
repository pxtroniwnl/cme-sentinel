import { describe, expect, it } from "vitest";
import { nextScale, scaleBounds } from "./quality";

describe("scaleBounds", () => {
  it("renders native up to 2x and never below CSS resolution", () => {
    expect(scaleBounds(1)).toEqual({ min: 1, max: 1 });
    expect(scaleBounds(2)).toEqual({ min: 0.5, max: 1 });
    expect(scaleBounds(3)).toEqual({ min: 1 / 3, max: 2 / 3 });
    expect(scaleBounds(0)).toEqual({ min: 1, max: 1 });
  });
});

describe("nextScale", () => {
  it("steps down when slow, but not below the floor", () => {
    expect(nextScale(30, 1, 0.5, 1, 0)).toBe(0.85);
    expect(nextScale(30, 0.55, 0.5, 1, 0)).toBe(0.5);
  });

  it("only steps up after sustained high frame rate, up to the cap", () => {
    expect(nextScale(60, 0.7, 0.5, 1, 1)).toBe(0.7);
    expect(nextScale(60, 0.7, 0.5, 1, 2)).toBe(0.85);
    expect(nextScale(60, 0.95, 0.5, 1, 2)).toBe(1);
  });

  it("holds steady in the comfortable band", () => {
    expect(nextScale(48, 0.85, 0.5, 1, 5)).toBe(0.85);
  });
});
