# CME Sentinel · Informe final del modelo SEP v2

**Resultado: riesgo de exposición, no probabilidad de daño.** No existe una etiqueta pública "CME X dañó satélite Y". El modelo predice si una CME producirá un evento de protones (>10 MeV ≥ 10 pfu) cerca de la Tierra, y la física orbital dice qué satélites quedarían expuestos.

## Qué se predice y con qué datos

- **Etapa 1 (ML):** probabilidad de que una CME produzca un evento SEP en las 24 h siguientes. Usa solo datos disponibles tras el primer análisis de DONKI: velocidad, semiancho, separación de conexión magnética con la espiral de Parker, y clase de la fulguración asociada. Modelo final: **regresión logística** con el término velocidad × conexión, dentro del universo `speed ≥ 500 km/s` y `half_angle ≥ 20°` (fuera, probabilidad 0).
- **Etapa 2 (física):** fracción del día que cada satélite activo pasa en capas L ≥ 4 (dipolo inclinado y propagación kepleriana), combinada con la probabilidad y el pico esperado para dar un nivel bajo, medio o alto.
- **Etiqueta:** 89 eventos SEP propios desde 2010 (GOES-13/15 EPEAD hasta 2020-02; GOES-16/19 SGPS, integrado por nosotros, desde 2020-11). Recupera 84 de los 86 eventos NOAA; 86 de los 89 están confirmados por NOAA o DONKI. Cada evento se atribuye a la CME más rápida de las 24 h previas: 84 positivas entre 9 794 CMEs (tasa base 0,9 %).

## Desempeño en prueba (2023 a julio de 2026, mismo corte que v1; 38 eventos)

| Modelo | TSS [IC 95 %] | PR-AUC | BSS |
|---|---|---|---|
| Climatología | 0 | 0,007 | 0 |
| Regla física (≥ 750 km/s y fuente al oeste) | 0,61 [0,45; 0,76] | — | 0,02 |
| Regla solo velocidad (≥ 750 km/s) | 0,69 [0,55; 0,80] | — | 0,01 |
| v1 réplica (sus features y su etiqueta) | 0,45 [0,34; 0,56] | 0,26 | −0,01 |
| v1 reentrenado con la etiqueta nueva | 0,73 [0,58; 0,87] | 0,37 | 0,22 |
| **Logística v2 (final)** | **0,75 [0,59; 0,89]** | **0,51 [0,37; 0,64]** | **0,30 [0,16; 0,42]** |
| Gradient boosting monótono | 0,74 | 0,40 | 0,12 |

Operativamente detecta 30 de los 38 eventos (POD 0,79) con ~7 falsas alarmas por acierto (FAR 0,87), unas 60 alarmas al año en ciclo activo. Intervalos por bootstrap de bloques mensuales.

- **De dónde viene la mejora sobre v1:** sobre todo de la etiqueta (+0,28 de TSS, significativo). Las features y el modelo agregan +0,12 de PR-AUC (P = 0,95); en TSS su aporte no es significativo.
- **El boosting no superó a la logística.** Con 45 positivas de entrenamiento, la forma física explícita generaliza mejor.
- **Física comprobada:** la probabilidad sube con la velocidad, el ancho y la fulguración, y baja con la separación de conexión, con una interacción clara (con 2000 km/s pasa de 0,70 bien conectada a 0,01 mal conectada).
- **Errores:** 5 de los 8 eventos perdidos y ~40 de las 205 falsas alarmas vienen de la atribución automática o de la ventana de 24 h, no del modelo. Con los enlaces de DONKI como etiqueta, el TSS sube a 0,86.

## Validación con satélites reales

- **TDRS-1 (GEO, 1983–1993):** 2,2 veces más SEU en días con ≥ 10 pfu (p = 7·10⁻⁵⁹).
- **Flying Laptop (LEO polar, 2017–2018):** 2,2 veces más SEU en los casquetes polares en días SEP (p = 6·10⁻⁵).
- **NCEI multisatélite sin 1991:** 1,7 veces (p = 0,005).
- **Control negativo:** las descargas electrostáticas (ESD) no responden.
- **Cautela con los valores p:** suponen fallos independientes, y los SEU se agrupan por evento. El dato útil es la razón de tasas.

