import { describe, expect, it } from "vitest";
import iss from "./fixtures/iss.json";
import { buildSatrecs, positionsEcf, statesEcf } from "./propagate";
import type { OMM } from "../data/types";

const omm = iss as unknown as OMM;
const at = new Date(omm.EPOCH + "Z");

describe("propagate", () => {
  it("iss position has plausible altitude", () => {
    const out = new Float64Array(3);
    expect(positionsEcf(buildSatrecs([{ omm }]), at, out)).toBe(0);
    const r = Math.hypot(out[0], out[1], out[2]);
    expect(r).toBeGreaterThan(6.7e6);
    expect(r).toBeLessThan(6.85e6);
  });

  it("bad omm yields NaN and counts failure", () => {
    const out = new Float64Array(6);
    const recs = buildSatrecs([{ omm }, { omm: { ...omm, ECCENTRICITY: 1.5 } }]);
    expect(positionsEcf(recs, at, out)).toBe(1);
    expect([out[0], out[1], out[2]].every(Number.isFinite)).toBe(true);
    expect([out[3], out[4], out[5]].every(Number.isNaN)).toBe(true);
  });

  it("hides satellite if date is before launch year", () => {
    const out = new Float64Array(3);
    const recs = buildSatrecs([{ omm }]); // ISS launch is 1998
    const past = new Date("1995-06-01T00:00:00Z");
    expect(positionsEcf(recs, past, out)).toBe(1);
    expect([out[0], out[1], out[2]].every(Number.isNaN)).toBe(true);
  });
});

describe("statesEcf", () => {
  it("returns ECF velocity that matches a finite difference of positions", () => {
    const recs = buildSatrecs([{ omm }]);
    const s = new Float64Array(6);
    statesEcf(recs, at, s);
    const a = new Float64Array(3);
    const b = new Float64Array(3);
    positionsEcf(recs, new Date(at.getTime() - 500), a);
    positionsEcf(recs, new Date(at.getTime() + 500), b);
    expect(Math.hypot(s[0] - (a[0] + b[0]) / 2, s[1] - (a[1] + b[1]) / 2, s[2] - (a[2] + b[2]) / 2)).toBeLessThan(5);
    for (let k = 0; k < 3; k++) expect(Math.abs(s[3 + k] - (b[k] - a[k]))).toBeLessThan(1);
  });

  it("marks satellites before launch as NaN", () => {
    const recs = buildSatrecs([{ omm }]);
    const s = new Float64Array(6);
    statesEcf(recs, new Date("1990-01-01T00:00:00Z"), s);
    expect(s.every(Number.isNaN)).toBe(true);
  });
});
