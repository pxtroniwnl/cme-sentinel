import type { CatalogObject, CmeEvent, Storm } from "../data/types";
import { lOpen, satelliteRisk } from "./exposure";
import type { Level } from "./status";

export const STEPS = 144;
export const STEP_MIN = 10;
export const TOP_PER_ZONE = 20;

export type Zone = "geo" | "high" | "leoPolar" | "leoShielded";
export const ZONES: Zone[] = ["geo", "high", "leoPolar", "leoShielded"];
export const ZONE_COLORS: Record<Zone, string> = {
  geo: "#ffc857",
  high: "#b28cff",
  leoPolar: "#ff8a3d",
  leoShielded: "#8a8f98",
};

export interface Highlight {
  mask: Uint8Array;
  colors: (string | null)[];
}

export function zoneHighlight(n: number, rows: SatRisk[], only: Zone | null): Highlight {
  const mask = new Uint8Array(n);
  const colors: (string | null)[] = new Array(n).fill(null);
  for (const r of rows) {
    if (only && r.zone !== only) continue;
    mask[r.idx] = 1;
    colors[r.idx] = ZONE_COLORS[r.zone];
  }
  return { mask, colors };
}

export interface SatRisk {
  idx: number;
  fraction: number;
  level: Level;
  zone: Zone;
}

export function stormKp(cme: CmeEvent, storms: Storm[]): number | null {
  let kp: number | null = null;
  for (const s of storms) {
    if (s.linked.includes(cme.id) && s.kp_max != null) kp = Math.max(kp ?? 0, s.kp_max);
  }
  return kp;
}

export function zoneOf(regime: CatalogObject["regime"], fraction: number): Zone {
  if (regime === "GEO") return "geo";
  if (regime === "MEO" || regime === "HEO") return "high";
  return fraction >= 0.1 ? "leoPolar" : "leoShielded";
}

const launchYear = (cospar: string) => {
  const y = parseInt(cospar.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
};

export function fleetRisk(objs: CatalogObject[], profiles: Float32Array, cme: CmeEvent, kp: number | null): SatRisk[] {
  const level = cme.sep_risk?.level ?? null;
  if (!level) return [];
  const open = lOpen(kp);
  const year = new Date(cme.start).getUTCFullYear();
  const out: SatRisk[] = [];
  objs.forEach((o, idx) => {
    const ly = launchYear(o.cospar);
    if (ly !== null && ly > year) return;
    let valid = 0;
    let inside = 0;
    for (let k = idx * STEPS; k < (idx + 1) * STEPS; k++) {
      const l = profiles[k];
      if (Number.isNaN(l)) continue;
      valid++;
      if (l >= open) inside++;
    }
    if (!valid) return;
    const fraction = inside / valid;
    out.push({ idx, fraction, level: satelliteRisk(level, fraction)!, zone: zoneOf(o.regime, fraction) });
  });
  return out.sort((a, b) => b.fraction - a.fraction);
}
