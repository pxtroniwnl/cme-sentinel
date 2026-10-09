export const EARTH_RADIUS_M = 6_371_000;
/** WGS-72, el mismo valor que usa Cesium por defecto. */
export const EARTH_MU = 3.986004418e14;

const DEG = Math.PI / 180;

export interface OrbitSpec {
  altitudeM: number;
  inclinationDeg: number;
  raanDeg: number;
  phase0Deg: number;
}

export interface EciPosition {
  x: number;
  y: number;
  z: number;
}

export function meanMotionRadPerSec(altitudeM: number): number {
  return Math.sqrt(EARTH_MU / Math.pow(EARTH_RADIUS_M + altitudeM, 3));
}

export function orbitalPeriodSeconds(altitudeM: number): number {
  return (2 * Math.PI) / meanMotionRadPerSec(altitudeM);
}

/**
 * Orbita circular sintetica en ECI. `u` es el argumento de latitud; despues se
 * rota por inclinacion y RAAN. Sin Cesium: este modulo se testea sin contexto
 * WebGL. La conversion a tierra-fija (rotacion por GMST) la hace `scene.ts`.
 */
export function eciPositionAt(spec: OrbitSpec, tSeconds: number): EciPosition {
  const radius = EARTH_RADIUS_M + spec.altitudeM;
  const u = spec.phase0Deg * DEG + meanMotionRadPerSec(spec.altitudeM) * tSeconds;
  const i = spec.inclinationDeg * DEG;
  const raan = spec.raanDeg * DEG;

  const xOrbital = radius * Math.cos(u);
  const yOrbital = radius * Math.sin(u);

  return {
    x: xOrbital * Math.cos(raan) - yOrbital * Math.cos(i) * Math.sin(raan),
    y: xOrbital * Math.sin(raan) + yOrbital * Math.cos(i) * Math.cos(raan),
    z: yOrbital * Math.sin(i),
  };
}

/** Seis órbitas distintas para que la escena no se vea repetitiva. */
export const LANDING_ORBITS: readonly OrbitSpec[] = [
  { altitudeM: 550_000, inclinationDeg: 53, raanDeg: 0, phase0Deg: 0 },
  { altitudeM: 550_000, inclinationDeg: 53, raanDeg: 47, phase0Deg: 72 },
  { altitudeM: 550_000, inclinationDeg: 53, raanDeg: 118, phase0Deg: 155 },
  { altitudeM: 550_000, inclinationDeg: 97.6, raanDeg: 200, phase0Deg: 230 },
  { altitudeM: 550_000, inclinationDeg: 82, raanDeg: 285, phase0Deg: 310 },
  { altitudeM: 550_000, inclinationDeg: 65, raanDeg: 330, phase0Deg: 25 },
];