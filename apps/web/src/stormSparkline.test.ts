import { describe, expect, it } from "vitest";

import type { OmniPoint } from "./api";
import {
  renderStormSparkline,
  stormColumns,
  stormDepth,
  stormSparklineCaption,
  SPARKLINE_FLOOR_NT,
} from "./stormSparkline";

const START = Date.parse("2022-02-10T00:00:00Z");
const DAY = 86_400_000;

function point(hour: number, symH: number | null, isStorm = false): OmniPoint {
  return {
    time: new Date(START + hour * 3_600_000).toISOString(),
    sym_h: symH,
    bz_gsm_min: null,
    ae_index_max: null,
    flow_speed: null,
    pr_flx_10_max: null,
    pr_flx_30_max: null,
    proton_data_quality: "null",
    is_storm: isStorm,
  };
}

const WINDOW = { start: START, end: START + 2 * DAY, columns: 48 };

describe("stormDepth", () => {
  it("calmo queda plano y la referencia satura en 1", () => {
    expect(stormDepth(0)).toBe(0);
    expect(stormDepth(-20)).toBeCloseTo(20 / -SPARKLINE_FLOOR_NT, 6);
    expect(stormDepth(SPARKLINE_FLOOR_NT)).toBeCloseTo(1, 6);
  });

  it("no se sale de [0,1] con valores absurdos", () => {
    expect(stormDepth(50)).toBe(0);
    expect(stormDepth(-9_999)).toBe(1);
    expect(stormDepth(Number.NaN)).toBe(0);
  });
});

describe("stormColumns", () => {
  it("una serie vacia no produce columnas con datos", () => {
    const cols = stormColumns([], WINDOW);
    expect(cols).toHaveLength(48);
    expect(cols.every((c) => c.missing)).toBe(true);
  });

  it("ubica el pico en la columna del instante correspondiente", () => {
    const points = [point(0, 0), point(12, -200, true), point(24, 0)];
    const cols = stormColumns(points, { ...WINDOW, columns: 48 });
    const peak = cols.reduce((best, c) => (c.depth > best.depth ? c : best));
    expect(peak.depth).toBeGreaterThan(0.4);
    expect(peak.storm).toBe(true);
    expect(peak.missing).toBe(false);
  });

  it("un tramo toma el PEOR valor, para no promediar el pico away", () => {
    const points = [point(0, -10), point(0.05, -300, true), point(0.1, -10)];
    const cols = stormColumns(points, { ...WINDOW, columns: 4 });
    expect(Math.max(...cols.map((c) => c.depth))).toBeCloseTo(stormDepth(-300), 6);
  });

  it("SYM_H nulo es hueco, jamas una columna de calma", () => {
    const cols = stormColumns([point(0, null), point(6, null)], WINDOW);
    const measured = cols.filter((c) => !c.missing);
    expect(measured).toHaveLength(0);
  });

  it("descarta lo que cae fuera de la ventana", () => {
    const outside = [
      { ...point(-48, -300, true), time: new Date(START - 2 * DAY).toISOString() },
      { ...point(48, -300, true), time: new Date(START + 4 * DAY).toISOString() },
    ];
    expect(stormColumns(outside, WINDOW).every((c) => !c.storm)).toBe(true);
  });

  it("marca tormenta por el is_storm de la API, no por un umbral propio", () => {
    // SYM_H suave pero AE alto: la API dice tormenta, el umbral de SYM_H no.
    const cols = stormColumns([point(6, -30, true)], WINDOW);
    expect(cols.some((c) => c.storm)).toBe(true);
  });

  it("una ventana vacia o invertida no divide por cero", () => {
    expect(stormColumns([point(0, -100)], { start: 5, end: 5 })).toEqual([]);
    expect(stormColumns([point(0, -100)], { start: 10, end: 2 })).toEqual([]);
    expect(stormColumns([point(0, -100)], { start: Number.NaN, end: 10 })).toEqual([]);
  });

  it("tolera timestamps ilegibles sin romper la serie", () => {
    const cols = stormColumns([{ ...point(0, -100), time: "no-es-fecha" }], WINDOW);
    expect(cols.every((c) => c.missing)).toBe(true);
  });
});

describe("renderStormSparkline", () => {
  it("devuelve un SVG cuando hay serie", () => {
    const svg = renderStormSparkline([point(0, -10), point(12, -200, true)], WINDOW);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain("<rect");
  });

  it("la serie medida dibuja barras y la tormenta la marca aparte", () => {
    const svg = renderStormSparkline([point(0, -10), point(12, -200, true)], WINDOW);
    expect(svg).toContain('fill="var(--cme-accent)"');
    expect(svg).toContain('fill="var(--cme-risk-high)"');
  });

  it("los huecos se dibujan con el tono apagado, no con la barra naranja", () => {
    const svg = renderStormSparkline([point(0, -300)], { ...WINDOW, columns: 8 });
    expect(svg).toContain("var(--cme-text-faint)");
  });

  it("es aria-hidden: la informacion va en el texto, no en el dibujo", () => {
    const svg = renderStormSparkline([point(0, -200)], WINDOW);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
  });

  it("sin ventana valida devuelve cadena vacia en vez de un SVG roto", () => {
    expect(renderStormSparkline([point(0, -200)], { start: 4, end: 4 })).toBe("");
  });

  it("no emite coordenadas NaN ni Infinity", () => {
    const svg = renderStormSparkline([point(0, -200), point(6, null)], WINDOW);
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");
  });
});

describe("stormSparklineCaption", () => {
  it("distingue medida, tormenta y ausencia de dato", () => {
    const caption = stormSparklineCaption([point(0, -10), point(6, -200, true), point(12, null)]);
    expect(caption).toContain("1 horas con actividad");
    expect(caption).toContain("2 medidas");
    expect(caption).toContain("1 sin dato");
  });

  it("sin datos no inventa un mapa", () => {
    expect(stormSparklineCaption([])).toBe("Sin datos de tormenta en la ventana.");
  });
});
