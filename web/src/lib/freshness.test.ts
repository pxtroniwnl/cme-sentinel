import { describe, expect, it } from "vitest";
import type { SourceStatus } from "../data/types";
import { STALE_MINUTES, freshness } from "./freshness";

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
