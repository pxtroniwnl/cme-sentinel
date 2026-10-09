# Documentación de CME Sentinel

> Mapa navegable para entender el proyecto de principio a fin. Todo está pensado para que cualquier persona (o agente) pueda ponerse al día rápidamente.

## 1. Leer en este orden (Onboarding)

Si es la primera vez que llegas aquí, sigue este recorrido:

0. **[Landing: qué es esto y qué nos afecta](./guides/landing.md)** – El proyecto en 7 tramos: CME, viaje, tormenta, vía orbital, vía electrónica, qué nos toca en Tierra, y el CTA a la app.

1. **[Física: Cadena causal](./physics/causal-chain.md)** – CME → tormenta geomagnética → drag orbital + vía electrónica (SEP).
2. **[Física: Geomagnetismo](./physics/geomagnetism.md)** – SYM-H vs Dst, Bz_GSM (min vs max), AE_INDEX, umbrales.
3. **[Física: Propagación CME](./physics/cme-propagation.md)** – Cono, velocidad, tiempo de llegada, incertidumbre, Earth-directed.
4. **[Física: Radiación (SEP)](./physics/radiation.md)** – Protones, % nulos, alertas válidas, limitaciones.
5. **[Física: Decaimiento orbital](./physics/orbital-decay.md)** – Drag térmico, sensibilidad LEO, rol de TLEs.
6. **[Datos: Visión general](./data/overview.md)** – Fuentes, cobertura, política, citas.
7. **[Datos: OMNI](./data/omni.md)** – Diccionario, HAPI, gotchas prácticos.
8. **[Datos: DONKI](./data/donki.md)** – Endpoints, causalidad GST→CME, geometría cono.
9. **[Datos: GP History (TLEs históricos)](./data/gp-history.md)** – Selección TLE más cercano ±7 días.
10. **[Datos: Gotchas (compendio canónico)](./data/gotchas.md)** – Errores fáciles de cometer y cómo evitarlos.
11. **[Arquitectura: Visión general](./architecture/overview.md)** – Principios, honestidad de incertidumbre, probabilístico vs determinista.
12. **[Arquitectura: Data Flow](./architecture/data-flow.md)** – End-to-end (ingesta → cálculo riesgo → visualización).
13. **[Arquitectura: Decisiones (ADRs)](./architecture/decisions/README.md)** – Por qué se eligieron stack y modelos.
14. **[API: Visión general](./api/overview.md)** – Diseño, rangos, paginación, trazabilidad.
15. **[Guía: Desarrollador](./guides/developer-guide.md)** – Setup, entorno, symlink NTFS, ejecutar local.
16. **[Guía: Usuario](./guides/user-guide.md)** – Time Machine, modos, capas de riesgo, leer incertidumbre.
17. **[Troubleshooting](./guides/troubleshooting.md)** – Síntomas reales y su causa: globo negro, layout roto, datos vacíos.
18. **[Operaciones: despliegue](./ops/deployment.md)** – Docker Compose, Render, Railway, Fly.io, healthchecks.
19. **[Glosario](./glossary.md)** – Unificación de términos.

## 2. Propósito del proyecto

**CME Sentinel** es una herramienta de visualización 3D e investigación causal: **CME → efecto satelital**. Permite ver, en modo tiempo real y **replay histórico** (2012–2026), cuándo una eyección de masa coronal (CME) puede afectar satélites activos, distinguiendo:

- **Vía orbital (drag)**: calentamiento termósfera → incremento de arrastre → decaimiento/reeentrada (efecto retardado). Visible indirectamente vía órbitas/TLEs.
- **Vía electrónica (SEP)**: protones energéticos → posibles upsets/daño radiativo (inmediato). **No visible** en TLEs; requiere telemetría pública limitada (OMNI).

**Principio clave:** Mostrar **riesgo probabilístico**, nunca daño confirmado. La incertidumbre (ventana de llegada, ángulo, velocidad) debe ser siempre visible.

## 3. Fuentes de datos (resumen)

