import json
import re
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

from cmeimpact.download import RAW
from cmeimpact.goes import _get

RSGA_RAW = RAW / "swpc_rsga.json"
RSGA_URL = "https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/reports_solar_geophysical_activity/{d:%Y}/{d:%m}/{d:%Y%m%d}RSGA.txt"
PROTON_RE = re.compile(r"Proton\s+(\d+)/(\d+)/(\d+)")
ISSUED_RE = re.compile(r":Issued:\s*(\d{4} \w{3} \d{1,2} \d{4})")


def fetch_rsga(start="2010-04-01", end=None) -> dict:
    texts = json.loads(RSGA_RAW.read_text()) if RSGA_RAW.exists() else {}
    days = [d for d in pd.date_range(start, end or pd.Timestamp.now(tz="UTC").date(), freq="D") if d.strftime("%Y%m%d") not in texts]

    def get(d):
        body = _get(RSGA_URL.format(d=d), timeout=60)
        return d.strftime("%Y%m%d"), body.decode("latin-1") if body else None

    with ThreadPoolExecutor(8) as ex:
        texts.update(dict(ex.map(get, days)))
    RSGA_RAW.write_text(json.dumps(texts))
    return texts


def parse_rsga(texts: dict) -> pd.DataFrame:
    rows = []
    for t in texts.values():
        p, e = PROTON_RE.search(t or ""), ISSUED_RE.search(t or "")
        if p and e:
            rows.append({"emision": pd.to_datetime(e[1], format="%Y %b %d %H%M", utc=True),
                         **{f"prot_d{i + 1}": int(p[i + 1]) / 100 for i in range(3)}})
    return pd.DataFrame(rows).sort_values("emision").drop_duplicates("emision").reset_index(drop=True)


def forecast_at(rsga: pd.DataFrame, times: pd.Series, after: bool) -> pd.DataFrame:
    e = rsga["emision"].to_numpy()
    t = times.to_numpy()
    i = e.searchsorted(t, side="right") - (0 if after else 1)
    ok = (i >= 0) & (i < len(rsga))
    out = rsga.iloc[i.clip(0, len(rsga) - 1)].set_index(times.index)
    return out.where(pd.Series(ok, index=times.index), axis=0)
