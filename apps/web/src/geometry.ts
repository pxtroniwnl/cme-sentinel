import type { CmeAnalysis } from "./api";

export const EARTH_RADIUS_KM = 6371.0;
export const AU_KM = 149597870.7;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function latLonToVector(latitudeDeg: number, longitudeDeg: number): Vec3 {
  const lat = (latitudeDeg * Math.PI) / 180;
  const lon = (longitudeDeg * Math.PI) / 180;
  return {
    x: Math.cos(lat) * Math.cos(lon),
    y: Math.cos(lat) * Math.sin(lon),
    z: Math.sin(lat),
  };
}

export function angularSeparationDeg(a: Vec3, b: Vec3): number {
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  const na = Math.hypot(a.x, a.y, a.z);
  const nb = Math.hypot(b.x, b.y, b.z);
  if (na === 0 || nb === 0) return 180;
  const cos = Math.min(1, Math.max(-1, dot / (na * nb)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Earth-directed derivado de la geometria del cono. DONKI no trae
 * `isEarthDirected`, asi que se decide por separacion angular.
 */
export function isEarthDirected(analysis: CmeAnalysis | null, marginDeg = 0): boolean {
  if (!analysis) return false;
  if (analysis.latitude === null || analysis.longitude === null) return false;
  if (analysis.half_angle === null) return false;
  const axis = latLonToVector(analysis.latitude, analysis.longitude);
  const separation = angularSeparationDeg(axis, { x: 1, y: 0, z: 0 });
  return separation <= analysis.half_angle + marginDeg;
}

export interface RingPoint {
  lat: number;
  lon: number;
}

/**
 * Anillo del cono: la circunferencia que el cono corta sobre la superficie
 * solar a una distancia dada.
 *
 * `halfAngle` es el semiancho angular medido desde el eje. El corte sobre la
 * esfera es una circunferencia pequena, no un circulo de radio `halfAngle`
 * alrededor del subpunto: el eje queda a `halfAngle` del punto mas cercano del
 * anillo. Por eso el radio angular del anillo se calcula con el angulo de
 * inclinacion del cono (complemento del semiancho).
 */
export function coneRing(
  analysis: CmeAnalysis,
  distanceAu: number,
  segments = 64,
): RingPoint[] {
  if (analysis.latitude === null || analysis.longitude === null || analysis.half_angle === null) {
    return [];
  }
  const halfAngleRad = (analysis.half_angle * Math.PI) / 180;
  const slant = Math.max(1e-6, Math.PI / 2 - halfAngleRad);
  const radiusRad = Math.asin(Math.min(1, Math.sin(slant) * (distanceAu / 1)));

  if (radiusRad <= 0) return [];

  const center = latLonToVector(analysis.latitude, analysis.longitude);
  const ref: Vec3 = Math.abs(center.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const u = normalize(cross(ref, center));
  const v = cross(center, u);

  const points: RingPoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const dir = add(
      scale(center, Math.cos(radiusRad)),
      scale(add(scale(u, Math.cos(theta)), scale(v, Math.sin(theta))), Math.sin(radiusRad)),
    );
    points.push(vectorToLatLon(normalize(dir)));
  }
  return points;
}

/**
 * ADR-0005: el borde del cono se difumina. Devuelve opacidades decrecientes
 * para `rings.length` anillos concentricos, del borde mas ancho al mas
 * estrecho. El borde externo nunca llega a opaco.
 */
export function uncertaintyOpacityRamp(
  rings: number,
  inner = 0.85,
  outer = 0.08,
): number[] {
  if (rings <= 0) return [];
  if (rings === 1) return [inner];
  const out: number[] = [];
  for (let i = 0; i < rings; i += 1) {
    const t = i / (rings - 1);
    out.push(outer + (inner - outer) * Math.pow(1 - t, 1.6));
  }
  return out;
}

/** Radio en AU del frente del cono para una velocidad dada. */
export function coneFrontDistanceAu(speedKms: number, elapsedSeconds: number): number {
  if (speedKms <= 0) return 0;
  return (speedKms * elapsedSeconds) / AU_KM;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function scale(v: Vec3, k: number): Vec3 {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function vectorToLatLon(v: Vec3): RingPoint {
  const lat = (Math.asin(Math.min(1, Math.max(-1, v.z))) * 180) / Math.PI;
  const lon = (Math.atan2(v.y, v.x) * 180) / Math.PI;
  return { lat, lon };
}

export { dot };