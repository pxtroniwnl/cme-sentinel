import { describe, expect, it } from "vitest";
import iss from "../orbits/fixtures/iss.json";
import { buildSatrecs } from "../orbits/propagate";
import type { CatalogObject, CmeEvent, OMM } from "../data/types";
import { exposureProfile } from "./exposure";
import { STEPS, STEP_MIN, ZONES, ZONE_COLORS, fleetRisk, laterStormKp, sepWindowKp, zoneHighlight, zoneOf } from "./fleetRisk";

const omm = iss as unknown as OMM;
const at = new Date(omm.EPOCH + "Z").getTime();
const sat = (id: number, o: Partial<OMM>, regime: CatalogObject["regime"], cospar = "1998-067A"): CatalogObject => ({
  id, name: `S${id}`, cospar, type: "PAY", owner: "X", regime, perigee_km: 0, apogee_km: 0, omm: { ...omm, ...o },
});
const objs = [
  sat(1, {}, "LEO"),
  sat(2, { INCLINATION: 97.5, MEAN_MOTION: 15.2 }, "LEO"),
  sat(3, { MEAN_MOTION: 1.00273791, ECCENTRICITY: 0.0001, INCLINATION: 0.05 }, "GEO"),
  sat(4, { INCLINATION: 97.5, MEAN_MOTION: 15.2 }, "LEO", "2030-001A"),
];
const profiles = new Float32Array(objs.length * STEPS);
buildSatrecs(objs).forEach((e, i) => profiles.set(exposureProfile(e, at, (STEPS * STEP_MIN) / 60, STEP_MIN), i * STEPS));
const cme = (level: "low" | "medium" | "high"): CmeEvent => ({
  id: "C1", start: "2024-05-08T05:36:00Z", speed: 1500, earth_directed: true, earth_arrival: null, sep_risk: { level, p: 0.1, model: "m" },
});

describe("fleetRisk", () => {
  it("ranks by exposure, places each satellite in a zone and skips later launches", () => {
    const rows = fleetRisk(objs, profiles, cme("high"), null);
    expect(rows.map((r) => r.idx)).toEqual([2, 1, 0]);
    expect(rows[0]).toMatchObject({ zone: "geo", level: "high" });
    expect(rows[0].fraction).toBeGreaterThan(0.99);
    expect(rows[1].zone).toBe("leoPolar");
    expect(rows[2].fraction).toBeLessThan(rows[1].fraction);
  });

  it("keeps every satellite low for a low-risk CME but still ordered", () => {
    const rows = fleetRisk(objs, profiles, cme("low"), null);
    expect(rows.every((r) => r.level === "low")).toBe(true);
    expect(rows[0].idx).toBe(2);
  });

  it("widens exposure with the storm Kp and returns nothing without a SEP risk", () => {
    const quiet = fleetRisk(objs, profiles, cme("medium"), null).find((r) => r.idx === 1)!;
    const storm = fleetRisk(objs, profiles, cme("medium"), 9).find((r) => r.idx === 1)!;
    expect(storm.fraction).toBeGreaterThan(quiet.fraction);
    expect(fleetRisk(objs, profiles, { ...cme("low"), sep_risk: null }, null)).toEqual([]);
  });
});

describe("helpers", () => {
  const storm = (start: string, kp_max: number | null, linked: string[] = []) => ({ id: start, start, kp_max, linked });

  it("uses only storms under way in the 24 h after launch for the proton window", () => {
    const own = storm("2024-05-10T15:00:00Z", 9, ["C1"]);
    expect(sepWindowKp(cme("high"), [own])).toBeNull();
    expect(sepWindowKp(cme("high"), [own, storm("2024-05-07T18:00:00Z", 6), storm("2024-05-09T03:00:00Z", 7)])).toBe(7);
    expect(sepWindowKp(cme("high"), [storm("2024-05-06T18:00:00Z", 8), storm("2024-05-08T06:00:00Z", null)])).toBeNull();
  });

  it("reports the strongest linked storm that starts after that window", () => {
    const storms = [
      storm("2024-05-10T15:00:00Z", 6, ["C1"]),
      storm("2024-05-11T15:00:00Z", 8.67, ["C1", "X"]),
      storm("2024-05-12T15:00:00Z", 9, ["X"]),
      storm("2024-05-08T20:00:00Z", 9, ["C1"]),
    ];
    expect(laterStormKp(cme("low"), storms)).toBe(8.67);
    expect(laterStormKp(cme("low"), [])).toBeNull();
  });

  it("maps regimes to zones", () => {
    expect(zoneOf("MEO", 1)).toBe("high");
    expect(zoneOf("LEO", 0.05)).toBe("leoShielded");
  });
});

describe("zoneHighlight", () => {
  const rows = [
    { idx: 0, fraction: 1, level: "low" as const, zone: "geo" as const },
    { idx: 2, fraction: 0.3, level: "low" as const, zone: "leoPolar" as const },
  ];
  it("colours every exposed satellite by its zone", () => {
    const h = zoneHighlight(3, rows, null);
    expect([...h.mask]).toEqual([1, 0, 1]);
    expect(h.colors).toEqual([ZONE_COLORS.geo, null, ZONE_COLORS.leoPolar]);
  });
  it("keeps only the open zone", () => {
    expect([...zoneHighlight(3, rows, "leoPolar").mask]).toEqual([0, 0, 1]);
  });
  it("has a colour per zone", () => {
    for (const z of ZONES) expect(ZONE_COLORS[z]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
