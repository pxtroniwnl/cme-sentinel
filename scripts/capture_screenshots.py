"""Captures for the docs, generated rather than taken by hand.

A screenshot in the README is stale the moment the UI moves. These run against
the real API and the real data, so regenerating them is one command and the
image always matches the code.

Requires both servers to be up:

    .venv/bin/uvicorn apps.api.main:app --port 8000
    cd apps/web && npm run dev

    python scripts/capture_screenshots.py
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "docs" / "guides" / "img"
WEB_URL = "http://127.0.0.1:5173/"

# The canonical validation window: the February 2022 Starlink storm.
DEFAULT_WINDOW = ("2022-02-09T00:00", "2022-02-12T00:00")

CHROMIUM_ARGS = [
    "--no-sandbox",
    # Software rendering: the CI/dev box has no GPU, and WebGL refuses to start
    # without one of these.
    "--use-gl=swiftshader",
    "--enable-unsafe-swiftshader",
]


def capture(url: str, out_dir: Path, window: tuple[str, str]) -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Falta playwright: pip install playwright && playwright install chromium")
        return 1

    out_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=CHROMIUM_ARGS)
        page = browser.new_page(viewport={"width": 1600, "height": 900})
        failures: list[str] = []
        page.on("pageerror", lambda exc: failures.append(f"PAGEERROR {exc}"))
        page.on("console", lambda m: failures.append(m.text) if m.type == "error" else None)

        page.goto(url, wait_until="networkidle", timeout=60_000)
        page.fill("#start", window[0])
        page.fill("#end", window[1])
        page.click("#reload")
        page.wait_for_timeout(6000)

        status = page.text_content("#status") or ""
        page.screenshot(path=str(out_dir / "time-machine.png"))
        print(f"time-machine.png  <- {status.strip()}")

        # Selecting a CME populates the risk panel, which is the part that
        # needs the screenshot most: it is where the honesty rules show.
        if page.locator("[data-cme]").count() > 0:
            page.locator("[data-cme]").first.click()
            page.wait_for_timeout(4000)
            page.screenshot(path=str(out_dir / "risk-panel.png"))
            print("risk-panel.png")

        browser.close()

        real = [f for f in failures if "favicon" not in f.lower()]
        if real:
            print("Errores de consola durante la captura:")
            for error in real[:8]:
                print(f"  - {error}")
            return 1
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Captures for the docs.")
    parser.add_argument("--url", default=WEB_URL)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--start", default=DEFAULT_WINDOW[0])
    parser.add_argument("--end", default=DEFAULT_WINDOW[1])
    args = parser.parse_args(argv)

    try:
        return capture(args.url, args.out, (args.start, args.end))
    except Exception as exc:  # noqa: BLE001
        print(f"Fallo la captura: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
