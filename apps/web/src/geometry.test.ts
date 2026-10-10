import { describe, expect, it } from "vitest";

import {
  angularSeparationDeg,
  cmeArrivalWindow,
  cmeAxisVector,
  cmeConeRings,
  cmeFrontPosition,
  cmeMagnetopauseArc,
  cmeRingColorRamp,
  compressedAuToMeters,
  coneFrontDistanceAu,
  coneRing,
  isCmeImpacted,
  isEarthDirected,
  cmeImpactRing,
  latLonToVector,
  magnetopauseNoseRE,
  MAGNETOPAUSE_NOSE_R_E,
  CME_CORE_COLOR,
  uncertaintyOpacityRamp,
  VISUAL_AU_M,
} from "./geometry";
import type { CmeAnalysis } from "./api";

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

function point(p: { lat: number; lon: number }): [number, number] {
  return [p.lat, p.lon];
}

describe("latLonToVector", () => {
  it("maps lat 0 lon 0 to +x", () => {
    const v = latLonToVector(0, 0);
    expect(v.x).toBeCloseTo(1);
    expect(v.y).toBeCloseTo(0);
    expect(v.z).toBeCloseTo(0);
  });

  it("maps the north pole to +z", () => {
    const v = latLonToVector(90, 0);
    expect(v.z).toBeCloseTo(1);
  });

  it("produces unit vectors", () => {
    for (const lat of [-89, -45, 0, 37, 89]) {
      const v = latLonToVector(lat, 123);
      expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1);
    }
  });
});

describe("angularSeparationDeg", () => {
  it("is zero for identical vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(0);
  });

  it("is 180 for opposite vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 })).toBeCloseTo(180);
  });

  it("is 90 for orthogonal vectors", () => {
    expect(angularSeparationDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toBeCloseTo(90);
  });

  it("is symmetric", () => {
    const a = latLonToVector(20, 30);
    const b = latLonToVector(-40, 100);
    expect(angularSeparationDeg(a, b)).toBeCloseTo(angularSeparationDeg(b, a));
  });
});

describe("isEarthDirected", () => {
  it("is true when the cone covers Earth", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 0, half_angle: 30 }))).toBe(true);
  });

  it("is false when the cone is far from Earth", () => {
    expect(isEarthDirected(analysis({ latitude: -70, longitude: 120, half_angle: 5 }))).toBe(false);
  });

  it("is false when the cone only grazes Earth and no margin is given", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 40, half_angle: 30 }))).toBe(false);
  });

  it("becomes true with a margin wide enough to cover the separation", () => {
    expect(isEarthDirected(analysis({ latitude: 0, longitude: 40, half_angle: 30 }), 15)).toBe(true);
  });

  it("is false with null geometry instead of throwing", () => {
    expect(isEarthDirected(null)).toBe(false);
    expect(isEarthDirected(analysis({ longitude: null }))).toBe(false);
    expect(isEarthDirected(analysis({ half_angle: null }))).toBe(false);
  });
});

