import { describe, expect, it } from "vitest";
import type { FeaturedCase } from "../data/types";
import { caseAt, cmeWindow, covered } from "./cmeWindow";

const now = Date.parse("2026-10-26T12:00:00Z");

describe("cmeWindow", () => {
  it("toma 20 días antes y 5 después", () => {
    expect(cmeWindow(Date.parse("2024-05-10T05:00:00Z"), now)).toEqual({ start: "2024-04-20", end: "2024-05-15" });
  });
  it("no pasa de hoy", () => {
    expect(cmeWindow(now, now)).toEqual({ start: "2026-10-06", end: "2026-10-26" });
    expect(cmeWindow(Date.parse("2027-03-01T00:00:00Z"), now)).toEqual({ start: "2026-10-26", end: "2026-10-26" });
  });
  it("no empieza antes de 2010", () => {
    expect(cmeWindow(Date.parse("2009-06-01T00:00:00Z"), now)).toEqual({ start: "2010-01-01", end: "2010-01-01" });
    expect(cmeWindow(Date.parse("2010-01-05T00:00:00Z"), now)).toEqual({ start: "2010-01-01", end: "2010-01-10" });
  });
});

describe("covered", () => {
  const w = { start: "2024-04-20", end: "2024-05-15" };
  it("cubre si hay 5 días de margen atrás y el día cabe", () => {
    expect(covered(Date.parse("2024-05-10T00:00:00Z"), now, w)).toBe(true);
    expect(covered(Date.parse("2024-05-15T23:00:00Z"), now, w)).toBe(true);
    expect(covered(Date.parse("2024-05-16T01:00:00Z"), now, w)).toBe(false);
    expect(covered(Date.parse("2024-04-22T00:00:00Z"), now, w)).toBe(false);
    expect(covered(0, now, null)).toBe(false);
  });
  it("en el futuro basta con que la ventana llegue a hoy", () => {
    expect(covered(Date.parse("2027-01-01T00:00:00Z"), now, cmeWindow(now, now))).toBe(true);
  });
});

describe("caseAt", () => {
  const cases = [{ id: "gannon-2024", start: "2024-05-01", end: "2024-05-15" }] as FeaturedCase[];
  it("usa el caso si el reloj cae en su ventana", () => {
    expect(caseAt(Date.parse("2024-05-15T23:59:00Z"), cases)?.id).toBe("gannon-2024");
    expect(caseAt(Date.parse("2024-05-01T00:00:00Z"), cases)?.id).toBe("gannon-2024");
  });
  it("si no, la API", () => {
    expect(caseAt(Date.parse("2024-05-16T00:00:00Z"), cases)).toBeNull();
    expect(caseAt(Date.parse("2024-04-30T23:00:00Z"), cases)).toBeNull();
  });
});
