import type { RiskLevel } from "./api";

export const RISK_LABELS: Record<RiskLevel, string> = {
  0: "Sin riesgo",
  1: "Bajo",
  2: "Medio",
  3: "Alto",
};

export const RISK_COLORS: Record<RiskLevel, string> = {
  0: "#4b5563",
  1: "#3b82f6",
  2: "#f59e0b",
  3: "#ef4444",
};

/**
 * Tooltips honestos: cada nivel dice que se sabe y que no.
 * El nivel 3 no significa "va a caerse", significa "las condiciones del
 * entorno son las mas desfavorables de esta muestra".
 */
export const RISK_EXPLANATIONS: Record<RiskLevel, string> = {
  0: "Sin umbral de tormenta activado y fuera del cono Earth-directed.",
  1: "Hay actividad solar, pero las condiciones no alcanzan los umbrales de tormenta.",
  2: "Se cumple un umbral de tormenta (SYM-H <= -50 nT o AE >= 1000 nT).",
  3: "Tormenta activa y altitud de LEO, donde el drag es mas sensible.",
};

export function riskClass(level: RiskLevel): string {
  return ["risk-none", "risk-low", "risk-medium", "risk-high"][level] ?? "risk-none";
}

/** El score nunca es una prediccion: siempre se accompanya del motivo. */
export function isProbabilistic(): true {
  return true;
}

export function describeDataQuality(quality: string | undefined): string {
  switch (quality) {
    case "valid":
      return "Medido";
    case "null":
      return "Sin dato";
    case "low":
      return "Dato parcial";
    default:
      return "Desconocido";
  }
}