La asociación "flujo alto → más fallos electrónicos" se sostiene donde la medida es homogénea.

## Qué no se predice

Daño ni fallo de un satélite concreto (blindaje y componentes no son públicos), carga por electrones, efectos de arrastre orbital, protones atrapados de la SAA ni rayos cósmicos galácticos. Durante tormentas geomagnéticas, la exposición real es mayor que la del dipolo: Flying Laptop triplicó sus SEU fuera de los casquetes en septiembre de 2017.

## Hallazgos que condicionan el uso

1. **DONKI rellenó 2010–2012 en retrospectiva.** El "primer análisis" de esos años se envió años después, así que la mitad del período de ajuste tiene velocidades más precisas que las de tiempo real.
2. **La escala de velocidades cambia en el ciclo 25:** hay 2–3 veces más CMEs "≥ 1000 km/s" por unidad de actividad. Por eso la calibración se degrada en prueba: entre 0,15 y 0,35 de probabilidad anunciada, el evento ocurre ~3 veces menos.
3. **Anticipación corta:** el primer análisis tarda una mediana de ~12 h y la mitad de los eventos empieza antes de 5 h. En muchos casos el aviso llegaría con el evento en curso.

## ¿Listo para la web? (criterios del §7 del plan)

| Criterio | Estado |
|---|---|
| 1. Supera a la regla física y a la logística en TSS | **Parcial.** Supera a la regla del handoff (diferencia pareada de TSS [0,06; 0,27]) y a v1. Contra la regla de solo velocidad: +0,06, IC que toca 0. El boosting no supera a la logística. |
| 2. Probabilidad razonablemente calibrada | **Parcial.** Bien bajo 0,1; sobrestima 0,15–0,35. |
| 3. Dependencias parciales con sentido físico | **Cumplido** (`assert` en el notebook 07). |
| 4. Pipeline de un comando | **Cumplido:** `cd ml && uv run python -m cmeimpact.pipeline` descarga lo que falta y ejecuta los notebooks 01–09. |
| 5. Validación con anomalías | **Cumplido.** |

**Recomendación: no reemplazar todavía el modo sombra.** Lo honesto, según el §7, es:
- **Publicar en la web la logística v2 como nivel de riesgo relativo** (bajo, medio o alto, sin porcentaje), junto a la regla de velocidad como referencia.
- **Seguir en modo sombra** para recalibrar con datos del ciclo 25 antes de mostrar probabilidades.

Para integrarlo en el backend (solo stdlib) bastan los 7 coeficientes, las medias y escalas, y el umbral de 0,032. La fulguración automática por ventana cuesta solo 0,03 de PR-AUC y no depende de que un analista enlace la fulguración.

## Validación para producción (notebook 11)

Con las métricas de clasificación clásicas y contra el **pronóstico oficial de protones de NOAA SWPC** (reportes RSGA diarios), en la misma prueba:

| Modelo | Precisión | Recall | F1 | MCC | ROC-AUC | PR-AUC | Falsas alarmas/año |
|---|---|---|---|---|---|---|---|
| **Logística v2** | **0,13** | 0,79 | **0,22** | **0,31** | 0,90 | **0,51** | **57** |
| SWPC después de la CME (optimista) | 0,05 | 0,82 | 0,09 | 0,18 | 0,89 | 0,15 | 170 |
| SWPC antes (lo disponible en ese momento) | 0,03 | 0,18 | 0,05 | 0,06 | 0,68 | 0,02 | 66 |
| Regla ≥ 750 km/s | 0,04 | 0,87 | 0,07 | 0,15 | — | — | 256 |
| v1 réplica | 0,02 | 0,87 | 0,03 | 0,08 | 0,88 | 0,26 | 597 |

v2 discrimina mejor que SWPC (MCC +0,13 sobre SWPC después, significativo; ROC-AUC empatado).

**El modelo llega tarde:** con el primer análisis de DONKI como entrada, **27 de los 38 eventos empiezan antes de que exista la predicción**. Solo 9 de 38 se avisan con anticipación (mediana de 2 h). La CME sí sale antes que el evento (margen físico de 0 a ~20 h), así que el cuello de botella es la latencia de la fuente.