describe("coneRing", () => {
  it("returns an empty ring for missing geometry", () => {
    expect(coneRing(analysis({ half_angle: null }), 1)).toEqual([]);
    expect(coneRing(analysis({ longitude: null }), 1)).toEqual([]);
  });

  it("closes the ring by repeating the first point at the end", () => {
    const ring = coneRing(analysis(), 1, 16);
    expect(ring).toHaveLength(17);
    expect(ring[0].lat).toBeCloseTo(ring[16].lat);
    expect(ring[0].lon).toBeCloseTo(ring[16].lon);
  });

  it("widens with distance because the cone expands", () => {
    const center = latLonToVector(0, 0);
    const radius = (ring: { lat: number; lon: number }[]) =>
      angularSeparationDeg(center, latLonToVector(ring[0].lat, ring[0].lon));
    const near = coneRing(analysis({ half_angle: 30 }), 0.2, 32);
    const far = coneRing(analysis({ half_angle: 30 }), 1.0, 32);
    expect(radius(far)).toBeGreaterThan(radius(near));
  });

  it("cuts a circle whose radius is the cone slant angle, 90 - halfAngle", () => {
    const center = latLonToVector(0, 0);
    for (const halfAngle of [5, 15, 30, 45, 60]) {
      const ring = coneRing(analysis({ half_angle: halfAngle }), 1, 16);
      const separations = ring
        .slice(0, 16)
        .map((p) => angularSeparationDeg(center, latLonToVector(p.lat, p.lon)));
      const avg = separations.reduce((a, b) => a + b, 0) / separations.length;
      expect(avg).toBeCloseTo(90 - halfAngle, 1);
    }
  });

  it("a more divergent cone (smaller half-angle) sweeps a wider circle", () => {
    const center = latLonToVector(0, 0);
    const radius = (halfAngle: number) =>
      angularSeparationDeg(center, latLonToVector(...point(coneRing(analysis({ half_angle: halfAngle }), 1, 8)[0])));
    expect(radius(15)).toBeGreaterThan(radius(45));
  });

  it("keeps the ring inside the solar surface, wrapping to the far side when it is wide", () => {
    for (const halfAngle of [1, 15, 30, 60, 89]) {
      for (const point of coneRing(analysis({ latitude: 0, longitude: 0, half_angle: halfAngle }), 1)) {
        expect(Math.abs(point.lat)).toBeLessThanOrEqual(90.0001);
        expect(Math.abs(point.lon)).toBeLessThanOrEqual(180.0001);
      }
    }
  });
});

describe("uncertaintyOpacityRamp", () => {
  it("returns an empty ramp for zero rings", () => {
    expect(uncertaintyOpacityRamp(0)).toEqual([]);
  });

  it("returns the inner opacity for a single ring", () => {
    expect(uncertaintyOpacityRamp(1)).toEqual([0.85]);
  });

  it("decreases monotonically from inner to outer", () => {
    const ramp = uncertaintyOpacityRamp(6);
    for (let i = 1; i < ramp.length; i += 1) {
      expect(ramp[i]).toBeLessThan(ramp[i - 1]);
    }
  });

  it("never makes the outer edge fully opaque", () => {
    expect(Math.max(...uncertaintyOpacityRamp(12))).toBeLessThan(0.9);
  });
});

describe("coneFrontDistanceAu", () => {
  it("is zero at the start", () => {
    expect(coneFrontDistanceAu(800, 0)).toBe(0);
  });

  it("advances linearly with time", () => {
    expect(coneFrontDistanceAu(1000, 3600)).toBeCloseTo(coneFrontDistanceAu(1000, 7200) / 2, 6);
  });

  it("is zero for non-positive speed rather than negative", () => {
    expect(coneFrontDistanceAu(0, 3600)).toBe(0);
    expect(coneFrontDistanceAu(-5, 3600)).toBe(0);
  });
});

describe("cmeAxisVector", () => {
  it("apunta a la Tierra para lat/lon 0 (frame DONKI heliocentrico)", () => {
    const v = cmeAxisVector(analysis({ latitude: 0, longitude: 0 }))!;
    expect(v.x).toBeCloseTo(1, 9);
    expect(v.y).toBeCloseTo(0, 9);
    expect(v.z).toBeCloseTo(0, 9);
  });

  it("usa la misma formula que isEarthDirected (eje del cono)", () => {
    const a = analysis({ latitude: -20, longitude: 45 });
    const axis = cmeAxisVector(a)!;
    const separation = angularSeparationDeg(axis, latLonToVector(0, 0));
    const expected = angularSeparationDeg(latLonToVector(-20, 45), latLonToVector(0, 0));
    expect(separation).toBeCloseTo(expected, 9);
  });

  it("es null sin geometria", () => {
    expect(cmeAxisVector(null)).toBeNull();
    expect(cmeAxisVector(analysis({ latitude: null }))).toBeNull();
    expect(cmeAxisVector(analysis({ longitude: null }))).toBeNull();
  });
});

