import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SourceStatus, SpaceWeatherPayload } from "../data/types";
import { es } from "../i18n/es";
import type { CmeFeed } from "../lib/status";
import NowStatus from "./NowStatus";

const NOW = new Date("2026-12-01T12:00:00Z");
const up: SourceStatus = { ok: true, fetched_at: "", latest_sample: "2026-12-01T11:50:00Z", error: null };
const down: SourceStatus = { ok: false, fetched_at: "", latest_sample: null, error: "x" };

const payload = (sources = {}) =>
  ({
    latest: { kp: 2 },
    status: { g: 0, s: 0, storm: false, sep: false },
    flare_alert: null,
    sources: { swpc_wind: up, swpc_mag: up, swpc_kp: up, swpc_protons: up, swpc_xray: up, ...sources },
  }) as unknown as SpaceWeatherPayload;

const html = (sw: SpaceWeatherPayload | null, swFailed: boolean, cmeFeed: CmeFeed) =>
  renderToStaticMarkup(createElement(NowStatus, { sw, swFailed, cmes: [], cmeFeed, now: NOW, titleId: "t" }));

describe("NowStatus", () => {
  it("says calm only when every source answered", () => {
    expect(html(payload(), false, "ok")).toContain(es.now_calm);
    expect(html(payload({ swpc_kp: down }), false, "ok")).toContain(es.now_unknown_sub);
    expect(html(payload(), false, "down")).toContain(es.now_unknown_cme_sub);
  });

  it("shows loading while waiting and no data after a failure", () => {
    expect(html(null, false, "ok")).toContain(es.nowLoading);
    expect(html(payload(), false, "loading")).toContain(es.nowLoading);
    const failed = html(null, true, "ok");
    expect(failed).not.toContain(es.nowLoading);
    expect(failed).toContain(es.now_unknown);
  });

  it("tells a missing flare feed apart from no alert", () => {
    expect(html(payload(), false, "ok")).not.toContain(es.alertNoData);
    expect(html(payload({ swpc_xray: down }), false, "ok")).toContain(es.alertNoData);
  });
});
