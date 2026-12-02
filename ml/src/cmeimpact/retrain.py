import json
from datetime import date
from pathlib import Path

from cmeimpact import export, protons
from cmeimpact.download import RAW, fetch_donki
from cmeimpact.pipeline import download, run_notebooks

STAGES = ["01_ingesta", "02_etiqueta_sep", "03_dataset"]
OUTS = (export.OUT, export.FLARE_OUT, export.FLARE_LOC_OUT)
SUMMARY = RAW.parent / "retrain_summary.md"


def _level(old: dict | None, new: dict, k: str) -> str:
    return f"{new['levels'][k]:.4f}" if not old else f"{old['levels'][k]:.4f} → {new['levels'][k]:.4f}"


def summary(before: dict[str, dict], after: dict[str, dict]) -> str:
    rows = ["| Modelo | Umbral medio | Umbral alto | Mayor cambio de coeficiente |", "|---|---|---|---|"]
    for name, new in after.items():
        old = before.get(name)
        delta = "nuevo" if not old else f"{max(abs(a - b) for a, b in zip(old['coef'], new['coef'])):.3f}"
        rows.append(f"| {new['version']} | {_level(old, new, 'medium')} | {_level(old, new, 'high')} | {delta} |")
    return "## Reentrenamiento mensual\n\n" + "\n".join(rows) + "\n\nRevisar antes de fusionar: no se fusiona solo.\n"


def _read(paths) -> dict[str, dict]:
    return {p.name: json.loads(Path(p).read_text()) for p in paths if Path(p).exists()}


def main() -> None:
    for kind in ("CME", "FLR", "SEP"):
        fetch_donki(kind, date(2010, 4, 1), date.today())
    protons.download_all()
    protons.build_5m()
    download()
    run_notebooks(STAGES)
    export.flare_dataset().to_parquet(export.FLARES)
    before = _read(OUTS)
    export.main()
    text = summary(before, _read(OUTS))
    SUMMARY.write_text(text)
    print(text)


if __name__ == "__main__":
    main()
