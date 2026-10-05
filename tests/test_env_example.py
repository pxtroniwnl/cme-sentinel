"""`.env.example` must keep up with the settings the API actually exposes.

A missing entry is not a cosmetic problem: someone copies `.env.example` to
`.env`, assumes it is complete, and silently runs with a default nobody chose
(a Redis-less cache, the wrong data directory, CORS locked to localhost).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from apps.api.core.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_EXAMPLE = PROJECT_ROOT / ".env.example"


def documented_vars() -> set[str]:
    text = ENV_EXAMPLE.read_text(encoding="utf-8")
    return set(re.findall(r"^#?\s*CME_([A-Z_]+)", text, flags=re.MULTILINE))


def code_vars() -> set[str]:
    return {name.upper() for name in Settings.model_fields}


def test_env_example_exists() -> None:
    assert ENV_EXAMPLE.exists(), ".env.example es la plantilla que se copia a .env"


@pytest.mark.parametrize("missing", sorted(code_vars() - documented_vars()))
def test_every_setting_is_documented(missing: str) -> None:
    assert missing not in code_vars() - documented_vars(), (
        f"Settings expone CME_{missing} pero .env.example no lo menciona"
    )


def test_no_documented_var_is_fake() -> None:
    unknown = documented_vars() - code_vars()
    assert not unknown, f".env.example documenta variables inexistentes: {sorted(unknown)}"


def test_prefix_is_respected() -> None:
    assert Settings.model_config.get("env_prefix") == "CME_"


def test_credentials_are_placeholders_not_secrets() -> None:
    text = ENV_EXAMPLE.read_text(encoding="utf-8")
    assert "SPACE_TRACK_EMAIL=your_email@example.com" in text
    assert "SPACE_TRACK_PASSWORD=your_password_here" in text
    assert "NASA_API_KEY=your_nasa_api_key_here" in text


def test_env_file_is_gitignored() -> None:
    gitignore = (PROJECT_ROOT / ".gitignore").read_text(encoding="utf-8")
    lines = {line.strip() for line in gitignore.splitlines()}
    assert ".env" in lines


def test_frontend_vars_are_documented() -> None:
    text = ENV_EXAMPLE.read_text(encoding="utf-8")
    assert "VITE_API_BASE" in text
