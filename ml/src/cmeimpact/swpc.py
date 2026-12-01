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


DAILY = "https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/"
REPORTS = {"rsga": (RSGA_RAW, RSGA_URL),
           "events": (RAW / "swpc_events.json", DAILY + "solar_event_reports/{d:%Y}/{d:%m}/{d:%Y%m%d}events.txt"),
           "srs": (RAW / "swpc_srs.json", DAILY + "solar_region_summaries/{d:%Y}/{d:%m}/{d:%Y%m%d}SRS.txt")}


def fetch_daily(kind: str, days) -> dict:
    raw, url = REPORTS[kind]
    texts = json.loads(raw.read_text()) if raw.exists() else {}
    todo = [d for d in days if d.strftime("%Y%m%d") not in texts]

    def get(d):
        body = _get(url.format(d=d), timeout=60)
        return d.strftime("%Y%m%d"), body.decode("latin-1") if body else None

    if todo:
        with ThreadPoolExecutor(8) as ex:
            texts.update(dict(ex.map(get, todo)))
        raw.write_text(json.dumps(texts))
    return texts


def fetch_rsga(start="2010-04-01", end=None) -> dict:
    return fetch_daily("rsga", pd.date_range(start, end or pd.Timestamp.now(tz="UTC").date(), freq="D"))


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


def _hhmm(day: pd.Timestamp, s: str):
    d = re.sub(r"\D", "", s)
    if len(d) != 4 or int(d[:2]) > 23 or int(d[2:]) > 59:
        return pd.NaT
    return day + pd.Timedelta(hours=int(d[:2]), minutes=int(d[2:]))


def parse_events(texts: dict) -> pd.DataFrame:
    xra, fla = [], []
    for key, t in texts.items():
        day = pd.Timestamp(key, tz="UTC")
        for line in (t or "").splitlines():
            tok = line.split()
            if len(tok) < 8 or line.startswith(("#", ":")) or not tok[0].isdigit():
                continue
            if tok[1] == "+":
                tok = [tok[0]] + tok[2:]
            ev, begin, peak, end, kind = tok[0], tok[1], tok[2], tok[3], tok[6]
            reg = int(tok[-1]) if tok[-1].isdigit() and len(tok[-1]) == 4 else None
            row = {"dia": key, "evento": ev, "region": reg, "pico": _hhmm(day, peak)}
            if kind == "XRA" and len(tok) > 8 and tok[7] == "1-8A":
                b, pk, e = _hhmm(day, begin), row["pico"], _hhmm(day, end)
                pk = pk + pd.Timedelta(days=1) if pd.notna(pk) and pd.notna(b) and pk < b else pk
                e = e + pd.Timedelta(days=1) if pd.notna(e) and pd.notna(pk) and e < pk else e
                row.update(clase=tok[8], inicio=b, pico=pk, fin=e)
                xra.append(row)
            elif kind == "FLA":
                fla.append({**row, "ubicacion": tok[7]})
    return pd.DataFrame(xra), pd.DataFrame(fla)


def parse_srs(texts: dict) -> pd.DataFrame:
    rows = []
    for key, t in texts.items():
        valid = pd.Timestamp(key, tz="UTC")
        on = False
        for line in (t or "").splitlines():
            if line.startswith("I.  "):
                on = True
                continue
            if line.startswith(("IA.", "II.")):
                on = False
            tok = line.split()
            if on and len(tok) >= 2 and tok[0].isdigit() and re.match(r"^[NS]\d+[EW]\d+$", tok[1]):
                rows.append({"valido": valid, "region": int(tok[0]), "ubicacion": tok[1]})
    return pd.DataFrame(rows)
