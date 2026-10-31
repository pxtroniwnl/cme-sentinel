import { describe, expect, it } from "vitest";
import { Cartesian3, Matrix3 } from "cesium";
import iss from "../orbits/fixtures/iss.json";
import { buildSatrecs, stateEcf } from "../orbits/propagate";
import type { OMM } from "../data/types";
import { attitude } from "./inspector";

const omm = iss as unknown as OMM;
const at = new Date(omm.EPOCH + "Z");
const entry = buildSatrecs([{ omm }])[0];

describe("estado y actitud del satélite inspeccionado", () => {
  it("la velocidad de la ISS es orbital", () => {
    const s = stateEcf(entry, at)!;
    const v = Math.hypot(...s.velocity);
    expect(v).toBeGreaterThan(7000);
    expect(v).toBeLessThan(8000);
  });

  it("el eje x del modelo apunta en la dirección de la velocidad y el z hacia afuera", () => {
    const s = stateEcf(entry, at)!;
    const a = attitude(entry, at)!;
    const m = Matrix3.fromQuaternion(a.orientation);
    const x = Matrix3.getColumn(m, 0, new Cartesian3());
    const z = Matrix3.getColumn(m, 2, new Cartesian3());
    const vel = Cartesian3.normalize(Cartesian3.fromArray(s.velocity), new Cartesian3());
    const up = Cartesian3.normalize(Cartesian3.fromArray(s.position), new Cartesian3());
    expect(Cartesian3.dot(x, vel)).toBeGreaterThan(0.999);
    expect(Cartesian3.dot(z, up)).toBeGreaterThan(0.95);
    expect(Matrix3.determinant(m)).toBeCloseTo(1, 6);
  });

  it("devuelve null si el TLE no propaga", () => {
    const bad = buildSatrecs([{ omm: { ...omm, ECCENTRICITY: 1.5 } }])[0];
    expect(stateEcf(bad, at)).toBeNull();
  });
});
