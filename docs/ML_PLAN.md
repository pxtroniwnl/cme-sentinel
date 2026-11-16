# CME Sentinel: plan de modelado (brief para notebooks)

Este documento es el encargo completo de la fase de modelado. Está escrito para que alguien junior (o Claude Code) lo ejecute en notebooks documentados en español. La integración en la web queda **fuera de alcance** hasta que haya un modelo validado y un pipeline reproducible.

---

## 0. Qué vamos a responder y qué no

**Pregunta original:** ¿esta CME dañará electrónicamente a este satélite?

**Por qué no se puede atacar directo:** no existe una etiqueta pública "CME X dañó satélite Y". Las bases de anomalías públicas son viejas (hasta inicios de los 90), solo traen positivos y la atribución de causa es débil. Además, que un satélite falle depende de su blindaje, sus componentes y su edad, y eso no es público.

**Pregunta que sí respondemos (dos etapas):**

1. **Etapa 1 (ML supervisado):** dada una CME y su fulguración asociada, ¿producirá un evento de protones energéticos (SEP) cerca de la Tierra?
2. **Etapa 2 (física, sin ML):** dado ese ambiente de protones, ¿qué tan expuesto queda cada satélite según su órbita?

**Validación:** con las anomalías históricas comprobamos que "flujo alto de protones" sí coincide con "más fallos electrónicos reportados".

**Analogía:** no hay registro de qué casas se inundaron, pero sí del nivel del río. Predecimos el nivel del río (etapa 1), marcamos qué casas están en zona baja (etapa 2) y con los pocos reportes de inundación que existen comprobamos que la zona baja sí se inunda más (validación). Nunca sabremos qué casa tenía la puerta bien sellada.

**Límite que debe quedar escrito en todos los notebooks:** el resultado es *riesgo de exposición*, no *probabilidad de daño*.

**Fuera de alcance por ahora:** la vía de carga por electrones (superficial e interna), la vía orbital (drag) y la web.

---

## 1. La física, de la CME al bit volteado

Cada notebook debe abrir con el trozo de esta sección que le corresponda, explicado en simple y en técnico.

### 1.1 Cadena causal

1. **Erupción.** Una región activa del Sol libera energía magnética. Sale una fulguración (destello de rayos X, llega a la Tierra en 8 minutos) y, muchas veces, una CME (nube de plasma magnetizado, tarda de 1 a 3 días).
2. **Choque.** Si la CME va más rápido que la velocidad a la que el medio puede "apartarse" (velocidad magnetosónica rápida, del orden de cientos de km/s en la corona), se forma una onda de choque delante, igual que el estampido de un avión supersónico.
3. **Aceleración.** Los protones rebotan muchas veces a ambos lados del choque y ganan energía en cada cruce (aceleración difusiva por choque). Así pasan de energías térmicas a decenas o cientos de MeV. Es como una pelota de ping-pong entre dos raquetas que se acercan.
4. **Transporte.** Las partículas cargadas no viajan en línea recta: siguen las líneas del campo magnético interplanetario, que por la rotación del Sol tienen forma de espiral (espiral de Parker). Es como el chorro de un aspersor que gira.
5. **Llegada.** Los protones de >10 MeV llegan en decenas de minutos a pocas horas, **antes** que la CME. A veces hay un segundo pico cuando el choque pasa por la Tierra (partículas energéticas de tormenta, ESP).
6. **Filtro geomagnético.** El campo de la Tierra desvía los protones cerca del ecuador y los deja entrar por los polos y en órbitas altas.
7. **Efecto en el chip.** Una partícula deposita carga en un transistor. Si supera la carga crítica del nodo, el bit cambia (SEU). Los protones lo hacen sobre todo por reacciones nucleares con el silicio; los iones pesados, por ionización directa. La tasa de fallos es el flujo multiplicado por la sensibilidad del chip, integrado en energía.

### 1.2 Dos tipos de evento SEP

- **Graduales:** ligados al choque de una CME rápida y ancha. Duran días, tienen flujos altos y cubren un rango amplio de longitudes solares. Son los que importan para satélites.
- **Impulsivos:** ligados a la fulguración. Cortos, flujos bajos, rango angular estrecho.

En la práctica muchos eventos son mezcla, y por eso entran features de la CME **y** de la fulguración.

### 1.3 Lo que el modelo NO cubre (y por qué)

- **Anomalía del Atlántico Sur:** protones atrapados permanentes, no dependen de la CME.
- **Rayos cósmicos galácticos:** fondo constante, modulado por el ciclo solar.
- **Carga por electrones:** otro mecanismo, otro retardo, otros datos. Será un modelo aparte.

