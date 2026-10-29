# Notebooks — investigación y validación

Notebooks exploratorios. Los 01–03 son de la etapa previa del proyecto y se
conservan como referencia: **exploración y validación científica**, no producción.

| Notebook | Propósito |
|---|---|
| `01_validate_and_explore.ipynb` | Validación/exploración del catálogo orbital (TLEs). Sus outputs son de un `data/` que ya no está en disco. |
| `02_gunter_tabular.ipynb` | Export tabular de Gunter's Space Page. |
| `03_omni_donki_explore.ipynb` | Cruce de datos solares/geomagnéticos y eventos discretos. |
| `04_ml_cme_satelites.ipynb` | Modelos de ML listos para la web, comparados contra NOAA, ENLIL y física simple: A (flares ≥ M/X en 24 h), B1 (¿la CME llega?), B2 (tránsito con intervalo), B3 (nowcast de Kp a 3 h), C (decaimiento de satélites LEO por tormentas, con SHAP) y D (riesgo relativo de anomalía por carga, ESD y ECEMP, con la base de anomalías de NOAA NCEI y validado en GOES-16/17). Usa DONKI, GFZ, NOAA SWPC/NCEI, OMNI y Space-Track. Exporta los modelos a JSON en `backend/data/models/`, evaluables con Python puro. Documentado en español, con ELI5. Descarga y cachea en `data/ml/`. |

Los notebooks 01–03 no forman parte del plan vigente; quedan como material de
consulta mientras el proyecto se replantea.
