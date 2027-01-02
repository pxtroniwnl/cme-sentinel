import json
import time
from datetime import date, timedelta
from pathlib import Path

from sentinel.build import DONKI_PRIMARY, donki_fetch

RAW = Path(__file__).resolve().parents[2] / "data" / "raw"
OMNI_URL = "https://spdf.gsfc.nasa.gov/pub/data/omni/low_res_omni/omni2_all_years.dat"


def month_windows(start: date, end: date):
    cur = start.replace(day=1)
    while cur <= end:
        nxt = (cur.replace(day=28) + timedelta(days=4)).replace(day=1)
        yield cur, min(nxt - timedelta(days=1), end)
        cur = nxt


def fetch_donki(kind: str, start: date, end: date, retries: int = 3) -> list:
    out = RAW / f"donki_{kind}.json"
    rows: list = []
    for a, b in month_windows(start, end):
        url = DONKI_PRIMARY.format(kind=kind, start=a.isoformat(), end=b.isoformat())
        for attempt in range(retries):
            try:
                rows.extend(donki_fetch(url))
                break
            except Exception:
                if attempt == retries - 1:
                    raise
                time.sleep(2 * (attempt + 1))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows))
    return rows


if __name__ == "__main__":
    end = date.today()
    for kind in ("CME", "FLR"):
        print(kind, len(fetch_donki(kind, date(2010, 4, 1), end)))
