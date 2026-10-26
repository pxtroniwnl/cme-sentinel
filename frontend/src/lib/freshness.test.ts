import { describe, expect, it } from "vitest";
import type { SourceStatus } from "../data/types";
import { STALE_MINUTES, formatSample, freshness, scaleView } from "./freshness";

const now = new Date("2026-10-26T12:00:00Z");
const src = (latest_sample: string | null, ok = true): SourceStatus => ({
  ok,
  fetched_at: "2026-10-26T12:00:00Z",
  latest_sample,
  error: null,
});

describe("freshness", () => {
  it("live si la muestra es reciente", () => {
    expect(freshness(src("2026-10-26T11:50:00Z"), 45, now)).toBe("live");
  });
  it("stale si supera el máximo", () => {
    expect(freshness(src("2026-10-26T11:10:00Z"), 45, now)).toBe("stale");
  });
  it("missing si ok es false o no hay muestra", () => {
    expect(freshness(src("2026-10-26T11:50:00Z", false), 45, now)).toBe("missing");
    expect(freshness(src(null), 45, now)).toBe("missing");
  });
  it("sin Z se interpreta como UTC", () => {
    expect(freshness(src("2026-10-26T11:50:00"), 45, now)).toBe("live");
    expect(freshness(src("2026-10-26T11:10:00"), 45, now)).toBe("stale");
  });
  it("umbrales", () => {
    expect(STALE_MINUTES).toEqual({ swpc_wind: 45, swpc_mag: 45, swpc_protons: 45, swpc_kp: 360, celestrak: 2880 });
  });
});

describe("scaleView", () => {
  it("oculta si falta, marca viejo si es stale", () => {
    expect(scaleView(3, "missing")).toEqual({ level: null, stale: false });
    expect(scaleView(3, "stale")).toEqual({ level: 3, stale: true });
    expect(scaleView(0, "live")).toEqual({ level: 0, stale: false });
  });
});

describe("formatSample", () => {
  it("solo hora si es reciente, con fecha si pasa de 24 h", () => {
    expect(formatSample("2026-10-26T11:50:00Z", now)).toBe("11:50 UTC");
    expect(formatSample("2026-10-25T11:50:00Z", now, "es")).toBe("25 oct 11:50 UTC");
    expect(formatSample("2026-10-25T11:50:00Z", now, "en")).toBe("Oct 25 11:50 UTC");
  });
});
