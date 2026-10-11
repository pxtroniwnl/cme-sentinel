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

/**
 * ADR-0005: escala de distancia comprimida (el chip en pantalla la declara).
 * 1 AU real se dibuja como `VISUAL_AU_M` metros en el mundo Cesium: la Tierra
 * en el origen y el Sol en `-VISUAL_AU_M * axis`. Calibrado en navegador a la
 * vista por defecto (Task 4).
 */
export const VISUAL_AU_M = 20_000_000;

export interface ConeRings {
  rings: Vec3[][];
  opacities: number[];
}

/** Eje del cono en el frame heliocentrico de DONKI (lon 0/lat 0 = Tierra). */
export function cmeAxisVector(analysis: CmeAnalysis | null): Vec3 | null {
  if (!analysis || analysis.latitude === null || analysis.longitude === null) return null;
  return latLonToVector(analysis.latitude, analysis.longitude);
}

/** Distancia en AU comprimida a metros visibles. 0 AU → Sol, 1 AU → Tierra. */
export function compressedAuToMeters(distanceAu: number, visualAuM = VISUAL_AU_M): number {
  return distanceAu * visualAuM;
}

/**
 * Posicion del frente del cono en el mundo Cesium. A t=0 esta en el Sol
 * (`-K * axis`); al recorrer 1 AU llega al origen (Tierra).
 */
export function cmeFrontPosition(
  axis: Vec3,
  elapsedSeconds: number,
  speedKms: number,
  visualAuM = VISUAL_AU_M,
): Vec3 {
  const along = compressedAuToMeters(coneFrontDistanceAu(speedKms, elapsedSeconds), visualAuM);
  return scale(axis, along - visualAuM);
}

/**
 * Anillos del cono viajero en el plano del frente, del borde mas ancho (mas
 * opaco, 0.85) al mas estrecho (0.08), misma rampa que la superficie solar.
 * Sin distancia de frente o sin geometria no dibuja nada.
 */
export function cmeConeRings(
  analysis: CmeAnalysis | null,
  frontDistanceAu: number,
  rings: number,
  segments = 32,
  visualAuM = VISUAL_AU_M,
): ConeRings {
  const axis = cmeAxisVector(analysis);
  const halfAngle = analysis?.half_angle ?? null;
  if (!axis || halfAngle === null || rings <= 0 || frontDistanceAu <= 0) {
    return { rings: [], opacities: [] };
  }
  const halfAngleRad = (halfAngle * Math.PI) / 180;
  const { u, v } = perpendicularBasis(axis);
  const out: Vec3[][] = [];
  for (let i = 0; i < rings; i += 1) {
    const shrink = 1 - (i / rings) * 0.35;
    const along = compressedAuToMeters(frontDistanceAu * shrink, visualAuM);
    const center = scale(axis, along - visualAuM);
    const radius = along * Math.tan(halfAngleRad);
    const points: Vec3[] = [];
    for (let s = 0; s <= segments; s += 1) {
      const theta = (s / segments) * Math.PI * 2;
      points.push(
        add(
          center,
          scale(add(scale(u, Math.cos(theta)), scale(v, Math.sin(theta))), radius),
        ),
      );
    }
    out.push(points);
  }
  return { rings: out, opacities: uncertaintyOpacityRamp(rings) };
}

export interface SpeedBand {
  minKms: number;
  maxKms: number;
}

/**
 * Anillo de impacto: circulo en el plano perpendicular al eje que pasa por la
 * Tierra (origen del mundo Cesium), para marcar la llegada del frente.
 */
export function cmeImpactRing(axis: Vec3, radiusM: number, segments = 48): Vec3[] {
  const { u, v } = perpendicularBasis(axis);
  const points: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    points.push(scale(add(scale(u, Math.cos(theta)), scale(v, Math.sin(theta))), radiusM));
  }
  return points;
}

/** Banda de velocidad del frente con incertidumbre (+-20 a 40 %). */
export function cmeSpeedBand(
  speedKms: number,
  minFraction = 0.6,
  maxFraction = 1.4,
): SpeedBand | null {
  if (speedKms <= 0) return null;
  return { minKms: speedKms * minFraction, maxKms: speedKms * maxFraction };
}

/** Ventana de llegada a 1 AU para la banda de velocidades, en segundos. */
export function cmeArrivalWindow(
  speedKms: number,
  minFraction = 0.6,
  maxFraction = 1.4,
): { minS: number; maxS: number } | null {
  const band = cmeSpeedBand(speedKms, minFraction, maxFraction);
  if (!band) return null;
  return { minS: AU_KM / band.maxKms, maxS: AU_KM / band.minKms };
}

/** El frente de la eyeccion ya cruzo 1 AU (llego a la Tierra) a este tiempo. */
export function isCmeImpacted(analysis: CmeAnalysis | null, elapsedMs: number): boolean {
  if (!analysis?.speed_kms) return false;
  return coneFrontDistanceAu(analysis.speed_kms, elapsedMs / 1000) >= 1;
}

function perpendicularBasis(axis: Vec3): { u: Vec3; v: Vec3 } {
  const ref: Vec3 = Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const u = normalize(cross(ref, axis));
  const v = normalize(cross(axis, u));
  return { u, v };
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