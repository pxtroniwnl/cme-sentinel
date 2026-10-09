# Datos – Visión General

## Fuentes

| Fuente | Rol | Cobertura | Estado/Notas |
|---|---|---|---|
| [DONKI (NASA CCMC)](https://ccmc.gsfc.nasa.gov/tools/DONKI/) | CMEs, CMEAnalysis, GST, SEP | Event-based | Geometría cono. **Sin `isEarthDirected`** (derivado). **GST→CME**. |
| [OMNI HAPI (NASA GSFC SPDF)](https://cdaweb.gsfc.nasa.gov/hapi/) | SYM-H, BZ_GSM, AE, protones | 1963+ (HRO 5-min) | CSV sin header, leer `/info`. Fills por parámetro. % nulos protones ~44,6%. |
| [Celestrak](https://celestrak.org/) | TLEs tiempo real | Activo | Modo "Ahora". |
| [Space-Track gp_history](https://www.space-track.org/) | TLEs históricos | Histórico | ~12 GB, particionado año. Selección ±7d (ADR-0004). |
| [Gunter's Space Page](https://space.skyrocket.de/) | Narrativo (extra) | Selectivo | Atribución obligatoria. No IA training. |

## Política de datos

- **gp_history clase "1/lifetime"** (~12 GB). Vive en `data/` (symlink NTFS). **Siempre acotar `--start`** al descargar.
- **Timestamps UTC** siempre.
- **Parquet particionado por año** (`year=YYYY/`).
- **Nunca commitear** `.env`, `data/`, `*.parquet`, `.venv/`.

## Citas obligatorias

- **Orbital/TLE**: `USSPACECOM/18 SDS`
- **OMNI**: NASA GSFC/SPDF
- **DONKI**: NASA CCMC
- **Gunter's**: © Gunter Dirk Krebs 1996–2026

## Excepción causal

**ESA Anomaly Dataset**: eje temporal anonimizado → **nunca alinear** con DONKI/OMNI. Ver AGENTS.md.

## Lectura recomendada

- [OMNI](./omni.md)
- [DONKI](./donki.md)
- [GP History](./gp-history.md)
- [Gotchas](./gotchas.md) (canónico)
