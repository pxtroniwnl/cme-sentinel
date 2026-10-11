export type RiskLevel = 0 | 1 | 2 | 3;

export interface CmeAnalysis {
  latitude: number | null;
  longitude: number | null;
  half_angle: number | null;
  speed_kms: number | null;
  type: string | null;
  feature_code: string | null;
  measurement_technique: string | null;
  note: string | null;
  link: string | null;
}

export interface CmeEvent {
  activity_id: string;
  start_time: string;
  source_location: string | null;
  earth_directed: boolean;
  gst_ids: string[];
  analysis: CmeAnalysis | null;
  analyses_count: number;
  source: string;
}

export interface CmeListResponse {
  count: number;
  items: CmeEvent[];
}

export interface OmniPoint {
  time: string;
  sym_h: number | null;
  bz_gsm_min: number | null;
  ae_index_max: number | null;
  flow_speed: number | null;
  pr_flx_10_max: number | null;
  pr_flx_30_max: number | null;
  proton_data_quality: "valid" | "null" | "low" | "unknown";
  is_storm: boolean;
}

export interface OmniRangeResponse {
  count: number;
  stride_hours: number;
  truncated: boolean;
  items: OmniPoint[];
}

export interface StormWindow {
  start: string;
  end: string;
  duration_hours: number;
  min_sym_h: number | null;
  max_ae_index: number | null;
  min_bz_gsm: number | null;
  triggered_by: string[];
}

export interface SatellitePosition {
  norad_id: number;
  epoch: string;
  latitude_deg: number | null;
  longitude_deg: number | null;
  altitude_km: number | null;
  tle_source: string;
}

export interface TleSnapshotItem {
  norad_id: number;
  epoch: string;
  line1: string | null;
  line2: string | null;
  mean_motion: number | null;
  eccentricity: number | null;
  inclination_deg: number | null;
  apogee_alt_km: number | null;
  periapsis_alt_km: number | null;
  decay_date: string | null;
  tle_source: string;
  delta_days_to_epoch: number;
}

export interface TleSnapshotResponse {
  count: number;
  at: string;
  items: TleSnapshotItem[];
  source: string;
  notes: string[];
}

export interface RiskLayer {
  level: RiskLevel;
  probabilistic: boolean;
  reason: string | null;
  factors: Record<string, unknown>;
  data_quality: Record<string, string>;
}

export interface TleTrace {
  tle_source: string;
  tle_epoch: string;
  delta_days_to_tle: number;
}

export interface SatelliteRisk {
  norad_id: number;
  level: RiskLevel;
  drag: RiskLayer;
  sep: RiskLayer;
  angular_separation_deg: number | null;
  altitude_km: number | null;
  tle_trace: TleTrace | null;
}

export interface RiskResponse {
  cme: {
    activity_id: string;
    start_time: string;
    earth_directed: boolean;
    cone: {
      latitude: number | null;
      longitude: number | null;
      half_angle: number | null;
      speed_kms: number | null;
    };
  };
  arrival_window: {
    min: string;
    max: string;
    velocity_min_kms: number | null;
    velocity_max_kms: number | null;
    angle_uncertainty_deg: number;
  };
  geomagnetic_context: {
    min_sym_h: number | null;
    max_ae_index: number | null;
    min_bz_gsm: number | null;
    storm_hours: number;
    sampled_hours: number;
  };
  satellites: SatelliteRisk[];
  sep_layer: RiskLayer;
  disclaimer: string;
  sources: string[];
}

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export type Mode = "divulgativo" | "investigacion";

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, params: Record<string, string>, mode: Mode): Promise<T> {
  const url = new URL(path, BASE);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const headers: Record<string, string> = {};
  if (mode === "investigacion") {
    headers["X-Research-Mode"] = "true";
  }
  const response = await fetch(url, { headers });
  if (!response.ok) {
    const body = await response.text();
    throw new ApiError(`${response.status} ${path}: ${body.slice(0, 200)}`, response.status);
  }
  return (await response.json()) as T;
}

export const api = {
  health: (mode: Mode) => request<{ status: string }>("/health", {}, mode),

  cmes: (start: string, end: string, earthDirectedOnly: boolean, mode: Mode) =>
    request<CmeListResponse>(
      "/api/cmes",
      {
        start,
        end,
        earth_directed_only: String(earthDirectedOnly),
        limit: "200",
      },
      mode,
    ),

  omniRange: (start: string, end: string, strideHours: number, mode: Mode) =>
    request<OmniRangeResponse>(
      "/api/omni/range",
      { start, end, stride_hours: String(strideHours), max_points: "5000" },
      mode,
    ),

  storms: (start: string, end: string, mode: Mode) =>
    request<{ count: number; items: StormWindow[] }>("/api/omni/storms", { start, end }, mode),

  positions: (at: string, noradIds: number[] | null, mode: Mode) =>
    request<{ count: number; items: SatellitePosition[] }>(
      "/api/satellites/positions",
      { at, ...(noradIds?.length ? { norad_ids: noradIds.join(",") } : {}) },
      mode,
    ),

  tleSnapshot: (at: string, mode: Mode) =>
    request<TleSnapshotResponse>("/api/tles/snapshot", { at, limit: "2000" }, mode),

  risk: (activityId: string, mode: Mode) =>
    request<RiskResponse>(`/api/risk/cme/${encodeURIComponent(activityId)}`, {}, mode),
};

export { ApiError };