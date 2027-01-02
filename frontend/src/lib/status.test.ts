import { describe, expect, it } from "vitest";
import type { CmeEvent, SourceStatus, SpaceWeatherPayload } from "../data/types";
import { nowStatus } from "./status";

const NOW = new Date("2026-12-01T12:00:00Z");
const src = (latest: string | null, ok = true): SourceStatus => ({ ok, fetched_at: "", latest_sample: latest, error: null });
const fresh = src("2026-12-01T11:50:00Z");

const sw = (g: number, s: number, kp = fresh, protons = fresh) =>
  ({
    series: { wind: [], kp: [], protons10: [] },
    latest: {},
    status: { g, s, storm: g >= 1, sep: s >= 1 },
    generated_at: "",
    sources: { swpc_wind: fresh, swpc_mag: fresh, swpc_kp: kp, swpc_protons: protons },
  }) as unknown as SpaceWeatherPayload;

const cme = (p: Partial<CmeEvent>): CmeEvent => ({ id: "x", start: "2026-11-20T00:00:00Z", speed: 500, earth_directed: false, earth_arrival: null, ...p });

describe("nowStatus", () => {
  it("is calm with fresh quiet data and no incoming CME", () => {
    expect(nowStatus(sw(0, 0), [], NOW, "ok")).toMatchObject({ kind: "calm", orbit: "low", electronics: "low", next: null });
  });

  it("reports an incoming CME with the earliest future arrival", () => {
    const cmes = [
      cme({ id: "late", earth_directed: true, earth_arrival: "2026-12-03T12:00:00Z" }),
      cme({ id: "soon", earth_directed: true, earth_arrival: "2026-12-02T06:00:00Z" }),
      cme({ id: "past", earth_directed: true, earth_arrival: "2026-11-30T00:00:00Z" }),
    ];
    const s = nowStatus(sw(0, 0), cmes, NOW, "ok");
    expect(s.kind).toBe("incoming");
    expect(s.next?.id).toBe("soon");
  });

  it("puts an ongoing geomagnetic storm first and maps G to orbit risk", () => {
    const cmes = [cme({ earth_directed: true, earth_arrival: "2026-12-02T06:00:00Z" })];
    expect(nowStatus(sw(2, 0), cmes, NOW, "ok")).toMatchObject({ kind: "storm", g: 2, orbit: "medium" });
    expect(nowStatus(sw(4, 0), [], NOW, "ok").orbit).toBe("high");
  });

  it("reports a radiation storm and raises electronics risk", () => {
    expect(nowStatus(sw(0, 3), [], NOW, "ok")).toMatchObject({ kind: "radiation", s: 3, electronics: "high" });
  });

  it("raises electronics risk from a CME in the last 24 h, not from older ones", () => {
    const recent = cme({ start: "2026-12-01T02:00:00Z", sep_risk: { level: "high", p: 0.4, model: "m" } });
    const old = cme({ start: "2026-11-29T02:00:00Z", sep_risk: { level: "high", p: 0.4, model: "m" } });
    expect(nowStatus(sw(0, 0), [recent], NOW, "ok").electronics).toBe("high");
    expect(nowStatus(sw(0, 0), [old], NOW, "ok").electronics).toBe("low");
  });

  it("does not claim calm when the sources are stale or missing", () => {
    const stale = src("2026-11-30T00:00:00Z");
    expect(nowStatus(sw(0, 0, stale, stale), [], NOW, "ok")).toMatchObject({ kind: "unknown", g: null, orbit: null, electronics: null });
    expect(nowStatus(null, [], NOW, "ok").kind).toBe("unknown");
  });

  it("does not claim calm when a single source is missing", () => {
    const down = src(null, false);
    expect(nowStatus(sw(0, 0, down, fresh), [], NOW, "ok")).toMatchObject({ kind: "unknown", g: null, s: 0 });
    expect(nowStatus(sw(0, 0, fresh, down), [], NOW, "ok")).toMatchObject({ kind: "unknown", g: 0, s: null });
    expect(nowStatus(sw(0, 0), [], NOW, "down").kind).toBe("unknown");
    expect(nowStatus(sw(0, 0), [], NOW, "loading").kind).toBe("unknown");
  });

  it("still reports what the working sources measure", () => {
    const down = src(null, false);
    expect(nowStatus(sw(2, 0, fresh, down), [], NOW, "down").kind).toBe("storm");
    expect(nowStatus(sw(0, 2, down, fresh), [], NOW, "down").kind).toBe("radiation");
  });
});
