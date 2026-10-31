export const CASE_IDS = ["gannon-2024", "starlink-2022", "st-patrick-2015", "sep-2017", "oct-2024", "jul-2012"] as const;

export type CaseId = (typeof CASE_IDS)[number];

export type Route = "landing" | "visor";

export const routeOf = (pathname: string): Route =>
  /^\/visor(\/|$)/.test(pathname) ? "visor" : "landing";

export function parseCaso(search: string): CaseId | null {
  const v = new URLSearchParams(search).get("caso");
  return (CASE_IDS as readonly string[]).includes(v ?? "") ? (v as CaseId) : null;
}

export function parseSat(search: string): number | null {
  const v = new URLSearchParams(search).get("sat");
  return v && /^\d{1,9}$/.test(v) ? Number(v) : null;
}
