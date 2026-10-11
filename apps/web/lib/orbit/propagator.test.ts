import { describe, expect, test, vi } from "vitest";

import type { TleSnapshotResponse } from "../api";
import fixtures from "./fixtures.json";
import {
  ClientPropagator,
  SNAPSHOT_MAX_DRIFT_MS,
  buildTleItems,
  decodePositions,
  encodePositions,
  shouldRefetchSnapshot,
  type TleItem,
  type WorkerLike,
} from "./propagator";

function snapshotResponse(items: Array<Partial<TleSnapshotResponse["items"][number]>>): TleSnapshotResponse {
  return {
    count: items.length,
    at: "2022-02-05T12:00:00Z",
    source: "gp_history",
    notes: [],
    items: items.map(
      (item) =>
        ({
          norad_id: 0,
          epoch: "2022-02-05T00:00:00Z",
          line1: null,
          line2: null,
          mean_motion: 15.2,
          eccentricity: 0.0001,
          inclination_deg: 53,
          apogee_alt_km: 550,
          periapsis_alt_km: 530,
          decay_date: null,
          tle_source: "gp_history",
          delta_days_to_epoch: 0.5,
          ...item,
        }) as TleSnapshotResponse["items"][number],
    ),
  };
}

const starlink = fixtures.cases.find((c) => c.name === "starlink_44238")!;
const decayed = fixtures.cases.find((c) => c.name === "decayed_48560")!;

class FakeWorker implements WorkerLike {
  sent: unknown[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;

  postMessage(message: unknown): void {
    this.sent.push(message);
  }

  terminate(): void {
    /* fake */
  }

  receive(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}

describe("buildTleItems", () => {
  test("descarta items sin las dos lineas TLE", () => {
    const response = snapshotResponse([
      { norad_id: 1, line1: "1 ...", line2: "2 ..." },
      { norad_id: 2, line1: "1 ...", line2: null },
      { norad_id: 3, line1: null, line2: "2 ..." },
      { norad_id: 4, line1: "1 ...", line2: "2 ..." },
    ]);
    expect(buildTleItems(response).map((i) => i.norad)).toEqual([1, 4]);
  });

  test("sin items devuelve lista vacia", () => {
    expect(buildTleItems(snapshotResponse([]))).toEqual([]);
  });
});

describe("encodePositions / decodePositions", () => {
  test("roundtrip con la paridad de fixtures", () => {
    const items: TleItem[] = [{ norad: 44238, line1: starlink.line1, line2: starlink.line2 }];
    const sample = starlink.samples[1];
    const buffer = encodePositions(items, sample.at_ms);
    const entries = decodePositions(buffer);
    expect(entries).toHaveLength(1);
    expect(entries[0].norad).toBe(44238);
    expect(entries[0].lat).toBeCloseTo(sample.lat!, 6);
    expect(entries[0].lon).toBeCloseTo(sample.lon!, 6);
    expect(entries[0].altKm).toBeCloseTo(sample.alt_km!, 4);
  });

  test("un TLE que la cadena Python rechaza se omite del buffer", () => {
    const items: TleItem[] = [{ norad: 48560, line1: decayed.line1, line2: decayed.line2 }];
    const failing = decayed.samples.find((s) => !s.ok)!;
    const buffer = encodePositions(items, failing.at_ms);
    expect(decodePositions(buffer)).toEqual([]);
  });
});

describe("shouldRefetchSnapshot", () => {
  const hour = 3_600_000;

  test("en reproduccion con deriva menor al umbral no refresca", () => {
    expect(
      shouldRefetchSnapshot({ nowMs: 1_000_000 + 5 * hour, snapshotAtMs: 1_000_000, playing: true }),
    ).toBe(false);
  });

  test("en reproduccion con deriva >= al umbral refresca", () => {
    expect(
      shouldRefetchSnapshot({
        nowMs: 1_000_000 + SNAPSHOT_MAX_DRIFT_MS,
        snapshotAtMs: 1_000_000,
        playing: true,
      }),
    ).toBe(true);
  });

  test("fuera de reproduccion (evento asentado) siempre refresca", () => {
    expect(
      shouldRefetchSnapshot({ nowMs: 1_000_000, snapshotAtMs: 1_000_000, playing: false }),
    ).toBe(true);
  });
});

describe("ClientPropagator", () => {
  function makeProps() {
    const worker = new FakeWorker();
    const onPositions = vi.fn();
    let nowMs = 10_000;
    const propagator = new ClientPropagator({
      createWorker: () => worker,
      onPositions,
      intervalMs: 30,
      now: () => nowMs,
    });
    return { worker, onPositions, propagator, now: () => nowMs, advance: (d: number) => (nowMs += d) };
  }

  test("setTles envia los items al worker", () => {
    const { worker, propagator } = makeProps();
    const items: TleItem[] = [{ norad: 1, line1: "1 ...", line2: "2 ..." }];
    propagator.setTles(items);
    expect(worker.sent[0]).toEqual({ type: "tles", items });
  });

  test("tick: un unico run en vuelo y callback con posiciones decodificadas", () => {
    const { worker, onPositions, propagator, advance } = makeProps();
    propagator.setTles([{ norad: 1, line1: "1 ...", line2: "2 ..." }]);

    propagator.tick(1_234_000);
    expect(worker.sent.filter((m) => (m as { type: string }).type === "run")).toHaveLength(1);

    propagator.tick(1_234_000);
    expect(worker.sent.filter((m) => (m as { type: string }).type === "run")).toHaveLength(1);

    worker.receive({ type: "positions", buffer: new ArrayBuffer(0) });
    expect(onPositions).toHaveBeenCalledWith([]);

    advance(30);
    propagator.tick(1_235_000);
    expect(worker.sent.filter((m) => (m as { type: string }).type === "run")).toHaveLength(2);
  });

  test("tick respeta el intervalo aunque no haya mensaje en vuelo", () => {
    const { worker, propagator, advance } = makeProps();
    propagator.setTles([{ norad: 1, line1: "1 ...", line2: "2 ..." }]);
    propagator.tick(1);
    worker.receive({ type: "positions", buffer: new ArrayBuffer(0) });
    propagator.tick(2);
    expect(worker.sent.filter((m) => (m as { type: string }).type === "run")).toHaveLength(1);
    advance(30);
    propagator.tick(3);
    expect(worker.sent.filter((m) => (m as { type: string }).type === "run")).toHaveLength(2);
  });

  test("tick sin tles seteado no hace nada", () => {
    const { worker, propagator } = makeProps();
    propagator.tick(1);
    expect(worker.sent).toEqual([]);
  });

  test("dispose termina el worker y descarta respuestas", () => {
    const { worker, onPositions, propagator } = makeProps();
    propagator.setTles([{ norad: 1, line1: "1 ...", line2: "2 ..." }]);
    propagator.tick(1);
    propagator.dispose();
    worker.receive({ type: "positions", buffer: new ArrayBuffer(0) });
    expect(onPositions).not.toHaveBeenCalled();
  });
});
