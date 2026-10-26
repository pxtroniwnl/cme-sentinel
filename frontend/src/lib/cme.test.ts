import { describe, expect, it } from "vitest";
import type { CmeEvent } from "../data/types";
import { headingToEarth } from "./cme";

const now = new Date("2026-10-26T12:00:00Z");
const cme = (id: string, earth_directed: boolean, earth_arrival: string | null): CmeEvent => ({
  id,
  start: "2026-10-25T00:00Z",
  speed: 800,
  earth_directed,
  earth_arrival,
});

describe("headingToEarth", () => {
  it("solo las dirigidas a la Tierra con llegada futura, la más próxima primero", () => {
    const out = headingToEarth(
      [
        cme("a", true, "2026-10-28T10:00Z"),
        cme("b", true, "2026-10-26T11:00Z"),
        cme("c", false, "2026-10-27T10:00Z"),
        cme("d", true, null),
        cme("e", true, "2026-10-27T03:00Z"),
      ],
      now,
    );
    expect(out.map((c) => c.id)).toEqual(["e", "a"]);
  });
});
