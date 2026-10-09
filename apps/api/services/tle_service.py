from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import pandas as pd

from apps.api.core.config import Settings
from apps.api.services.parsing import iso_utc, to_utc

SOURCE = "gp_history"


@dataclass
class TleRecord:
    norad_id: int
    epoch: datetime
    line1: str | None
    line2: str | None
    mean_motion: float | None
    eccentricity: float | None
    inclination_deg: float | None
    periapsis_alt_km: float | None
    apogee_alt_km: float | None
    decay_date: str | None


class TleService:
    """Reads historical TLEs from one or more catalogue scopes.

    Scopes exist because a filtered download must not share a directory with
    the complete catalogue (see `scripts/fetch_gp_history.py --scope`). A
    filtered scope such as `gp_history_starlink/` therefore has to be declared
    explicitly, or the API would never see the data it just downloaded.

    When the same NORAD appears in more than one scope, the epoch closest to
    `at` wins -- not whichever scope happens to be listed first.
    """

    def __init__(self, settings: Settings):
        self._settings = settings
        self._bases = list(settings.gp_history_dirs)

    @property
    def available(self) -> bool:
        """True only when a scope actually holds Parquet parts.

        A directory existing is not enough: the collector creates `year=YYYY/`
        before the first batch is written, and an aborted download leaves an
        empty tree behind. Reporting that as available would tell the client
        the catalogue is ready when there is nothing to read.
        """
        return bool(self._partitions())

    def snapshot(self, at: datetime, norad_ids: list[int] | None = None) -> list[TleRecord]:
        if not self.available:
            return []
        at_ts = _as_utc(at)
        best: dict[int, TleRecord] = {}
        for path in self._partitions():
            try:
                df = pd.read_parquet(path)
            except Exception:
                continue
            if df.empty or "NORAD_CAT_ID" not in df.columns or "EPOCH" not in df.columns:
                continue
            epochs = pd.to_datetime(df["EPOCH"], utc=True, errors="coerce")
            norads = pd.to_numeric(df["NORAD_CAT_ID"], errors="coerce")
            keep = epochs.notna() & norads.notna()
            if norad_ids:
                keep &= norads.isin(norad_ids)
            elif norad_ids is None:
                keep &= epochs.dt.year == at_ts.year
            if not keep.any():
                continue
            candidates = pd.DataFrame(
                {"norad": norads[keep].astype("int64"), "delta": (epochs - at_ts).abs()[keep]}
            )
            for label in candidates.groupby("norad")["delta"].idxmin().tolist():
                record = self._to_record(df.loc[label], epoch=epochs.loc[label])
                if record is None:
                    continue
                current = best.get(record.norad_id)
                if current is None or abs(record.epoch - at_ts) < abs(current.epoch - at_ts):
                    best[record.norad_id] = record
        return sorted(best.values(), key=lambda r: r.norad_id)

    def _partitions(self) -> list[Path]:
        """Every `year=*/part-*.parquet` across every configured scope."""
        paths: list[Path] = []
        for base in self._bases:
            if not base.exists():
                continue
            paths.extend(sorted(base.glob("year=*/part-*.parquet")))
        return paths

    def nearest(self, norad_id: int, at: datetime, window_days: float = 7.0) -> TleRecord | None:
        """ADR-0004: TLE más cercano dentro de ±7 días del pico de la tormenta."""
        if not self.available:
            return None
        at_ts = _as_utc(at)
        candidates = self.snapshot(at, norad_ids=[norad_id])
        if not candidates:
            return None
        record = candidates[0]
        delta_days = abs((record.epoch - at_ts).total_seconds()) / 86400.0
        return record if delta_days <= window_days else None

    @staticmethod
    def _to_record(row, epoch: pd.Timestamp | None = None) -> TleRecord | None:
        norad = row.get("NORAD_CAT_ID")
        if norad is None:
            return None
        if epoch is None:
            epoch = to_utc(row.get("EPOCH"))
        if epoch is None or pd.isna(epoch):
            return None
        # `DECAY_DATE` activo es "" (string vacío), no NaN: parsearlo lo volvería NaT.
        decay_raw = row.get("DECAY_DATE")
        decay = None if decay_raw is None else str(decay_raw).strip()
        return TleRecord(
            norad_id=int(norad),
            epoch=epoch.to_pydatetime(),
            line1=row.get("TLE_LINE1") if "TLE_LINE1" in row else None,
            line2=row.get("TLE_LINE2") if "TLE_LINE2" in row else None,
            mean_motion=_f(row.get("MEAN_MOTION")),
            eccentricity=_f(row.get("ECCENTRICITY")),
            inclination_deg=_f(row.get("INCLINATION")),
            periapsis_alt_km=_f(row.get("PERIAPSIS_ALT")),
            apogee_alt_km=_f(row.get("APOGEE_ALT")),
            decay_date=decay or None,
        )


def record_to_dict(record: TleRecord, at: datetime | None = None) -> dict:
    out = {
        "norad_id": record.norad_id,
        "epoch": iso_utc(pd.Timestamp(record.epoch)),
        "line1": record.line1,
        "line2": record.line2,
        "mean_motion": record.mean_motion,
        "eccentricity": record.eccentricity,
        "inclination_deg": record.inclination_deg,
        "periapsis_alt_km": record.periapsis_alt_km,
        "apogee_alt_km": record.apogee_alt_km,
        "decay_date": record.decay_date,
        "tle_source": SOURCE,
    }
    if at is not None:
        out["delta_days_to_epoch"] = round(
            abs((record.epoch - _as_utc(at)).total_seconds()) / 86400.0, 3
        )
    return out


def _f(value) -> float | None:
    if value is None:
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return None if pd.isna(num) else num


def _as_utc(value: datetime) -> pd.Timestamp:
    if value.tzinfo is None:
        return pd.Timestamp(value).tz_localize("UTC")
    return pd.Timestamp(value).tz_convert("UTC")


def satellite_catalog(settings: Settings, limit: int | None = None) -> list[dict]:
    """`psatcat.tsv` (JCAT) es texto fijo: se parsea por columnas posicionales."""
    path: Path = settings.satellite_catalog
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8", errors="replace") as fh:
        rows: list[dict] = []
        header: list[str] | None = None
        for raw in fh:
            line = raw.rstrip("\n").rstrip("\r")
            if not line.strip():
                continue
            if line.startswith("#"):
                if header is None and "\tJCAT" in line:
                    header = line.lstrip("#").split("\t")
                continue
            fields = line.split("\t")
            values = [f.strip() for f in fields]
            if header is not None and len(values) == len(header):
                rec = dict(zip(header, values, strict=True))
            else:
                rec = {"JCAT": values[0], "Name": values[2] if len(values) > 2 else ""}
            if not rec.get("JCAT", "").startswith("S"):
                continue
            rows.append(
                {
                    "satnum": rec.get("JCAT", "").strip(),
                    "name": rec.get("Name", "").strip(),
                    "classification": rec.get("Class", "").strip(),
                    "category": rec.get("Category", "").strip(),
                    "program": rec.get("Program", "").strip(),
                    "result": rec.get("Result", "").strip(),
                    "last_launch": rec.get("LDate", "").strip(),
                    "inclination_deg": _f(rec.get("UNInc")),
                    "perigee_km": _f(rec.get("UNPerigee")),
                    "apogee_km": _f(rec.get("UNApogee")),
                    "period_min": _f(rec.get("UNPeriod")),
                    "source": "Gunter's Space Page (psatcat)",
                }
            )
    return rows[:limit] if limit else rows
