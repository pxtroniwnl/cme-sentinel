"""Genera src/orbit/fixtures.json: la verdad de la cadena Python validada.

Se corre una vez (o tras cambiar la cadena SGP4):
  PYTHONPATH=packages/core .venv/bin/python apps/web/scripts/gen_fixtures.py
El test de paridad del cliente (src/orbit/propagate.test.ts) compara contra
este archivo; si la cadena Python cambia, regenerar.
"""

from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "packages" / "core"))

from cme_sentinel_core.propagation.sgp4 import propagate_tle  # noqa: E402

CASES = [
    {
        "name": "starlink_44238",
        "line1": "1 44238U 19029D   22036.29398251  .00040160  00000-0  18115-2 0  9993",
        "line2": "2 44238  52.9916   3.0242 0001282 108.7810 251.3324 15.20647768148047",
        "times": [
            "2022-02-04T12:00:00Z",
            "2022-02-05T12:00:00Z",
            "2022-02-05T18:00:00Z",
            "2022-02-07T12:00:00Z",
        ],
    },
    {
        "name": "iss_25544",
        "line1": "1 25544U 98067A   19156.50900463  .00003075  00000-0  59442-4 0  9992",
        "line2": "2 25544  51.6433  59.2583 0008217  16.4489 347.6017 15.51174618173442",
        "times": [
            "2019-06-05T00:00:00Z",
            "2019-06-05T14:13:28Z",
            "2019-06-07T12:00:00Z",
        ],
    },
    {
        "name": "decayed_48560",
        "line1": "1 48560U 21041H   22034.91873352  .22149250  12086-4  38946-2 0  9998",
        "line2": "2 48560  53.0233 319.2123 0005339 231.3147 129.1700 16.31969309 40936",
        "times": [
            "2022-02-03T22:03:00Z",
            "2022-02-05T12:00:00Z",
            "2022-02-10T00:00:00Z",
        ],
    },
    {
        "name": "corrupt_lines",
        "line1": "garbage",
        "line2": "garbage",
        "times": ["2022-02-05T12:00:00Z"],
    },
]


def main() -> None:
    out_cases = []
    for case in CASES:
        samples = []
        for iso in case["times"]:
            when = dt.datetime.strptime(iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
            point, err = propagate_tle(case["line1"], case["line2"], when)
            sample = {"at": iso, "at_ms": int(when.timestamp() * 1000)}
            if point is None:
                sample["ok"] = False
                sample["error"] = str(getattr(err, "code", err))
            else:
                sample["ok"] = True
                sample["lat"] = point.lat
                sample["lon"] = point.lon
                sample["alt_km"] = point.alt_km
            samples.append(sample)
        out_cases.append(
            {
                "name": case["name"],
                "line1": case["line1"],
                "line2": case["line2"],
                "samples": samples,
            }
        )

    dest = REPO / "apps" / "web" / "src" / "orbit" / "fixtures.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generator": "apps/web/scripts/gen_fixtures.py",
        "chain": "cme_sentinel_core.propagation.sgp4 (validada vs ISS publicada)",
        "cases": out_cases,
    }
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    ok = sum(1 for c in out_cases for s in c["samples"] if s["ok"])
    bad = sum(1 for c in out_cases for s in c["samples"] if not s["ok"])
    print(f"{dest}: {len(out_cases)} casos, {ok} muestras ok, {bad} con error")


if __name__ == "__main__":
    main()
