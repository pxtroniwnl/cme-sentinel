import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";
import { detectLang, format } from "./index";

describe("i18n", () => {
  it("en has exactly the same keys as es", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  });
  it("interpolates {n}", () => {
    expect(format("hace {n} h", { n: 14 })).toBe("hace 14 h");
    expect(format(es.ageHours, { n: 14 })).toBe("hace 14 h");
    expect(format(en.ageHours, { n: 14 })).toBe("14 h ago");
  });
  it("detects language", () => {
    expect(detectLang(null, "en-US")).toBe("en");
    expect(detectLang(null, "fr-FR")).toBe("es");
    expect(detectLang(null, undefined)).toBe("es");
    expect(detectLang("en", "es-ES")).toBe("en");
    expect(detectLang("xx", "en-GB")).toBe("en");
  });
});