describe("compressedAuToMeters", () => {
  it("0 AU -> 0 m y 1 AU -> K m (escala comprimida declarada)", () => {
    expect(compressedAuToMeters(0)).toBe(0);
    expect(compressedAuToMeters(1)).toBe(VISUAL_AU_M);
    expect(VISUAL_AU_M).toBeGreaterThan(0);
  });

  it("es monotonamente creciente", () => {
    const d = [0.1, 0.5, 0.9, 1.0, 1.4];
    for (let i = 1; i < d.length; i += 1) {
      expect(compressedAuToMeters(d[i])).toBeGreaterThan(compressedAuToMeters(d[i - 1]));
    }
  });
});

describe("cmeFrontPosition", () => {
  it("a t=0 la eyeccion esta en el Sol y al llegar a 1 AU esta en la Tierra", () => {
    const axis = latLonToVector(0, 0);
    const sun = cmeFrontPosition(axis, 0, 800);
    expect(sun.x).toBeCloseTo(-VISUAL_AU_M, 0);
    const nominalArrivalSeconds = AU_KM_SECONDS(800);
    const earth = cmeFrontPosition(axis, nominalArrivalSeconds, 800);
    expect(earth.x).toBeCloseTo(0, 2);
  });

  it("avanza mas lejos con mas velocidad al mismo tiempo", () => {
    const slow = cmeFrontPosition(latLonToVector(0, 0), 3600, 500);
    const fast = cmeFrontPosition(latLonToVector(0, 0), 3600, 1000);
    expect((fast.x - slow.x) / VISUAL_AU_M).toBeCloseTo(
      coneFrontDistanceAu(1000, 3600) - coneFrontDistanceAu(500, 3600),
      6,
    );
  });

  it("viaja por su propio eje para CMEs no dirigidas a Tierra", () => {
    const axis = latLonToVector(-70, 120);
    const front = cmeFrontPosition(axis, 3600, 800);
    const scalar = (front.x / axis.x + front.y / axis.y + front.z / axis.z) / 3;
    expect(front.x).toBeCloseTo(axis.x * scalar, 6);
    expect(front.y).toBeCloseTo(axis.y * scalar, 6);
    expect(front.z).toBeCloseTo(axis.z * scalar, 6);
  });
});

describe("cmeConeRings", () => {
  it("devuelve cinco anillos con la rampa de opacidad existente", () => {
    const { rings, opacities } = cmeConeRings(analysis(), 0.5, 5);
    expect(rings).toHaveLength(5);
    expect(opacities).toEqual(uncertaintyOpacityRamp(5));
  });

  it("radios decrecientes con el indice (borde ancho opaco -> estrecho difuminado)", () => {
    const { rings } = cmeConeRings(analysis(), 0.5, 5, 8);
    const radii = rings.map((ring) => {
      const center = ring[0];
      let max = 0;
      for (const p of ring) {
        max = Math.max(max, Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z));
      }
      return max;
    });
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeLessThan(radii[i - 1]);
    }
  });

  it("anillos perpendiculares al eje (plano del frente)", () => {
    const { rings } = cmeConeRings(analysis({ latitude: 0, longitude: 0 }), 0.5, 5, 8);
    for (const ring of rings) {
      const p = ring[1];
      expect(Math.abs(p.x - ring[0].x)).toBeLessThan(1e-6);
    }
  });

  it("sin distancia de frente (colapsado en el Sol) no dibuja anillos", () => {
    const { rings, opacities } = cmeConeRings(analysis(), 0, 5);
    expect(rings).toEqual([]);
    expect(opacities).toEqual([]);
  });

  it("sin geometria devuelve vacio", () => {
    expect(cmeConeRings(analysis({ half_angle: null }), 0.5, 5).rings).toEqual([]);
  });
});

