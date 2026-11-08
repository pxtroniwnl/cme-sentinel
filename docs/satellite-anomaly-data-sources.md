# Fuentes de datos: anomalías de satélites y su relación con CMEs

Revisión del 2026-11-08. Pregunta: ¿existe data real, ya curada, que diga "este satélite falló por un CME"?

## 1. Conclusión

**No encontré ningún dataset público que ligue una falla de satélite directamente a un CME.** Las piezas existen por separado:

| Pieza | Fuente verificada | Qué tiene | Qué no tiene |
|---|---|---|---|
| Fallas con mecanismo | NGDC `anom5j` / `tdrs5j` (1963–1994) | Satélite, fecha, síntoma, causa física (ESD/SEU/ECEMP) | Origen solar. Ninguno de los 5 033 comentarios dice "CME". Termina en 1994 |
| Fallas modernas | EXIS GOES-16/17 (2016–2022) | ~1 770 marcas de tiempo UTC con milisegundos | Causa ni síntoma: el archivo solo trae `Timestamp` y `Datetime` |
| SEU modernos con posición | Flying Laptop, DaRUS-443 (ago-2017 → may-2018) | 2 129 SEU con latitud, longitud, altitud y marca UTC en milisegundos; CC BY 4.0, público | Causa solar: todas son SEU de un solo satélite LEO |
| CMEs con su efecto en la Tierra | Richardson & Cane (1996–2026) | ICME medido en sitio, CME LASCO asociado, Dst | Fallas de satélite |
| CMEs y tormentas, con vínculos | DONKI | CME, tormenta (GST), choque (IPS) y actividades enlazadas | Fallas de satélite |

**Lo más cercano a "directo" con datos reales y públicos** es unir las marcas de tiempo de EXIS (2016–2022) con el catálogo de ICMEs y DONKI, que sí se solapan. Aun así sería una etiqueta **inferida por tiempo**, no una causa declarada, y falta confirmar qué representa cada marca de EXIS (no abrí su README).

De las fuentes añadidas en la segunda ronda, **la mejor para unir con CMEs es Flying Laptop (DaRUS-443)**: es la única con eventos SEU reales, posición y hora UTC exacta, pública y de 2017–2018, que se solapa con DONKI y con el catálogo de ICMEs. Sigue sin traer causa solar.

El paper de Buitrago-Leiva et al. 2024 (*Aerospace*), que compara anomalías LEO y GEO de 2010–2022 con CMEs, sigue sin abrirse (403). Los metadatos abiertos de Crossref confirman sus fuentes de datos: la base de anomalías que usa es *Public Record Satellite Anomaly Database* de Telastra, y no pude encontrarla (sección 6).

## 2. Cómo leer las matrices

**Regla:** solo entran las fuentes que abrí y leí en esta sesión (página, archivo o llamada real a la API). Lo demás está en la sección 6, sin puntuar.

Símbolos: ✅ cumple · ⚠️ parcial · ❌ no cumple · ➖ no aplica.

Criterios de la matriz A (anomalías):
1. **Anomalía real**: falla o anomalía de un satélite real.
2. **UTC real**: fecha y hora reales, no anonimizadas.
3. **Satélite**: identifica el satélite.
4. **Mecanismo**: trae causa física (ESD, SEU, etc.).
5. **Causa CME**: atribuye la falla a un CME de forma directa.
6. **2010+**: cubre años que se solapan con DONKI.
7. **Público**: descargable sin pedir permiso.
8. **Causal**: se puede usar en análisis causal sin violar la regla de oro del `AGENTS.md`.

## 3. Matriz A: fuentes de anomalías

