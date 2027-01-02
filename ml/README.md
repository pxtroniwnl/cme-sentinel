# ml/ · Modelado SEP v2 (paquete `cmeimpact`)

Investigación causal **CME → evento de protones solares (SEP) → exposición de satélites**. El resultado es *riesgo de exposición*, no probabilidad de daño. Este directorio tiene su propio entorno `uv` y **no se despliega**: `backend/` sigue siendo solo stdlib.

- Constantes, fórmulas y resultados: [`docs/science-and-techniques.md`](../docs/science-and-techniques.md); por qué de cada decisión: [`docs/decisions.md`](../docs/decisions.md).
- Resultados y veredicto: [`notebooks/10_informe_final.md`](../notebooks/10_informe_final.md).

## Reproducir

```bash
cd ml
uv sync
uv run pytest                                   # 43 tests
uv run python -m cmeimpact.pipeline             # descarga lo que falte y ejecuta los notebooks en orden
uv run python -m cmeimpact.pipeline 06_modelo   # solo algunos notebooks
uv run python -m cmeimpact.export               # reexporta los modelos al backend (sep_v2, sep_flare_v1, sep_flare_loc_v1)
uv run python -m cmeimpact.retrain              # refresca datos, reconstruye el dataset y reexporta (lo corre GitHub Actions cada mes)
```

La primera ejecución baja ~1,3 GB (GOES, OMNI, DONKI, SWPC) y tarda del orden de una hora. Las descargas son idempotentes: si el archivo crudo existe, no se vuelve a pedir.

## Notebooks (`../notebooks/`, en español)

| # | Notebook | Qué hace | Resultado clave |
|---|---|---|---|
| 01 | `01_ingesta` | Inventario de fuentes y cobertura | Hueco de GOES 2020-03 a 2020-11; DONKI no estacionario (~2,5× CMEs por unidad de actividad en el ciclo 25) |
| 02 | `02_etiqueta_sep` | Serie de protones ≥10 MeV, detección de eventos, cruce con NOAA y DONKI, atribución a CMEs | 89 eventos desde 2010; 84/86 de NOAA recuperados; 84 CMEs positivas |
| 03 | `03_dataset` | Features disponibles en tiempo real y etiquetas | 10 272 CMEs; oeste = longitud positiva en DONKI (verificado) |
| 04 | `04_eda` | EDA solo con 2010–2022 | Umbral de velocidad, interacción velocidad × conexión, DONKI rellenado en retrospectiva antes de 2013 |
| 05 | `05_baselines` | Climatología, reglas físicas, réplica de v1, logística v2 | Réplica fiel de v1; la etiqueta explica la mayor parte de la mejora |
| 06 | `06_modelo` | Gradient boosting monótono contra la logística | La logística gana; es el modelo final |
| 07 | `07_interpretacion_y_errores` | Permutación, SHAP, dependencias parciales, errores, ablación, casos | Prueba de cordura física superada (`assert`) |
| 08 | `08_exposicion_orbital` | Capas L de 16 892 satélites activos | GEO 100 % expuesto; LEO según inclinación (0–38 %) |
| 09 | `09_validacion_anomalias` | NCEI, TDRS-1 y Flying Laptop | SEU ×2,2 con ≥10 pfu (TDRS-1, p = 7·10⁻⁵⁹) |
| 10 | `10_informe_final.md` | Informe de una página | Veredicto y criterios del §7 del plan |
| 11 | `11_validacion_produccion` | Métricas clásicas, pronóstico oficial de SWPC y anticipación | Mejor que SWPC en MCC, F1 y PR-AUC, pero 27 de 38 eventos empiezan antes de tener la predicción |
| 12 | `12_alerta_fulguracion` | Alerta disparada por fulguración (catálogo NOAA), anticipación estricta por evento y alerta en dos pasadas | Dos pasadas: avisa antes 23 de 39 eventos con 56 falsas alarmas persistentes al año (v2: 61). Publicada como alerta temprana |
| 13 | `13_intensidad` | Regresión del pico y probabilidad de ≥100 MeV | No le ganan a la climatología en validación: no se publican |
| 14 | `14_atribucion_calibracion` | Etiqueta híbrida con los enlaces de DONKI y calibración de Platt | v2 sube a TSS 0,81 juzgado con la etiqueta híbrida; v2.1 no aporta; Platt sube el BSS a 0,32 (8 eventos) |

