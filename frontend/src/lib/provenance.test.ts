import { describe, expect, it } from "vitest";
import { en } from "../i18n/en";
import { es } from "../i18n/es";
import { MODELS, PORTALS, SOURCE_IDS, SOURCES } from "./provenance";

describe("provenance registry", () => {
  it("has texts in both languages for every source and kind", () => {
    for (const id of SOURCE_IDS) {
      for (const part of ["name", "what", "updates", "limit"]) {
        const key = `src_${id}_${part}`;
        expect(es[key as keyof typeof es], key).toBeTruthy();
        expect(en[key as keyof typeof en], key).toBeTruthy();
      }
      for (const k of SOURCES[id].kinds) expect(es[`kind_${k}` as keyof typeof es]).toBeTruthy();
    }
  });

  it("links every source to an https page and lists known ids", () => {
    for (const id of SOURCE_IDS) expect(SOURCES[id].url).toMatch(/^https:\/\/\S+$/);
    for (const id of [...PORTALS, ...MODELS]) expect(SOURCE_IDS).toContain(id);
  });
});
