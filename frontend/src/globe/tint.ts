import { Cartesian3, Color, CustomShader, UniformType } from "cesium";
import type { Regime } from "../data/types";
import { REGIME_COLORS } from "./regimes";

export const TINT_STRENGTH = 0.75;

export const TINT_GLSL = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  float t = clamp(fsInput.attributes.tint, 0.0, 1.0) * u_strength;
  vec3 regime = czm_srgbToLinear(u_regime);
  float l = min(dot(material.diffuse + material.specular, vec3(0.2126, 0.7152, 0.0722)), 1.0);
  material.diffuse = mix(material.diffuse, regime * (0.35 + 0.9 * l), t);
  material.specular = mix(material.specular, vec3(0.04), t);
}
`;

const cache = new Map<Regime, CustomShader>();

export function regimeVector(regime: Regime): Cartesian3 {
  const c = Color.fromCssColorString(REGIME_COLORS[regime] ?? REGIME_COLORS.UNKNOWN);
  return new Cartesian3(c.red, c.green, c.blue);
}

export function tintShader(regime: Regime): CustomShader {
  let s = cache.get(regime);
  if (!s) {
    s = new CustomShader({
      uniforms: {
        u_regime: { type: UniformType.VEC3, value: regimeVector(regime) },
        u_strength: { type: UniformType.FLOAT, value: TINT_STRENGTH },
      },
      fragmentShaderText: TINT_GLSL,
    });
    cache.set(regime, s);
  }
  return s;
}