| # | Fuente | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | ✅ | Evidencia | Qué le falta |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 | NGDC `anom5j.xls` | ✅ | ⚠️ | ⚠️ | ⚠️ | ❌ | ❌ | ✅ | ✅ | 3 | Leí el archivo: 5 033 filas, 1963-02-14 → 1994-09-11. `ADIAG`: UNK 2 587, ESD 1 072, SEU 822, ECEMP 490, RFI 8, SDC 7. 86 % con hora UT. 0 comentarios con "CME" | Origen solar; 51 % sin diagnóstico; muchos IDs anónimos (`@PN0101`); sin años 2010+ |
| A2 | NGDC `tdrs5j.xls` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ | 6 | 5 811 filas, todas `SEU`, un solo satélite (TDRS-1), 1983-04-05 → 1993-12-30 | Origen solar; un solo satélite; sin años 2010+ |
| A3 | NCEI EXIS GOES-16/17 [`g16_g17_exs_spw.xlsx`](https://www.ngdc.noaa.gov/stp/space-weather/satellite-data/spacecraft-anomalies/data/g16_g17_exs_spw.xlsx) | ⚠️ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | 5 | Abrí el zip del xlsx: hojas `g16_exs_spw` (~919 marcas) y `g17_exs_spw` (~854), columnas `Timestamp` y `Datetime`, formato `2016:345:01:09:15:677 UTC`, última marca 2022-03-14 | Causa y síntoma (no hay columnas); no leí el README, así que no sé qué anomalía de EXIS representa cada marca |
| A4 | data.gov [Spacecraft Anomalies](https://catalog.data.gov/dataset/spacecraft-anomalies) | ⚠️ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ❌ | ➖ | 0 | Página leída: cobertura declarada 1957-10-04 → 2013-02-10, CC0, acceso "non-public", recursos = 2 enlaces HTML | Es un registro de metadatos, no trae datos |
| A5 | AmeriGEOSS [Satellite Anomalies Due to Environment](https://data.amerigeoss.org/dataset/satellite-anomalies-due-to-environment-c6518) | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ➖ | 0 | Página leída: 7 países contribuyeron; recursos = página HTML de NGDC y `ftp://ftp.ngdc.noaa.gov/STP/ANOMALIES/`; sin rango de fechas; marcado "not open" | Datos propios; es un espejo del registro NGDC. El FTP no devolvió listado al probarlo |
| A6 | [ESA Anomaly Dataset](https://zenodo.org/records/12528695) | ⚠️ | ❌ | ⚠️ | ❌ | ❌ | ⚠️ | ✅ | ❌ | 1 | Página leída: 3 misiones, 11.6 GB, CC BY 3.0 IGO, v2 del 2025-04-17, DOI 10.5281/zenodo.15237121. La página no menciona fechas ni anonimización; el `AGENTS.md` del repo dice que el eje temporal está anonimizado | Fechas utilizables (por regla del repo); causa de clima espacial; es telemetría, no un registro de fallas |
| A7 | [Flying Laptop: Single Event Upset Data 2017-08 till 2018-05](https://doi.org/10.18419/DARUS-443) (Universidad de Stuttgart) | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | 6 | Página de DaRUS leída: `DetectedSEUTimeTags_with_TLE_Data.csv` (194.9 KB, 6 variables, 2 129 observaciones, 2017-08-15 → 2018-05-28) con `Lat`, `Lon`, `Alt` (m), `Timestamp` (ms UTC, época Unix) y fuente de la posición; más `TLEs.rar` (61.8 KB). CC BY 4.0, acceso público, v2.0. Medido por el computador de a bordo UT-699 | Origen solar; un solo satélite; 10 meses; sin tipo de falla más allá de SEU |
| A8 | [MSS1: eventos de radiación en la SAA 2024](https://zenodo.org/records/18277877) | ⚠️ | ⚠️ | ⚠️ | ❌ | ❌ | ✅ | ✅ | ✅ | 3 | Página leída: 7 archivos CDF L2 (295.1 MB) de 3 eventos (9-abr, 15-jul, 24-sep de 2024), CC BY 4.0. Archivos con prefijo `MSS1A`/`MSS1B` y marca `TEST`; la página no nombra el instrumento | Son observaciones de partículas, no anomalías; instrumento y unidades sin documentar en la página |
| A9 | [Reentradas Starlink 2020–2024](https://www.frontiersin.org/journals/astronomy-and-space-sciences/articles/10.3389/fspas.2025.1572313/full) (Oliveira, Zesta, Garcia-Sage 2025) | ⚠️ | ⚠️ | ⚠️ | ❌ | ⚠️ | ✅ | ⚠️ | ✅ | 2 | Declaración de datos leída: TLE de Space-Track (cuenta gratuita), Dst de Kyoto, F10.7 de NRC Canadá; 523 satélites en el análisis (el texto dice 523 y el pie de la figura 8, 532). No publican la tabla derivada | Pérdida por arrastre, no falla electrónica; tabla derivada; vínculo con CMEs (solo usa Dst) |
| A10 | [CosmicDance (arXiv 2509.19647)](https://arxiv.org/pdf/2509.19647) | ⚠️ | ⚠️ | ✅ | ❌ | ⚠️ | ✅ | ❌ | ✅ | 3 | Texto leído: 4 tormentas de 2024 (11-may, 12-ago, 8-oct, 11-oct); 4 708 Starlink analizados; 236 superaron el percentil 95 de cambio de altitud el 11-may; 76 sondas RIPE Atlas en 23 países. El paper no dice que publique su dataset | Dataset propio; solo enlaza fuentes originales |
| A11 | [STTS-Reentry (Zenodo 19208382)](https://zenodo.org/records/19208382) | ⚠️ | ❌ | ⚠️ | ❌ | ❌ | ✅ | ⚠️ | ✅ | 2 | Página leída: preprint (no revisado por pares), 257 reentradas Starlink 2020–2026 y 500 satélites operativos; solo un PDF de 95.8 kB; código en GitHub; menciona 6 objetos de la tormenta de feb-2022 con TLE | Tabla de eventos; revisión por pares |
| A12 | [Zenodo 20665577: clasificación de upsets en SRAM](https://zenodo.org/records/20665577) | ❌ | ❌ | ❌ | ⚠️ | ❌ | ❌ | ✅ | ➖ | 1 | Página leída: datos y código **simulados** ("synthetic data generation"), 112.6 MB, CC BY 4.0 | No es dato de vuelo |

## 4. Matriz B: catálogos de CMEs, entorno espacial y APIs

Criterios: **Público** (sin cuenta), **Sin llave** (no pide API key), **UTC** (marcas de tiempo en UT), **2010+** (cubre el solape con DONKI), **Máquina** (JSON/CSV/XLSX o API), **Enlaza CME** (trae el CME asociado al evento).

| # | Fuente | Público | Sin llave | UTC | 2010+ | Máquina | Enlaza CME | Evidencia |
|---|---|---|---|---|---|---|---|---|
| C1 | [Richardson & Cane ICME](https://doi.org/10.7910/DVN/C2MHTH) · [tabla](https://izw1.caltech.edu/ACE/ASC/DATA/level3/icmetable2.htm) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Registro Dataverse (CC0, v5.1 del 2026-07-30): `icmetable2.xlsx` 82 KB y `.html`. La tabla empieza el 1996/05/27, llega a 2026 y trae Dst, velocidades y **fecha del CME LASCO asociado** |
| C2 | [NASA CCMC DONKI](https://ccmc.gsfc.nasa.gov/tools/DONKI) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Hice una llamada real a `ccmc.gsfc.nasa.gov/DONKI-API/get/CME?startDate=2024-05-08&endDate=2024-05-12`: devolvió JSON con `activityID` `2024-05-08T05:36:00-CME-001`, ubicación y notas. Endpoints en la página: CME, CMEAnalysis, GST, IPS, FLR. El catálogo M2M empieza en jun-2020 |
| C3 | [CDAW SOHO/LASCO CME v2](https://cdaw.gsfc.nasa.gov/CME_list/) | ✅ | ✅ | ✅ | ✅ | ⚠️ | ✅ | Índice leído: listas mensuales de enero 1996 a agosto 2026 (faltan jul–sep 1998 y ene 1999); versión HTML y texto; sin descarga masiva |
| C4 | [Catálogo multi-nave, Zenodo 3592426](https://zenodo.org/records/3592426) | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | 47 CMEs, 2 Excel (S1 y S2), CC BY 4.0; la página no declara el periodo |
| C5 | [Catálogos de eventos NJIT](https://sun.njit.edu/SEP3/sources.html) (índice) | ✅ | ✅ | ✅ | ✅ | ⚠️ | ⚠️ | Índice leído: protones NOAA 1976–2020, protones CDAW 1997–2017, LASCO 1996–2021, GOES protones 1986–2020, neutrones Oulu 1964–2020. Es solo un índice con enlaces |
| E1 | [GOES 1–15 SEM L1B/L2](https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ncei.swx:goes_sem-l1b-l2_ncei/html) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Página leída: jul-1974 → mar-2020, NetCDF y CSV (L1B diario, L2 mensual a 1 y 5 min). Descarga: `https://www.ncei.noaa.gov/data/goes-space-environment-monitor` |
| E2 | [GOES-R SEISS](https://ncei.noaa.gov/products/goes-r-space-environment-in-situ) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Página leída: GOES-16 a 19; MPS-HI incluye canal de electrones **>2 MeV**; L2 promedios de 1 y 5 min bajo `data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/`. La página avisa de degradación temporal por migración a la nube y no declara el rango de fechas |
| E3 | [SWPC JSON GOES](https://services.swpc.noaa.gov/json/goes/primary/) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Llamada real a `integral-electrons-1-day.json`: devolvió registros `time_tag`, `satellite`, `flux`, `energy` (`>=2 MeV`) a 5 min. Solo ventanas recientes (1, 3, 7 días), no archivo histórico |
| E4 | [GFZ Kp](https://kp.gfz.de/en/) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Página leída: Kp desde 1932, Hp30/Hp60, descarga por formulario, HTTPS, FTP y API web (Python/Matlab), CC BY 4.0, DOI 10.5880/Kp.0001. La URL `kp.gfz.de/app/json/` respondió 200; no inspeccioné el cuerpo |
| E5 | [CelesTrak SATCAT](https://celestrak.org/satcat/records.php?GROUP=STARLINK&FORMAT=csv) | ✅ | ✅ | ⚠️ | ✅ | ✅ | ❌ | Llamada real: CSV/JSON con `LAUNCH_DATE`, `DECAY_DATE`, perigeo y apogeo por satélite (p. ej. STARLINK-1007: reentrada 2024-10-02). La fecha de reentrada sirve para pérdidas por arrastre, no para fallas electrónicas |
| E6 | [Kyoto Dst](https://wdc.kugi.kyoto-u.ac.jp/dst_realtime/index.html) | ✅ | ✅ | ✅ | ✅ | ⚠️ | ❌ | Página leída: Dst horario en versión tiempo real, provisional y final; para ciencia usar provisional o final; solo uso no comercial; no declara años ni formato |
| E7 | [UCS Satellite Database](https://www.ucs.org/resources/satellite-database) | ✅ | ✅ | ➖ | ⚠️ | ✅ | ❌ | Página leída: 7 560 satélites operativos, 28 campos (masa, órbita, propósito, dueño, vida útil), Excel y texto tabulado; **actualizaciones pausadas**, última el 2023-05-01; sin licencia declarada. Útil para metadatos de flota, no trae anomalías |
| E8 | [RIPE Atlas API](https://atlas.ripe.net/api/v2/probes/?asn_v4=14593&status=1) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Llamada real: `count: 133` sondas conectadas con ASN 14593 (Starlink), en JSON. Mide latencia y pérdida de paquetes, no anomalías de satélite |

## 4.1 Matriz C: papers y documentos leídos (pistas de datos)

No son datasets. Los leí (descargué el PDF y extraje el texto) para ver **qué datos de anomalías usan** y si se pueden conseguir.

| # | Documento | Datos de anomalías que usa | ¿Público? | Evidencia | Pista |
|---|---|---|---|---|---|
| P1 | [SpaceOps 2023 #650: "Establishing a Spacecraft Anomaly Database…"](https://publications.spaceops.org/2023/download_by_id.php?id=0650) (CGMS, EUMETSAT, NOAA, NICT) | Registros de eventos de Himawari-8 y Meteosat MET-7/MET-8, 2015–2017: **84 anomalías** de MET-7 y MET-8 frente a la fluencia de electrones de 1 MeV (figura 6) | ❌ La base de CGMS se alimenta con reportes de operadores; el texto dice que "el número de naves con información pública es pequeño" | Texto extraído del PDF (8 páginas) | Registros de eventos de operadores meteorológicos (JMA y EUMETSAT); ver sección 6 |
| P2 | [Gupta et al., "A Machine Learning Approach to Predicting SEUs" (arXiv 2310.05878)](https://arxiv.org/pdf/2310.05878) | SEU de Flying Laptop: 2 130 puntos con SEU frente a ~203 920 scrubbings sin SEU (desbalance 1:94); dicen que los datos relevantes "no estaban disponibles fácilmente" | ✅ Los datos de origen son los de A7 | Texto extraído del PDF (4 páginas) | Reutilizar A7 con ventanas negativas |
| P3 | [Kirov et al. 2025, Sozopol workshop](https://www.spaceclimate.bas.bg/ws-sozopol/pdf/Articles/Kirov2025.pdf) | Compilaciones de Seradata/SpaceTrak (agregadas como en Buitrago-Leiva 2024) y el subconjunto GOES de `anom5j` (1986–) | ❌ Seradata es comercial; `anom5j` ya es A1 | Texto extraído del PDF | Cita la [UCS Satellite Database](https://www.ucs.org/resources/satellite-database) (E7) para conteos de flota |
| P4 | [Sun and Geosphere 2024, "Satellite Anomalies and Their Causes"](https://sungeosphere.org/00SGArhiv/SG_v16_No1_2024-pp10-18.pdf) | Revisión: usa NGDC (hasta 1993) más el conjunto de Iucci et al. 2005 (220 satélites, 1971–1994) | ⚠️ NGDC sí; Iucci no confirmado | Texto extraído del PDF (9 páginas) | No añade datos nuevos |
| P5 | Resumen de consultas con la industria sobre una base de anomalías (fragmento de un artículo de *Space Weather*, DOI 10.1002/2017SW001646) | Ninguno: concluye que **no hay base centralizada**, que los operadores comerciales no quieren compartir y que habría que separar bases comerciales y gubernamentales | ➖ | Solo se pudo extraer el fragmento final del PDF (4 997 caracteres) | Confirma por qué no hay dataset público |
| P6 | [CGMS-45 EUM-WP-33: eventos de instrumentos](https://cgms-info.org/Agendas/WP/CGMS-45-EUMETSAT-WP-33) | Bases de eventos de calibración y **interrupciones de datos** (data outages) que mantienen los operadores meteorológicos | ⚠️ Cada operador tiene su propio sitio; no abrí ninguno | Texto extraído del PDF (16 páginas) | Fuente probable de registros públicos de caídas de GEO |
| P7 | [Metadatos Crossref de Buitrago-Leiva 2024](https://api.crossref.org/works/10.3390/aerospace11110924) | Telastra *PRSADB* (anomalías), Space-Track, informe de la NASA sobre fallas de smallsats, SILSO, NCEI Kp/Ap, catálogo LASCO, Kyoto Dst, GOES electrones y protones | ⚠️ Las fuentes ambientales sí; PRSADB no encontrada | Metadatos leídos (CC BY 4.0); el texto completo dio 403 | Pedir el PDF y el suplemento (el registro no lista suplemento) |

## 5. Qué se puede y qué no

**Se puede (inferencia, no etiqueta directa):**
- Usar A1/A2 para estudiar mecanismos (ESD, SEU, ECEMP) y calibrar umbrales con electrones >2 MeV de E1/E2.
- Para 2017–2018, unir **A7 (Flying Laptop, 2 129 SEU con posición y hora UTC)** con C1 y C2 (ICMEs y CMEs). Es la unión más defendible: los SEU en LEO dependen de la posición (SAA, latitud), así que hay que controlarla; el artículo P2 ya genera ejemplos negativos con la misma idea.
- Para 2016–2022, unir A3 (marcas UTC de EXIS) con C1 y C2. Antes hay que leer el README de EXIS y definir una ventana de tiempo y un grupo de control con días tranquilos.
- Para LEO, usar E5 para fechas de reentrada y cruzarlas con Kp (E4) o con DONKI.

**No se puede:**
- Afirmar "falla causada por CME" con A1/A2: no hay solape con DONKI (1963–1994 contra 2010+).
- Alinear la ESA Anomaly Dataset contra eventos solares (regla de oro del `AGENTS.md`).
- Tratar A4/A5 como datos: son registros de metadatos sin archivos.

## 6. No verificadas (sin puntuar)

No pude abrirlas o solo las vi en resultados de búsqueda. Pueden ser útiles, pero **no las uses sin abrirlas primero**.

| Fuente | Link | Motivo |
|---|---|---|
| Buitrago-Leiva et al. 2024, *Aerospace* (anomalías LEO/GEO 2010–2022 vs. CMEs, Kp, Dst) | https://www.mdpi.com/2226-4310/11/11/924 | Texto completo con 403 en MDPI (con `/htm` también), recercat y DOAJ; solo se leyeron los metadatos de Crossref (matriz C, P7). Playwright no pudo abrir el navegador (falta Chrome) y `/chrome` no está disponible en esta sesión. **Primera cosa a conseguir** (PDF) |
| Telastra, *Public Record Satellite Anomaly Database* (PRSADB) | (sin enlace) | La cita aparece en Crossref (P7), pero la búsqueda no encontró ninguna página con ese nombre. Telastra es una consultora; preguntarles o a los autores |
| Sakaguchi & Nagatsuma 2022, *Space Weather* e2021SW002965, "Impact of Space Environment on Geostationary Meteorological Satellite Data Outage" | https://doi.org/10.1029/2021SW002965 | Solo búsqueda: según los resúmenes, 11 eventos de imagen incompleta en Himawari-8 y 84 alertas de servicio en Meteosat (2015–2017) a partir de registros de eventos de operadores. No abrí el paper ni esos registros |
| Registros de eventos de operadores meteorológicos (JMA Himawari, EUMETSAT Meteosat) | (sin enlace verificado) | Pista de P1 y P6; no abrí ninguna página de operador |
| RAND RR-560, "Satellite Anomalies" | https://www.rand.org/pubs/research_reports/RR560.html | Solo búsqueda |
| Flying Laptop: otros datasets del mismo repositorio (telemetría, ruido de radio) | https://darus.uni-stuttgart.de/dataverse/irs_SatTech_FLP | Solo se leyó el listado (4 datasets: telemetría DARUS-451, descripción de telemetría DARUS-456, ruido de radio DARUS-1245 y el SEU A7); no abrí los otros tres |
| Lohmeyer & Cahoy 2013, *Space Weather* (26 anomalías de amplificadores Inmarsat) | https://dspace.mit.edu/bitstream/1721.1/110812/1/Lohmeyer_et_al-2013-Space_Weather.pdf | 429 (límite de peticiones) |
| Earth, Planets and Space 2018 (anomalías LEO con NOAA-15) | https://earth-planets-space.springeropen.com/articles/10.1186/s40623-018-0852-2 | Redirige a un login de Springer |
| data.gov "Satellite Anomalies Due to Environment" | https://catalog.data.gov/dataset/satellite-anomalies-due-to-environment1 | 404 (también en `catalog-beta`); solo se abrió el espejo A5 |
| Kaggle "Spacecraft Anomaly Data" | https://www.kaggle.com/datasets/usaf091847/spacecraft-anomaly-data | La página devolvió solo el título |
| HELIO4CAST ICME (figshare) | https://figshare.com/articles/dataset/HELCATS_Interplanetary_Coronal_Mass_Ejection_Catalog_v2_0/6356420 | 403 |
| Registro UCAR del evento Starlink 2022 | https://data.ucar.edu/harvest/object/d42fae85-b85a-4bb1-b24f-e3b3f319cab3/html | 404 |
| ESA-ADB (artículo) | https://arxiv.org/abs/2406.17826 | Abrí solo el resumen: no dice nada de anonimización ni de fechas |
| NGDC FTP de anomalías | ftp://ftp.ngdc.noaa.gov/STP/ANOMALIES/ | `curl -l` no devolvió listado |
| Iucci et al. 2005, *Space Weather* | https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2003SW000056 | No la abrí; solo vi el resumen en búsqueda |
| Starlink feb-2022 (papers) | https://arxiv.org/pdf/2303.02330 · https://ui.adsabs.harvard.edu/abs/2024SpWea..2203716B | Solo búsqueda. Un resumen dice que Baruah et al. 2024 atribuye la pérdida a una combinación de tormenta, órbita baja y masa/área, no solo a la tormenta |
| Galaxy 15, Telstar 401, Galaxy IV | https://sungeosphere.org/00SGArhiv/SG_v16_No1_2024-pp10-18.pdf | Solo búsqueda; atribuciones disputadas |
| NASA SCAF 2023/2024 | https://www.nasa.gov/nase/conferences/scaf2024/ | Solo búsqueda |
| Seradata SpaceTrak | (sin link verificado) | Base comercial, no pública |
| Space-Track (TLE y decaimiento) | https://www.space-track.org | Requiere cuenta; no lo abrí |
| NASA SMAP/MSL | https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl | Solo búsqueda; benchmark genérico de telemetría |

## 7. Próximos pasos

1. Descargar A7 (Flying Laptop) y unirlo con C1/C2 en el notebook existente: ventana de tiempo, control por posición (SAA) y grupo de control con días tranquilos.
2. Conseguir el PDF de Buitrago-Leiva 2024 (si tienes acceso institucional o `/chrome` en tu sesión) y preguntar a Telastra por su base PRSADB.
3. Abrir el README de EXIS desde [la página de NCEI](https://www.ncei.noaa.gov/node/2215) para saber qué representa cada marca.
4. Revisar los registros de eventos públicos de JMA (Himawari) y EUMETSAT (Meteosat) que citan P1 y P6.
5. Reintentar Lohmeyer 2013 después del límite de peticiones.

## 8. Descartadas tras abrirlas

| Fuente | Motivo |
|---|---|
| [Zenodo 4889522 "Single Event Upset"](https://zenodo.org/records/4889522) | Es un artículo en `.docx` sobre qué es un SEU; no contiene datos |
| data.gov "Spacecraft Anomalies" (A4) y AmeriGEOSS (A5) | Registros de metadatos sin archivos de datos |
