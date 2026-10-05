# Guía – Usuario

App 3D para reconstruir las condiciones de una CME histórica y ver el riesgo
sobre satélites. Todo el tiempo es **UTC** explícito.

![Time Machine](img/time-machine.png)

## 1. La idea

Una CME sale del Sol, tarda entre uno y tres días en llegar a la Tierra y,
cuando lo hace, distorsiona el campo magnético. Eso produce dos efectos
distintos sobre los satélites, y conviene no mezclarlos:

| Vía | Qué es | Cuándo | ¿Se ve en los TLE? |
|---|---|---|---|
| **Drag** | La atmósfera se calienta, se expande y frena al satélite | **Retardado**: horas a días | Sí, como decaimiento |
| **SEP** | Partículas energéticas golpean la electrónica | **Inmediato**: minutos a horas | **No** |

Por eso el panel de riesgo muestra **dos columnas separadas**:Drag y SEP.
Un satélite puede estar expuesto a radiación sin que su órbita cambie todavía.

> La app **no predice**. Reconstruye qué había pasado, a partir de datos ya
> descargados, y califica el riesgo como **probabilístico**: no hay
> porcentajes exactos.

## 2. Time Machine

Barra inferior con:

- **Selector de fecha/hora** (UTC), arriba a la izquierda
- **Slider de scrubbing**: arrastrar mueve el instante
- **Reproducir / Pausa** — también con la barra espaciadora
- **Velocidades**: 1x, 60x, 600x, 3600x (1 h/s), 21600x (6 h/s)
- **Reloj**: siempre muestra `2022-02-11 02:24:00 UTC`. Nunca hay ambigüedad
  de zona horaria.

## 3. Modos

| Modo | Para qué |
|---|---|
| **Divulgativo** (por defecto) | Los valores redondeados, suficiente para entender la escena |
| **Investigación** | Datos crudos y trazabilidad completa: fuente, época del TLE, deltas |

El modo se elige con la casilla arriba a la derecha. El cliente lo declara vía
`X-Research-Mode`; no lo decide el servidor por el usuario.

## 4. Leer el panel izquierdo

### Ventana temporal

El rango que se está explorando. Todo lo que se muestra está dentro de él.

### CMEs (DONKI)

Cada fila es una CME con su geometría de cono:

- **Dirección a Tierra**: `Earth-directed` (naranja) o `no dirigido` (gris).
  No viene como campo en DONKI: se **deriva** de la geometría del cono
  (latitud, longitud, semiancho). Por eso hay CMEs marcadas como "no dirigido"
  que aun así pueden afectar: el umbral de separación angular es una
  simplificación.
- **`sin geometría`**: el análisis de DONKI no trae coordenadas. Sin latitud y
  longitud no hay cono que dibujar.

### Condiciones (OMNI)

- **SYM_H**: el equivalente moderno de `Dst`. Cuanto más negativo, más
  intensa la tormenta. El umbral del proyecto es `SYM_H ≤ -50 nT`.
- **AE max**: actividad auroral. El umbral es `AE ≥ 1000 nT`.
- **BZ_GSM min**: componente **sur** del campo magnético en el GSM. Negativo
  favorece reconexión, que es lo que abre la puerta a la tormenta.
- **Protones**: casi la mitad de las horas no tienen dato. Cuando falta, la app
  dice **"Sin dato"** en cursiva y **no inventa** un valor: nulo significa "no
  hubo evento", no "hubo flujo cero".

> **OMNI no tiene `Dst` ni `Kp`.** Aparecer una columna con esos nombres
> significaría que alguien las inventó en lugar de usar `SYM_H` y `AE_INDEX`.

## 5. Leer el panel de riesgo

![Panel de riesgo](img/risk-panel.png)

### Ventana de llegada

Rango **min–max**, no un instante puntual. Sale de la velocidad del cono con un
±25% de incertidumbre. Un CME de 600 km/s puede llegar entre 2 y 3 días.

> El modelo es lineal y **simplificado**: no modela la desaceleración del
> frente ni la interacción con el medio solar. Para propagación operacional
> hacen falta modelos como DBModel o WSA-ENLIL.

### Capas de riesgo

Cuatro niveles: **Sin riesgo**, **Bajo**, **Medio**, **Alto**.

El nivel **Alto** no significa "este satélite se va a caer". Significa: "las
condiciones del entorno son las más desfavorables de esta muestra". El
tooltip de cada celda lo dice.

### Trazabilidad

Con el modo Investigación, cada fila muestra:

- **Fuente del TLE**: `gp_history`
- **Época del TLE**: la fecha del TLE usado
- **Días de diferencia**: cuántos días tiene el TLE respecto al instante
  evaluado

Si esa diferencia es grande, la posición es menos confiable: es el error del
propagador creciendo con la antigüedad del TLE.

## 6. Cuando no hay satélites

Si el panel dice:

> *Sin satélites para evaluar: el catálogo orbital histórico no está descargado.*

No es un error. Significa que falta `data/gp_history/`. Es la fuente de los
TLEs históricos y ocupa varios GB. Ver
[gp-history.md](../data/gp-history.md).

## 7. Atribución y límites

- **Gunter's Space Page** declara `noai`. Los derivados conservan la atribución.
- **USSPACECOM/18 SDS** para TLEs y órbitas.
- **NASA GSFC** para OMNI, **NASA CCMC** para DONKI, **NASA EOSDIS** para las
  imágenes del globo.
- **El ESA Anomaly Dataset no se usa**: su eje temporal está anonimizado, así
  que alinearlo con DONKI/OMNI fabricaría causalidad.

Ver [troubleshooting](troubleshooting.md) si algo no cuadra.
