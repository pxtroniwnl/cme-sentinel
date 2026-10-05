from __future__ import annotations

import json
from pathlib import Path

import pandas as pd


def write_cme_parquet(path: Path, events: list[dict]) -> Path:
    rows = []
    for event in events:
        rows.append(
            {
                "activityID": event["activity_id"],
                "startTime": event["start_time"],
                "submissionTime": event.get("submission_time"),
                "sourceLocation": event.get("source_location", "SOHO LASCO C2"),
                "activeRegionNum": event.get("active_region_num"),
                "note": event.get("note"),
                "link": f"https://test.invalid/{event['activity_id']}",
                "cmeAnalyses_count": len(event.get("analyses", [])),
                # El gotcha: en los Parquet reales esto es un JSON *string*.
                "cmeAnalyses": json.dumps(event.get("analyses", [])),
                "linked_activity_ids": None,
                "source_endpoint": "https://api.swpc.nasa.gov/DONKI",
            }
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(rows)
    df.to_parquet(path, index=False)
    return path


def write_gst_parquet(path: Path, rows: list[dict]) -> Path:
    records = []
    for row in rows:
        records.append(
            {
                "gstID": row["gst_id"],
                "startTime": row["start_time"],
                "linked_activity_ids": row.get("linked_activity_ids"),
                "source_endpoint": "https://api.swpc.nasa.gov/DONKI",
            }
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(records).to_parquet(path, index=False)
    return path


def write_omni_parquet(path: Path, hours: list[dict]) -> Path:
    rows = []
    for hour_data in hours:
        rows.append(
            {
                "EPOCH": hour_data["epoch"],
                "SYM_H": hour_data.get("sym_h"),
                "SYM_D": None,
                "BZ_GSM_min": hour_data.get("bz"),
                "AE_INDEX_max": hour_data.get("ae"),
                "AL_INDEX_max": None,
                "AU_INDEX_max": None,
                "flow_speed": 400.0,
                "proton_density": 5.0,
                "Pressure": 2.0,
                "Mach_num": 8.0,
                "PR-FLX_10_max": hour_data.get("p10"),
                "PR-FLX_30_max": hour_data.get("p30"),
                "PR-FLX_60_max": None,
            }
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(rows).to_parquet(path, index=False)
    return path


def write_gp_history_parquet(path: Path, rows: list[dict]) -> Path:
    records = []
    for row in rows:
        records.append(
            {
                "NORAD_CAT_ID": row["norad_id"],
                "EPOCH": row["epoch"],
                "TLE_LINE1": row.get("line1"),
                "TLE_LINE2": row.get("line2"),
                "MEAN_MOTION": row.get("mean_motion", 15.5),
                "ECCENTRICITY": row.get("eccentricity", 0.0001),
                "INCLINATION": row.get("inclination", 53.0),
                "PERIAPSIS_ALT": row.get("periapsis_alt", 550.0),
                "APOGEE_ALT": row.get("apogee_alt", 560.0),
                # Gotcha: objeto vivo viene como "" (string vacio), no NaN.
                "DECAY_DATE": row.get("decay_date", ""),
            }
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(records).to_parquet(path, index=False)
    return path


def analysis(
    latitude: float | None = 0.0,
    longitude: float | None = 0.0,
    half_angle: float | None = 30.0,
    speed: float | None = 800.0,
    most_accurate: bool = True,
) -> dict:
    return {
        "isMostAccurate": most_accurate,
        "latitude": latitude,
        "longitude": longitude,
        "halfAngle": half_angle,
        "speed": speed,
        "type": "S",
        "featureCode": "LE",
        "measurementTechnique": "SWPC_CAT",
        "speedMeasuredAtHeight": 15.0,
    }


def cme(activity_id: str, start_time: str, analyses: list[dict]) -> dict:
    return {
        "activity_id": activity_id,
        "start_time": start_time,
        "analyses": analyses,
    }


TLE_LINE = "1 25544U 98067A   22040.50000000  .00001000  00000-0  10000-4 0  9990"
TLE_LINE2 = "2 25544  53.0000 100.0000 0001000  50.0000  60.0000 15.50000000    10"
