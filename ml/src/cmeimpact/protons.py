import html
import io
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import h5netcdf
import numpy as np
import pandas as pd

from cmeimpact.download import RAW, month_windows
from cmeimpact.goes import EPEAD_END, NC_EPOCH, _get, _save

P_RAW = RAW / "goes" / "protons"
PROTONS_5M = RAW.parent / "processed" / "protons_5m.parquet"
SPE_HTML = RAW / "noaa_spe.html"
SPE_URL = "https://www.ngdc.noaa.gov/stp/space-weather/interplanetary-data/solar-proton-events/SEP%20page%20code.html"
CPFLUX = "https://www.ncei.noaa.gov/data/goes-space-environment-monitor/access/avg/{y}/{m:02d}/{sat}/csv/{f}"
SGPS = "https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/{sat}/l2/data/sgps-l2-avg5m/{y}/{m:02d}/"
CPFLUX_SATS = ("goes15", "goes13", "goes14")
SGPS_SATS = ("goes16", "goes19", "goes18")
SGPS_START = date(2020, 11, 1)


def fetch_cpflux_month(a: date, b: date) -> Path | None:
    for sat in CPFLUX_SATS:
        f = f"g{sat[-2:]}_epead_cpflux_5m_{a:%Y%m%d}_{b:%Y%m%d}.csv"
        dest = P_RAW / "cpflux" / f
        if _save(CPFLUX.format(y=a.year, m=a.month, sat=sat, f=f), dest):
            return dest
    return None


def parse_cpflux(path: Path) -> pd.DataFrame:
    lines = path.read_text().splitlines()
    start = next(i for i, ln in enumerate(lines) if ln.startswith("time_tag,"))
    df = pd.read_csv(io.StringIO("\n".join(lines[start:])))
    out = pd.DataFrame(index=pd.to_datetime(df["time_tag"], utc=True).rename("time"))
    for e in (10, 100):
        for side in "ew":
            col = f"ZPGT{e}{side.upper()}"
            out[f"p{e}{side}"] = df[col].where((df[col] >= 0) & (df[col + "_QUAL_FLAG"] == 0)).to_numpy()
    out["sat"] = path.name[:3]
    return out


def sgps_day_urls(y: int, m: int) -> dict[str, str]:
    out: dict[str, str] = {}
    for sat in SGPS_SATS:
        base = SGPS.format(sat=sat, y=y, m=m)
        body = _get(base)
        if body is None:
            continue
        for fname in sorted(set(re.findall(r"(sci_sgps-l2-avg5m_g\d+_d\d{8}_v[\d-]+\.nc)", body.decode()))):
            out.setdefault(re.search(r"_d(\d{8})_", fname).group(1), base + fname)
    return out


def fetch_sgps_month(a: date) -> list[Path]:
    jobs = [(u, P_RAW / "sgps" / u.rsplit("/", 1)[1]) for _, u in sorted(sgps_day_urls(a.year, a.month).items())]
    with ThreadPoolExecutor(8) as ex:
        ok = list(ex.map(lambda j: _save(*j), jobs))
    return [d for (_, d), good in zip(jobs, ok) if good]


def sgps_integral(diff: np.ndarray, eff: np.ndarray, p11: np.ndarray, e_mev: float, n: int = 200) -> np.ndarray:
    out = np.empty(diff.shape[:2])
    logj = np.log(np.clip(diff, 1e-12, None))
    for s in range(diff.shape[1]):
        le = np.log(eff[s])
        grid = np.geomspace(e_mev * 1e3, eff[s, -1], n)
        k = np.clip(np.searchsorted(le, np.log(grid)) - 1, 0, len(le) - 2)
        w = (np.log(grid) - le[k]) / (le[k + 1] - le[k])
        j = np.exp(logj[:, s, k] * (1 - w) + logj[:, s, k + 1] * w)
        out[:, s] = np.trapezoid(j, grid, axis=1) + p11[:, s]
    out[np.isnan(diff).any(axis=2)] = np.nan
    return out