---

## 2. Features: qué es cada una, la física y de dónde sale

Regla general: **solo se usan variables disponibles en el momento de la predicción** (pocas horas después de la erupción). Cualquier dato posterior es fuga de información.

### 2.1 De la CME (DONKI, CMEAnalysis)

| Feature | Física | Hipótesis a comprobar en el EDA |
|---|---|---|
| `speed` (km/s) | Determina si hay choque y qué tan fuerte es. Es el predictor más citado en la literatura. | La fracción de CMEs con SEP crece fuerte por encima de ~1000 km/s. Casi ninguna CME lenta produce SEP. |
| `log_speed` | La relación con el flujo es más cercana a una ley de potencias que a una recta. | Mejor separación en escala log. |
| `speed_rel` = speed − velocidad del viento solar | El choque depende de la velocidad relativa al medio, no de la absoluta. | Separa algo mejor que `speed` sola. |
| `half_angle` (grados) | Una CME ancha suele ser más masiva y energética, y su choque cubre más longitudes, así que es más fácil que toque la línea de campo que llega a la Tierra. | Los SEP se concentran en CMEs anchas. |
| `lon` (grados) | La Tierra está conectada magnéticamente al oeste del disco solar. | Los positivos se agrupan en longitudes oeste, no en el centro del disco. |
| `lat` (grados) | Una fuente lejos del plano de la eclíptica queda peor conectada. | Efecto débil; positivos cerca de latitudes bajas y medias. |
| `sep_conexion` (grados) | Separación angular entre la fuente y el pie de la línea de campo que llega a la Tierra. Ver fórmula abajo. | Es la versión física de `lon` y debería ganarle. |
| `type` (S, C, O, R, ER) | Es la velocidad discretizada por DONKI. | Redundante con `speed`. Usar solo para gráficas, no como feature. |

**Fórmula de conexión magnética.** El pie de la línea de campo está en la longitud oeste

`lon_pie = Ω · r / V_viento`

con Ω = 2,7 × 10⁻⁶ rad/s (rotación solar), r = 1,5 × 10⁸ km y V_viento en km/s. Con 400 km/s da ~58° oeste. Entonces `sep_conexion = |lon_fuente − lon_pie|`, usando la velocidad del viento solar de OMNI en las horas previas.

**Verificación obligatoria del signo de la longitud.** Antes de usar `lon`, confirmar la convención de DONKI con un evento conocido del limbo oeste (por ejemplo la CME del 10 de septiembre de 2017). Dejar la comprobación en el notebook.

**Varias mediciones por CME.** DONKI guarda varios análisis de la misma CME. Usar el marcado como más preciso (`isMostAccurate`) y anotar la limitación: ese análisis puede haberse refinado después, así que en tiempo real el dato sería algo peor.

### 2.2 De la fulguración asociada (DONKI, FLR, vía eventos enlazados)

| Feature | Física | Hipótesis |
|---|---|---|
| `flare_log_peak` | Clase de rayos X convertida a flujo (X1 = 10⁻⁴ W/m², M1 = 10⁻⁵, C1 = 10⁻⁶) y luego a log10. Mide la energía liberada. | Segundo mejor predictor después de la velocidad. |
| `flare_duracion` (min) | Las fulguraciones largas van asociadas a erupciones grandes con CME y a eventos graduales. | Positivos con duraciones mayores. |
| `flare_rise` (min, inicio a pico) | Proxy de cómo se libera la energía. | Efecto secundario. |
| `flare_lon`, `flare_lat` | Ubicación de la fuente más precisa que la dirección de la CME. Usarla para `sep_conexion` cuando exista. | Mejora la feature de conexión. |
| `tiene_flare` (0/1) | Hay CMEs sin fulguración enlazada (fuente detrás del limbo o filamento). La ausencia también es información. | Tratar el faltante como categoría, no imputar con la media. |

### 2.3 Historia reciente (derivadas de DONKI)

| Feature | Física | Hipótesis |
|---|---|---|
| `n_cme_24h`, `n_cme_rapidas_24h` | Una CME previa deja partículas "semilla" ya energizadas y turbulencia, lo que hace más eficiente al siguiente choque. | Más SEP cuando hubo CMEs rápidas justo antes. |
| `vmax_cme_24h` | Mismo efecto, medido por la más rápida. | Igual. |
| `misma_region_48h` | Las regiones activas muy productivas disparan en serie. | Los positivos vienen en rachas. |

### 2.4 Estado del medio antes de la erupción