| Fuente | Uso | Notas |
|---|---|---|
| [DONKI (NASA CCMC)](https://ccmc.gsfc.nasa.gov/tools/DONKI/) | CMEs, CMEAnalysis (cono), GST, SEP | Geometría de cono. **No hay `isEarthDirected`** → derivado por geometría. Causalidad **GST→CME**. |
| [OMNI HAPI (NASA GSFC)](https://cdaweb.gsfc.nasa.gov/hapi/) | Estado geomagnético continuo (SYM-H, BZ_GSM, AE, protones 10/30/60 MeV) | Horario/5-min. **SYM-H** (no Dst). Interesa **BZ_GSM_min** (componente sur). % nulos protones ~44,6%. |
| [Celestrak](https://celestrak.org/) | TLEs tiempo real | Para modo "Ahora". |
| [Space-Track gp_history](https://www.space-track.org/) | TLEs históricos | Para **replay histórico**. Selección: TLE más cercano a `t` (±7 días) por NORAD ID. |
| [Gunter's Space Page](https://space.skyrocket.de/) | Contexto narrativo (opcional) | Capa extra. **Atribución obligatoria**: © Gunter Dirk Krebs 1996–2026. |

Ver detalles en [Datos: Visión general](./data/overview.md).

## 4. Aplicación Web (Time Machine + 3D)

La app permite:

- **Time Machine**: scrubbing + playback con velocidades (1x–60x). Soporta **replay histórico 2012–2026** y modo "Ahora".
- **Visualización 3D**: Tierra, órbitas (SGP4), conos CME 3D con ventana de incertidumbre (franja sombreada + borde difuminado).
- **Filtros**: `Solo LEO (< 2000 km)` por defecto (prioriza vulnerables). Toggle para mostrar todos.
- **Modos**: `Divulgativo` / `Investigación`. Investigación muestra valores crudos, trazabilidad TLE, parámetros cono, scoring.
- **Capas de riesgo independientes**: `Riesgo orbital (drag)` y `Alerta radiación (SEP)`. Ambas **probabilísticas**.
- **Trazabilidad**: `tleSource`, `tleEpoch`, `deltaDaysToTle` visibles en modo investigación.

## 5. Principios rectores

- **Honestidad de incertidumbre**: ventana min–max siempre visible. Cono con opacidad decreciente hacia borde.
- **Probabilístico, nunca determinista**: evitar % exactos. Usar etiquetas cualitativas con aclaración "probabilístico".
- **Separación de vías**: drag (retardado) vs SEP (inmediato) con escalas distintas.
- **Reproducibilidad científica**: mismo `time` + mismo contexto → mismo resultado. Cache determinista.
- **Trazabilidad**: exponer fuentes, época TLE, delta días.
- **Defensive con gotchas**: seguir [compendio canónico](./data/gotchas.md).
- **Docs-first**: decisiones → [ADRs](./architecture/decisions/README.md).

## 6. Enlaces rápidos

- [AGENTS.md (contexto repo)](../AGENTS.md) – Convenciones, gotchas, layout actual
- [README.md raíz](../README.md) – Visión global (inglés)
- [README.es.md raíz](../README.es.md) – Traducción español
- [Scripts](../scripts/README.md) – Ingesta OMNI/DONKI/gp_history/Gunter
- [Notebooks](../notebooks/README.md) – Investigación (validación/exploración)

## 7. Citas y atribución

- **TLEs/órbitas**: USSPACECOM / 18th Space Defense Squadron (18 SDS). Datos derivados citando `USSPACECOM/18 SDS`.
- **OMNI**: NASA Goddard Space Flight Center (GSFC), Space Physics Data Facility (SPDF).
- **DONKI**: NASA Community Coordinated Modeling Center (CCMC).
- **Gunter's Space Page**: © Gunter Dirk Krebs 1996–2026, [space.skyrocket.de](https://space.skyrocket.de). Derivados deben mantener atribución.
- **ESA Anomaly Dataset**: **No usar** para alineación causal (anonimización temporal). Ver AGENTS.md.