## Paquete `src/cmeimpact/`

| Módulo | Contenido |
|---|---|
| `download.py` | Descarga de DONKI por meses (`fetch_donki`) y URL de OMNI |
| `omni.py` | `load_omni`: OMNI2 horario (viento, Kp, Dst, F10.7, manchas, p>10 MeV) |
| `goes.py` | Electrones >2 MeV de GOES (pipeline anterior) y utilidades de descarga `_get` y `_save` |
| `protons.py` | Protones GOES: EPEAD `cpflux` (GOES-13/15) y SGPS (GOES-16/19/18), integrado en log-log con manejo del yaw flip; lista de eventos de NOAA |
| `sep.py` | `detect_events`, `match_events`, `cme_first_analysis`, `attribute` (la CME más rápida de la ventana) y `add_labels` |
| `features.py` | Fulguraciones enlazadas y automáticas, conexión magnética, fondo de protones, historia y percentil de velocidad |
| `geometry.py` | Ángulo a la Tierra, pie de la espiral de Parker (`footpoint_lon`) y `connection_sep` |
| `dataset.py` | Pipeline anterior de electrones y Kp (`add_flare_time`, `combined_e2`) |
| `stats.py` | Tasas por intervalo con intervalo de Wilson |
| `evaluate.py` | TSS, HSS, POD, FAR, PR-AUC, Brier, BSS, precisión, F1, especificidad, MCC, ROC-AUC; bootstrap por bloques mensuales; diferencias pareadas; validación dejando un año fuera; universo de modelado |
| `models.py` | Réplica de v1 con Platt, diseño de la logística v2, boosting monótono (`FINAL_GBM`) |
| `swpc.py` | Reportes diarios de NOAA (RSGA, eventos y regiones) y probabilidad oficial de protones antes y después de cada CME |
| `flare_alert.py` | Catálogo de fulguraciones ≥M1 de NOAA con ubicación, disponibilidad real (DONKI), etiqueta, diseños y anticipación por evento |
| `intensity.py` | Validación dejando un año fuera de la regresión del pico, escala S y probabilidad de ≥100 MeV dado el pico |
| `retrain.py` | Reentrenamiento completo y resumen para la PR mensual: cambios de coeficientes y rendimiento anterior → nuevo fuera del ajuste (`.github/workflows/retrain.yml`) |
| `export.py` | Ajusta y exporta al backend la logística v2 en tiempo real con su calibración (`sep_v2.json`) y las dos pasadas de la alerta por fulguración (`sep_flare_v1.json`, `sep_flare_loc_v1.json`) |
| `exposure.py` | Catálogo de CelesTrak (vía `sentinel.catalog`), propagación kepleriana, capas L dipolares, exposición y nivel de riesgo |
| `anomalies.py` | Cargadores de NCEI y Flying Laptop, épocas superpuestas y razón de tasas |
| `pipeline.py` | Un comando: descargas y ejecución de los notebooks |

Aparte, `scripts/drag_table.py` genera la tabla de arrastre de la web con NRLMSIS 2.1. Lleva sus propias dependencias: `uv run --script ml/scripts/drag_table.py`, desde la raíz.

## Datos (`data/`)

| Carpeta | En git | Contenido |
|---|---|---|
| `raw/` | no | Crudos tal como llegan (DONKI, OMNI, GOES, NOAA SEP, SWPC RSGA, eventos y regiones, CelesTrak, Flying Laptop). Nunca se editan |
| `processed/` | no | `protons_5m.parquet`, `sep_events.parquet`, `dataset_sep_v2.parquet`, `flares_m.parquet`, `flares_m_ciclo23.parquet` y predicciones de los notebooks 05 y 06 |
| `external/ngdc_anomalies/` | sí | Anomalías de NCEI (`anom5j.xls`, `tdrs5j.xls`) |

## Reglas

- Todo en UTC.
- Sin comentarios en el código; las explicaciones van en los notebooks.
- Semilla 42.
- Toda selección se hace con 2010–2022; la prueba (2023–jul 2026) se usa una vez.
- El ESA Anomaly Dataset tiene el tiempo anonimizado y **no se usa**.
