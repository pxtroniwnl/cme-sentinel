# AGENTS.md — CME Sentinel

Contexto para agentes que trabajen en este repo. Léelo completo antes de
tocar nada. El usuario trabaja en **español**: responde en español salvo que
indique lo contrario.

## Propósito

Proyecto de investigación causal **CME → efecto satelital**: entender cómo las
eyecciones de masa coronal del Sol afectan a los satélites en órbita. El
`README.md` define el problema y documenta la arquitectura.

## Estado actual

El replanteo quedó definido en el spec (`docs/superpowers/`). El repo contiene:

- `README.md` — en **inglés**: el problema, la arquitectura y la organización
  de carpetas. Mantenerlo al día cuando cambie la arquitectura.
- `api/` — puntos de entrada de las funciones Python de Vercel. Son finos:
  solo importan `backend/`. Vercel exige que vivan en `api/` en la raíz.
- `backend/` — paquete Python `sentinel` (solo stdlib en runtime): catálogo,
  clima espacial y CMEs. Tests en `backend/tests`.
- `frontend/` — landing y visor 3D (Vite + React + Cesium).
- `docs/superpowers/` — spec y planes.
- `ml/` — paquete `cmeimpact` de modelado SEP v2 (entorno `uv` propio, no se despliega). Ver `ml/README.md`.
- `notebooks/` — notebooks 01–09, 11 y 12 del modelo SEP v2, en español, y el informe `10_informe_final.md`.
- `docs/ML_PLAN.md` y `docs/ML_HANDOFF.md` — encargo de la fase de modelado.
- `AGENTS.md` — este archivo.
- `LICENSE` y `.gitignore`.

## Convenciones

- **No agregar comentarios** al código salvo que se pidan.
- Todos los timestamps, si aparecen, en **UTC**.

## Regla de oro

El **ESA Anomaly Dataset** tiene el **eje temporal anonimizado**: nunca
alinearlo causalmente contra eventos solares ni usarlo en análisis causal.

## Modo Autónomo (Always-Proceed / Auto-Approve)

- **Modo siempre activo:** Actuar en modo de ejecución autónoma continua.
- **Sin bloqueos ni preguntas de permiso:** Proceder directamente con la implementación, edición de archivos, comandos de terminal, pruebas y despliegues sin detenerse a pedir confirmación ("¿quieres que lo ejecute?", "¿procedo?", o esperando botones de aprobación) salvo ante acciones destructivas irreversibles (como eliminar repositorios o ramas remotas).
- **Flujo de trabajo:** Diagnosticar -> Implementar -> Ejecutar pruebas/verificaciones -> Reportar resultados directamente.