def parse_sgps(path: Path) -> pd.DataFrame:
    with h5netcdf.File(path, "r") as f:
        t = f.variables["time" if "time" in f.variables else "L2_SciData_TimeStamp"][:]
        diff = f.variables["AvgDiffProtonFlux"][:].astype("float64")
        p11 = f.variables["AvgIntProtonFlux"][:].astype("float64")
        eff = f.variables["DiffProtonEffectiveEnergy"][:].astype("float64")
        yaw = f.variables["yaw_flip_flag" if "yaw_flip_flag" in f.variables else "YawFlipFlag"][:].astype("int64")
    diff[diff < 0] = np.nan
    p11[p11 < 0] = np.nan
    idx = pd.DatetimeIndex(NC_EPOCH + pd.to_timedelta(t, unit="s"), name="time").as_unit("ns")
    out = pd.DataFrame(index=idx)
    inverted = yaw == 2
    for e in (10, 100):
        flux = sgps_integral(diff, eff, p11, e)
        flux[(yaw != 0) & ~inverted] = np.nan
        out[f"p{e}w"] = np.where(inverted, flux[:, 1], flux[:, 0])
        out[f"p{e}e"] = np.where(inverted, flux[:, 0], flux[:, 1])
    out["sat"] = re.search(r"_(g\d+)_d", path.name).group(1)
    return out


def download_all(end: date | None = None) -> None:
    end = end or date.today()
    for a, b in month_windows(date(2010, 4, 1), min(end, EPEAD_END)):
        print("cpflux", a, fetch_cpflux_month(a, b) is not None, flush=True)
    for a, _ in month_windows(SGPS_START, end):
        print("sgps", a, len(fetch_sgps_month(a)), flush=True)


def build_5m() -> pd.DataFrame:
    parts = [parse_cpflux(p) for p in sorted((P_RAW / "cpflux").glob("*.csv"))]
    parts += [parse_sgps(p) for p in sorted((P_RAW / "sgps").glob("*.nc"))]
    out = pd.concat(parts).sort_index()
    out.index = out.index.as_unit("us")
    out = out[~out.index.duplicated(keep="first")]
    PROTONS_5M.parent.mkdir(parents=True, exist_ok=True)
    out.to_parquet(PROTONS_5M)
    return out


def fetch_noaa_spe() -> Path:
    if not SPE_HTML.exists():
        SPE_HTML.write_bytes(_get(SPE_URL))
    return SPE_HTML


def parse_noaa_spe(path: Path = SPE_HTML) -> pd.DataFrame:
    text = path.read_bytes().decode("latin-1")
    rows = []
    for tr in re.findall(r"<tr.*?</tr>", text, flags=re.DOTALL | re.IGNORECASE):
        c = [" ".join(html.unescape(re.sub(r"<[^>]*>", " ", x)).split())
             for x in re.findall(r"<t[dh].*?</t[dh]>", tr, flags=re.DOTALL | re.IGNORECASE)]
        m = re.match(r"(\d{4}) (\d{2})/(\d{2}) (\d{2})(\d{2})$", c[0]) if c else None
        if not m:
            continue
        p = re.match(r"(\d{4}) (\d{2})/(\d{2}) (\d{2})(\d{2})", c[1]) if len(c) > 1 else None
        pfu = re.sub(r"[^\d.]", "", c[2]) if len(c) > 2 else ""
        rows.append({"inicio": pd.Timestamp(f"{m[1]}-{m[2]}-{m[3]} {m[4]}:{m[5]}", tz="UTC"),
                     "pico": pd.Timestamp(f"{p[1]}-{p[2]}-{p[3]} {p[4]}:{p[5]}", tz="UTC") if p else pd.NaT,
                     "pfu_max": float(pfu) if pfu else np.nan})
    return pd.DataFrame(rows).sort_values("inicio").reset_index(drop=True)


if __name__ == "__main__":
    fetch_noaa_spe()
    download_all()
    print(build_5m().describe())
