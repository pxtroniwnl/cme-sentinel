# Glosario

Definiciones en español para mantener coherencia entre código, docs, UI y análisis.

## A–F

- **AE (Auroral Electrojet Index)**: Índice que mide intensidad de corrientes electrojet aurorales. Valores altos suelen asociarse a subtormentas aurorales. Usado como contexto complementario.
- **AE_INDEX / AU_INDEX / AL_INDEX**: Componentes del electrojet auroral (Upper/Lower). `AE_INDEX` suele usarse como máximo diario o instantáneo según agregación.
- **Arrastre (Drag)**: Fuerza de frenado sobre satélite debido a colisiones con partículas de la atmósfera superior (termósfera) expandida por calentamiento geomagnético. Afecta principalmente **LEO**.
- **BZ_GSM**: Componente norte–sur del campo magnético interplanetario en sistema de coordenadas GSM. **Negativo (Bz < 0)** favorece reconexión magnética con magnetosfera terrestre → mayor probabilidad de tormenta geomagnética.
  - **BZ_GSM_min**: Mínimo (más negativo) en ventana temporal. **Crítico** para evaluar componente sur.
  - **BZ_GSM_max**: Máximo (más positivo) en ventana temporal. **No usar** para umbral "sur".

## C

- **CME (Coronal Mass Ejection / Eyección de Masa Coronal)**: Gran expulsión de plasma y campo magnético desde la corona solar. Puede viajar 1–3 días hasta llegar a Tierra.
- **CMEAnalysis (DONKI)**: Análisis geométrico del CME: `latitude`, `longitude`, `halfAngle`, `speed`, `type`, `note`, etc. Define el **cono** de propagación.
- **Cono CME**: Modelo geométrico (cono) que aproxima la extensión angular del CME. Intersección con dirección Tierra determina si es **Earth-directed** (derivado, **no** viene como flag en DONKI).
- **CZML**: Formato JSON para describir escenas dinámicas en CesiumJS (órbitas, trayectorias, eventos temporales).

## D

- **Dst (Disturbance Storm Time)**: Índice clásico de actividad geomagnética (corriente de anillo). Menor (más negativo) = tormenta más intensa. **OMNI no trae Dst**; usa **SYM-H**.
- **Drag térmico**: Ver **Arrastre**. Incremento brusco tras tormentas intensas (calentamiento termósfera → mayor densidad a altitudes LEO).

## E

- **Earth-directed**: CME con geometría que apunta hacia la magnetosfera terrestre (interseca región efectiva). En DONKI se **deduce** por `lat/lon/halfAngle` (no existe columna `isEarthDirected`).
- **ESA Anomaly Dataset**: Dataset con anomalías satelitales anonimizado temporalmente. **Nunca alinear con DONKI/OMNI** para análisis causal (ver AGENTS.md).

## G

- **GEO (Geostationary Orbit)**: Órbita geoestacionaria (~35.786 km). Menor sensibilidad a drag térmico, mayor exposición a radiación/partículas.
- **GSM (Geocentric Solar Magnetospheric)**: Sistema de coordenadas usado para IMF (`BZ_GSM`).
- **GST (Geomagnetic Storm)**: Tormenta geomagnética registrada en DONKI (endpoint `GST`). Lista eventos causales en `linked_activity_ids`. **Causalidad: GST → CME** (buscar GST por CME es equivocado).
- **Gunter's Space Page**: Fuente narrativa sobre satélites/estado. Requiere **atribución obligatoria**. No usar para entrenar IA.

## H

- **HAPI (Heliophysics Application Programming Interface)**: API estándar para datos heliosféricos (OMNI vía CDAWeb). Requiere leer `/info` (nombres columnas, fills). CSV sin header.

## I

- **IMF (Interplanetary Magnetic Field)**: Campo magnético transportado por viento solar. Componente `BZ_GSM` clave para acoplamiento magnetosférico.

## K

- **Kp**: Índice geomagnético planetario (3-horas). Útil histórico; OMNI focal en **SYM-H/AE**.

## L

- **LEO (Low Earth Orbit)**: Órbita baja (~200–2000 km). **Más vulnerable** a incremento de drag tras tormentas geomagnéticas (especialmente < 700–800 km). Starlink-like muy sensible.
- **LOD (Level of Detail)**: Técnica para reducir carga visual/render según distancia/zoom (clave con catálogo completo de satélites).

## M

- **MEO (Medium Earth Orbit)**: Órbita media (~2.000–35.786 km). Sensibilidad intermedia.

## O

- **OMNI**: Dataset combinado de observaciones en L1 (OMNIWeb/HAPI). Provee índices geomagnéticos + parámetros IMF + protones.

## P

- **Parquet (particionado por año)**: Formato columnar eficiente. Repo usa `year=YYYY/part-*.parquet` para OMNI/DONKI/gp_history.

## R

- **Riesgo probabilístico**: Estimación cualitativa (bajo/medio/alto) con incertidumbre explícita. **No afirma daño confirmado**. Separa **drag** vs **SEP**.
- **Replay histórico (Time Machine)**: Modo para reproducir estado pasado (2012–2026). Usa **TLE histórico** más cercano (±7 días) al instante `t`.

## S

- **SEP (Solar Energetic Particles)**: Partículas energéticas (protones/electrones) aceleradas por CME/flare. Pueden causar **upsets** electrónicos, SEU, daño en componentes. **Sin telemetría pública** → solo **alerta**.
- **SGP4**: Modelo de propagación orbital simplificado (NORAD). Usado para calcular posición satélite desde TLE en instante dado.
- **SYM-H (Symmetric H-component)**: Índice derivado de perturbaciones campo horizontal. Equivale funcionalmente a **Dst** pero con mayor resolución temporal. **Disponible en OMNI**. Más negativo = más intenso.

## T

- **TLE (Two-Line Element)**: Conjunto de elementos orbitales NORAD para propagar órbita con SGP4.
- **TLE histórico**: TLE correspondiente a fecha histórica. Para replay, seleccionar **TLE con epoch más cercano a `t`** dentro de **±7 días** (política repo).
- **Time Machine**: Interfaz de línea temporal con scrubbing + playback + salto a eventos. Soporta histórico + "Ahora".
- **Trazabilidad**: Metadatos expuestos en modo Investigación: `tleSource`, `tleEpoch`, `deltaDaysToTle`, fuentes (DONKI/OMNI), ventana incertidumbre.

## U

- **Uncertainty (Incertidumbre)**: Siempre explícita: `arrival_min`, `arrival_max`, `angle_uncertainty`, `velocity_uncertainty`. Representada visualmente (franja sombreada, borde difuminado, opacidad).
- **USSPACECOM/18 SDS**: Fuente de datos SSA orbitales. Requiere citación en derivados.
