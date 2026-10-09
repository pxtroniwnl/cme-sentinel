from __future__ import annotations

import datetime as dt
from dataclasses import dataclass

from cme_sentinel_core.propagation.sgp4 import propagate_tle

from apps.api.core.config import Settings
from apps.api.services.parsing import to_utc
from apps.api.services.tle_service import TleService


@dataclass
class SatellitePosition:
    norad_id: int
    latitude_deg: float | None
    longitude_deg: float | None
    altitude_km: float | None
    epoch: dt.datetime | None
    tle_epoch: dt.datetime | None
    tle_source: str | None
    delta_days_to_tle: float | None
    propagated: bool
    error: str | None


class OrbitService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._tles = TleService(settings)

    def positions_at(
        self, at: dt.datetime, norad_ids: list[int] | None = None, limit: int = 500
    ) -> list[SatellitePosition]:
        at_ts = to_utc(at)
        records = self._tles.snapshot(at_ts, norad_ids=norad_ids)
        if norad_ids is None:
            records = records[:limit]

        result: list[SatellitePosition] = []
        for rec in records:
            if rec.line1 is None or rec.line2 is None:
                result.append(
                    SatellitePosition(
                        norad_id=rec.norad_id,
                        latitude_deg=None,
                        longitude_deg=None,
                        altitude_km=None,
                        epoch=at_ts,
                        tle_epoch=rec.epoch,
                        tle_source="gp_history",
                        delta_days_to_tle=(at_ts - rec.epoch).total_seconds() / 86400.0,
                        propagated=False,
                        error="Missing TLE lines",
                    )
                )
                continue
            gp, err = propagate_tle(rec.line1, rec.line2, at_ts)
            if gp is None:
                result.append(
                    SatellitePosition(
                        norad_id=rec.norad_id,
                        latitude_deg=None,
                        longitude_deg=None,
                        altitude_km=None,
                        epoch=at_ts,
                        tle_epoch=rec.epoch,
                        tle_source="gp_history",
                        delta_days_to_tle=(at_ts - rec.epoch).total_seconds() / 86400.0,
                        propagated=False,
                        error=str(err) if err else "SGP4 failed",
                    )
                )
                continue
            result.append(
                SatellitePosition(
                    norad_id=rec.norad_id,
                    latitude_deg=float(gp.lat),
                    longitude_deg=float(gp.lon),
                    altitude_km=float(gp.alt_km),
                    epoch=at_ts,
                    tle_epoch=rec.epoch,
                    tle_source="gp_history",
                    delta_days_to_tle=(at_ts - rec.epoch).total_seconds() / 86400.0,
                    propagated=True,
                    error=None,
                )
            )
        return result
