import type { TleSnapshotResponse } from "../api";
import { propagateTle } from "./propagate";

export interface TleItem {
  norad: number;
  line1: string;
  line2: string;
}

export interface PositionEntry {
  norad: number;
  lat: number;
  lon: number;
  altKm: number;
}

export type MainToWorker = { type: "tles"; items: TleItem[] } | { type: "run"; atMs: number };
export type WorkerToMain = { type: "positions"; buffer: ArrayBuffer };

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

export const SNAPSHOT_MAX_DRIFT_MS = 12 * 3_600_000;

export function buildTleItems(response: TleSnapshotResponse): TleItem[] {
  const items: TleItem[] = [];
  for (const item of response.items) {
    if (item.line1 && item.line2) {
      items.push({ norad: item.norad_id, line1: item.line1, line2: item.line2 });
    }
  }
  return items;
}

export function encodePositions(items: TleItem[], atMs: number): ArrayBuffer {
  const values = new Float64Array(items.length * 4);
  let count = 0;
  for (const item of items) {
    const point = propagateTle(item.line1, item.line2, atMs);
    if (!point) continue;
    const base = count * 4;
    values[base] = item.norad;
    values[base + 1] = point.lat;
    values[base + 2] = point.lon;
    values[base + 3] = point.altKm;
    count += 1;
  }
  return values.slice(0, count * 4).buffer;
}

export function decodePositions(buffer: ArrayBuffer): PositionEntry[] {
  const values = new Float64Array(buffer);
  const entries: PositionEntry[] = [];
  for (let i = 0; i + 3 < values.length; i += 4) {
    entries.push({
      norad: values[i],
      lat: values[i + 1],
      lon: values[i + 2],
      altKm: values[i + 3],
    });
  }
  return entries;
}

/**
 * El snapshot vigente sirve hasta que el reloj de la simulacion se aleja
 * demasiado de su instante (cambia el TLE mas cercano y el filtro por anio).
 * Detenido, cada evento (arrastre, pausa, recarga) ya es un instante nuevo.
 */
export function shouldRefetchSnapshot(args: {
  nowMs: number;
  snapshotAtMs: number;
  playing: boolean;
}): boolean {
  if (!args.playing) return true;
  if (!Number.isFinite(args.snapshotAtMs)) return true;
  return args.nowMs - args.snapshotAtMs >= SNAPSHOT_MAX_DRIFT_MS;
}

function defaultCreateWorker(): WorkerLike {
  return new Worker(new URL("./propagate.worker.ts", import.meta.url), { type: "module" });
}

export interface PropagatorOptions {
  createWorker?: () => WorkerLike;
  onPositions: (entries: PositionEntry[]) => void;
  intervalMs?: number;
  now?: () => number;
}

export class ClientPropagator {
  private readonly createWorker: () => WorkerLike;
  private readonly onPositions: (entries: PositionEntry[]) => void;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private worker: WorkerLike | null = null;
  private items: TleItem[] = [];
  private inFlight = false;
  private disposed = false;
  private lastRun = -Infinity;

  constructor(options: PropagatorOptions) {
    this.createWorker = options.createWorker ?? defaultCreateWorker;
    this.onPositions = options.onPositions;
    this.intervalMs = options.intervalMs ?? 33;
    this.now = options.now ?? Date.now;
  }

  setTles(items: TleItem[]): void {
    this.items = items;
    if (this.disposed) return;
    this.ensureWorker().postMessage({ type: "tles", items } satisfies MainToWorker);
  }

  tick(atMs: number): void {
    if (this.disposed || this.items.length === 0) return;
    if (this.inFlight) return;
    const now = this.now();
    if (now - this.lastRun < this.intervalMs) return;
    this.lastRun = now;
    this.inFlight = true;
    this.ensureWorker().postMessage({ type: "run", atMs } satisfies MainToWorker);
  }

  dispose(): void {
    this.disposed = true;
    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): WorkerLike {
    if (!this.worker) {
      const worker = this.createWorker();
      worker.onmessage = (event) => {
        const data = event.data as WorkerToMain;
        if (this.disposed || data?.type !== "positions") return;
        this.inFlight = false;
        this.onPositions(decodePositions(data.buffer));
      };
      this.worker = worker;
    }
    return this.worker;
  }
}
