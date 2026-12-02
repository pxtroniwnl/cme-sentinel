const R_GAS = 8.314;
const M_O = 0.016;
const G0 = 9.80665;
const RE_KM = 6371;
const BASE_KM = 120;
export const QUIET_KP = 1;
export const F107_DEFAULT = 150;

export function exosphericTemperature(kp: number, f107 = F107_DEFAULT, f107Avg = F107_DEFAULT): number {
  const k = Math.min(Math.max(kp, 0), 9);
  return 379 + 3.24 * f107Avg + 1.3 * (f107 - f107Avg) + 28 * k + 0.03 * Math.exp(k);
}

export function scaleHeightKm(temperature: number, altKm: number): number {
  const g = G0 * (RE_KM / (RE_KM + altKm)) ** 2;
  return (R_GAS * temperature) / (M_O * g) / 1000;
}

export function dragFactor(kp: number, altKm: number, f107 = F107_DEFAULT): number {
  const h = Math.max(altKm, 200);
  const hq = scaleHeightKm(exosphericTemperature(QUIET_KP, f107, f107), h);
  const hs = scaleHeightKm(exosphericTemperature(kp, f107, f107), h);
  return Math.exp((h - BASE_KM) * (1 / hq - 1 / hs));
}
