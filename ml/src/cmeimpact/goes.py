import io
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

import h5netcdf
import numpy as np
import pandas as pd

from cmeimpact.download import RAW, month_windows

GOES_RAW = RAW / "goes"
E2_PARQUET = RAW.parent / "processed" / "e2_hourly.parquet"
EPEAD = "https://www.ncei.noaa.gov/data/goes-space-environment-monitor/access/avg/{y}/{m:02d}/{sat}/csv/{f}"
MPSH = "https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/{sat}/l2/data/mpsh-l2-avg5m{sci}/{y}/{m:02d}/"
EPEAD_SATS = ("goes15", "goes13", "goes14")
EPEAD_END = date(2020, 3, 4)
NC_START = date(2019, 1, 1)
NC_EPOCH = pd.Timestamp("2000-01-01 12:00:00", tz="UTC")
FILL = -1e30


def _get(url: str, timeout: float = 120, retries: int = 3) -> bytes | None:
    for attempt in range(retries):
        try:
            with urlopen(Request(url, headers={"User-Agent": "cmeimpact"}), timeout=timeout) as r:
                return r.read()
        except Exception as e:
            if getattr(e, "code", None) == 404:
                return None
            if attempt == retries - 1:
                raise
            time.sleep(2 * (attempt + 1))


def _save(url: str, dest: Path) -> bool:
    if dest.exists():
        return True
    body = _get(url)
    if body is None:
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(body)
    return True


def fetch_epead_month(a: date, b: date) -> Path | None:
    for sat in EPEAD_SATS:
        n = sat[-2:]
        f = f"g{n}_epead_e13ew_5m_{a:%Y%m%d}_{b:%Y%m%d}.csv"
        dest = GOES_RAW / "epead" / f
        if _save(EPEAD.format(y=a.year, m=a.month, sat=sat, f=f), dest):
            return dest
    return None


def parse_epead(path: Path) -> pd.Series:
    text = path.read_text()
    lines = text.splitlines()
    start = next(i for i, ln in enumerate(lines) if ln.startswith("time_tag,"))
    df = pd.read_csv(io.StringIO("\n".join(lines[start:])), usecols=["time_tag", "E2E_COR_FLUX", "E2W_COR_FLUX"])
    flux = df[["E2E_COR_FLUX", "E2W_COR_FLUX"]].where(lambda x: x >= 0).mean(axis=1)
    flux.index = pd.to_datetime(df["time_tag"], utc=True)
    return flux.dropna().rename("e2")


def nc_day_urls(y: int, m: int, sat: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for sci in ("_science", ""):
        base = MPSH.format(sat=sat, sci=sci, y=y, m=m)
        body = _get(base)
        if body is None:
            continue
        for fname in sorted(set(re.findall(r'(sci_mpsh-l2-avg5m_g\d+_d\d{8}_v[\d-]+\.nc)', body.decode()))):
            day = re.search(r"_d(\d{8})_", fname).group(1)
            out.setdefault(day, base + fname)
    return out


def fetch_nc_month(a: date, b: date) -> list[Path]:
    urls = {}
    for sat in ("goes16", "goes19"):
        urls = nc_day_urls(a.year, a.month, sat)
        if urls:
            break
    jobs = [(u, GOES_RAW / "mpsh" / u.rsplit("/", 1)[1]) for d, u in sorted(urls.items())]
    with ThreadPoolExecutor(8) as ex:
        ok = list(ex.map(lambda j: _save(*j), jobs))
    return [d for (_, d), good in zip(jobs, ok) if good]


def parse_nc(path: Path) -> pd.Series:
    with h5netcdf.File(path, "r") as f:
        t = f.variables["time" if "time" in f.variables else "L2_SciData_TimeStamp"][:]
        v = f.variables["AvgIntElectronFlux"][:].astype("float64")
    v[v < FILL] = np.nan
    flux = np.nanmedian(v, axis=1).clip(min=0) if v.size else v
    idx = NC_EPOCH + pd.to_timedelta(t, unit="s")
    return pd.Series(flux, index=pd.DatetimeIndex(idx).as_unit("us"), name="e2").dropna()


def hourly_max(s: pd.Series) -> pd.Series:
    return s.resample("1h").max()


def download_all(end: date | None = None) -> None:
    end = end or date.today()
    for a, b in month_windows(date(2010, 4, 1), min(end, EPEAD_END)):
        print("epead", a, fetch_epead_month(a, b) is not None, flush=True)
    for a, b in month_windows(NC_START, end):
        print("mpsh", a, len(fetch_nc_month(a, b)), flush=True)


def build_hourly() -> pd.DataFrame:
    g15 = [hourly_max(parse_epead(p)) for p in sorted((GOES_RAW / "epead").glob("*.csv"))]
    g16 = [hourly_max(parse_nc(p)) for p in sorted((GOES_RAW / "mpsh").glob("*.nc"))]
    out = pd.DataFrame({"epead": pd.concat(g15) if g15 else pd.Series(dtype=float),
                        "mpsh": pd.concat(g16) if g16 else pd.Series(dtype=float)})
    out = out.groupby(level=0).max().sort_index()
    out.index = out.index.as_unit("us")
    E2_PARQUET.parent.mkdir(parents=True, exist_ok=True)
    out.to_parquet(E2_PARQUET)
    return out


if __name__ == "__main__":
    download_all()
    print(build_hourly().describe())