**Veredicto:** no es válido como alerta temprana operativa. Sí es útil como ranking de riesgo posterior a la CME (bajo/medio/alto). Para producción como alerta haría falta una entrada más rápida (velocidades automáticas de coronógrafo, o un disparo por fulguración) y volver a medir con anticipación estricta.

## En producción (diciembre de 2026)

**v2 en la web como nivel de riesgo.** Se reentrenó la logística v2 solo con datos que existen en tiempo real: la fulguración automática de DONKI, la longitud de la CME y un viento fijo de 400 km/s. En validación rinde igual que el modelo final (TSS 0,76 contra 0,74). En prueba queda en TSS 0,71 y PR-AUC 0,49, contra 0,74 y 0,51; ese periodo ya se había mirado, así que sirve como control y no como evaluación limpia. Se muestra en la tarjeta de cada CME como bajo, medio o alto, sin porcentaje:

| Nivel (umbral elegido en 2010–2022) | CMEs de prueba | Con evento | Tasa |
|---|---|---|---|
| Alto (p ≥ 0,106: 1 de cada 3 alertas acierta en validación) | 98 | 26 de 38 | 26 % |
| Medio (p ≥ 0,029: umbral de TSS) | 185 | 3 | 1,6 % |
| Bajo | 4 896 | 9 | 0,2 % |

Sigue siendo un ranking posterior al análisis de la CME, no una alerta temprana. El backend lo calcula con stdlib (`backend/src/sentinel/sep.py`, paridad con sklearn testeada) y el modo sombra lo registra como `sep-v2-rt`.

**Etapa 2 en la web.** La ficha de cada satélite muestra su exposición a protones solares: la fracción de las 24 h por encima del corte magnético (L ≥ 5,6 en calma; dipolo inclinado, órbita con SGP4), una franja de las 24 h, la capa L actual y un nivel de riesgo para ese satélite. El nivel combina la exposición con el riesgo de radiación actual (escala S + SEP v2), con la misma regla que `risk_level` del notebook 08. El cálculo (`frontend/src/lib/exposure.ts`) reproduce el de Python hasta 5 decimales en L.

**Alerta por fulguración (notebook 12), en modo sombra.** La fulguración de rayos X se ve en minutos, mucho antes que el análisis de la CME. Con un catálogo completo de fulguraciones ≥M1 de NOAA (DONKI está incompleto antes de 2014):
- Una alerta rápida sin ubicación (clase y duración, disponible al terminar la fulguración) avisa **antes del inicio 23 de 39 eventos** de prueba (59 %, mediana 4,4 h), contra 14 de v2 (+9, IC 95 % [+2; +16]) y 6 de SWPC.
- La pagan con **~80 falsas alarmas al año**, contra ~61 de v2. Con la ubicación de DONKI llega tarde: DONKI tarda horas en publicar las fulguraciones de los eventos.
- Techo físico: solo 63 de los 89 eventos tienen una fulguración ≥M1 en las 24 h previas.
- La fuente rápida se eligió después de ver la prueba, así que hay que confirmarla con datos nuevos.

Cumple 2 de los 3 criterios (≥ 50 % avisados antes y mejor que SWPC; no cumple el de falsas alarmas ≤ v2). Por eso queda en modo sombra (`sep-flare-v1`) y no se muestra en la web.

**Más datos no ayudan.** Se sumó el ciclo 23 (1996–2009, reportes de NOAA y lista oficial de eventos de protones): de 30 a 101 positivas de entrenamiento. Los coeficientes casi no cambian y en prueba el resultado es el mismo (23 de 39 avisados antes, ~80 falsas alarmas al año). El modelo rápido está limitado por la **información** (solo clase y duración), no por la cantidad de ejemplos. Para bajar las falsas alarmas hace falta información nueva en tiempo real: la ubicación de DONKI en una segunda pasada, ráfagas de radio tipo II o la confirmación con la CME.

**Intensidad del evento (notebook 13): no se publica.** Una regresión del pico con las variables de v2 no le gana a la climatología en la validación 2010–2022 (0,54 contra 0,53 dex de error). La probabilidad de ≥100 MeV tampoco mejora sobre la tasa base (Brier 0,17–0,18). Con datos se puede decir solo esto: dado un evento, ~20–30 % llega a ≥100 MeV y el pico mediano es de ~30–50 pfu, con un factor 4 de dispersión.

