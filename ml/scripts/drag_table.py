# /// script
# requires-python = ">=3.12"
# dependencies = ["pymsis==0.13.0", "numpy>=2,<3"]
# ///
import json
from pathlib import Path

import numpy as np
from pymsis import msis

OUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "dragTable.json"
AP = [0, 2, 3, 4, 5, 6, 7, 9, 12, 15, 18, 22, 27, 32, 39, 48, 56, 67, 80, 94, 111, 132, 154, 179, 207, 236, 300, 400]
KP = [round(i / 3, 2) for i in range(len(AP))]
ALT_KM = list(range(200, 1001, 100))
QUIET_KP = 1.0
F107 = 150.0
LATS = np.arange(-75, 76, 15.0)
LONS = np.arange(0, 360, 60.0)
DATES = np.array(
    [f"2024-{month}-21T{hour:02d}:00" for month in ("03", "06", "09", "12") for hour in (0, 6, 12, 18)],
    dtype="datetime64[m]",
)


def mean_density(ap: float, f107: float = F107) -> np.ndarray:
    n = len(DATES)
    flux = np.full(n, f107)
    out = msis.run(
        DATES, LONS, LATS, ALT_KM, flux, flux, np.full((n, 7), float(ap)), geomagnetic_activity=-1, version=2.1
    )
    weights = np.cos(np.radians(LATS))
    density = out[..., 0].astype(float)
    return np.einsum("dolh,l->h", density, weights) / (n * len(LONS) * weights.sum())


def build() -> dict:
    density = {kp: mean_density(ap) for kp, ap in zip(KP, AP, strict=True)}
    ratio = [[round(float(v), 3) for v in density[kp] / density[QUIET_KP]] for kp in KP]
    return {"model": "NRLMSIS 2.1", "f107": F107, "quiet_kp": QUIET_KP, "alt_km": ALT_KM, "kp": KP, "ratio": ratio}


def dump(table: dict) -> str:
    rows = ",\n".join("    " + json.dumps(r) for r in table["ratio"])
    head = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in table.items() if k != "ratio")
    return f'{{\n{head},\n  "ratio": [\n{rows}\n  ]\n}}\n'


if __name__ == "__main__":
    OUT.write_text(dump(build()), encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")
