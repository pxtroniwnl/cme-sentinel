# Scripts – Ingesta de datos

Scripts para descarga y procesado de fuentes CME Sentinel. Mantienen patrón `fetch_gp_history.py` (argparse, logging, retries backoff exponencial, resume).

## Scripts disponibles

| Script | Fuente | Salida | Notas |
|---|---|---|---|
| `fetch_gp_history.py` | Space-Track gp_history | `data/gp_history/year=YYYY/*.parquet` | TLEs históricos. **Acotar --start** (~12 GB). Resume `.progress.json`. |
| `fetch_omni.py` | OMNI HAPI | `data/omni/year=YYYY/*.parquet` | Sin key. Reordena params según `/info`, respeta fills. **BZ_GSM agg min** (revisar/ajustar si necesario). |
| `fetch_donki.py` | NASA DONKI | `data/donki/*/*.parquet` | Requiere `NASA_API_KEY`. Respeta GST→CME, maneja ndarray listas. |
| `fetch_gunter.py` | Gunter's Space Page | `data/gunter/{pages,tables,incidents,meta,...}` | Crawler respetuoso. `--prune-aliases`. Atribución obligatoria. |

## Directorios auxiliares (propuestos)

- `scripts/maintenance/` – Limpieza, validación, reprocesos
- `scripts/validation/` – Sanity checks integridad (particiones, columnas, nulos)

## Uso general

```bash
source .venv/bin/activate
python scripts/fetch_omni.py --start 2012-01-01
python scripts/fetch_donki.py
python scripts/fetch_gp_history.py --start 2022-01-01  # acotar
```

## Principios

- Resume seguro (`.progress.json`)
- Parquet particionado `year=YYYY/`
- Cortesía APIs (backoff, delays)
- Gotchas respetados (ver [docs/data/gotchas.md](../docs/data/gotchas.md))

## Notebooks

Ver `notebooks/README.md` (investigación, qué ejecutado/roto).
