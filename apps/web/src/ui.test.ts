import { describe, expect, it } from "vitest";

import { RISK_COLORS, RISK_EXPLANATIONS, RISK_LABELS, describeDataQuality, riskClass } from "./risk";
import { renderCmeList } from "./panels";
import { renderRiskPanel } from "./panels";
import { cmeArrivalWindow } from "./geometry";
import type { CmeAnalysis, CmeEvent, RiskResponse } from "./api";
import {
  atEnd,
  clampTime,
  formatUtc,
  fromIsoInput,
  progressFraction,
  tick,
  toIsoInput,
} from "./timeMachine";

describe("risk metadata", () => {
  it("labels and colors every level", () => {
    for (const level of [0, 1, 2, 3] as const) {
      expect(RISK_LABELS[level]).toBeTruthy();
      expect(RISK_COLORS[level]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(RISK_EXPLANATIONS[level]).toBeTruthy();
    }
  });

  it("maps levels to distinct classes", () => {
    const classes = ([0, 1, 2, 3] as const).map(riskClass);
    expect(new Set(classes).size).toBe(4);
  });
});

describe("describeDataQuality", () => {
  it("distinguishes measured from missing", () => {
    expect(describeDataQuality("valid")).toBe("Medido");
    expect(describeDataQuality("null")).toBe("Sin dato");
  });

  it("does not invent a value for unknown input", () => {
    expect(describeDataQuality(undefined)).toBe("Desconocido");
    expect(describeDataQuality("raro")).toBe("Desconocido");
  });
});

const WINDOW = { start: Date.parse("2022-02-10T00:00:00Z"), end: Date.parse("2022-02-12T00:00:00Z") };
const HOUR = 3600 * 1000;

describe("clampTime", () => {
  it("keeps values inside the window", () => {
    expect(clampTime(WINDOW.start - HOUR, WINDOW)).toBe(WINDOW.start);
    expect(clampTime(WINDOW.end + HOUR, WINDOW)).toBe(WINDOW.end);
  });

  it("passes through in-range values untouched", () => {
    const mid = WINDOW.start + HOUR;
    expect(clampTime(mid, WINDOW)).toBe(mid);
  });
});

describe("progressFraction", () => {
  it("is 0 at the start and 1 at the end", () => {
    expect(progressFraction(WINDOW.start, WINDOW)).toBe(0);
    expect(progressFraction(WINDOW.end, WINDOW)).toBe(1);
  });

  it("is 0.5 at the midpoint", () => {
    expect(progressFraction(WINDOW.start + (WINDOW.end - WINDOW.start) / 2, WINDOW)).toBeCloseTo(0.5);
  });

  it("clamps out-of-range input instead of exceeding 1", () => {
    expect(progressFraction(WINDOW.end + 10 * HOUR, WINDOW)).toBe(1);
  });
});

describe("tick", () => {
  it("advances by speed x step", () => {
    const start = WINDOW.start + 10 * HOUR;
    expect(tick(start, WINDOW, 3600, 1) - start).toBe(HOUR);
  });

  it("clamps at the window end instead of overshooting", () => {
    expect(tick(WINDOW.end - 600_000, WINDOW, 21600, 1)).toBe(WINDOW.end);
  });

  it("holds at zero speed", () => {
    const start = WINDOW.start + HOUR;
    expect(tick(start, WINDOW, 0, 1)).toBe(start);
  });
});

describe("atEnd", () => {
  it("detects the end of the window", () => {
    expect(atEnd(WINDOW.end, WINDOW)).toBe(true);
    expect(atEnd(WINDOW.start, WINDOW)).toBe(false);
  });
});

describe("UTC formatting", () => {
  it("always states UTC", () => {
    expect(formatUtc(WINDOW.start)).toContain("UTC");
    expect(formatUtc(WINDOW.start)).toBe("2022-02-10 00:00:00 UTC");
  });

  it("round-trips through the datetime input", () => {
    const iso = toIsoInput(WINDOW.start);
    expect(fromIsoInput(iso)).toBe(WINDOW.start);
  });

  it("treats a naive datetime string as UTC, not local time", () => {
    expect(fromIsoInput("2022-02-10T00:00")).toBe(WINDOW.start);
  });
});

function cmeEvent(overrides: Partial<CmeAnalysis> = {}): CmeEvent {
  return {
    activity_id: "2022-02-09T23:00:00-CME-001",
    start_time: "2022-02-09T23:00:00Z",
    source_location: "S20E10",
    earth_directed: true,
    gst_ids: ["2022-02-10T00:00:00-GST-001"],
    analysis: {
      latitude: 0,
      longitude: 0,
      half_angle: 30,
      speed_kms: 800,
      type: "S",
      feature_code: "LE",
      measurement_technique: "SWPC_CAT",
      note: null,
      link: null,
      ...overrides,
    },
    analyses_count: 1,
    source: "DONKI",
  };
}

describe("renderCmeList - cono viajero", () => {
  it("muestra el chip de escala comprimida cuando hay CMEs activas", () => {
    const html = renderCmeList([cmeEvent()], null);
    expect(html).toContain("Escala de distancia comprimida");
    expect(html).toContain("1 AU");
  });

  it("no muestra el chip sin CMEs", () => {
    expect(renderCmeList([], null)).not.toContain("Escala de distancia comprimida");
  });

  it("la CME seleccionada muestra su ventana de llegada min/max", () => {
    const ev = cmeEvent({ speed_kms: 500 });
    const html = renderCmeList([ev], ev.activity_id);
    expect(html).toContain("Llegada estimada");
    const w = cmeArrivalWindow(500)!;
    const min = formatUtc(Date.parse(ev.start_time) + w.minS * 1000);
    const max = formatUtc(Date.parse(ev.start_time) + w.maxS * 1000);
    expect(html).toContain(min);
    expect(html).toContain(max);
  });

  it("sin velocidad no inventa ventana de llegada", () => {
    const ev = cmeEvent({ speed_kms: null });
    const html = renderCmeList([ev], ev.activity_id);
    expect(html).not.toContain("Llegada estimada");
  });
});

function riskResponse(overrides: Partial<RiskResponse> = {}): RiskResponse {
  return {
    cme: {
      activity_id: "2022-02-09T23:00:00-CME-001",
      start_time: "2022-02-09T23:00:00Z",
      earth_directed: true,
      cone: { latitude: 0, longitude: 0, half_angle: 30, speed_kms: 800 },
    },
    arrival_window: {
      min: "2022-02-11T05:00:00Z",
      max: "2022-02-12T01:00:00Z",
      velocity_min_kms: 1000,
      velocity_max_kms: 1600,
      angle_uncertainty_deg: 10,
    },
    geomagnetic_context: { min_sym_h: -100, max_ae_index: 1200, min_bz_gsm: -15, storm_hours: 8, sampled_hours: 24 },
    satellites: [],
    sep_layer: { level: 0, probabilistic: false, reason: null, factors: {}, data_quality: {} },
    disclaimer: "Riesgo probabilistico, no es un pronostico.",
    sources: ["Space-Track"],
    ...overrides,
  };
}

describe("renderRiskPanel - estados", () => {
  it("carga con skeleton accesible, no texto plano", () => {
    const html = renderRiskPanel(null, true, null);
    expect(html).toContain("skeleton");
    expect(html).toContain('role="status"');
    expect(html).toContain("aria-label");
    expect(html).not.toContain("ph-warning");
  });

  it("error con icono de advertencia y mensaje", () => {
    const html = renderRiskPanel(null, false, "API 500: el servicio no responde");
    expect(html).toContain("ph-warning");
    expect(html).toContain("API 500: el servicio no responde");
  });

  it("sin satelites conserva el aviso honesto sin icono de error", () => {
    const html = renderRiskPanel(riskResponse(), false, null);
    expect(html).toContain("Sin satelites");
    expect(html).toContain(riskResponse().disclaimer);
    expect(html).not.toContain("ph-warning");
  });
});