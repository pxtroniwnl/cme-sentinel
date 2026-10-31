import { eciToEcf, gstime, json2satrec, propagate } from "satellite.js";
import type { OMMJsonObject, SatRec } from "satellite.js";
import type { CatalogObject } from "../data/types";

export interface SatInput {
  omm: CatalogObject["omm"];
  launch_year?: number | null;
}

export interface SatEntry {
  rec: SatRec | null;
  launchYear: number | null;
}

export function buildSatrecs(objs: SatInput[]): SatEntry[] {
  return objs.map((o) => {
    let launchYear = o.launch_year ?? null;
    if (launchYear == null && typeof o.omm?.OBJECT_ID === "string") {
      const y = parseInt(o.omm.OBJECT_ID.slice(0, 4), 10);
      if (Number.isFinite(y) && y >= 1950 && y <= 2100) launchYear = y;
    }
    try {
      const rec = json2satrec(o.omm as unknown as OMMJsonObject);
      return { rec: rec.error ? null : rec, launchYear };
    } catch {
      return { rec: null, launchYear };
    }
  });
}

export function positionsEcf(satrecs: SatEntry[], date: Date, out: Float64Array): number {
  const gmst = gstime(date);
  const year = date.getUTCFullYear();
  let failed = 0;
  satrecs.forEach((entry, i) => {
    if (entry.launchYear !== null && year < entry.launchYear) {
      out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = NaN;
      failed++;
      return;
    }
    const rec = entry.rec;
    let p = null;
    if (rec) {
      try {
        p = propagate(rec, date);
      } catch {
        p = null;
      }
    }
    if (!p || rec!.error) {
      out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = NaN;
      failed++;
      return;
    }
    const e = eciToEcf(p.position, gmst);
    out[i * 3] = e.x * 1000;
    out[i * 3 + 1] = e.y * 1000;
    out[i * 3 + 2] = e.z * 1000;
  });
  return failed;
}

export function stateEcf(entry: SatEntry, date: Date, dtMs = 1000): { position: number[]; velocity: number[] } | null {
  const out = new Float64Array(6);
  positionsEcf([entry], date, out.subarray(0, 3));
  positionsEcf([entry], new Date(date.getTime() + dtMs), out.subarray(3, 6));
  if (out.some(Number.isNaN)) return null;
  const position = [out[0], out[1], out[2]];
  const velocity = [0, 1, 2].map((k) => ((out[3 + k] - out[k]) * 1000) / dtMs);
  return { position, velocity };
}
