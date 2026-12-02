import subprocess
import sys
from datetime import date
from pathlib import Path
from urllib.request import urlretrieve

from cmeimpact import protons
from cmeimpact.download import OMNI_URL, RAW, fetch_donki
from cmeimpact.swpc import fetch_rsga

NOTEBOOKS = Path(__file__).resolve().parents[3] / "notebooks"
ORDER = ["01_ingesta", "02_etiqueta_sep", "03_dataset", "04_eda", "05_baselines", "06_modelo",
         "07_interpretacion_y_errores", "08_exposicion_orbital", "09_validacion_anomalias", "11_validacion_produccion",
         "12_alerta_fulguracion", "13_intensidad",
         "14_atribucion_calibracion"]


def download() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for kind in ("CME", "FLR", "SEP"):
        if not (RAW / f"donki_{kind}.json").exists():
            fetch_donki(kind, date(2010, 4, 1), date.today())
    fetch_rsga()
    if not (RAW / "omni2_all_years.dat").exists():
        urlretrieve(OMNI_URL, RAW / "omni2_all_years.dat")
    protons.fetch_noaa_spe()
    if not protons.PROTONS_5M.exists():
        protons.download_all()
        protons.build_5m()


def run_notebooks(names=ORDER) -> None:
    for name in names:
        path = NOTEBOOKS / f"{name}.ipynb"
        print("ejecutando", path.name, flush=True)
        subprocess.run([sys.executable, "-m", "jupyter", "nbconvert", "--to", "notebook", "--execute", "--inplace",
                        "--ExecutePreprocessor.timeout=3600", str(path)], check=True)


if __name__ == "__main__":
    download()
    run_notebooks(sys.argv[1:] or ORDER)
