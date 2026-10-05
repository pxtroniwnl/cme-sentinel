import { describe, expect, it } from "vitest";

import { RISK_COLORS, RISK_EXPLANATIONS, RISK_LABELS, describeDataQuality, riskClass } from "./risk";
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