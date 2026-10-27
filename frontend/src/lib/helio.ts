import type { CmeEvent } from "../data/types";
import { parseUtc } from "./freshness";

export type Vec = [number, number, number];

export const AU = 1.495978707e11;
export const RSUN = 6.957e8;
export const MAX_R = 2 * AU;
const OBLIQUITY = (23.439281 * Math.PI) / 180;
export const ECLIPTIC_NORTH: Vec = [0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY)];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: Vec, b: Vec, k: number): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: Vec): Vec => {
  const m = Math.hypot(...a);
  return [a[0] / m, a[1] / m, a[2] / m];
};

export function cmeDirection(sunToEarth: Vec, north: Vec, lonDeg: number, latDeg: number): Vec {
  const n = norm(north);
  const u = norm(add(sunToEarth, n, -dot(sunToEarth, n)));
  const w = cross(n, u);
  const lon = (lonDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const eq = add([u[0] * Math.cos(lon), u[1] * Math.cos(lon), u[2] * Math.cos(lon)], w, Math.sin(lon));
  return norm(add([eq[0] * Math.cos(lat), eq[1] * Math.cos(lat), eq[2] * Math.cos(lat)], n, Math.sin(lat)));
}

export function frontRadius(t21_5Ms: number, speedKms: number, tMs: number): number | null {
  if (tMs < t21_5Ms) return null;
  const r = 21.5 * RSUN + speedKms * 1000 * ((tMs - t21_5Ms) / 1000);
  return r <= MAX_R ? r : null;
}

export type Geo = { t21_5: number; lat: number; lon: number; half: number; speed: number };

export function geometry(c: CmeEvent): Geo | null {
  const { t21_5, lat, lon, half_angle, speed } = c;
  if (t21_5 == null || lat == null || lon == null || half_angle == null || speed == null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || half_angle <= 0 || speed <= 0) return null;
  return { t21_5: parseUtc(t21_5).getTime(), lat, lon, half: Math.min(half_angle, 89), speed };
}
