import { describe, expect, it } from "vitest";
import { advance, easeOut, MAX_EXTRAPOLATION_S, pickModelTargets, type Vec3 } from "./motion";

const R = 6.778e6;
const V = Math.sqrt(3.986004418e14 / R);

describe("advance", () => {
  const state = new Float64Array([R, 0, 0, 0, V, 0]);

  it("follows a circular orbit closely for short horizons", () => {
    for (const dt of [0.05, 1, 10, 20]) {
      const p = advance(state, 0, dt, { x: 0, y: 0, z: 0 });
      const w = V / R;
      const err = Math.hypot(p.x - R * Math.cos(w * dt), p.y - R * Math.sin(w * dt), p.z);
      expect(err).toBeLessThan(dt <= 1 ? 0.01 : dt <= 10 ? 5 : 20);
    }
  });

  it("returns the raw position for zero or too large offsets", () => {
    expect(advance(state, 0, 0, { x: 0, y: 0, z: 0 })).toEqual({ x: R, y: 0, z: 0 });
    expect(advance(state, 0, MAX_EXTRAPOLATION_S + 1, { x: 0, y: 0, z: 0 })).toEqual({ x: R, y: 0, z: 0 });
  });
});

describe("pickModelTargets", () => {
  const at = (xs: (number | null)[]) => (i: number): Vec3 | null => (xs[i] === null ? null : { x: xs[i]!, y: 0, z: 0 });
  const base = { camera: { x: 0, y: 0, z: 0 }, forced: null, skip: null, max: 2, enterSq: 100, keepSq: 225 };

  it("keeps active models inside the keep radius even past the enter radius", () => {
    const q = { ...base, positions: at([12, 5, 6]), count: 3, active: new Set([0]) };
    expect([...pickModelTargets(q)].sort()).toEqual([0, 1]);
  });

  it("drops active models beyond the keep radius", () => {
    const q = { ...base, positions: at([16, 5, 6]), count: 3, active: new Set([0]) };
    expect([...pickModelTargets(q)].sort()).toEqual([1, 2]);
  });

  it("does not let a closer newcomer evict an active model", () => {
    const q = { ...base, max: 1, positions: at([9, 1]), count: 2, active: new Set([0]) };
    expect([...pickModelTargets(q)]).toEqual([0]);
  });

  it("puts the forced one first, skips the inspected one and invalid positions", () => {
    const q = { ...base, forced: 3, skip: 1, positions: at([2, 1, null, 900]), count: 4, active: new Set<number>() };
    expect([...pickModelTargets(q)]).toEqual([3, 0]);
  });
});

describe("easeOut", () => {
  it("clamps and is monotonic", () => {
    expect(easeOut(-1)).toBe(0);
    expect(easeOut(2)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });
});
