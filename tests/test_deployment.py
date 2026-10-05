"""The deployment files have to stay in sync with the code.

A compose file that references a setting the API no longer has, or a web image
that ships without Cesium's assets, fails at deploy time -- in CI, on a
provider, or on someone else's machine. These checks run in the test suite
instead.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from apps.api.core.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parent.parent
COMPOSE = PROJECT_ROOT / "docker-compose.prod.yml"
DOCKERFILE_API = PROJECT_ROOT / "Dockerfile.api"
DOCKERFILE_WEB = PROJECT_ROOT / "Dockerfile.web"
NGINX = PROJECT_ROOT / "apps" / "web" / "nginx.conf"
WEB_PACKAGE = PROJECT_ROOT / "apps" / "web" / "package.json"


@pytest.fixture(scope="module")
def compose() -> dict:
    if not COMPOSE.exists():
        pytest.skip("sin docker-compose.prod.yml")
    return yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))


def test_compose_parses(compose: dict) -> None:
    assert {"api", "redis", "web"} <= set(compose["services"])


def test_every_service_has_a_healthcheck(compose: dict) -> None:
    """Without one, `depends_on: service_healthy` is silently ignored."""
    for name, service in compose["services"].items():
        assert "healthcheck" in service, f"el servicio {name} no define healthcheck"


def test_api_healthcheck_hits_the_real_endpoint(compose: dict) -> None:
    test = compose["services"]["api"]["healthcheck"]["test"]
    assert "/health" in " ".join(str(part) for part in test)


def test_web_waits_for_a_healthy_api(compose: dict) -> None:
    depends = compose["services"]["web"]["depends_on"]
    assert depends["api"]["condition"] == "service_healthy"


def test_api_waits_for_a_healthy_redis(compose: dict) -> None:
    depends = compose["services"]["api"]["depends_on"]
    assert depends["redis"]["condition"] == "service_healthy"


def test_data_is_mounted_read_only(compose: dict) -> None:
    """The API never writes to the catalogues; a writable mount would hide
    permission problems until production."""
    volumes = compose["services"]["api"]["volumes"]
    assert volumes, "el servicio api no monta data/"
    assert all(v.endswith(":ro") for v in volumes), f"montajes no son read-only: {volumes}"


def test_compose_env_vars_are_real_settings(compose: dict) -> None:
    known = {name.upper() for name in Settings.model_fields}
    for service_name, service in compose["services"].items():
        for key in service.get("environment", {}):
            if not key.startswith("CME_"):
                continue
            field = key[len("CME_") :]
            assert field in known, (
                f"docker-compose define CME_{field} en {service_name}, "
                "que Settings no expone"
            )


def test_redis_is_bounded(compose: dict) -> None:
    """An unbounded Redis will eventually OOM the host it shares with."""
    command = compose["services"]["redis"]["command"]
    assert "maxmemory" in command
    assert "maxmemory-policy" in command


def test_redis_does_not_persist_cache_entries(compose: dict) -> None:
    command = compose["services"]["redis"]["command"]
    assert "--save" in command, "el cache no necesita persistir en disco"


def test_api_image_installs_the_local_packages() -> None:
    text = DOCKERFILE_API.read_text(encoding="utf-8")
    for package in ("packages/core", "packages/data-access", "packages/schemas"):
        assert package in text, f"{package} no se instala en la imagen"
    assert "apps.api.main:app" in text


def test_api_image_runs_as_non_root() -> None:
    text = DOCKERFILE_API.read_text(encoding="utf-8")
    assert "USER cme" in text, "la imagen corre como root"


def test_web_image_checks_for_cesium_assets() -> None:
    """Vite does not bundle Cesium's workers or textures. Without the copy
    step the globe renders black and the renderer stops with
    'The source image could not be decoded'."""
    text = DOCKERFILE_WEB.read_text(encoding="utf-8")
    assert "dist/cesium" in text


def test_web_build_script_copies_cesium() -> None:
    import json

    package = json.loads(WEB_PACKAGE.read_text(encoding="utf-8"))
    scripts = package["scripts"]
    assert "copy:cesium" in scripts, "falta el paso que copia los assets de Cesium"
    assert "copy:cesium" in scripts["build"], (
        "el build de web no copia los assets: el globo saldria negro"
    )


def test_nginx_proxies_the_api() -> None:
    text = NGINX.read_text(encoding="utf-8")
    assert "location /api/" in text
    assert "proxy_pass http://api:8000" in text


def test_nginx_caches_hashed_assets_but_not_the_shell() -> None:
    text = NGINX.read_text(encoding="utf-8")
    assert "immutable" in text
    assert "no-store" in text


def test_nginx_serves_cesium_assets() -> None:
    text = NGINX.read_text(encoding="utf-8")
    assert "location /cesium/" in text


def test_nginx_falls_back_to_the_spa_shell() -> None:
    text = NGINX.read_text(encoding="utf-8")
    assert "try_files $uri $uri/ /index.html" in text
