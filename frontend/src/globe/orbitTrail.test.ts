import { describe, expect, it } from "vitest";
import iss from "../orbits/fixtures/iss.json";
import { buildSatrecs, positionsEcf } from "../orbits/propagate";
import type { OMM } from "../data/types";
import { orbitSamples } from "./orbitTrail";

const omm = iss as unknown as OMM;
const at = new Date(omm.EPOCH + "Z").getTime();

describe("orbitSamples", () => {
  it("samples one full revolution at orbital altitude, starting at the given time", () => {
    const entry = buildSatrecs([{ omm }])[0];
    const period = 1440 / omm.MEAN_MOTION;
    const buf = orbitSamples(entry, at, period, 60);
    expect(buf.length).toBe(180);
    const first = new Float64Array(3);
    positionsEcf([entry], new Date(at), first);
    expect([buf[0], buf[1], buf[2]]).toEqual([...first]);
    for (let i = 0; i < 60; i++) {
      const r = Math.hypot(buf[i * 3], buf[i * 3 + 1], buf[i * 3 + 2]);
      expect(r).toBeGreaterThan(6.7e6);
      expect(r).toBeLessThan(6.85e6);
    }
  });
});
