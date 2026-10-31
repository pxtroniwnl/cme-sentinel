import { describe, expect, it } from "vitest";
import { Color } from "cesium";
import { REGIME_COLORS } from "./regimes";
import { regimeVector, TINT_GLSL, tintShader } from "./tint";

describe("tintShader", () => {
  it("reutiliza un shader por régimen", () => {
    expect(tintShader("LEO")).toBe(tintShader("LEO"));
    expect(tintShader("LEO")).not.toBe(tintShader("GEO"));
  });

  it("usa el color del régimen y el atributo _TINT", () => {
    const c = Color.fromCssColorString(REGIME_COLORS.GEO);
    const v = regimeVector("GEO");
    expect([v.x, v.y, v.z]).toEqual([c.red, c.green, c.blue]);
    expect(tintShader("GEO").uniforms.u_regime.value).toEqual(v);
    expect(TINT_GLSL).toContain("fsInput.attributes.tint");
  });
});
