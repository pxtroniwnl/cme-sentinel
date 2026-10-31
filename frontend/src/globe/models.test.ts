import { describe, expect, it } from "vitest";
import type { CatalogObject, Regime } from "../data/types";
import { MODELS, modelFor } from "./models";

const obj = (id: number, name: string, type = "PAY", regime: Regime = "LEO") =>
  ({ id, name, type, regime }) as CatalogObject;

describe("modelFor", () => {
  it("usa el modelo de NASA para satélites conocidos por NORAD", () => {
    expect(modelFor(obj(25544, "ISS (ZARYA)")).key).toBe("iss");
    expect(modelFor(obj(25994, "TERRA")).key).toBe("terra");
    expect(modelFor(obj(49260, "LANDSAT 9")).key).toBe("landsat");
    expect(modelFor(obj(54234, "NOAA 21 (JPSS-2)")).key).toBe("suomi-npp");
    expect(modelFor(obj(25544, "ISS (ZARYA)")).source).toBe("nasa");
  });

  it("marca como representativo lo que no es el satélite real", () => {
    const css = modelFor(obj(48274, "CSS (TIANHE)"));
    expect(css.key).toBe("iss");
    expect(css.source).toBe("archetype");
  });

  it("asigna familias por nombre", () => {
    expect(modelFor(obj(1, "STARLINK-1234")).key).toBe("starlink");
    expect(modelFor(obj(2, "ONEWEB-0100")).key).toBe("oneweb");
    expect(modelFor(obj(3, "GPS BIIF-2  (PRN 01)", "PAY", "MEO")).key).toBe("gnss");
    expect(modelFor(obj(4, "GALILEO 20 (2C9)", "PAY", "MEO")).key).toBe("gnss");
    expect(modelFor(obj(5, "COSMOS 2545", "PAY", "MEO")).key).toBe("gnss");
    expect(modelFor(obj(6, "COSMOS 2545", "PAY", "LEO")).key).toBe("generic-sat");
    expect(modelFor(obj(7, "IRIDIUM 106")).key).toBe("iridium");
    expect(modelFor(obj(8, "LEMUR-2-ANDIS")).key).toBe("cubesat");
    expect(modelFor(obj(9, "GOES 18", "PAY", "GEO")).key).toBe("goes");
    expect(modelFor(obj(10, "TDRS 13", "PAY", "GEO")).key).toBe("tdrs");
  });

  it("usa tipo y régimen como respaldo", () => {
    expect(modelFor(obj(11, "CZ-2C R/B", "R/B")).key).toBe("generic-rocket");
    expect(modelFor(obj(12, "FENGYUN 1C DEB", "DEB")).key).toBe("generic-debris");
    expect(modelFor(obj(13, "INTELSAT 901", "PAY", "GEO")).key).toBe("geo-comsat");
    expect(modelFor(obj(14, "SOMETHING", "PAY", "LEO")).key).toBe("generic-sat");
  });

  it("todos los modelos existen en public/models", () => {
    const files = Object.keys(import.meta.glob("../../public/models/*.glb")).map((f) => f.split("/").pop());
    for (const m of Object.values(MODELS)) expect(files, m.url).toContain(m.url.split("/").pop());
  });
});
