import {
  CallbackProperty,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  DistanceDisplayCondition,
  type Entity,
  PolygonHierarchy,
  type Viewer,
} from "cesium";
import { DIPOLE } from "../lib/exposure";

export const MAG_NORTH = DIPOLE;
export const MAG_SOUTH = { lat: -80.8, lon: 107.2 };
const HEIGHT_M = 110_000;
const SEGMENTS = 96;
const DEG = Math.PI / 180;

export function ovalColatitudes(kp: number): { inner: number; outer: number } {
  const k = Math.min(Math.max(kp, 0), 9);
  const outer = 23 + 2 * k;
  return { inner: outer - (6 + 0.5 * k), outer };
}

export function ringPoints(pole: { lat: number; lon: number }, colat: number, n = SEGMENTS): { lat: number; lon: number }[] {
  const lat1 = pole.lat * DEG;
  const lon1 = pole.lon * DEG;
  const d = colat * DEG;
  const out = [];
  for (let i = 0; i < n; i++) {
    const az = (2 * Math.PI * i) / n;
    const lat = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(az));
    const lon = lon1 + Math.atan2(Math.sin(az) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat));
    out.push({ lat: lat / DEG, lon: ((((lon / DEG + 180) % 360) + 360) % 360) - 180 });
  }
  return out;
}

export function auroraAlpha(kp: number): number {
  return Math.min(0.05 + 0.035 * Math.min(Math.max(kp, 0), 9), 0.36);
}

const toCartesian = (pts: { lat: number; lon: number }[]) =>
  pts.map((p) => Cartesian3.fromDegrees(p.lon, p.lat, HEIGHT_M));

export class AuroraLayer {
  private readonly viewer: Viewer;
  private readonly entities: Entity[] = [];
  private kp: number | null = null;
  private visible = true;
  private readonly still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  setKp(kp: number | null): void {
    if (kp === this.kp) return;
    this.kp = kp;
    this.rebuild();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    for (const e of this.entities) e.show = v && this.kp !== null;
  }

  private rebuild(): void {
    this.clear();
    if (this.kp === null) return;
    const { inner, outer } = ovalColatitudes(this.kp);
    const base = auroraAlpha(this.kp);
    const t0 = performance.now();
    for (const [pole, phase] of [[MAG_NORTH, 0], [MAG_SOUTH, 1.7]] as const) {
      const color = new CallbackProperty(() => {
        const s = this.still ? 1 : 0.75 + 0.25 * Math.sin((performance.now() - t0) / 1400 + phase);
        return Color.fromCssColorString("#4ade80").withAlpha(base * s);
      }, false);
      this.entities.push(
        this.viewer.entities.add({
          show: this.visible,
          polygon: {
            hierarchy: new PolygonHierarchy(toCartesian(ringPoints(pole, outer)), [new PolygonHierarchy(toCartesian(ringPoints(pole, inner)))]),
            height: HEIGHT_M,
            distanceDisplayCondition: new DistanceDisplayCondition(2.5e6, Number.POSITIVE_INFINITY),
            material: new ColorMaterialProperty(color),
          },
        }),
      );
    }
  }

  private clear(): void {
    for (const e of this.entities) this.viewer.entities.remove(e);
    this.entities.length = 0;
  }

  destroy(): void {
    this.clear();
  }
}
