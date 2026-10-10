import { describe, expect, it } from "vitest";

import type { RiskLevel, SatelliteRisk } from "./api";
import {
  CONSTELLATION_FILTERS,
  familyLabel,
  filterSatellites,
  isGnssApprox,
  isStarlink,
  orbitRegime,
  riskSummary,
  speedSeverity,
} from "./satellites";

function sat(norad_id: number, altitude_km: number | null, level: RiskLevel = 0): SatelliteRisk {
  return {
    norad_id,
    level,
    drag: { level, probabilistic: true, reason: null, factors: {}, data_quality: {} },
    sep: { level, probabilistic: true, reason: null, factors: {}, data_quality: {} },
    angular_separation_deg: null,
    altitude_km,
    tle_trace: null,
  };
}

describe("orbitRegime", () => {
  it("deriva el regimen de la altitud fisica, no de un catalogo", () => {
    expect(orbitRegime(550)).toBe("leo");
    expect(orbitRegime(1_999)).toBe("leo");
    expect(orbitRegime(2_000)).toBe("meo");
    expect(orbitRegime(20_200)).toBe("meo");
    expect(orbitRegime(35_786)).toBe("geo");
    expect(orbitRegime(35_800)).toBe("geo");
  });

  it("altitud ausente o invalida no inventa un regimen", () => {
    expect(orbitRegime(null)).toBe("unknown");
    expect(orbitRegime(Number.NaN)).toBe("unknown");
  });
});

describe("isStarlink / isGnssApprox", () => {
  it("starlink: banda de NORAD mas altitud LEO", () => {
    expect(isStarlink(sat(44_738, 550))).toBe(true);
    expect(isStarlink(sat(25_544, 420))).toBe(false); // ISS, fuera de la banda
    expect(isStarlink(sat(50_000, 20_200))).toBe(false); // banda correcta, no es LEO
  });

  it("gnss: banda MEO de navegacion y nunca Starlink", () => {
    expect(isGnssApprox(sat(24_614, 20_200))).toBe(true); // GPS
    expect(isGnssApprox(sat(24_614, 23_222))).toBe(true); // Galileo
    expect(isGnssApprox(sat(44_738, 550))).toBe(false); // excluye Starlink
    expect(isGnssApprox(sat(43_000, 550))).toBe(false); // LEO no es GNSS
    expect(isGnssApprox(sat(40_000, null))).toBe(false);
  });
});

describe("riskSummary", () => {
  it("cuenta por nivel y respeta el total recibido", () => {
    const sats = [sat(1, 550, 3), sat(2, 550, 2), sat(3, 550, 2), sat(4, 550, 1), sat(5, 550, 0)];
    expect(riskSummary(sats)).toEqual({ total: 5, high: 1, medium: 2, low: 1, none: 1 });
  });

  it("lista vacia no inventa riesgo", () => {
    expect(riskSummary([])).toEqual({ total: 0, high: 0, medium: 0, low: 0, none: 0 });
  });
});

describe("filterSatellites", () => {
  const sats = [
    sat(44_738, 550), // starlink LEO
    sat(24_614, 20_200), // GNSS MEO
    sat(40_000, 35_786), // GEO
    sat(25_544, 420), // ISS LEO
  ];

  it("todos no descarta nada", () => {
    expect(filterSatellites(sats, "all", "")).toHaveLength(4);
  });

  it("cada filtro acota por su criterio", () => {
    expect(filterSatellites(sats, "starlink", "").map((s) => s.norad_id)).toEqual([44_738]);
    expect(filterSatellites(sats, "gnss", "").map((s) => s.norad_id)).toEqual([24_614]);
    expect(filterSatellites(sats, "geo", "").map((s) => s.norad_id)).toEqual([40_000]);
    expect(filterSatellites(sats, "leo", "").map((s) => s.norad_id)).toEqual([44_738, 25_544]);
  });

  it("busca por NORAD exacto, prefijo y palabra de constelacion", () => {
    expect(filterSatellites(sats, "all", "44738")).toHaveLength(1);
    expect(filterSatellites(sats, "all", "24")).toHaveLength(1);
    expect(filterSatellites(sats, "all", "starlink").map((s) => s.norad_id)).toEqual([44_738]);
    expect(filterSatellites(sats, "all", "geo").map((s) => s.norad_id)).toEqual([40_000]);
  });

  it("busqueda y filtro se combinan", () => {
    expect(filterSatellites(sats, "leo", "44738")).toHaveLength(1);
    expect(filterSatellites(sats, "leo", "24")).toHaveLength(0);
  });

  it("sin coincidencias devuelve vacio, no la lista entera", () => {
    expect(filterSatellites(sats, "all", "zzz")).toEqual([]);
  });

  it("consulta con espacios o mayusculas se normaliza", () => {
    expect(filterSatellites(sats, "all", "  STARLINK ")).toHaveLength(1);
  });
});

describe("familyLabel", () => {
  it("prioriza la familia sobre el regimen", () => {
    expect(familyLabel(sat(44_738, 550))).toBe("Starlink");
    expect(familyLabel(sat(24_614, 20_200))).toBe("GNSS aprox.");
    expect(familyLabel(sat(25_544, 420))).toBe("LEO");
    expect(familyLabel(sat(40_000, 35_786))).toBe("GEO");
    expect(familyLabel(sat(40_000, null))).toBe("sin altitud");
  });
});

describe("CONSTELLATION_FILTERS", () => {
  it("expone los cinco filtros pedidos, cada uno con su pista de inferencia", () => {
    expect(CONSTELLATION_FILTERS.map((o) => o.id)).toEqual(["all", "starlink", "gnss", "leo", "geo"]);
    for (const option of CONSTELLATION_FILTERS) {
      expect(option.label.trim()).not.toBe("");
      expect(option.hint.trim()).not.toBe("");
    }
  });
});

describe("speedSeverity", () => {
  it("corta en tres tramos y no pronostica", () => {
    expect(speedSeverity(300)).toBe("lenta");
    expect(speedSeverity(800)).toBe("media");
    expect(speedSeverity(1_400)).toBe("rapida");
  });

  it("velocidad ausente no inventa severidad", () => {
    expect(speedSeverity(null)).toBeNull();
    expect(speedSeverity(Number.NaN)).toBeNull();
  });
});
