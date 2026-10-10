import { describe, expect, it } from "vitest";

import type { CmeAnalysis } from "./api";
import { isEarthDirected, latLonToVector } from "./geometry";
import { radarPlacement, renderDirectionRadar } from "./cmeRadar";

function analysis(overrides: Partial<CmeAnalysis> = {}): CmeAnalysis {
  return {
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
  };
}

describe("radarPlacement - geometria", () => {
  it("un cono exactamente sobre la Tierra queda en el centro", () => {
    const at = radarPlacement(analysis({ latitude: 0, longitude: 0 }));
    expect(at.x).toBeCloseTo(20, 5);
    expect(at.y).toBeCloseTo(20, 5);
    expect(at.separationDeg).toBeCloseTo(0, 5);
    expect(at.farSide).toBe(false);
  });

  it("la distancia al centro crece con la separacion angular", () => {
    const near = radarPlacement(analysis({ latitude: 15, longitude: 0 }));
    const far = radarPlacement(analysis({ latitude: 60, longitude: 0 }));
    const dNear = Math.hypot(near.x - 20, near.y - 20);
    const dFar = Math.hypot(far.x - 20, far.y - 20);
    expect(dFar).toBeGreaterThan(dNear);
    expect(dFar).toBeLessThanOrEqual(16 + 1e-9);
  });

  it("la marca respeta el azimut: el norte del frame queda arriba", () => {
    const north = radarPlacement(analysis({ latitude: 45, longitude: 0 }));
    expect(north.y).toBeLessThan(20);
    expect(Math.abs(north.x - 20)).toBeLessThan(1e-9);
  });

  it("la cara oculta se marca como tal y se ancla al limbo", () => {
    const behind = radarPlacement(analysis({ latitude: 0, longitude: 180 }));
    expect(behind.farSide).toBe(true);
    const radius = Math.hypot(behind.x - 20, behind.y - 20);
    expect(radius).toBeCloseTo(16, 5);
  });

  it("el veredicto coincide con isEarthDirected en toda la esfera", () => {
    for (let lat = -90; lat <= 90; lat += 15) {
      for (let lon = -180; lon < 180; lon += 30) {
        const a = analysis({ latitude: lat, longitude: lon, half_angle: 25 });
        expect(radarPlacement(a).earthDirected).toBe(isEarthDirected(a));
      }
    }
  });

  it("geometria ausente no inventa una direccion", () => {
    for (const broken of [
      analysis({ latitude: null }),
      analysis({ longitude: null }),
      analysis({ latitude: Number.NaN }),
      null,
    ]) {
      const at = radarPlacement(broken);
      expect(at.unknown).toBe(true);
      expect(at.earthDirected).toBe(false);
      expect(Number.isNaN(at.separationDeg)).toBe(true);
    }
  });

  it("el radio del cono sale de half_angle y no se sale del disco", () => {
    const narrow = radarPlacement(analysis({ half_angle: 10 }));
    const wide = radarPlacement(analysis({ half_angle: 80 }));
    expect(wide.coneRadius).toBeGreaterThan(narrow.coneRadius);
    expect(wide.coneRadius).toBeLessThanOrEqual(16 + 1e-9);
    expect(radarPlacement(analysis({ half_angle: null })).coneRadius).toBe(0);
  });

  it("la separacion reportada coincide con la geometria de DONKI", () => {
    const a = analysis({ latitude: 30, longitude: 0 });
    const axis = latLonToVector(30, 0);
    const cos = axis.x;
    expect(radarPlacement(a).separationDeg).toBeCloseTo((Math.acos(cos) * 180) / Math.PI, 5);
  });
});

describe("renderDirectionRadar - markup", () => {
  it("devuelve un SVG con la Tierra al centro y la marca separada", () => {
    const svg = renderDirectionRadar(analysis());
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.trimEnd().endsWith("</svg>")).toBe(true);
    expect(svg).toContain('viewBox="0 0 40 40"');
    expect(svg).toContain('cx="20" cy="20" r="3.2"');
    expect(svg).toContain('class="radar"');
  });

  it("marca el a Tierra con el acento y el halo del centro", () => {
    const svg = renderDirectionRadar(analysis({ latitude: 0, longitude: 0, half_angle: 40 }));
    expect(svg).toContain("var(--cme-accent)");
    // Halo del impacto: EARTH_RADIUS (3.2) + 1.4, con dos decimales.
    expect(svg).toContain('r="4.60"');
  });

  it("un cono fuera de Tierra usa el tono apagado y no lleva halo", () => {
    const svg = renderDirectionRadar(analysis({ latitude: 75, longitude: 0, half_angle: 5 }));
    expect(svg.includes('r="4.60"')).toBe(false);
    expect(svg).toContain("var(--cme-text-faint)");
  });

  it("la cara oculta se dibuja hueca, no como un punto lleno", () => {
    const svg = renderDirectionRadar(analysis({ latitude: 0, longitude: 180 }));
    expect(svg).toContain("stroke-dasharray");
  });

  it("el texto alternativo dice a Tierra o fuera, con la separacion", () => {
    expect(renderDirectionRadar(analysis({ latitude: 0, longitude: 0 }))).toContain(
      "aria-label=\"Cono a Tierra: 0 grados de separacion\"",
    );
    expect(renderDirectionRadar(analysis({ latitude: 60, longitude: 0, half_angle: 5 }))).toContain(
      "Cono fuera de Tierra: 60 grados de separacion",
    );
  });

  it("sin geometria no dice '0 grados': declara que no se sabe", () => {
    const svg = renderDirectionRadar(analysis({ latitude: null, longitude: null }));
    expect(svg).toContain("Direccion desconocida");
    expect(svg.includes("0 grados")).toBe(false);
    expect(svg).toContain(">?<");
  });

  it("es estable: la misma entrada da el mismo string", () => {
    const a = analysis({ latitude: 12, longitude: -33, half_angle: 42 });
    expect(renderDirectionRadar(a)).toBe(renderDirectionRadar(a));
  });
});
