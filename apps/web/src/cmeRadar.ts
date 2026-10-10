import type { CmeAnalysis } from "./api";
import { angularSeparationDeg, isEarthDirected, latLonToVector } from "./geometry";

/**
 * Mini-radar de direccion Sol Tierra para el selector de CMEs.
 *
 * El frame es el heliocentrico de DONKI: `latLonToVector(0, 0)` da `+x`, o sea
 * el subpunto terrestre. Por eso el centro del radar ES la Tierra y la marca
 * se ubica a la separacion angular que ya usa `isEarthDirected`: si el radar y
 * el badge dijeran cosas distintas seria el mismo bug contado dos veces.
 *
 * Proyeccion ortografica sobre el plano (y, z), perpendicular al eje Sol
 * Tierra. La distancia al centro es `sin(separacion)`, asi que un cono a
 * Tierra queda pegado al centro y uno a la cara lejana cae en el limbo.
 *
 * Los puntos de la cara LEjana (separacion mayor a 90 grados) no tienen una
 * posicion honesta en esa proyeccion: comparten (y, z) con un punto cercano.
 * Por eso se dibujan sobre el limbo, con trazo hueco, en vez de inventar una
 * coordenada que sugeriria una cercania que no existe.
 */

const VIEW = 40;
const CENTER = VIEW / 2;
const LIMB_RADIUS = 16;
const EARTH_RADIUS = 3.2;

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function num(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "0";
}

export interface RadarPlacement {
  /** Centro de la marca en coordenadas del viewBox. */
  x: number;
  y: number;
  /** Radio del cono proyectado alrededor de la marca. */
  coneRadius: number;
  /** El punto cae en la cara oculta del Sol. */
  farSide: boolean;
  /** Separacion angular al subpunto terrestre. */
  separationDeg: number;
  /** Mismo criterio que usa el badge: la geometria manda, no el dibujo. */
  earthDirected: boolean;
  /** Sin lat/lon usable: no hay nada que ubicar. */
  unknown: boolean;
}

export function radarPlacement(analysis: CmeAnalysis | null): RadarPlacement {
  const lat = analysis?.latitude ?? null;
  const lon = analysis?.longitude ?? null;
  const halfAngle = analysis?.half_angle ?? null;

  if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      x: CENTER,
      y: CENTER,
      coneRadius: 0,
      farSide: false,
      separationDeg: Number.NaN,
      earthDirected: false,
      unknown: true,
    };
  }

  const axis = latLonToVector(lat, lon);
  const separationDeg = angularSeparationDeg(axis, { x: 1, y: 0, z: 0 });
  const farSide = axis.x < 0;
  const earthDirected = isEarthDirected(analysis);

  // Proyeccion ortografica: el componente sobre el eje Sol Tierra se pierde.
  const radial = Math.hypot(axis.y, axis.z);
  const clamped = farSide ? 1 : radial;

  // `sin(separacion)` es la distancia angular real; `atan2` reparte el azimut.
  const azimuth = Math.atan2(axis.z, axis.y);
  const x = CENTER + Math.cos(azimuth) * clamped * LIMB_RADIUS;
  // El eje z del frame apunta al polo norte solar: en pantalla va hacia arriba.
  const y = CENTER - Math.sin(azimuth) * clamped * LIMB_RADIUS;

  const halfRad = halfAngle === null ? 0 : (halfAngle * Math.PI) / 180;
  const coneRadius = Math.min(LIMB_RADIUS, Math.sin(Math.min(Math.PI / 2, halfRad)) * LIMB_RADIUS);

  return { x, y, coneRadius, farSide, separationDeg, earthDirected, unknown: false };
}

/** SVG del radar. String pura: el contenedor lo inyecta por `innerHTML`. */
export function renderDirectionRadar(analysis: CmeAnalysis | null): string {
  const at = radarPlacement(analysis);

  if (at.unknown) {
    return `<svg class="radar" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="Direccion desconocida: la CME no trae latitud ni longitud">
      <circle cx="${CENTER}" cy="${CENTER}" r="${LIMB_RADIUS}" fill="none" stroke="var(--cme-border-strong)" stroke-width="1" />
      <circle cx="${CENTER}" cy="${CENTER}" r="${EARTH_RADIUS}" fill="var(--cme-text-faint)" opacity="0.5" />
      <text x="${CENTER}" y="${num(CENTER + 0.6)}" text-anchor="middle" font-size="5" fill="var(--cme-text-faint)">?</text>
    </svg>`;
  }

  const sep = Number.isFinite(at.separationDeg) ? `${Math.round(at.separationDeg)} grados` : "?";
  const label = at.earthDirected
    ? `Cono a Tierra: ${sep} de separacion`
    : `Cono fuera de Tierra: ${sep} de separacion`;

  const limb = `<circle cx="${CENTER}" cy="${CENTER}" r="${LIMB_RADIUS}" fill="none" stroke="var(--cme-border)" stroke-width="1" />`;

  // Meridianos de referencia: el horizontal y el vertical son los ejes del frame.
  const grid = [0, Math.PI / 2].map((angle) => {
    const dx = Math.cos(angle) * LIMB_RADIUS;
    const dy = Math.sin(angle) * LIMB_RADIUS;
    return `<line x1="${num(CENTER - dx)}" y1="${num(CENTER - dy)}" x2="${num(CENTER + dx)}" y2="${num(CENTER + dy)}" stroke="var(--cme-border)" stroke-width="0.5" />`;
  }).join("");

  const earth = `<circle cx="${CENTER}" cy="${CENTER}" r="${EARTH_RADIUS}" fill="var(--cme-text-muted)" />`;

  const tone = at.earthDirected ? "var(--cme-accent)" : "var(--cme-text-faint)";
  const cone = `<circle cx="${num(at.x)}" cy="${num(at.y)}" r="${num(at.coneRadius)}" fill="${tone}" opacity="0.18" stroke="${tone}" stroke-width="0.8" />`;
  const mark = at.farSide
    ? `<circle cx="${num(at.x)}" cy="${num(at.y)}" r="2" fill="none" stroke="${tone}" stroke-width="1" stroke-dasharray="1.5 1.5" />`
    : `<circle cx="${num(at.x)}" cy="${num(at.y)}" r="2" fill="${tone}" />`;

  // Halo cuando el cono cubre la Tierra: la misma regla del badge.
  const hit = at.earthDirected
    ? `<circle cx="${CENTER}" cy="${CENTER}" r="${num(EARTH_RADIUS + 1.4)}" fill="none" stroke="var(--cme-accent)" stroke-width="1" />`
    : "";

  return `<svg class="radar" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="${esc(label)}">
    ${limb}${grid}${earth}${cone}${mark}${hit}
  </svg>`;
}
