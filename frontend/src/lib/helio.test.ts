import { describe, expect, it } from "vitest";
import type { CmeEvent } from "../data/types";
import { AU, ECLIPTIC_NORTH, MAX_R, RSUN, cmeDirection, frontRadius, geometry, type Vec } from "./helio";

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sunToEarth: Vec = [0.3, 0.88, 0.37];
const u = cmeDirection(sunToEarth, ECLIPTIC_NORTH, 0, 0);

describe("cmeDirection", () => {
  it("lon=0, lat=0 apunta a la Tierra", () => {
    const m = Math.hypot(...sunToEarth);
    expect(dot(u, sunToEarth) / m).toBeCloseTo(1, 1);
    expect(dot(cmeDirection([1, 0, 0], [0, 0, 1], 0, 0), [1, 0, 0])).toBeCloseTo(1, 12);
  });
  it("lon=90 es perpendicular a la línea Sol–Tierra y queda en la eclíptica", () => {
    const w = cmeDirection(sunToEarth, ECLIPTIC_NORTH, 90, 0);
    expect(dot(w, u)).toBeCloseTo(0, 12);
    expect(dot(w, ECLIPTIC_NORTH)).toBeCloseTo(0, 12);
  });
  it("oeste es el sentido del movimiento orbital de la Tierra", () => {
    expect(cmeDirection([1, 0, 0], [0, 0, 1], 90, 0)[1]).toBeCloseTo(1, 12);
  });
  it("lat=90 apunta al norte", () => {
    expect(dot(cmeDirection(sunToEarth, ECLIPTIC_NORTH, 40, 90), ECLIPTIC_NORTH)).toBeCloseTo(1, 12);
  });
});

describe("frontRadius", () => {
  const t0 = Date.parse("2024-05-09T00:00:00Z");
  it("parte de 21.5 radios solares", () => {
    expect(frontRadius(t0, 1000, t0)).toBe(21.5 * RSUN);
  });
  it("avanza a la velocidad de la CME", () => {
    expect(frontRadius(t0, 1000, t0 + 3600e3)).toBeCloseTo(21.5 * RSUN + 3.6e9, 0);
  });
  it("no existe antes de t21_5 ni más allá de 2 AU", () => {
    expect(frontRadius(t0, 1000, t0 - 1)).toBeNull();
    expect(frontRadius(t0, 1000, t0 + ((MAX_R - 21.5 * RSUN) / 1e6) * 1000 + 1000)).toBeNull();
    expect(MAX_R).toBe(2 * AU);
  });
});

describe("geometry", () => {
  const base = { id: "x", start: "2024-05-09T00:00Z", t21_5: "2024-05-09T03:00Z", lat: 10, lon: -20, half_angle: 40, speed: 900, earth_directed: false, earth_arrival: null } as CmeEvent;
  it("descarta CMEs sin geometría o con valores de relleno", () => {
    expect(geometry(base)).not.toBeNull();
    expect(geometry({ ...base, lon: null })).toBeNull();
    expect(geometry({ ...base, lon: 999 })).toBeNull();
    expect(geometry({ ...base, speed: null })).toBeNull();
  });
});
