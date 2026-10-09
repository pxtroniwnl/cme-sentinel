# ADR-0005: Representación de incertidumbre – Ventana min–max + cono difuminado

- **Estado**: Propuesto
- **Fecha**: 2026-10-03
- **Relacionado**: ADR-0003 (Riesgo), ADR-0002 (Time Machine)

## Contexto

Incertidumbre intrínseca: propagación CME (velocidad), geometría cono (halfAngle), tiempo llegada. Mostrar certeza falsa es anti-científico.

## Decisión

- **Tiempo de llegada**: calcular `arrival_min`, `arrival_max` (ventana). Dibujar **franja sombreada** en timeline + región temporal, **no línea única**.
- **Cono CME 3D**: mostrar superficie con **opacidad decreciente hacia borde** (`halfAngle ± δ_angle`) y **borde difuminado/halo**. Representar incertidumbre angular/velocidad.
- **Escala de distancia comprimida**: el viaje del cono Sol→Tierra se dibuja con distancia comprimida (`1 AU` real → `VISUAL_AU_M = 20 000 km` en el mundo Cesium, Sol en `−K·eje`, Tierra en el origen) y la escala se **declara siempre en pantalla** con un chip (`1 AU ≈ 20.000 km`) mientras haya conos visibles.
- **Visual cues**: riesgo con **borde punteado/transparente** proporcional a incertidumbre; opacidad baja cuando incertidumbre alta.
- **Tooltip**: incluir incertidumbre explícita (`ventana llegada`, `incertidumbre angular/veloc`).
- **Modo Investigación**: mostrar valores numéricos crudos. Modo Divulgativo: resumido pero **siempre indica incertidumbre**.

## Justificación

- **Honestidad de incertidumbre** (principio rector)
- **Transparente para investigación** y comprensible para divulgación
- **Evita % deterministas**

## Consecuencias

### Positivas

- Reduce sobreafirmación
- Diferencia visual clara entre "más probable" vs "borde incierto"

### Negativas

- Rendering un poco más costoso (transparencias, halos) – mitigable con LOD

## Implementación

`packages/core/uncertainty/` calcula ventanas min–max (usar ±20–40% velocidad o rango basado en análisis DONKI si disponible + fallback conservador). Exponer a API + frontend. CesiumJS: `PolylineVolume`, `Corridor`, materiales con alpha gradient/outline.
