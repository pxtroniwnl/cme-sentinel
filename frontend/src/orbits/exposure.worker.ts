import type { CatalogObject } from "../data/types";
import { exposureProfile } from "../lib/exposure";
import { STEPS, STEP_MIN } from "../lib/fleetRisk";
import { buildSatrecs } from "./propagate";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ omms: CatalogObject["omm"][]; t: number }>) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
};

ctx.onmessage = (e) => {
  const entries = buildSatrecs(e.data.omms.map((omm) => ({ omm })));
  const buf = new Float32Array(entries.length * STEPS).fill(NaN);
  entries.forEach((entry, i) => {
    if (entry.rec) buf.set(exposureProfile(entry, e.data.t, (STEPS * STEP_MIN) / 60, STEP_MIN), i * STEPS);
  });
  ctx.postMessage(buf, [buf.buffer]);
};
