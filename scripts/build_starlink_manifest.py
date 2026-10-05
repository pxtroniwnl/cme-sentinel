"""
build_starlink_manifest.py
==========================

Build the COSPAR-designator manifest used to download Starlink orbital history
from Space-Track.

Why a manifest at all
---------------------
`gp_history` with no filter is ~12 GB (every tracked object since 1960) and
does not fit the intent of this project. Starlink alone covers the canonical
validation case -- the ~40 satellites that re-entered after the February 2022
CME -- and the whole constellation is ~2 GB.

Source of truth
---------------
The COSPAR designators come from the Gunter's Space Page crawl already in
`data/gunter`, which embeds the NORAD id in the object name, e.g.:

    "Starlink Dodger Dog 1 (Starlink 36232)"

`cospar` carries the launch designator (`2019-074`), which is what Space-Track
wants for its `designator` predicate: one designator is exactly one launch.

Attribution
-----------
Derived from Gunter's Space Page, which declares `noai`. The generated file is
committed with the attribution line, and this manifest must not be used to
train a model.

Usage
-----
    python scripts/build_starlink_manifest.py
    python scripts/build_starlink_manifest.py --launched-before 2022-02-01
    python scripts/build_starlink_manifest.py --write
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
GUNTER_TABULAR = PROJECT_ROOT / "data" / "gunter" / "gunter_tabular.parquet"
MANIFEST = PROJECT_ROOT / "config" / "starlink_designators.txt"

LOG = logging.getLogger("build_starlink_manifest")

ATTRIBUTION = (
    "# Derived from Gunter's Space Page (https://space.skyrocket.de),\n"
    "# (c) Gunter Dirk Krebs 1996-2026. That site declares noai: do not use\n"
    "# this file to train a model.\n"
    "#\n"
    "# One COSPAR launch designator per line. Feed to:\n"
    "#   python scripts/fetch_gp_history.py \\\n"
    "#       --designators-file config/starlink_designators.txt \\\n"
    "#       --start 2019-05-01 --scope starlink\n"
)

# "Starlink Dodger Dog 1 (Starlink 36232)" -> "36232"
# The early v0.9 prototypes have two-digit ids ("(Starlink 22)"), so the
# pattern must accept 1-6 digits, not 4-6.
NORAD_IN_NAME = re.compile(r"\((?:Starlink\s*)?(\d{1,6})\)", re.IGNORECASE)

# "2019-074A" -> "2019-074"
DESIGNATOR = re.compile(r"^(\d{4}-\d{3})")


def load_starlink_rows(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(
            f"{path} no existe. Descargalo primero con scripts/fetch_gunter.py."
        )
    df = pd.read_parquet(path)
    names = df["satellite"].astype(str)
    starlink = df[names.str.contains("Starlink", case=False, na=False)].copy()
    starlink["norad_cat_id"] = (
        starlink["satellite"].astype(str).str.extract(NORAD_IN_NAME, expand=False)
    )
    starlink["designator"] = starlink["cospar"].astype(str).str.extract(DESIGNATOR, expand=False)
    starlink["launch_date_parsed"] = pd.to_datetime(starlink["launch_date"], errors="coerce")
    return starlink


def build(
    launched_before: datetime | None = None,
    path: Path = GUNTER_TABULAR,
) -> dict:
    starlink = load_starlink_rows(path)

    if launched_before is not None:
        cutoff = pd.Timestamp(launched_before).tz_localize(None)
        eligible = starlink[starlink["launch_date_parsed"] <= cutoff]
    else:
        eligible = starlink

    designators = sorted(set(eligible["designator"].dropna()))
    missing_designator = eligible[eligible["designator"].isna()]
    missing_norad = eligible[eligible["norad_cat_id"].isna()]

    return {
        "designators": designators,
        "satellites_with_designator": int(eligible["designator"].notna().sum()),
        "satellites_with_norad": int(eligible["norad_cat_id"].notna().sum()),
        "satellites_total": int(len(eligible)),
        "missing_designator": int(len(missing_designator)),
        "missing_norad": int(len(missing_norad)),
        "launch_range": [
            str(eligible["launch_date_parsed"].min().date()),
            str(eligible["launch_date_parsed"].max().date()),
        ],
    }


def render(summary: dict) -> str:
    lines = [ATTRIBUTION]
    lines.append(f"# designators: {len(summary['designators'])}")
    lines.append(
        f"# satellites: {summary['satellites_with_designator']} with a designator, "
        f"{summary['satellites_with_norad']} with a NORAD id"
    )
    lines.append(f"# launches: {summary['launch_range'][0]} -> {summary['launch_range'][1]}")
    if summary["missing_norad"]:
        lines.append(f"# {summary['missing_norad']} objects have no NORAD id in their name")
    lines.append("")
    lines.extend(summary["designators"])
    return "\n".join(lines) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build the Starlink COSPAR designator manifest from Gunter's data."
    )
    parser.add_argument(
        "--launched-before",
        default=None,
        help=(
            "Keep only satellites launched on or before this date "
            "(YYYY-MM-DD). Use 2022-02-01 for the February 2022 canonical case."
        ),
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=GUNTER_TABULAR,
        help=f"Gunter tabular Parquet (default: {GUNTER_TABULAR}).",
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help=f"Write the manifest to {MANIFEST}.",
    )
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

    cutoff = datetime.fromisoformat(args.launched_before) if args.launched_before else None
    summary = build(cutoff, args.source)

    print(json.dumps({k: v for k, v in summary.items() if k != "designators"}, indent=2))
    print(f"designators: {len(summary['designators'])}")

    if args.write:
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(render(summary), encoding="utf-8")
        LOG.info("Wrote %s", MANIFEST)
    else:
        print("(--write to save)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