| Feature | Fuente | Física |
|---|---|---|
| `proton_fondo` (log del flujo ≥10 MeV, media de las 6 h previas) | GOES | Población semilla. También sirve para detectar que ya hay un evento en curso (ver 3.3). |
| `v_viento` (media 6 h previas) | OMNI | Define la geometría de la espiral y entra en `speed_rel` y `sep_conexion`. |
| `manchas` o `f107` | OMNI | Fase del ciclo solar: en máximo hay más regiones complejas. Ojo: puede capturar "época" y no física. Evaluar el modelo con y sin ella. |

### 2.5 Features deseables que no tenemos todavía

- **Radio-ráfagas Tipo II** (firma directa de un choque en la corona) y **Tipo III** (electrones escapando por líneas abiertas). No vienen en DONKI. Dejar anotado como mejora; no bloquea la primera versión.

### 2.6 Prohibidas (fuga de información)

- Eventos SEP enlazados en DONKI (son la respuesta).
- Tormentas geomagnéticas enlazadas, llegada medida del choque, Kp posterior.
- Cualquier flujo de protones medido después del inicio de la CME.
- El texto de `note` (a veces menciona el SEP).

---

## 3. La etiqueta

### 3.1 Definición

`y = 1` si el flujo integral de protones ≥10 MeV medido por GOES supera **10 pfu** dentro de una ventana tras el inicio de la CME. Es el umbral con que NOAA define tormenta de radiación S1.

Guardar también:
- `y_100` : mismo criterio con ≥100 MeV y 1 pfu (eventos duros, los más relevantes para SEU).
- `log_pico` : log10 del flujo máximo en la ventana (para regresión).

### 3.2 Ventana temporal

No fijarla a ojo. En el EDA, graficar el histograma del retardo entre el inicio de la CME y el cruce del umbral, y elegir la ventana que capture casi todos los inicios sin tragarse el evento siguiente. Punto de partida: 24 h. Reportar sensibilidad con 12 h y 48 h.

### 3.3 Dos problemas que hay que resolver explícitamente

**Evento ya en curso.** Si el flujo ya estaba sobre el umbral cuando sale la CME, el cruce no es mérito de esa CME. Decisión: marcar esas filas con `evento_en_curso = 1` y excluirlas del entrenamiento principal; analizarlas aparte.

**Varias CMEs candidatas para un mismo SEP.** En períodos activos salen varias CMEs en pocas horas. Procedimiento:
1. Construir primero la lista de eventos SEP (inicio, pico, fin) desde la serie de GOES.
2. Para cada SEP, listar las CMEs que salieron en la ventana previa.
3. Atribuir el SEP a la CME más rápida de las candidatas. Las demás quedan con `y = 0` y `ambigua = 1`.
4. Repetir la evaluación excluyendo las ambiguas y reportar cuánto cambia.

### 3.4 Control de calidad de la etiqueta

- Cruzar la lista propia de SEP con la lista oficial de eventos de protones de NOAA SWPC y con los eventos SEP de DONKI. Explicar cada discrepancia.
- En 2020 cambia el instrumento (de GOES-13/15 a la serie GOES-R). Graficar la serie alrededor del cambio y comprobar que no hay salto artificial en el nivel de fondo.

---

## 4. Datos y fuentes

| Dato | Fuente | Cobertura | Uso |
|---|---|---|---|
| CMEs y sus análisis | NASA DONKI (CME, CMEAnalysis) | 2010 a hoy | Filas del dataset y features 2.1 |
| Fulguraciones | NASA DONKI (FLR) | 2010 a hoy | Features 2.2 |
| Protones ≥10 y ≥100 MeV | GOES (archivo NOAA NCEI; tiempo real en SWPC) | Décadas | Etiqueta y `proton_fondo` |
| Viento solar, manchas, F10.7 | NASA OMNI (OMNIWeb) | 1963 a hoy | Features 2.4 |
| Lista oficial de eventos de protones | NOAA SWPC | 1976 a hoy | Control de la etiqueta |
| Catálogo SOHO/LASCO (CDAW) | NASA CDAW | 1996 a hoy | Ampliación si faltan positivos |
| Anomalías de satélites | NOAA NCEI (anom5j.xls, tdrs5j.xls, GOES-16/17 EXIS) | Hasta inicios de los 90, y 2016 a 2022 | Solo validación |
| Órbitas | CelesTrak (ya en el proyecto) | Actual | Etapa 2 |

Reglas de ingesta:
- Guardar los datos crudos tal como llegan en `data/raw/` y no editarlos nunca.
- Todo lo derivado va en `data/processed/` y se regenera con un script.
- Todas las horas en UTC.
- Verificar las rutas exactas de descarga antes de programar; no asumirlas.
- Todo gratis: sin servicios de pago.

