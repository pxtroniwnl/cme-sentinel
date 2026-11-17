# CME Sentinel: traspaso de contexto para Claude Code

Lee este archivo completo y después `docs/ML_PLAN.md`. Este archivo manda cuando los dos se contradigan, porque se escribió después de revisar el repo.

> **Estado (2026-11-17): los pasos 1 a 5 de la sección 8 están hechos.**
> - Notebooks 01–09 y 11 en `notebooks/`; informe en `notebooks/10_informe_final.md`; código en `ml/` (ver `ml/README.md`).
> - Modelo final: logística v2.
> - Veredicto: mejor que v1, que las reglas físicas y que el pronóstico oficial de SWPC en discriminación, pero **no apto como alerta temprana**, porque con DONKI como entrada 27 de 38 eventos de prueba empiezan antes de tener la predicción. Apto como ranking de riesgo posterior a la CME.
> - Varias afirmaciones de este archivo resultaron distintas al revisarlas:
>   - no existía `data/` en la raíz;
>   - v1 usó la lista de eventos de NOAA, no una serie de protones;
>   - OMNI `p10` termina en 2020-03;
>   - `ml/ingesta/descargar_datos.py` no existía.

## 1. Qué se quiere

Un modelo que diga cuándo una CME pone en riesgo la electrónica de un satélite. Se trabaja **solo en notebooks**, documentados en español, con el porqué de cada decisión, gráficas exploratorias e insights. La integración en la web se hace después, cuando haya un modelo validado y un pipeline reproducible.

## 2. Por qué no se predice "daño" directamente

No existe una etiqueta pública "CME X dañó satélite Y" (ver `docs/satellite-anomaly-data-sources.md`, que ya lo concluye). Por eso el planteo es en dos etapas:

1. **ML supervisado:** CME + fulguración → evento de protones solares (SEP) en la Tierra.
2. **Física, sin ML:** flujo de protones → exposición de cada satélite según su órbita.

Las anomalías históricas se usan solo para validar la asociación. El resultado se llama **riesgo de exposición**, nunca probabilidad de daño.

## 3. Lo que ya existe en el repo (no rehacer a ciegas)

- `backend/data/models/hazard-v1.json`: regresión logística con calibración Platt, 9.926 CMEs de DONKI, ajuste 2010 a 2019, calibración 2020 a 2022, prueba 2023 a jul-2026. Fuente declarada: `notebooks/06_cme_etiquetas_fisicas.ipynb`, que **no está en GitHub** (`/data` y esos notebooks están solo en local).
- Resultados de v1 en prueba:

| Objetivo | Etiqueta | ROC-AUC | PR-AUC | Tasa base | BSS |
|---|---|---|---|---|---|
| protons | Inicio de evento NOAA (>10 MeV, ≥10 pfu) en [t0, t0+72 h] | 0,597 | 0,150 | 0,068 | −0,004 |
| electrons | Fluencia diaria >2 MeV ≥ 1e8 en días t0+2 a t0+5 | 0,758 | 0,464 | 0,225 | +0,031 |
| kp5 | Kp ≥ 5 en el tránsito balístico ± 24 h | 0,461 | 0,229 | 0,244 | −0,042 |

- El README dice que v1 no superó al pronóstico oficial de SWPC, así que corre en modo sombra (`shadow.yml`, rama `shadow-log`) y no se muestra en la web.
- Otros modelos exportados: fulguraciones (A), impacto y tránsito (B1, B2), nowcast de Kp (B3), decaimiento orbital (C), anomalías ESD y ECEMP con NCEI 1963 a 1994 (D).
- `notebooks/ngdc_spacecraft_anomalies.ipynb`: EDA de las anomalías de NCEI ya hecho.
- `hazard.py` usa el **primer análisis** de cada CME (por `submissionTime`), que es lo disponible en tiempo real. Mantener ese criterio.

## 4. Qué debe corregir v2 respecto a v1 (objetivo protones)