describe("cmeImpactRing", () => {
  it("es un circulo cerrado perpendicular al eje en la Tierra (origen)", () => {
    const axis = latLonToVector(0, 0); // +x
    const ring = cmeImpactRing(axis, 7_000_000, 16);
    expect(ring).toHaveLength(17); // cerrado: ultimo punto = primero
    for (const p of ring) expect(p.x).toBeCloseTo(0, 6);
    const r = Math.hypot(ring[0].y, ring[0].z);
    expect(r).toBeCloseTo(7_000_000, 0);
    for (const p of ring) expect(Math.hypot(p.y, p.z)).toBeCloseTo(r, 0);
  });

  it("funciona con ejes arbitrarios (plano del anillo ortogonal al eje)", () => {
    const axis = latLonToVector(-70, 120);
    const ring = cmeImpactRing(axis, 7_000_000, 32);
    const a = axis;
    for (const p of ring) {
      const proj = (p.x * a.x + p.y * a.y + p.z * a.z) / Math.hypot(a.x, a.y, a.z);
      expect(Math.abs(proj)).toBeLessThan(1e-3);
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(7_000_000, 0);
    }
  });
});

describe("magnetopausa comprimida", () => {
  const EARTH_M = 6371.0 * 1000;

  it("la nariz es el punto mas cercano al Sol y queda en el lado diurno", () => {
    // El Sol esta en -VISUAL_AU_M * eje, asi que el lado diurno es -eje.
    const axis = latLonToVector(0, 0); // +x
    const arc = cmeMagnetopauseArc(axis, 1.7, 16);
    expect(arc).toHaveLength(17);

    const radii = arc.map((p) => Math.hypot(p.x, p.y, p.z));
    const noseIndex = radii.indexOf(Math.min(...radii));
    expect(noseIndex).toBe(0);
    expect(arc[0].x).toBeCloseTo(-1.7 * EARTH_M, 0);
    expect(Math.abs(arc[0].y)).toBeLessThan(1);
    expect(Math.abs(arc[0].z)).toBeLessThan(1);
  });

  it("el arco se abre hacia la cola (alejandose del Sol)", () => {
    const axis = latLonToVector(0, 0);
    const arc = cmeMagnetopauseArc(axis, 1.7, 24);
    const radii = arc.map((p) => Math.hypot(p.x, p.y, p.z));
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1] - 1);
    }
    expect(radii[radii.length - 1]).toBeGreaterThan(radii[0] * 1.2);
  });

  it("nunca envuelve al Sol: el extremo remoto queda antes de 1 AU visual", () => {
    // ADR-0005: el Sol esta a VISUAL_AU_M. Si el arco lo alcanzara, el frame
    // quedaria mal (Tierra y Sol del mismo lado de una superficie cerrada).
    for (const speed of [400, 800, 1400, 3000]) {
      const arc = cmeMagnetopauseArc(latLonToVector(0, 0), magnetopauseNoseRE(speed), 64);
      const maxRadius = Math.max(...arc.map((p) => Math.hypot(p.x, p.y, p.z)));
      expect(maxRadius).toBeLessThan(VISUAL_AU_M);
    }
  });

  it("funciona con ejes arbitrarios: el arco queda entero en el hemisferio solar", () => {
    const axis = latLonToVector(-70, 120);
    const arc = cmeMagnetopauseArc(axis, 1.5, 12);
    expect(arc).toHaveLength(13);
    const sunward = { x: -axis.x, y: -axis.y, z: -axis.z };
    for (const p of arc) {
      // Toda la curva mira al Sol: es el arco diurno, no un anillo cerrado.
      expect(p.x * sunward.x + p.y * sunward.y + p.z * sunward.z).toBeGreaterThan(0);
      expect(Math.hypot(p.x, p.y, p.z)).toBeGreaterThanOrEqual(1.5 * EARTH_M - 1);
    }
    const radii = arc.map((p) => Math.hypot(p.x, p.y, p.z));
    expect(radii[0]).toBeCloseTo(1.5 * EARTH_M, 0);
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1] - 1);
    }
  });

  it("entrada invalida no lanza ni dibuja una superficie rota", () => {
    expect(cmeMagnetopauseArc(latLonToVector(0, 0), 0, 16)).toEqual([]);
    expect(cmeMagnetopauseArc(latLonToVector(0, 0), 1.7, 0)).toEqual([]);
    expect(cmeMagnetopauseArc({ x: 0, y: 0, z: 0 }, 1.7, 16)).toEqual([]);
  });
});

