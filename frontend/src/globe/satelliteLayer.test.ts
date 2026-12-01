import { describe, expect, it } from "vitest";
import type { Viewer } from "cesium";
import { modelUrlFor, SatelliteLayer } from "./satelliteLayer";
import type { CatalogObject } from "../data/types";

const viewer = { scene: { primitives: { add: () => {}, remove: () => {} } } } as unknown as Viewer;
const objs = [{ regime: "LEO" }, { regime: "GEO" }] as CatalogObject[];

describe("SatelliteLayer.positionOf", () => {
  it("survives buffer detach and returns null for NaN", () => {
    const layer = new SatelliteLayer(viewer, objs);
    const buf = new Float64Array([1, 2, 3, 0, 0, 0, NaN, NaN, NaN, NaN, NaN, NaN]);
    layer.setPositions(buf);
    structuredClone(buf, { transfer: [buf.buffer] });
    expect(buf.length).toBe(0);
    const p = layer.positionOf(0)!;
    expect([p.x, p.y, p.z]).toEqual([1, 2, 3]);
    expect(layer.positionOf(1)).toBeNull();
  });
});

describe("modelUrlFor", () => {
  it("maps special satellites and types correctly", () => {
    expect(modelUrlFor({ id: 25544, type: "PAY" } as CatalogObject)).toBe("/models/iss.glb");
    expect(modelUrlFor({ id: 20580, type: "PAY" } as CatalogObject)).toBe("/models/hubble.glb");
    expect(modelUrlFor({ id: 48274, type: "PAY" } as CatalogObject)).toBe("/models/iss.glb");
    expect(modelUrlFor({ id: 99999, type: "R/B" } as CatalogObject)).toBe("/models/generic-rocket.glb");
    expect(modelUrlFor({ id: 99998, type: "DEB" } as CatalogObject)).toBe("/models/generic-debris.glb");
    expect(modelUrlFor({ id: 12345, type: "PAY" } as CatalogObject)).toBe("/models/generic-sat.glb");
  });
});
