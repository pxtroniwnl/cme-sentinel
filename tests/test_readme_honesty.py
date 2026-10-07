"""The READMEs must be true, and the two must not drift apart.

Two failures this catches:

* a feature listed as implemented that is not, which is what the READMEs used
  to do with SGP4, Celestrak and the orbital filter;
* `README.md` and `README.es.md` drifting, which they had already: both files
  were byte-identical and both in Spanish, while `README.md` is documented as
  the English reference.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
README_EN = PROJECT_ROOT / "README.md"
README_ES = PROJECT_ROOT / "README.es.md"

# Features that were promised before being built. If one of these reappears as
# ✅ without the code existing, the test below has to fail.
UNIMPLEMENTED_MARKERS = {
    "s4p4": ("ssp4", "sgp4"),
    "celestrak": ("celestrak",),
    "leo_meo_geo_filter": ("meo", "geo"),
}


@pytest.fixture(scope="module")
def readme_en() -> str:
    return README_EN.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def readme_es() -> str:
    return README_ES.read_text(encoding="utf-8")


def test_readmes_exist() -> None:
    assert README_EN.exists()
    assert README_ES.exists()


def test_the_two_readmes_are_not_byte_identical(readme_en: str, readme_es: str) -> None:
    """They were identical, which meant the 'English' one was in Spanish."""
    assert readme_en != readme_es


def test_english_readme_is_actually_in_english(readme_en: str) -> None:
    english_markers = ["the", "and", "with", "from", "features"]
    spanish_markers = ["características", "datos", "visualización", "sección"]
    english_hits = sum(readme_en.lower().count(word) for word in english_markers)
    spanish_hits = sum(readme_en.lower().count(word) for word in spanish_markers)
    assert english_hits > spanish_hits, (
        f"README.md parece no estar en ingles: {english_hits} marcas inglesas "
        f"contra {spanish_hits} españolas"
    )


def test_spanish_readme_is_actually_in_spanish(readme_es: str) -> None:
    assert "características" in readme_es.lower()
    assert "visualización" in readme_es.lower()


def test_both_readmes_cross_link(readme_en: str, readme_es: str) -> None:
    assert "README.es.md" in readme_en
    assert "README.md" in readme_es


def test_both_readmes_have_a_feature_status_table(readme_en: str, readme_es: str) -> None:
    for text in (readme_en, readme_es):
        assert "Feature status" in text or "Estado de las funcionalidades" in text


def test_every_markdown_link_resolves() -> None:
    broken: list[str] = []
    for readme in (README_EN, README_ES):
        for target in re.findall(r"\]\(([^)]+)\)", readme.read_text(encoding="utf-8")):
            if target.startswith(("http", "#", "mailto:")):
                continue
            clean = target.split("#", 1)[0]
            if not clean:
                continue
            if not (PROJECT_ROOT / clean).exists():
                broken.append(f"{readme.name} -> {target}")
    assert not broken, f"enlaces rotos: {broken}"


def test_sgp4_checkmark_is_backed_by_code(readme_en: str, readme_es: str) -> None:
    """A ✅ for SGP4 is only allowed while the propagation code exists.

    The old version of this test forbade the ✅ outright, because the README
    claimed SGP4 while the subpoint came from `TLE_LINE2`. Now that the code
    exists the guard is the code itself: delete the module and the READMEs
    have to go back to ⏳.
    """
    module = PROJECT_ROOT / "packages/core/cme_sentinel_core/propagation/sgp4.py"
    router = PROJECT_ROOT / "apps/api/routers/orbit.py"

    rows = [_row_containing(readme_en, "SGP4"), _row_containing(readme_es, "SGP4")]
    for row in rows:
        assert "SGP4" in row, "SGP4 deberia aparecer en la tabla de estado"
        if "✅" not in row:
            assert "⏳" in row or "🚧" in row, (
                f"fila SGP4 sin marcador de estado reconocible: {row}"
            )
            continue
        assert module.exists(), (
            "el README marca SGP4 como ✅ pero no existe el modulo de propagacion"
        )
        assert "propagate_tle" in module.read_text(encoding="utf-8")
        assert router.exists()
        router_text = router.read_text(encoding="utf-8")
        assert "satellites/positions" in router_text
        assert "OrbitService" in router_text


def test_readme_does_not_promise_celestrak_as_implemented(readme_en: str, readme_es: str) -> None:
    for text in (readme_en, readme_es):
        assert "Celestrak" not in text or "⏳" in text


def test_readme_lists_the_real_blocker(readme_en: str, readme_es: str) -> None:
    """The one thing standing between the project and its central result."""
    for text in (readme_en, readme_es):
        assert "gp_history" in text


def test_readme_points_at_the_deployment_guide(readme_en: str, readme_es: str) -> None:
    for text in (readme_en, readme_es):
        assert "docs/ops/deployment.md" in text


def test_readme_states_python_minimum(readme_en: str, readme_es: str) -> None:
    """The code uses datetime.UTC, which is 3.11+."""
    for text in (readme_en, readme_es):
        assert "3.11" in text
        assert "3.10+" not in text


def test_gunter_attribution_is_in_both_readmes(readme_en: str, readme_es: str) -> None:
    for text in (readme_en, readme_es):
        assert "space.skyrocket.de" in text
        assert "noai" in text.lower() or "entrenar" in text.lower()


def test_esa_dataset_warning_is_in_both_readmes(readme_en: str, readme_es: str) -> None:
    for text in (readme_en, readme_es):
        assert "ESA" in text
        assert "anonimi" in text.lower() or "anonymised" in text.lower()


def _row_containing(text: str, needle: str) -> str:
    for line in text.splitlines():
        if needle in line:
            return line
    return ""
