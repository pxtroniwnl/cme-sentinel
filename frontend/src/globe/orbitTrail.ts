import {
  CallbackProperty,
  Cartesian3,
  Color,
  type Entity,
  JulianDate,
  PolylineGlowMaterialProperty,
  type Viewer,
} from "cesium";
import type { CatalogObject } from "../data/types";
import { buildSatrecs, positionsEcf, type SatEntry } from "../orbits/propagate";
import { REGIME_COLORS } from "./regimes";

const SAMPLES = 240;
const DRAW_MS = 1400;

export function orbitSamples(entry: SatEntry, startMs: number, periodMin: number, n = SAMPLES): Float64Array {
  const out = new Float64Array(n * 3);
  const step = (periodMin * 60000) / (n - 1);
  for (let i = 0; i < n; i++) positionsEcf([entry], new Date(startMs + i * step), out.subarray(i * 3, i * 3 + 3));
  return out;
}

export class OrbitTrail {
  private readonly viewer: Viewer;
  private entity: Entity | null = null;
  private readonly still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  set(obj: CatalogObject | null): void {
    this.clear();
    if (!obj) return;
    const entry = buildSatrecs([obj])[0];
    if (!entry.rec || !(obj.omm.MEAN_MOTION > 0)) return;
    const periodMin = 1440 / obj.omm.MEAN_MOTION;
    let start = 0;
    let points: Cartesian3[] = [];
    const refresh = (ms: number) => {
      start = ms - (periodMin * 60000) / 2;
      const buf = orbitSamples(entry, start, periodMin);
      points = [];
      for (let i = 0; i < buf.length; i += 3) {
        if (!Number.isNaN(buf[i])) points.push(new Cartesian3(buf[i], buf[i + 1], buf[i + 2]));
      }
    };
    const born = performance.now();
    const positions = new CallbackProperty((time) => {
      const ms = JulianDate.toDate(time ?? this.viewer.clock.currentTime).getTime();
      if (!points.length || Math.abs(ms - (start + (periodMin * 60000) / 2)) > (periodMin * 60000) / 4) refresh(ms);
      const k = this.still ? 1 : Math.min(1, (performance.now() - born) / DRAW_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      return points.slice(0, Math.max(2, Math.round(points.length * eased)));
    }, false);
    this.entity = this.viewer.entities.add({
      polyline: {
        positions,
        width: 3,
        material: new PolylineGlowMaterialProperty({
          color: Color.fromCssColorString(REGIME_COLORS[obj.regime] ?? REGIME_COLORS.UNKNOWN).withAlpha(0.85),
          glowPower: 0.18,
          taperPower: 0.9,
        }),
      },
    });
  }

  private clear(): void {
    if (this.entity) this.viewer.entities.remove(this.entity);
    this.entity = null;
  }

  destroy(): void {
    this.clear();
  }
}
