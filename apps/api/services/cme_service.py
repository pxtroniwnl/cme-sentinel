from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timezone

import pandas as pd

from apps.api.core.config import Settings
from apps.api.services.parsing import as_iterable, iso_utc, iter_partitions, to_utc

SOURCE_ENDPOINT = "https://api.swpc.nasa.gov/DONKI"


@dataclass
class CmeAnalysis:
    latitude: float | None = None
    longitude: float | None = None
    half_angle: float | None = None
    speed_kms: float | None = None
    type: str | None = None
    feature_code: str | None = None
    measurement_technique: str | None = None
    speed_measured_at_height: float | None = None
    is_most_accurate: bool = False
    note: str | None = None
    link: str | None = None


@dataclass
class CmeEvent:
    activity_id: str
    start_time: datetime
    submission_time: datetime | None = None
    source_location: str | None = None
    active_region_num: str | None = None
    note: str | None = None
    link: str | None = None
    analyses: list[CmeAnalysis] = field(default_factory=list)
    gst_ids: list[str] = field(default_factory=list)

    @property
    def best_analysis(self) -> CmeAnalysis | None:
        if not self.analyses:
            return None
        for a in self.analyses:
            if a.is_most_accurate:
                return a
        return self.analyses[0]


def _parse_analyses(raw) -> list[CmeAnalysis]:
    """`cmeAnalyses` llega como JSON *string* en los Parquet de DONKI."""
    if raw is None:
        return []
    payload = raw
    if isinstance(payload, (bytes, bytearray)):
        payload = payload.decode("utf-8", errors="replace")
    if isinstance(payload, str):
        text = payload.strip()
        if not text:
            return []
        try:
            payload = json.loads(text)
        except json.JSONDecodeError:
            return []
    if not isinstance(payload, list):
        return []

    out: list[CmeAnalysis] = []
    for item in payload:
        if not isinstance(item, dict):
            continue
        out.append(
            CmeAnalysis(
                latitude=_num(item.get("latitude")),
                longitude=_num(item.get("longitude")),
                half_angle=_num(item.get("halfAngle")),
                speed_kms=_num(item.get("speed")),
                type=item.get("type"),
                feature_code=item.get("featureCode"),
                measurement_technique=item.get("measurementTechnique"),
                speed_measured_at_height=_num(item.get("speedMeasuredAtHeight")),
                is_most_accurate=bool(item.get("isMostAccurate", False)),
                note=item.get("note"),
                link=item.get("link"),
            )
        )
    return out


def _num(value) -> float | None:
    if value is None:
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return None if pd.isna(num) else num


