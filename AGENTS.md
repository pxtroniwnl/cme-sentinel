# AGENTS.md — CME Sentinel

Contexto para agentes que trabajen en este repo. Léelo completo antes de
tocar nada. El usuario trabaja en **español**: responde en español salvo que
indique lo contrario.

## Propósito

Proyecto de investigación causal **CME → efecto satelital**: entender cómo las
eyecciones de masa coronal del Sol afectan a los satélites en órbita. El
`README.md` es la definición del problema.

## Estado actual

El replanteo quedó definido en el spec (`docs/superpowers/`). El repo contiene:

- `README.md` — describe **únicamente el problema** (no la solución).
- `api/` — funciones Python de Vercel (`spaceweather`, `refresh`).
- `pipeline/` — catálogo y clima espacial (solo stdlib en runtime).
- `web/` — visor 3D.
- `docs/superpowers/` — spec y planes.
- `notebooks/` — exploración y validación previas, se conservan como
  referencia.
- `AGENTS.md` — este archivo.
- `LICENSE` y `.gitignore`.

El README **no debe** explicar el *cómo* ni el *con qué* mientras el replanteo
no esté cerrado: nada de stack, arquitectura, fuentes de datos, métodos ni
estado de fases.

## Convenciones

- **No agregar comentarios** al código salvo que se pidan.
- Todos los timestamps, si aparecen, en **UTC**.
- Los notebooks quedan sin entorno declarado: las dependencias se instalan a
  mano cuando haga falta.

## Regla de oro

El **ESA Anomaly Dataset** tiene el **eje temporal anonimizado**: nunca
alinearlo causalmente contra eventos solares ni usarlo en análisis causal.
