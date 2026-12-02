export type Kind = "measured" | "physics" | "statistical" | "rule" | "curated";

export type Source = { label: string; kinds: Kind[]; url: string };

export const REPORT_URL = "https://github.com/pxtroniwnl/cme-sentinel/blob/main/notebooks/10_informe_final.md";

export const SOURCES = {
  satPosition: { label: "CelesTrak + SGP4", kinds: ["measured", "physics"], url: "https://celestrak.org/NORAD/elements/" },
  orbitClass: { label: "CelesTrak", kinds: ["rule"], url: "https://celestrak.org/satcat/" },
  solarWind: { label: "NOAA SWPC", kinds: ["measured"], url: "https://www.swpc.noaa.gov/products/real-time-solar-wind" },
  kp: { label: "NOAA SWPC", kinds: ["measured"], url: "https://www.swpc.noaa.gov/products/planetary-k-index" },
  protons: { label: "NOAA SWPC", kinds: ["measured"], url: "https://www.swpc.noaa.gov/products/goes-proton-flux" },
  noaaScales: { label: "NOAA", kinds: ["rule"], url: "https://www.swpc.noaa.gov/noaa-scales-explanation" },
  donki: { label: "NASA DONKI", kinds: ["curated"], url: "https://ccmc.gsfc.nasa.gov/tools/DONKI/" },
  enlil: { label: "WSA-Enlil", kinds: ["physics"], url: "https://ccmc.gsfc.nasa.gov/models/WSA-ENLIL~5.0/" },
  sepModel: { label: "SEP v2", kinds: ["statistical"], url: REPORT_URL },
  dragRisk: { label: "NOAA G", kinds: ["rule"], url: "https://www.swpc.noaa.gov/noaa-scales-explanation" },
  radiationRisk: { label: "NOAA S + SEP v2", kinds: ["rule", "statistical"], url: REPORT_URL },
  helio: { label: "CME Sentinel", kinds: ["physics"], url: "https://ccmc.gsfc.nasa.gov/tools/DONKI/" },
  flareAlert: { label: "Alerta por fulguración", kinds: ["statistical"], url: "https://github.com/pxtroniwnl/cme-sentinel/blob/main/notebooks/12_alerta_fulguracion.ipynb" },
  dragModel: { label: "Jacchia (aprox.)", kinds: ["physics"], url: "https://github.com/pxtroniwnl/cme-sentinel/blob/main/frontend/src/lib/drag.ts" },
  exposure: { label: "Dipolo L ≥ 4", kinds: ["physics"], url: "https://github.com/pxtroniwnl/cme-sentinel/blob/main/notebooks/08_exposicion_orbital.ipynb" },
} satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;

export const SOURCE_IDS = Object.keys(SOURCES) as SourceId[];

export const PORTALS: SourceId[] = ["satPosition", "solarWind", "donki"];
export const MODELS: SourceId[] = ["satPosition", "enlil", "sepModel", "flareAlert", "exposure", "dragModel", "noaaScales", "helio"];