describe("magnetopauseNoseRE", () => {
  it("comprime con la velocidad del frente, dentro del rango acotado", () => {
    expect(magnetopauseNoseRE(0)).toBeCloseTo(MAGNETOPAUSE_NOSE_R_E, 6);
    expect(magnetopauseNoseRE(400)).toBeCloseTo(MAGNETOPAUSE_NOSE_R_E, 6);
    expect(magnetopauseNoseRE(3000)).toBeLessThan(magnetopauseNoseRE(800));
    expect(magnetopauseNoseRE(3000)).toBeGreaterThan(1.25); // fuera del anillo de impacto
    expect(magnetopauseNoseRE(Number.NaN)).toBeCloseTo(MAGNETOPAUSE_NOSE_R_E, 6);
  });
});

describe("cmeRingColorRamp", () => {
  it("el frente tiende al blanco caliente y el borde al color base", () => {
    const ramp = cmeRingColorRamp("#f97316", 5);
    expect(ramp).toHaveLength(5);
    expect(ramp[0]).toBe(CME_CORE_COLOR);
    expect(ramp[4]).toBe("#f97316");
  });

  it("un solo anillo devuelve el nucleo", () => {
    expect(cmeRingColorRamp("#f97316", 1)).toEqual([CME_CORE_COLOR]);
    expect(cmeRingColorRamp("#f97316", 0)).toEqual([]);
  });

  it("tambien funciona con la paleta no earth-directed", () => {
    const ramp = cmeRingColorRamp("#64748b", 3);
    expect(ramp).toHaveLength(3);
    for (const hex of ramp) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(ramp[2]).toBe("#64748b");
  });

  it("hex invalido cae al nucleo en vez de romper el render", () => {
    expect(cmeRingColorRamp("no-es-hex", 1)).toEqual([CME_CORE_COLOR]);
  });
});

describe("cmeArrivalWindow / isCmeImpacted / speed band", () => {
  it("la banda rapido-lento llega invertida: min < max", () => {
    const w = cmeArrivalWindow(500)!;
    expect(w.minS).toBeLessThan(w.maxS);
    expect(w.maxS / w.minS).toBeCloseTo(1.4 / 0.6, 2);
  });

  it("el frente nominal cruza 1 AU dentro de la ventana", () => {
    const w = cmeArrivalWindow(800)!;
    const nominal = AU_KM_SECONDS(800);
    expect(nominal).toBeGreaterThanOrEqual(w.minS);
    expect(nominal).toBeLessThanOrEqual(w.maxS);
    expect(isCmeImpacted(analysis({ speed_kms: 800 }), nominal * 1000)).toBe(true);
    expect(isCmeImpacted(analysis({ speed_kms: 800 }), nominal * 1000 - 3_600_000)).toBe(false);
  });

  it("velocidad no positiva: sin ventana y nunca impacta", () => {
    expect(cmeArrivalWindow(0)).toBeNull();
    expect(isCmeImpacted(analysis({ speed_kms: 0 }), 30 * 86_400 * 1000)).toBe(false);
  });
});

function AU_KM_SECONDS(speedKms: number): number {
  return 149597870.7 / speedKms;
}