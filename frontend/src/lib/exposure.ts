import { positionsEcf, type SatEntry } from "../orbits/propagate";
import type { Level } from "./status";

export const DIPOLE = { lat: 80.8, lon: -72.8 };
const RE_M = 6_371_200;
const DEG = Math.PI / 180;
const AXIS = [
  Math.cos(DIPOLE.lat * DEG) * Math.cos(DIPOLE.lon * DEG),
  Math.cos(DIPOLE.lat * DEG) * Math.sin(DIPOLE.lon * DEG),
  Math.sin(DIPOLE.lat * DEG),
];

export function lShell(x: number, y: number, z: number): number {
  const r = Math.hypot(x, y, z);
  const s = Math.min(Math.max((x * AXIS[0] + y * AXIS[1] + z * AXIS[2]) / r, -1), 1);
  return r / RE_M / Math.max(1 - s * s, 1e-6);
}

export function exposureProfile(entry: SatEntry, startMs: number, hours = 24, stepMin = 5): Float64Array {
  const n = Math.round((hours * 60) / stepMin);
  const out = new Float64Array(n);
  const p = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    positionsEcf([entry], new Date(startMs + i * stepMin * 60000), p);
    out[i] = Number.isNaN(p[0]) ? NaN : lShell(p[0], p[1], p[2]);
  }
  return out;
}

export function cutoffLatitude(kp: number | null | undefined): number {
  return 66 - Math.min(Math.max(kp ?? 1, 1), 9);
}

export function lOpen(kp: number | null | undefined): number {
  return 1 / Math.cos(cutoffLatitude(kp) * DEG) ** 2;
}

export const L_OPEN = lOpen(null);

export function exposureFraction(ls: Float64Array, open = L_OPEN): number | null {
  let valid = 0;
  let inside = 0;
  for (const l of ls) {
    if (Number.isNaN(l)) continue;
    valid++;
    if (l >= open) inside++;
  }
  return valid ? inside / valid : null;
}

export function satelliteRisk(radiation: Level | null, fraction: number | null): Level | null {
  if (radiation === null || fraction === null) return null;
  if (fraction < 0.1) return "low";
  if (radiation === "high" && fraction >= 0.5) return "high";
  return radiation === "low" ? "low" : "medium";
}
