# Security Policy

## Supported Versions

CME Sentinel se encuentra actualmente en fase de desarrollo (v0.x, MVP). No hay versiones estables con soporte a largo plazo aún. Se recomienda utilizar la rama `main` únicamente para pruebas y desarrollo.

## Reporting a Vulnerability

Si descubres una vulnerabilidad de seguridad, **no abras un Issue público**.

Reporta las vulnerabilidades de forma responsable mediante [GitHub Security Advisories](https://github.com/pxtroniwnl/cme-sentinel/security/advisories/new) para este repositorio.

También puedes contactar al mantenedor a través del propio repositorio de GitHub.

## Scope

Este proyecto incluye:

- Backend FastAPI (`apps/api/`)
- Frontend web 3D (`apps/web/`)
- Scripts de ingesta (`scripts/`)
- Configuración y documentación

## Security Best Practices

- **No expongas credenciales**: Nunca cometas `.env`, `NASA_API_KEY`, `SPACE_TRACK_EMAIL`, `SPACE_TRACK_PASSWORD` u otras claves al repositorio. Usa `.env` local (ver `.env.example`).
- **Protege datos sensibles**: El directorio `data/` contiene datasets descargados y está ignorado por Git (`.gitignore`). No lo subas a repositorios públicos.
- **Principio de mínimo privilegio**: Usa claves con permisos mínimos cuando integres APIs externas.
- **Datos y privacidad**: Este proyecto trabaja con datos públicos (NASA/Space-Track/Celestrak). No procesa datos personales.

## Data Policy

- **Datos públicos únicamente**: OMNI (NASA GSFC/SPDF), DONKI (NASA CCMC), TLEs (Celestrak/Space-Track) son fuentes públicas.
- **Atribución**: Debe respetarse la atribución obligatoria (ver README.md).
- **Sin entrenamiento de IA con datos derivados**: En particular, Gunter's Space Page requiere atribución y **no debe usarse para entrenar modelos de IA** (ver política en docs/data/gunter.md).
- **Almacenamiento local**: `data/` es un symlink a almacenamiento local (NTFS). Windows offline deja el symlink roto intencionadamente (fallo ruidoso, no escritura silenciosa).

## Response Timeline

Dado que es un proyecto de investigación en desarrollo, los tiempos de respuesta son **best-effort**. Se intentará responder y mitigar vulnerabilidades reportadas de forma responsable tan pronto como sea posible.

## Additional Notes

- Ver [docs/data/gotchas.md](docs/data/gotchas.md) para consideraciones sobre integridad de datos.
- Ver [AGENTS.md](AGENTS.md) para convenciones y políticas específicas del repositorio.
