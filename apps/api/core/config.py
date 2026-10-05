from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CME_",
        env_file=(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CME Sentinel API"
    version: str = "0.1.0"
    debug: bool = False

    host: str = "0.0.0.0"
    port: int = 8000

    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    data_dir: Path = REPO_ROOT / "data"
    omni_dir: Path = REPO_ROOT / "data" / "omni"
    donki_dir: Path = REPO_ROOT / "data" / "donki"
    gunter_dir: Path = REPO_ROOT / "data" / "gunter"
    satellite_catalog: Path = REPO_ROOT / "data" / "psatcat.tsv"

    # Catalogue scopes, searched in order. A filtered download writes to its own
    # directory (`--scope starlink` -> data/gp_history_starlink/) so it can
    # never be mistaken for the complete catalogue, which means the API has to
    # be told about every scope it should read.
    gp_history_dirs: list[Path] = Field(
        default_factory=lambda: [
            REPO_ROOT / "data" / "gp_history",
            REPO_ROOT / "data" / "gp_history_starlink",
        ]
    )

    redis_url: str | None = None
    cache_ttl_seconds: int = 3600

    research_mode: bool = False
    enable_scheduler: bool = False

    omni_max_points: int = 5000
    omni_default_stride_hours: int = 1
    max_range_days: int = 366

    attribution_gunter: str = (
        "© Gunter Dirk Krebs 1996–2026, Gunter's Space Page (https://space.skyrocket.de)"
    )

    @property
    def data_available(self) -> bool:
        return self.data_dir.exists()


@lru_cache
def get_settings() -> Settings:
    return Settings()
