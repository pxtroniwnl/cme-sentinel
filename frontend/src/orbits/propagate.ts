import { eciToEcf, gstime, json2satrec, propagate } from "satellite.js";
import type { OMMJsonObject, SatRec } from "satellite.js";
import type { CatalogObject } from "../data/types";

export function buildSatrecs(objs: { omm: CatalogObject["omm"] }[]): (SatRec | null)[] {
  return objs.map((o) => {
    try {
      const rec = json2satrec(o.omm as unknown as OMMJsonObject);
      return rec.error ? null : rec;
    } catch {
      return null;
    }
  });
}

export function positionsEcf(satrecs: (SatRec | null)[], date: Date, out: Float64Array): number {
  const gmst = gstime(date);
  let failed = 0;
  satrecs.forEach((rec, i) => {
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
