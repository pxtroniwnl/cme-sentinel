from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

import pandas as pd

from apps.api.core.config import Settings
from apps.api.services.parsing import finite_or_none, iso_utc, iter_partitions

SOURCE_DATASET = "OMNI_HRO_5MIN"
SOURCE_ENDPOINT = "https://cdaweb.gsfc.nasa.gov/hapi"

STORM_SYM_H_NT = -50.0
STORM_AE_MAX_NT = 1000.0


@dataclass
class OmniPoint:
    time: datetime
    sym_h: float | None
    sym_d: float | None
    bz_gsm_min: float | None
    ae_index_max: float | None
    al_index_max: float | None
    au_index_max: float | None
    flow_speed: float | None
    density: float | None
    pressure: float | None
    mach_number: float | None
    pr_flx_10_max: float | None
    pr_flx_30_max: float | None
    pr_flx_60_max: float | None
    proton_data_quality: str

    @property
    def is_storm(self) -> bool:
        return is_storm(self.sym_h, self.ae_index_max)


def is_storm(sym_h: float | None, ae_max: float | None) -> bool:
    """OMNI no tiene `Dst` ni `Kp`: los umbrales son SYM_H / AE_INDEX_max."""
    if sym_h is not None and sym_h <= STORM_SYM_H_NT:
        return True
    return ae_max is not None and ae_max >= STORM_AE_MAX_NT


def _proton_quality(v10, v30, v60) -> str:
    values = [v for v in (v10, v30, v60) if v is not None]
    if not values:
        return "null"
    return "valid"


class OmniService:
    def __init__(self, settings: Settings):
        self._settings = settings
        self._base = settings.omni_dir

    @property
    def available(self) -> bool:
        return self._base.exists()

    def read_range(
        self,
        start: datetime,
        end: datetime,
        max_points: int | None = None,
        stride_hours: int | None = None,
    ) -> list[OmniPoint]:
        if not self.available:
            return []
        start_ts, end_ts = _as_utc(start), _as_utc(end)
        limit = max_points or self._settings.omni_max_points
        stride = max(1, stride_hours or self._settings.omni_default_stride_hours)

        frames: list[pd.DataFrame] = []
        for path in iter_partitions(self._base, start_ts.year, end_ts.year):
            try:
                df = pd.read_parquet(path)
            except Exception:
                continue
            if df.empty or "EPOCH" not in df.columns:
                continue
            stamps = pd.to_datetime(df["EPOCH"], utc=True, errors="coerce")
            mask = stamps.between(start_ts, end_ts)
            if mask.any():
                frames.append(df[mask].assign(_ts=stamps[mask]))

        if not frames:
            return []
        combined = pd.concat(frames, ignore_index=True).sort_values("_ts")
        if stride > 1:
            combined = combined.iloc[::stride]

        points = [self._to_point(row) for _, row in combined.iterrows()]
        if len(points) > limit:
            points = points[:limit]
        return points

    def storm_windows(
        self,
        start: datetime,
        end: datetime,
        min_hours: int = 2,
    ) -> list[dict]:
        points = self.read_range(
            start, end, max_points=self._settings.omni_max_points, stride_hours=1
        )
        windows: list[dict] = []
        current: list[OmniPoint] = []
        for point in points:
            if point.is_storm:
                current.append(point)
            elif current:
                window = _window_to_dict(current, min_hours)
                if window is not None:
                    windows.append(window)
                current = []
        if current:
            window = _window_to_dict(current, min_hours)
            if window is not None:
                windows.append(window)
        return windows

    @staticmethod
    def _to_point(row) -> OmniPoint:
        v10 = finite_or_none(row.get("PR-FLX_10_max"))
        v30 = finite_or_none(row.get("PR-FLX_30_max"))
        v60 = finite_or_none(row.get("PR-FLX_60_max"))
        return OmniPoint(
            time=row["_ts"].to_pydatetime(),
            sym_h=finite_or_none(row.get("SYM_H")),
            sym_d=finite_or_none(row.get("SYM_D")),
            bz_gsm_min=finite_or_none(row.get("BZ_GSM_min")),
            ae_index_max=finite_or_none(row.get("AE_INDEX_max")),
            al_index_max=finite_or_none(row.get("AL_INDEX_max")),
            au_index_max=finite_or_none(row.get("AU_INDEX_max")),
            flow_speed=finite_or_none(row.get("flow_speed")),
            density=finite_or_none(row.get("proton_density")),
            pressure=finite_or_none(row.get("Pressure")),
            mach_number=finite_or_none(row.get("Mach_num")),
            pr_flx_10_max=v10,
            pr_flx_30_max=v30,
            pr_flx_60_max=v60,
            proton_data_quality=_proton_quality(v10, v30, v60),
        )


def _window_to_dict(points: list[OmniPoint], min_hours: int) -> dict | None:
    if not points:
        return None
    span_h = (points[-1].time - points[0].time).total_seconds() / 3600.0
    if span_h < min_hours:
        return None
    sym_hs = [p.sym_h for p in points if p.sym_h is not None]
    ae = [p.ae_index_max for p in points if p.ae_index_max is not None]
    bz = [p.bz_gsm_min for p in points if p.bz_gsm_min is not None]
    return {
        "start": iso_utc(pd.Timestamp(points[0].time)),
        "end": iso_utc(pd.Timestamp(points[-1].time)),
        "duration_hours": round(span_h, 2),
        "min_sym_h": min(sym_hs) if sym_hs else None,
        "max_ae_index": max(ae) if ae else None,
        "min_bz_gsm": min(bz) if bz else None,
        "triggered_by": _triggered_by(min(sym_hs) if sym_hs else None, max(ae) if ae else None),
    }


def _triggered_by(min_sym_h: float | None, max_ae: float | None) -> list[str]:
    out: list[str] = []
    if min_sym_h is not None and min_sym_h <= STORM_SYM_H_NT:
        out.append("sym_h_le_-50")
    if max_ae is not None and max_ae >= STORM_AE_MAX_NT:
        out.append("ae_index_max_ge_1000")
    return out


def point_to_dict(point: OmniPoint) -> dict:
    return {
        "time": iso_utc(pd.Timestamp(point.time)),
        "sym_h": point.sym_h,
        "sym_d": point.sym_d,
        "bz_gsm_min": point.bz_gsm_min,
        "ae_index_max": point.ae_index_max,
        "al_index_max": point.al_index_max,
        "au_index_max": point.au_index_max,
        "flow_speed": point.flow_speed,
        "proton_density": point.density,
        "pressure": point.pressure,
        "mach_number": point.mach_number,
        "pr_flx_10_max": point.pr_flx_10_max,
        "pr_flx_30_max": point.pr_flx_30_max,
        "pr_flx_60_max": point.pr_flx_60_max,
        "proton_data_quality": point.proton_data_quality,
        "is_storm": point.is_storm,
    }


def _as_utc(value: datetime) -> pd.Timestamp:
    if value.tzinfo is None:
        return pd.Timestamp(value).tz_localize("UTC")
    return pd.Timestamp(value).tz_convert("UTC")
