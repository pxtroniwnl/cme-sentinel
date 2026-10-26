import { describe, expect, it } from "vitest";
import type { Viewer } from "cesium";
import { SatelliteLayer } from "./satelliteLayer";
import type { CatalogObject } from "../data/types";

const viewer = { scene: { primitives: { add: () => {}, remove: () => {} } } } as unknown as Viewer;
const objs = [{ regime: "LEO" }, { regime: "GEO" }] as CatalogObject[];

describe("SatelliteLayer.positionOf", () => {
  it("survives buffer detach and returns null for NaN", () => {
    const layer = new SatelliteLayer(viewer, objs);
    const buf = new Float64Array([1, 2, 3, NaN, NaN, NaN]);
    layer.setPositions(buf);
    structuredClone(buf, { transfer: [buf.buffer] });
    expect(buf.length).toBe(0);
    const p = layer.positionOf(0)!;
    expect([p.x, p.y, p.z]).toEqual([1, 2, 3]);
    expect(layer.positionOf(1)).toBeNull();
  });
});