1. **Atribución de la etiqueta.** v1 marca positiva toda CME con un evento en las 72 h siguientes. En períodos activos eso etiqueta como positivas muchas CMEs que no causaron nada (tasa base 6,8 %, muy alta para algo tan raro). v2: construir primero la lista de eventos SEP, y atribuir cada evento a una sola CME candidata (la más rápida de la ventana previa). Las demás quedan negativas y marcadas como ambiguas; reportar la sensibilidad excluyéndolas.
2. **Evento ya en curso.** Excluir del entrenamiento las CMEs que salen cuando el flujo ya está sobre el umbral.
3. **Geometría correcta.** v1 usa el ángulo hacia la Tierra (`ang_tierra`), que sirve para tormentas. Para protones importa la conexión magnética: el pie de la línea de campo está al oeste, en `lon_pie = Ω·r / V_viento` (~58° con 400 km/s). Feature: `sep_conexion = |lon_fuente − lon_pie|`. Verificar la convención de signo de la longitud de DONKI con un evento conocido del limbo oeste (10-sep-2017).
4. **Fulguración.** v1 usa el máximo de rayos X en las 3 h previas. Añadir clase, duración, tiempo de subida y ubicación de la fulguración enlazada en DONKI.
5. **Modelo.** Probar gradient boosting con regularización fuerte además de la logística, porque la física sugiere umbrales.
6. **Ventana.** Elegirla con el histograma de retardo CME → inicio del evento, no fijarla a 72 h.

## 5. Vara de comparación

v2 se evalúa en el **mismo corte temporal que v1** (prueba 2023 a jul-2026) y se compara contra:

- climatología,
- una regla física (velocidad sobre un umbral y fuente al oeste),
- la réplica de v1 con sus mismas features y su misma etiqueta,
- v1 con la etiqueta nueva (para separar cuánto mejora la etiqueta y cuánto el modelo).

Métricas: TSS, HSS, recall, FAR, PR-AUC, Brier y BSS, con intervalos por bootstrap. No reportar accuracy. Si v2 no supera a la regla física ni a v1, se dice con números y no se despliega.

## 6. Datos

- Mirar primero qué hay en `data/` local: la tabla de 9.926 CMEs y las series que usó v1. Reutilizarlas.
- Para lo que falte, `ml/ingesta/descargar_datos.py` (adjunto en el chat) baja DONKI (CME, FLR, SEP, IPS, GST), OMNI horario, anomalías de NCEI, Flying Laptop (DaRUS-443) y el catálogo de CelesTrak. Solo usa la librería estándar. No se probó contra las fuentes reales: revisar el `manifest.json` que genera.
- Serie de protones para la etiqueta: confirmar qué usó v1. Si OMNI horario cubre ≥10 MeV hasta 2026, sirve para todo el período; si no, GOES de NCEI (cambio de instrumento en 2020, comprobar continuidad).
- Para validar: Flying Laptop (2.129 SEU con posición, 2017 a 2018) es la mejor fuente que se solapa con DONKI. Controlar la posición (SAA y latitud) antes de comparar con el flujo.

## 7. Reglas del repo (de `AGENTS.md`)

- Responder en español. README en inglés; actualizarlo si cambia la arquitectura.
- Sin comentarios en el código salvo que se pidan. Las explicaciones van en celdas de texto de los notebooks.
- Todo en UTC.
- Nunca alinear el ESA Anomaly Dataset contra eventos solares.
- `backend/` es solo stdlib en runtime: el código de modelado va en `ml/` o `notebooks/`, con sus propias dependencias.
- Todo gratis.

## 8. Orden de trabajo

1. Inventario de `data/` y de los notebooks locales 01 a 06. Reportar qué hay.
2. Notebooks 01 y 02 del plan (ingesta y etiqueta). **Parar y reportar cuántos eventos SEP hay y cuántos positivos quedan tras la atribución.**
3. Notebooks 03 y 04 (dataset y EDA con insights).
4. Notebooks 05 a 07 (baselines, modelo, interpretación y errores).
5. Notebooks 08 y 09 (exposición orbital y validación) e informe final.

Trabajar en una rama (`ml/sep-v2`), no en `main`: `main` despliega a producción.

## 9. Mensaje inicial sugerido

> Lee `docs/ML_HANDOFF.md` y `docs/ML_PLAN.md`. Empieza por el paso 1 de la sección 8 del handoff y repórtame antes de seguir.