---

## 5. Notebooks: orden, contenido y gráficas

Estructura sugerida: `notebooks/` numerados, `src/` con las funciones reutilizables, `data/raw`, `data/processed`, `reports/figures`.

### 01_ingesta.ipynb
- Descarga de DONKI, GOES y OMNI a `data/raw/`.
- Tabla por fuente: número de registros, rango de fechas, porcentaje de faltantes por columna.
- **Gráfica:** CMEs por mes desde 2010 con el número de manchas superpuesto.
- **Insight esperado:** el conteo sigue el ciclo solar. Si no, hay un problema de ingesta.

### 02_etiqueta_sep.ipynb
- Serie de protones ≥10 MeV completa en escala log con la línea de 10 pfu.
- Detección de eventos (inicio, pico, fin, duración).
- Cruce con la lista de SWPC y con DONKI SEP.
- **Gráficas:** serie completa; eventos por año; histograma de picos; zoom al cambio de instrumento de 2020.
- **Entregable clave: cuántos eventos SEP hay desde 2010.** Se esperan decenas. Ese número decide todo lo demás.

### 03_construccion_dataset.ipynb
- Unión de CME con análisis, fulguración, historia y estado previo.
- Aplicación de las reglas 3.2 y 3.3.
- Tabla final: una fila por CME, con diccionario de columnas (nombre, unidad, fuente, significado físico).
- Conteo: total de filas, positivos, ambiguas, excluidas y por qué.

### 04_eda.ipynb
Cada gráfica lleva debajo una celda de texto con tres cosas: **qué se ve, qué significa físicamente, qué decisión de modelado sale de ahí.**

1. Histograma de `speed` separado por clase, en lineal y en log.
2. Tasa de SEP por intervalo de velocidad (barras con intervalo de confianza).
3. Dispersión `lon` contra `speed` coloreada por clase. Debe verse la asimetría hacia el oeste.
4. Tasa de SEP por intervalo de `sep_conexion`.
5. Dispersión `flare_log_peak` contra `speed` coloreada por clase.
6. Cajas de `half_angle` por clase.
7. Histograma del retardo CME a inicio del SEP (define la ventana).
8. Matriz de correlación de Spearman entre features.
9. Tasa de SEP por año, para ver la no estacionariedad entre el ciclo 24 y el 25.
10. Mapa de faltantes por feature y por año.
11. `log_pico` contra `speed` solo en positivos, con ajuste lineal.

Cerrar con una lista de 5 a 10 hallazgos numerados y las decisiones que provocan (transformaciones, features descartadas, ventana elegida).

### 05_baselines.ipynb
Sin baseline no se sabe si el modelo aporta algo. Implementar en este orden:
1. **Climatología:** predecir siempre la tasa base.
2. **Regla física:** SEP si `speed` > umbral y la fuente está al oeste. Ajustar el umbral solo con datos de entrenamiento.
3. **Regresión logística** con `log_speed`, `half_angle`, `sep_conexion`, `flare_log_peak`.

### 06_modelo.ipynb
- **Algoritmo:** gradient boosting sobre árboles. Motivo: datos tabulares, pocos registros, relaciones no lineales con umbrales (justo lo que la física sugiere), y manejo nativo de faltantes.
- **Desbalance:** pesos de clase. No usar sobremuestreo sintético en la primera versión: con tan pocos positivos es fácil contaminar la validación y los puntos inventados no tienen respaldo físico.
- **Validación:** nunca aleatoria. Las CMEs de una misma racha se parecen entre sí y un corte aleatorio infla las métricas. Usar validación cruzada por bloques de años y reservar los años más recientes como prueba final que no se toca hasta el final.
- **Pocos positivos:** reportar todas las métricas con intervalo de confianza por bootstrap.
- **Regularización fuerte:** árboles poco profundos, pocas hojas, tasa de aprendizaje baja. Con decenas de positivos el sobreajuste es el riesgo principal.
- **Umbral de decisión:** elegirlo en validación maximizando TSS, no dejar 0,5.

**Métricas (y por qué):**
- **TSS** = tasa de aciertos − tasa de falsas alarmas. No depende del desbalance. Es la métrica principal.
- **HSS:** mejora sobre el azar.
- **Recall (POD)** y **FAR:** el operador quiere saber cuántos eventos se pierden y cuántas alarmas son falsas.
- **Curva precisión-recall** y **Brier score** con diagrama de confiabilidad, porque en la web se mostrará una probabilidad y debe estar calibrada.
- **No reportar accuracy:** predecir siempre "no" ya da más de 95 %.

