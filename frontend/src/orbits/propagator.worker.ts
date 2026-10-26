import type { CatalogObject } from "../data/types";
import { buildSatrecs, positionsEcf } from "./propagate";
import type { SatRec } from "satellite.js";

type In =
  | { type: "init"; omms: CatalogObject["omm"][] }
  | { type: "tick"; t: number }
  | { type: "recycle"; buf: Float64Array };

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<In>) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
};

let satrecs: (SatRec | null)[] = [];
let spare: Float64Array | null = null;

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    satrecs = buildSatrecs(m.omms.map((omm) => ({ omm })));
    spare = null;
    ctx.postMessage({ type: "ready", failed: satrecs.filter((s) => !s).length });
  } else if (m.type === "recycle") {
    spare = m.buf;
  } else {
    const buf = spare && spare.length === satrecs.length * 3 ? spare : new Float64Array(satrecs.length * 3);
    spare = null;
    positionsEcf(satrecs, new Date(m.t), buf);
    ctx.postMessage({ type: "positions", t: m.t, buf }, [buf.buffer]);
  }
};