**Atribución híbrida y calibración (notebook 14).** Si cada evento se atribuye a la CME que enlaza DONKI (cuando existe), el mismo v2 en tiempo real pasa de **TSS 0,71 a 0,81** en la prueba: parte de sus "errores" eran errores de la etiqueta. Reentrenar con esa etiqueta (v2.1) solo suma +0,009 de TSS y empeora el BSS, así que v2 se queda. La calibración de Platt ajustada en 2023–2024 sube el BSS de 0,285 a 0,319 en 2025–jul 2026. Se incorporó al modelo (sombra y API), pero la web sigue sin porcentajes: en ese periodo hay solo 8 eventos.

**Alerta temprana en dos pasadas (notebook 12, sección 8): publicada.** La alerta rápida sale al terminar la fulguración (clase y duración) y se retira si, cuando DONKI la ubica, el modelo con conexión magnética baja de su umbral. En 2023–jul 2026 avisa antes 23 de 39 eventos (59 %, mediana 3,6 h) con 56 falsas alarmas persistentes al año, por debajo de las 61 de v2. Cumple los criterios fijados de antemano, así que la tarjeta "Ahora" la muestra como alerta temprana pendiente, confirmada o retirada. Las dos pasadas siguen registrándose en sombra.

**Mantenimiento.** El modelo v1 se retiró del modo sombra. Cada mes, GitHub Actions reentrena todo (`cmeimpact.retrain`) y abre una PR con los modelos nuevos y un resumen de cambios; la PR no se fusiona sola. Las métricas de sombra marcan **deriva** cuando la probabilidad media se aleja más de ×2 de la frecuencia observada (con al menos 100 casos y 5 eventos).

**Tormentas: zona expuesta y arrastre (corregido el 2027-01-01).** La ficha de cada satélite baja el corte de la zona expuesta con el Kp actual: latitud de corte 66° − Kp, es decir L ≥ 5,6 en calma, L ≥ 4 con Kp 6 y L ≥ 3,4 con Kp 9. Sigue lo medido para protones de 29–64 MeV (Smart y Shea 2003); por encima de Kp 6 es una extrapolación y puede quedarse corta en tormentas extremas. El arrastre sale de una tabla calculada con NRLMSIS 2.1 con F10.7 fijo en 150: a 400 km da ×1,4 con Kp 5, ×1,7 con Kp 7 y ×3,4 con Kp 9 frente a un día en calma. Sustituye a la fórmula anterior al estilo de Jacchia, que exageraba mucho por encima de 500 km.

**Satélites expuestos por CME.** Al abrir cualquier CME con riesgo de protones, su ficha lista los satélites activos que quedarían expuestos, agrupados por zona: geoestacionaria, órbita media y alta, órbita baja polar y órbita baja protegida. Cada uno muestra el % del día fuera del escudo magnético y su nivel de riesgo, con la misma regla de la etapa 2 aplicada al nivel de esa CME. El corte usa el Kp de las tormentas en curso en las 24 h tras la erupción, la misma ventana que predice SEP v2; la tormenta que causa la propia CME suele llegar después y se indica en una nota. Tiene dos límites: la exposición se calcula con la órbita actual de cada satélite (la fracción depende de la inclinación y la altura, que cambian poco), y se excluyen los satélites lanzados después de la CME. Se pueden resaltar en el globo y abrir su ficha.

## Próximos pasos

1. Revisar el modo sombra cuando junte ≥ 20 eventos: confirmar la calibración (y decidir si se muestran porcentajes) y la alerta en dos pasadas con datos de 2027.
2. Intensidad y ≥100 MeV: buscar variables en tiempo real que sí informen (fondo de protones de baja energía, ráfagas de radio tipo II).
3. Arrastre: traer F10.7 en tiempo real al backend y comparar el modelo simplificado con NRLMSIS.
4. Ampliar v2 con el catálogo CDAW/LASCO (ciclo 23) solo si la cantidad de datos limita; hasta ahora no fue el cuello de botella.