class CmeService:
    def __init__(self, settings: Settings):
        self._settings = settings
        self._base = settings.donki_dir / "CME"
        self._gst_base = settings.donki_dir / "GST"
        self._gst_index: dict[str, str] | None = None

    @property
    def available(self) -> bool:
        return self._base.exists()

    def _gst_cme_map(self, start_year: int, end_year: int) -> dict[str, str]:
        """Cadena causal DONKI: `GST.linked_activity_ids` -> CME IDs."""
        if self._gst_index is not None:
            return self._gst_index
        index: dict[str, str] = {}
        if self._gst_base.exists():
            for path in iter_partitions(self._gst_base, start_year, end_year):
                try:
                    df = pd.read_parquet(path, columns=["gstID", "linked_activity_ids"])
                except Exception:
                    continue
                for _, row in df.iterrows():
                    gst_id = row.get("gstID")
                    if not gst_id:
                        continue
                    for linked in as_iterable(row.get("linked_activity_ids")):
                        linked_id = str(linked)
                        if "-CME-" in linked_id:
                            index.setdefault(linked_id, str(gst_id))
        self._gst_index = index
        return index

    def invalidate(self) -> None:
        self._gst_index = None

    def list_cmes(
        self,
        start: datetime,
        end: datetime,
        earth_directed_only: bool = False,
        limit: int = 500,
    ) -> list[CmeEvent]:
        if not self.available:
            return []
        start_utc, end_utc = _as_utc(start), _as_utc(end)
        frames: list[pd.DataFrame] = []
        for path in iter_partitions(self._base, start_utc.year, end_utc.year):
            try:
                df = pd.read_parquet(path)
            except Exception:
                continue
            if df.empty or "startTime" not in df.columns:
                continue
            stamps = pd.to_datetime(df["startTime"], utc=True, errors="coerce", format="mixed")
            mask = stamps.between(start_utc, end_utc)
            if mask.any():
                frames.append(df[mask])
        if not frames:
            return []

        combined = pd.concat(frames, ignore_index=True)
        gst_map = self._gst_cme_map(start_utc.year, end_utc.year)

        events: list[CmeEvent] = []
        for _, row in combined.iterrows():
            start_time = to_utc(row.get("startTime"))
            if start_time is None:
                continue
            activity_id = str(row.get("activityID") or "")
            events.append(
                CmeEvent(
                    activity_id=activity_id,
                    start_time=start_time.to_pydatetime(),
                    submission_time=to_utc(row.get("submissionTime")),
                    source_location=row.get("sourceLocation"),
                    active_region_num=(
                        None
                        if row.get("activeRegionNum") is None
                        else str(row.get("activeRegionNum"))
                    ),
                    note=row.get("note"),
                    link=row.get("link"),
                    analyses=_parse_analyses(row.get("cmeAnalyses")),
                    gst_ids=[gst_map[activity_id]] if activity_id in gst_map else [],
                )
            )

        events.sort(key=lambda e: e.start_time)
        if earth_directed_only:
            events = [e for e in events if earth_directed(e)]
        return events[:limit]

    def get_cme(self, activity_id: str) -> CmeEvent | None:
        """Busca un CME por id acotando por año.

        Los ids de DONKI embeben la fecha (`2022-02-11T01:36:00-CME-001`).
        Sin acotar, `list_cmes` recorrería de 1990 a 2100 y leería todas las
        particiones: ~15 años de Parquet para devolver un solo evento.
        """
        year = _year_from_activity_id(activity_id)
        if year is None:
            for event in self.list_cmes(_far_past(), _far_future(), limit=10**6):
                if event.activity_id == activity_id:
                    return event
            return None

        for candidate_year in (year - 1, year, year + 1):
            start = datetime(candidate_year, 1, 1, tzinfo=timezone.utc)
            end = datetime(candidate_year, 12, 31, 23, 59, 59, tzinfo=timezone.utc)
            for event in self.list_cmes(start, end, limit=10**6):
                if event.activity_id == activity_id:
                    return event
        return None


def _year_from_activity_id(activity_id: str) -> int | None:
    head = activity_id.split("-", 1)[0]
    if len(head) < 4 or not head[:4].isdigit():
        return None
    return int(head[:4])


def earth_directed(event: CmeEvent, margin_deg: float = 0.0) -> bool:
    """DONKI no expone `isEarthDirected`: se deriva de la geometría del cono."""
    from cme_sentinel_core.cone.earth_directed import is_earth_directed
    from cme_sentinel_core.cone.models import ConeGeometry

    analysis = event.best_analysis
    if analysis is None:
        return False
    if analysis.latitude is None or analysis.longitude is None:
        return False
    if analysis.half_angle is None:
        return False
    cone = ConeGeometry(
        latitude_deg=analysis.latitude,
        longitude_deg=analysis.longitude,
        half_angle_deg=analysis.half_angle,
        speed_kms=analysis.speed_kms or 0.0,
    )
    return is_earth_directed(cone, margin_deg=margin_deg)


def cme_to_dict(event: CmeEvent) -> dict:
    analysis = event.best_analysis
    return {
        "activity_id": event.activity_id,
        "start_time": iso_utc(pd.Timestamp(event.start_time)),
        "submission_time": iso_utc(event.submission_time) if event.submission_time else None,
        "source_location": event.source_location,
        "active_region_num": event.active_region_num,
        "note": event.note,
        "link": event.link,
        "gst_ids": event.gst_ids,
        "earth_directed": earth_directed(event) if analysis else False,
        "analysis": None
        if analysis is None
        else {
            "latitude": analysis.latitude,
            "longitude": analysis.longitude,
            "half_angle": analysis.half_angle,
            "speed_kms": analysis.speed_kms,
            "type": analysis.type,
            "feature_code": analysis.feature_code,
            "measurement_technique": analysis.measurement_technique,
            "speed_measured_at_height": analysis.speed_measured_at_height,
            "note": analysis.note,
            "link": analysis.link,
        },
        "analyses_count": len(event.analyses),
        "source": "DONKI",
        "source_endpoint": SOURCE_ENDPOINT,
    }


def _as_utc(value: datetime) -> pd.Timestamp:
    if value.tzinfo is None:
        return pd.Timestamp(value).tz_localize("UTC")
    return pd.Timestamp(value).tz_convert("UTC")


def _far_past() -> datetime:
    return datetime(1990, 1, 1, tzinfo=timezone.utc)


def _far_future() -> datetime:
    return datetime(2100, 1, 1, tzinfo=timezone.utc)