### 07_interpretacion_y_errores.ipynb
- Importancia por permutación y valores SHAP.
- Gráficas de dependencia parcial de `speed`, `sep_conexion` y `flare_log_peak`.
- **Prueba de cordura física:** la probabilidad debe subir con la velocidad y bajar al alejarse de la conexión. Si el modelo dice lo contrario, hay fuga o sobreajuste.
- Tabla de falsos negativos y falsos positivos, uno por uno, con explicación física probable (fuente detrás del limbo, evento en curso, CME rápida mal conectada).
- Ablación: modelo sin `manchas`, sin features de fulguración, sin historia.
- Casos de estudio: septiembre de 2017, mayo de 2024, octubre de 2024.

### 08_exposicion_orbital.ipynb (etapa 2)
- **Física:** el campo terrestre impone una rigidez de corte. En un dipolo, el parámetro L de una órbita se aproxima por `L = (r / R_T) / cos²(latitud magnética)`. A latitudes magnéticas altas (L grande) los protones solares entran; a bajas, no.
- **Factor de exposición:** fracción del tiempo de la órbita que el satélite pasa por encima de ~60° de latitud magnética. GEO se trata como expuesto. Calcularlo desde los TLE.
- La aproximación dipolar sobreestima el blindaje durante tormentas, cuando el corte baja. Anotarlo como limitación.
- **Salida:** nivel bajo, medio o alto por satélite, combinando probabilidad de SEP, pico esperado y factor de exposición.
- **Gráficas:** factor de exposición contra inclinación; distribución por régimen orbital.

### 09_validacion_anomalias.ipynb
- Cargar las anomalías de NCEI y filtrar por diagnóstico SEU.
- **Análisis de épocas superpuestas:** alinear la serie de protones alrededor de cada anomalía y promediar. Comparar con fechas aleatorias.
- Comparar la tasa de anomalías SEU en días con flujo alto y en días tranquilos, con prueba estadística.
- Declarar los límites: datos viejos, sesgo de reporte, un día sin reporte no es un día sin fallo, y asociación no es causalidad por evento.

### 10_informe_final.md
Una página: qué se predice, con qué desempeño (con intervalos), qué no se predice, y si está listo para pasar a la web.

---

## 6. Reglas de estilo para los notebooks

- Todo en español: texto, comentarios, nombres de ejes y títulos.
- Cada notebook abre con: objetivo, entradas, salidas y la física relevante en simple y en técnico.
- Cada decisión lleva su "por qué" en una celda de texto justo al lado, no al final.
- Cada gráfica lleva: qué se ve, qué significa, qué decisión provoca.
- Unidades en todos los ejes. Escala log donde el rango cubre varios órdenes de magnitud.
- Semilla fija. El notebook debe correr de arriba a abajo sin intervención.
- La lógica reutilizable va en `src/`, no copiada entre notebooks.
- Si algo no cuadra con la física esperada, se investiga y se documenta; no se oculta.
- Si faltan datos o los positivos son muy pocos, se dice con números. No se inventa ni se rellena.

---

## 7. Criterios para pasar a la web

No se integra nada hasta cumplir todo:

1. El modelo supera a la regla física y a la logística en TSS sobre los años de prueba, con intervalos que no se solapan por completo.
2. La probabilidad está razonablemente calibrada.
3. Las dependencias parciales tienen sentido físico.
4. El pipeline va de datos crudos a predicción con un solo comando.
5. La validación con anomalías muestra asociación, o el informe dice claramente que no la muestra.

Si el criterio 1 no se cumple, la salida honesta es desplegar la regla física y decirlo.

---

## 8. Si los positivos no alcanzan

Con DONKI desde 2010 es probable que haya pocas decenas de eventos. Opciones, en orden:

1. Ampliar con el catálogo SOHO/LASCO (CDAW) desde 1996, que añade el ciclo 23, el más activo. Costo: otras columnas (velocidad lineal, ancho angular, ángulo de posición) y hay que reconstruir la ubicación de la fuente desde las fulguraciones.
2. Cambiar el objetivo a regresión del pico de flujo, que aprovecha también los eventos débiles.
3. Bajar el umbral (por ejemplo 1 pfu) como tarea auxiliar.

Elegir después del notebook 02, con el conteo real en la mano.

---

## 9. Forma de trabajo

- Una fase por vez. Primero solo los notebooks 01 y 02, y parar a reportar el conteo de eventos.
- Antes de escribir código, explorar el repo, decir dónde vive hoy la ingesta y proponer la estructura de carpetas. Esperar aprobación.
- No tocar el visor ni el diseño de la web.
