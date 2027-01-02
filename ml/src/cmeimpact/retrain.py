import json
from datetime import date
from pathlib import Path

import pandas as pd

from cmeimpact import export, flare_alert, protons
from cmeimpact.download import RAW, fetch_donki
from cmeimpact.evaluate import scores
from cmeimpact.pipeline import download, run_notebooks

STAGES = ["01_ingesta", "02_etiqueta_sep", "03_dataset"]
OUTS = (export.OUT, export.FLARE_OUT, export.FLARE_LOC_OUT)
SUMMARY = RAW.parent / "retrain_summary.md"
PERIODS = {"prueba": "prueba (2023–jul 2026)", "posterior": "posterior (ago 2026 →)"}


def _level(old: dict | None, new: dict, k: str) -> str:
    return f"{new['levels'][k]:.4f}" if not old else f"{old['levels'][k]:.4f} → {new['levels'][k]:.4f}"


def evaluate(spec: dict | None, data: pd.DataFrame, predict) -> dict[str, dict]:
    out = {}
    for part in PERIODS:
        d = data[export.usable(data) & (data["particion"] == part)]
        y = d["y"].astype(float)
        if spec is None or not y.sum():
            out[part] = {"eventos": int(y.sum())}
            continue
        s = scores(y, predict(spec, d), spec["levels"]["medium"], float(y.mean()))
        out[part] = {"eventos": int(y.sum()), **{k: float(s[k]) for k in ("TSS", "PR-AUC", "FP")}}
    return out


def performance(before: dict[str, dict], after: dict[str, dict], cmes: pd.DataFrame, flares: pd.DataFrame) -> str:
    sources = {export.OUT.name: (cmes, export.cme_probability),
               export.FLARE_OUT.name: (flares, lambda s, d: export.spec_probability(s, flare_alert.design_fast(d))),
               export.FLARE_LOC_OUT.name: (flares, lambda s, d: export.spec_probability(s, export.design_located(d)))}
    rows = ["| Modelo | Periodo | Eventos | TSS | PR-AUC | Falsas alarmas |", "|---|---|---|---|---|---|"]
    for name, new in after.items():
        old, cur = (evaluate(s, *sources[name]) for s in (before.get(name), new))
        for part, label in PERIODS.items():
            cells = []
            for k, f in (("TSS", ".3f"), ("PR-AUC", ".3f"), ("FP", ".0f")):
                a, b = old[part].get(k), cur[part].get(k)
                cells.append("sin eventos" if b is None else format(b, f) if a is None else f"{a:{f}} → {b:{f}}")
            rows.append(f"| {new['version']} | {label} | {cur[part]['eventos']} | {' | '.join(cells)} |")
    return "\n".join(rows)


def summary(before: dict[str, dict], after: dict[str, dict], metrics: str = "") -> str:
    rows = ["| Modelo | Umbral medio | Umbral alto | Mayor cambio de coeficiente |", "|---|---|---|---|"]
    for name, new in after.items():
        old = before.get(name)
        delta = "nuevo" if not old else f"{max(abs(a - b) for a, b in zip(old['coef'], new['coef'])):.3f}"
        rows.append(f"| {new['version']} | {_level(old, new, 'medium')} | {_level(old, new, 'high')} | {delta} |")
    parts = ["## Reentrenamiento mensual", "\n".join(rows)]
    if metrics:
        parts += ["### Rendimiento, anterior → nuevo (umbral medio)", metrics,
                  ("La ventana de ajuste es fija (2010–2022): solo cambia si las fuentes corrigen datos pasados. "
                   "Estos periodos sirven para vigilar, no para elegir el modelo.")]
    return "\n\n".join([*parts, "Revisar antes de fusionar: no se fusiona solo."]) + "\n"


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
    after = _read(OUTS)
    cmes = pd.read_parquet(protons.PROTONS_5M.parent / "dataset_sep_v2.parquet")
    text = summary(before, after, performance(before, after, cmes, pd.read_parquet(export.FLARES)))
    SUMMARY.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
