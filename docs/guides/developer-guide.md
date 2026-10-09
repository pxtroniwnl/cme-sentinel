# Guía – Desarrollador

## 1. Objetivo

Setup completo para desarrollo local. Coherente con repo actual (symlink NTFS, gotchas).

## 2. Prerrequisitos

- Linux (entorno actual)
- Python 3.10+ (recomendado)
- Node.js 18+ / 20+ (frontend)
- Redis (local o Docker)
- Acceso a datos: `data/` symlink funcional (o Windows montado)
- `.env` con `NASA_API_KEY` si ingesta DONKI (opcional para solo leer Parquet)

## 3. Clonar/estado

```bash
cd /home/pxtron/Documents/cme-sentinel
git status --short
git branch --show-current
```

## 4. Estructura destino (monorepo ligero)

Ver [Arquitectura overview](../architecture/overview.md). Fases migración: scaffolding primero, mover lógica incremental.

## 5. Setup Python (API + packages)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt  # existente (mantener)
# futuro: uv/pip editable packages/core, data-access, schemas, api
```

## 6. Setup Frontend (apps/web)

```bash
cd apps/web
npm install
npm run dev
```

## 7. Setup Redis

```bash
redis-server  # local
# o docker: docker run -p 6379:6379 redis:alpine
```

## 8. Variables entorno

Copiar `.env.example` → `.env`. Campos mínimos:

```env
# APIs
NASA_API_KEY=...
SPACE_TRACK_EMAIL=...
SPACE_TRACK_PASSWORD=...

# App
API_BASE_URL=http://localhost:8000
REDIS_URL=redis://localhost:6379/0
ENV=dev
```

## 9. Data symlink NTFS (crítico)

`data/` apunta a `/mnt/windows/cme-sentinel-data` (NTFS).

- Si Windows offline: symlink **roto** (esperado, no escribir). No crear archivos.
- **No usar `noacl`** (ntfs3). Montaje vía systemd: `systemctl daemon-reload && systemctl start mnt-windows.mount`
- Verificar: `ls -la data/ | head`

## 10. Ejecutar dev (futuro)

Tras scaffolding:

```bash
# Terminal 1: API
cd apps/api && uvicorn app.main:app --reload --port 8000

# Terminal 2: Web
cd apps/web && npm run dev
```

## 11. Tests

```bash
# Python
pytest -q
pytest packages/core -v  # física pura

# Frontend (futuro)
cd apps/web && npm test
```

## 12. Calidad (pre-commit/commitlint)

Ver `.pre-commit-config.yaml`, `commitlint.config.cjs`. Instalar hooks:

```bash
pre-commit install
pre-commit install --hook-type commit-msg  # si commitlint
```

## 13. Convenciones

- **Docs-first**: actualizar docs + ADRs si cambia decisión
- **Core puro**: sin I/O, sin Redis/Parquet en `packages/core`
- **Trazabilidad**: exponer metadatos en modo Investigación
- **Gotchas**: consultar [gotchas.md](../data/gotchas.md) antes de tocar OMNI/DONKI
- **Conventional Commits** (inglés técnico)

## 14. Troubleshooting rápido

| Problema | Solución |
|---|---|
| Symlink roto | Windows no montado. No crear data local. Montar NTFS correctamente. |
| HAPI 1411 order | Reordenar parámetros según `/info` |
| ndarray DONKI | Usar iteración segura (no `isinstance list`) |
| DECAY_DATE vacío | `.astype(str).ne("")` |
| BZ_GSM max vs min | Usar **min** para componente sur |
| Memoria replay | Chunked + subset visible + altFilter leo |

## 15. Notebooks

`notebooks/` se mantienen. No mover lógica prod sin refactor a `packages/core`. Leer `notebooks/README.md`.
