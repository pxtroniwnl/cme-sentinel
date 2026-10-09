# Landing "CME Sentinel" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a landing page at `/` that explains CME → satellite effect with a Cesium scene whose camera and narrative time are driven by scroll, with a single CTA into the existing app at `/app`.

**Architecture:** Second HTML entry in the same Vite build (`landing.html`), so it reuses the existing Cesium assets, design tokens and fonts. The landing makes **no API calls**: a canned scene (synthetic circular orbits + one hardcoded Earth-directed CME) is built from the project's own pure `geometry.ts` helpers. Two pure, dependency-free modules (`scrollCamera.ts`, `orbitMath.ts`) hold all the math so it is unit-testable; `scene.ts` is the only file that touches Cesium.

**Tech Stack:** Vite 5, TypeScript 5.6, CesiumJS 1.123, Tailwind 3.4, Vitest 2.1, nginx 1.27 (prod image)

**Spec:** `docs/superpowers/specs/2026-10-09-landing-page-design.md`

## Global Constraints

- Routes: `/` = landing, `/app` = existing app. `Dockerfile.web` is **not** modified.
- The landing must issue **zero** requests to `/api`.
- Copy is **Spanish**. Exactly **one** primary CTA, pointing at `/app`.
- Reuse design tokens from `src/styles.css` (`--cme-bg #070b14`, `--cme-accent #f97316`, `--cme-text`, `--cme-text-muted`, `--cme-radius-panel`); **no** new palette. Body text must use `--cme-text-muted`, never `slate-500/600` (fails AA at 12 px — recorded gotcha in `AGENTS.md`).
- The CME cone keeps 5 rings with the existing `uncertaintyOpacityRamp` and `VISUAL_AU_M` (`1 AU ≈ 20.000 km`), and the `1 AU ≈ 20.000 km` chip is visible whenever the cone is on screen (ADR-0005).
- ECI→Earth-fixed conversion must apply the GMST rotation (`Transforms.computeIcrfToFixedMatrix`); without it longitudes are displaced hundreds of degrees (recorded gotcha).
- Satellite positions are **synthetic circular orbits**, not TLEs.
- No new npm dependencies.
- Commit format: Conventional Commits (`feat:`, `test:`, `docs:`, `chore:`); commits are in technical English.

## Review Focus

Five failure modes the spec implies but the happy-path tests miss. With no DOM test
environment available, only #1 is pinned by an automated test; #2–#5 are pinned by
named manual QA steps in Task 7 — do not skip them, they are spec acceptance
criteria 4 and 6.

1. **Viewport resize while scrolled** (mobile URL-bar collapse changes `scrollHeight`) — progress must stay clamped to `[0,1]` and the camera must not jump. → Task 2 automated test.
2. **`prefers-reduced-motion: reduce`** — no scrub at all, and the copy stays readable. → Task 7 QA step A.
3. **Backend down / never started** — the landing must load and issue **zero** requests to `/api`. → Task 7 QA step B.
4. **Cesium `Viewer` construction throws** (no WebGL context) — the copy stays readable because it is in the DOM, not in Cesium. → Task 7 QA step C.
5. **Narrow phone viewport (≤ 860 px)** — copy legible over the globe, scroll still drives the scene. → Task 7 QA step D.

## File Structure

```text
apps/web/
  landing.html                        NEW   landing entry (mirrors index.html)
  src/landing/
    content.ts                        NEW   the 7 stops (Spanish copy) + their HTML — pure
    scrollCamera.ts                   NEW   pure: scroll progress → camera sample
    orbitMath.ts                      NEW   pure: synthetic circular-orbit ECI math
    scene.ts                          NEW   the only Cesium-touching module
    main.ts                           NEW   wiring: scroll, rAF, CTA
    landing.css                       NEW   poster + stop overlays
    scrollCamera.test.ts              NEW
    orbitMath.test.ts                 NEW
    content.test.ts                   NEW
  scripts/check-entries.mjs           NEW   asserts the build emitted both entries
  vite.config.ts                      MOD   multi-entry + dev rewrite of `/`
  tailwind.config.js                  MOD   add ./landing.html to content
  nginx.conf                          MOD   / → landing.html, /app → index.html
README.md, README.es.md, docs/README.md   MOD
```

`scene.ts` exports exactly `createLandingScene(container: HTMLElement): LandingScene`; everything it needs from the pure modules comes in as arguments so the modules stay Cesium-free.

**No jsdom.** `apps/web` has no DOM test environment (devDependencies ship none) and this plan adds no dependency. So DOM rendering lives in `content.ts` as `renderStopsHtml(): string` — the same "return an HTML string" pattern `panels.ts` already uses — and is unit-tested as a string. The behaviours that genuinely need a browser are verified by explicit manual QA in Task 7.

---

### Task 1: Build plumbing — two entries, two routes

**Files:**

- Create: `apps/web/landing.html`
- Create: `apps/web/scripts/check-entries.mjs`
- Modify: `apps/web/vite.config.ts`, `apps/web/tailwind.config.js`, `apps/web/nginx.conf`

**Interfaces:**

- Consumes: nothing.
- Produces: build outputs `dist/index.html` and `dist/landing.html` plus `dist/cesium/`; `landing.html` boots `src/landing/main.ts` (a stub in this task, replaced in Task 6).

- [ ] **Step 1: Write the failing check**

`apps/web/scripts/check-entries.mjs`:

```js
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve(process.argv[2] ?? "dist");
const required = ["index.html", "landing.html", "cesium"];
const missing = required.filter((entry) => !existsSync(resolve(dist, entry)));
if (missing.length > 0) {
  console.error(`build incompleto, falta: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`build ok: ${required.join(", ")}`);
```

Add to `apps/web/package.json` scripts: `"check:entries": "node scripts/check-entries.mjs"`.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npm run build && npm run check:entries`
Expected: FAIL with `build incompleto, falta: landing.html` (no `landing.html` emitted yet).

- [ ] **Step 3: Wire the multi-entry build**

`apps/web/vite.config.ts` — add to the existing `defineConfig`:

```ts
build: {
  sourcemap: true,
  chunkSizeWarningLimit: 6000,
  rollupOptions: {
    input: { index: resolve(__dirname, "index.html"), landing: resolve(__dirname, "landing.html") },
  },
},
```

plus a dev-only plugin so dev matches prod — rewrite `GET /` to serve `landing.html`:

```ts
function landingAtRoot(): Plugin {
  return {
    name: "landing-at-root",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === "/") req.url = "/landing.html";
        next();
      });
    },
  };
}
```

Register it in `plugins: [landingAtRoot()]` and add `resolve` to the existing `node:path` import (create the import if absent).

- [ ] **Step 4: Create `apps/web/landing.html`**

Mirror `index.html`'s head verbatim (same `lang="es"`, `theme-color #070b14`, favicon data-URI) with `<title>CME Sentinel · del Sol a tu bolsillo</title>` and its own meta description. Body is a stub for now:

```html
<div id="world" class="fixed inset-0"></div>
<div id="stops" class="relative z-10"></div>
<script type="module" src="/src/landing/main.ts"></script>
```

- [ ] **Step 5: Add `landing.html` to Tailwind's content globs**

`apps/web/tailwind.config.js`: `content: ["./index.html", "./landing.html", "./src/**/*.{ts,html}"]`.

- [ ] **Step 6: Route `/` and `/app` in nginx**

`apps/web/nginx.conf`, add before the `/api/` block:

```nginx
# `/` is the landing; `/app` is the Cesium time machine. index.html is the app.
location = / {
    try_files /landing.html =404;
}
location = /app {
    try_files /index.html =404;
}
location = /app/ {
    try_files /index.html =404;
}
```

Leave `location = /index.html { add_header Cache-Control "no-store"; }`, `/cesium/`, `/assets/` and the healthcheck untouched.

- [ ] **Step 7: Run the check to verify it passes**

Run: `cd apps/web && npm run build && npm run check:entries`
Expected: `build ok: index.html, landing.html, cesium`, exit 0. Confirm with `ls dist` that `dist/landing.html` exists and that the app bundle still emits `dist/index.html`.

- [ ] **Step 8: Commit**

```bash
git add apps/web/landing.html apps/web/scripts/check-entries.mjs \
        apps/web/vite.config.ts apps/web/tailwind.config.js \
        apps/web/nginx.conf apps/web/package.json
git commit -m "build(web): multi-entry build with landing at / and app at /app"
```

---

### Task 2: `scrollCamera.ts` — pure scroll → camera math

**Files:**

- Create: `apps/web/src/landing/scrollCamera.ts`
- Test: `apps/web/src/landing/scrollCamera.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `CameraKey`, `CameraSample`, `clamp01`, `smoothstep`, `lerp`, `lerpAngleDeg`, `sampleCamera`, `scrollProgress`, `LANDING_KEYS`.

- [ ] **Step 1: Write the failing test**

`scrollCamera.test.ts` must cover: `clamp01` bounds; `lerpAngleDeg` taking the short way (350°→10° = 0°, not 20°); `sampleCamera` at `p=0` and `p=1` returning exactly the first and last keyframe; midpoint interpolation; `narrativeMs` monotonic across 100 samples; heading unwrapped (never jumps by >180° between consecutive samples); **resize stability** — `scrollProgress` clamped when `scrollHeight <= viewportH` returns `0`, and never exceeds `1`.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run src/landing/scrollCamera.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `scrollCamera.ts`**

Signatures (exact):

```ts
export interface CameraKey {
  scroll: number; longitudeDeg: number; latitudeDeg: number;
  heightM: number; headingDeg: number; pitchDeg: number; narrativeMs: number;
}
export interface CameraSample {
  longitudeDeg: number; latitudeDeg: number; heightM: number;
  headingDeg: number; pitchDeg: number; narrativeMs: number;
}
export function clamp01(value: number): number;
export function smoothstep(t: number): number;
export function lerp(a: number, b: number, t: number): number;
export function lerpAngleDeg(a: number, b: number, t: number): number;
export function scrollProgress(scrollTop: number, scrollHeight: number, viewportH: number): number;
export function sampleCamera(keys: readonly CameraKey[], p: number): CameraSample;
export const LANDING_KEYS: readonly CameraKey[];
```

- `lerpAngleDeg` normalises the delta into `[-180,180]` before lerping, then wraps the result to `[0,360)`.
- `sampleCamera` binary-searches the `scroll` anchors, applies `smoothstep` to the local `t`, and lerps every field; heading uses `lerpAngleDeg` **relative to the previous key's unwrapped heading** so the output heading is monotonic.
- `scrollProgress` returns `0` when `scrollHeight <= viewportH`, else `clamp01(scrollTop / (scrollHeight - viewportH))`.

`LANDING_KEYS` — the 7 camera anchors, one per stop, `narrativeMs` strictly increasing:

| `scroll` | lonDeg | latDeg | heightM | headingDeg | pitchDeg | narrativeMs |
|---|---|---|---|---|---|---|
| 0 | 0 | 0 | 60e9 | 0 | -89 | 0 |
| 1/6 | 0 | 0 | 22e9 | 0 | -80 | 12·3600·1000 |
| 2/6 | 0 | 0 | 13e9 | 10 | -70 | 36·3600·1000 |
| 3/6 | 0 | 51.5 | 2.5e6 | 20 | -25 | 54·3600·1000 |
| 4/6 | -40 | 20 | 12e6 | 130 | -30 | 62·3600·1000 |
| 5/6 | -60 | 0 | 20e9 | 200 | -70 | 68·3600·1000 |
| 1 | 30 | 10 | 26e9 | 300 | -60 | 72·3600·1000 |

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run src/landing/scrollCamera.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/landing/scrollCamera.ts apps/web/src/landing/scrollCamera.test.ts
git commit -m "feat(web): pure scroll-to-camera interpolation for the landing"
```

---

### Task 3: `orbitMath.ts` — synthetic circular orbits

**Files:**

- Create: `apps/web/src/landing/orbitMath.ts`
- Test: `apps/web/src/landing/orbitMath.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `OrbitSpec`, `EciPosition`, `EARTH_RADIUS_M`, `EARTH_MU`, `orbitalPeriodSeconds`, `meanMotionRadPerSec`, `eciPositionAt`, `LANDING_ORBITS`.

- [ ] **Step 1: Write the failing test**

`orbitMath.test.ts` must cover: `orbitalPeriodSeconds(550_000)` ≈ 5738 s (±5 s) and is monotonically increasing with altitude; `eciPositionAt` keeps `|r| − EARTH_RADIUS_M` equal to the altitude (±1 m) at many instants; after exactly one period the position returns to its starting value within 1 m; `LANDING_ORBITS` has 6 entries, all at 550 km, with distinct inclinations and phases.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run src/landing/orbitMath.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `orbitMath.ts`**

```ts
export const EARTH_RADIUS_M = 6_371_000;
export const EARTH_MU = 3.986004418e14; // m^3/s^2

export interface OrbitSpec {
  altitudeM: number; inclinationDeg: number; raanDeg: number; phase0Deg: number;
}
export interface EciPosition { x: number; y: number; z: number; }

export function meanMotionRadPerSec(altitudeM: number): number;
export function orbitalPeriodSeconds(altitudeM: number): number;
export function eciPositionAt(spec: OrbitSpec, tSeconds: number): EciPosition;

export const LANDING_ORBITS: readonly OrbitSpec[];
```

`eciPositionAt` is textbook circular-orbit math (argument of latitude `u = phase0 + n·t`, rotate by inclination and RAAN), **no Cesium import** — keep this file Cesium-free so the tests run without a WebGL context. `LANDING_ORBITS` = 6 specs at `altitudeM: 550_000` with inclinations `53, 53, 53, 97.6, 82, 65` deg and distinct `raanDeg`/`phase0Deg`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run src/landing/orbitMath.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/landing/orbitMath.ts apps/web/src/landing/orbitMath.test.ts
git commit -m "feat(web): synthetic circular-orbit math for the landing scene"
```

---

### Task 4: `content.ts` — the 7 stops in Spanish

**Files:**

- Create: `apps/web/src/landing/content.ts`
- Test: `apps/web/src/landing/content.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `Stop`, `STOPS`, `APP_HREF`, `SCROLL_VH_PER_STOP`, `renderStopsHtml`.

- [ ] **Step 1: Write the failing test**

`content.test.ts` must cover: `STOPS.length === 7`; every stop has non-empty `id`, `eyebrow`, `title`, `body`; ids are unique and are exactly `sol, viaje, impacto, orbital, electronica, tierra, cta`; **exactly one** stop carries `cta`; that `cta.href === APP_HREF` and `APP_HREF === "/app"`; `SCROLL_VH_PER_STOP === 140`. For `renderStopsHtml()`: one `<section>` per stop, the CTA anchor present with `href="/app"`, `cme-panel` used for the copy blocks, and **no** occurrence of `slate-500` or `slate-600` (contrast gotcha).

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run src/landing/content.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `content.ts`**

```ts
export interface Stop {
  id: string; eyebrow: string; title: string; body: string;
  tags?: string[]; cta?: { label: string; href: string };
}
export const APP_HREF = "/app";
export const SCROLL_VH_PER_STOP = 140;
export const STOPS: readonly Stop[];
export function renderStopsHtml(stops: readonly Stop[] = STOPS): string;
```

`renderStopsHtml` follows the `panels.ts` convention: build the markup as a string and
return it (no DOM). Each stop is a `<section style="min-height:{SCROLL_VH_PER_STOP}vh">`
containing a `cme-panel` copy block; only the `cta` stop emits an `<a href={APP_HREF}>`.

Copy, written from `docs/physics/` (each body ≤ 45 words, no invented physics, nothing promised that is still ⏳):

| id | eyebrow | title | body (summary to expand from `docs/physics`) |
|---|---|---|---|
| `sol` | El origen | El Sol no está en calma | Qué es una CME: plasma y campo magnético eyectados. |
| `viaje` | El viaje | De Sol a Tierra en 1–3 días | El cono y la escala comprimida `1 AU ≈ 20.000 km`. |
| `impacto` | Tormenta | La tormenta geomagnética | SYM-H↓ y AE↑; el viento solar comprime la magnetósfera. |
| `orbital` | Vía orbital | Arrastrados por el aire | Termósfera caliente → drag↑ → decaimiento y reentrada (Starlink, feb-2022). |
| `electronica` | Vía electrónica | Partículas que no dejan rastro en los TLE | SEP → upsets y daño en electrónica; invisible en los TLE. |
| `tierra` | Nosotros | Qué nos toca en la Tierra | GNSS/GPS, radio HF y comunicaciones, redes eléctricas, aviación polar, auroras. |
| `cta` | El proyecto | Replay histórico, riesgo probabilístico | Honestidad: no es tiempo real. CTA "Abrir la Time Machine 3D" → `/app`. |

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run src/landing/content.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/landing/content.ts apps/web/src/landing/content.test.ts
git commit -m "feat(web): Spanish copy for the landing stops"
```

---

### Task 5: `scene.ts` — the Cesium scene

**Files:**

- Create: `apps/web/src/landing/scene.ts`

**Interfaces:**

- Consumes: `LANDING_KEYS` types (`CameraSample`), `LANDING_ORBITS` from Task 3, `createLandingScene` is called by Task 6.
- Produces:

```ts
export interface LandingScene {
  applyCamera(sample: CameraSample): void;
  setNarrativeTime(narrativeMs: number): void;
  destroy(): void;
}
export function createLandingScene(container: HTMLElement): LandingScene;
export const CANNED_CME: CmeAnalysis;
```

- [ ] **Step 1: Implement the viewer with the app's proven configuration**

Replicate `globe.ts`'s `Viewer` options verbatim (`animation:false, timeline:false, baseLayerPicker:false, geocoder:false, homeButton:false, sceneModePicker:false, navigationHelpButton:false, selectionIndicator:false, infoBox:false, baseLayer:false`), the same `UrlTemplateImageryProvider` (NASA GIBS `BlueMarble_ShadedRelief_Bathymetry`, `maximumLevel: 8`, credit "NASA EOSDIS GIBS"), and `scene.globe.baseColor = Color.fromCssColorString("#0b1120")`. Do **not** import the `Globe` class — it is bound to API types.

- [ ] **Step 2: Render the 6 synthetic satellites**

One `Entity` per `LANDING_ORBITS` entry with a `CallbackProperty` position: `eciPositionAt(spec, tSeconds)` → `Cartesian3` → transform with `Transforms.computeIcrfToFixedMatrix(unixMs, new Matrix3())`. The GMST rotation is mandatory — omitting it displaces longitudes by hundreds of degrees (recorded gotcha). Render as 5 px cyan-orange points; no labels.

- [ ] **Step 3: Render the CME cone from the project's own geometry**

`CANNED_CME` (Earth-directed: latitude 12, longitude 0 → 12° separation, inside a 42° half-angle):

```ts
export const CANNED_CME: CmeAnalysis = {
  latitude: 12, longitude: 0, half_angle: 42, speed_kms: 1400,
  type: "HALO", feature_code: "C",
  measurement_technique: null, note: null, link: null,
};
```

`setNarrativeTime(ms)` recomputes `frontDistanceAu = coneFrontDistanceAu(CANNED_CME.speed_kms, ms/1000)` and updates: 5 rings from `cmeConeRings(CANNED_CME, frontDistanceAu, 5)` with `uncertaintyOpacityRamp(5)`, the min/max band from `cmeSpeedBand`, and `cmeImpactRing` once `isCmeImpacted(CANNED_CME, ms)`. All geometry comes from `src/geometry.ts` — do not reimplement it.

- [ ] **Step 4: Implement `applyCamera`**

`viewer.camera.setView({ destination: Cartesian3.fromDegrees(lon, lat, height), orientation: { heading: toRadians(headingDeg), pitch: toRadians(pitchDeg) } })`, reusing one preallocated `Cartesian3` and one `HeadingPitchRange` — no per-frame allocation.

- [ ] **Step 5: Verify it compiles and the build still passes**

Run: `cd apps/web && npx tsc -b && npm run build && npm run check:entries`
Expected: no type errors, `build ok: index.html, landing.html, cesium`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/landing/scene.ts
git commit -m "feat(web): canned Cesium scene with synthetic satellites and a CME cone"
```

---

### Task 6: `main.ts` + `landing.css` — wiring, overlay, degradation

**Files:**

- Create: `apps/web/src/landing/main.ts`, `apps/web/src/landing/landing.css`

**Interfaces:**

- Consumes: `STOPS`, `renderStopsHtml` (Task 4); `LANDING_KEYS`, `sampleCamera`, `scrollProgress` (Task 2); `createLandingScene` (Task 5).
- Produces: `mountLanding(root: HTMLElement, deps: LandingDeps): () => void`.

```ts
export interface LandingDeps {
  createScene: (container: HTMLElement) => LandingScene;
  reducedMotion: () => boolean;
}
```

- [ ] **Step 1: Implement `main.ts`**

1. Build the DOM first (**before** Cesium): `#world` (fixed) + one `<section>` per stop, each `min-height: ${SCROLL_VH_PER_STOP}vh`, with `eyebrow` / `title` / `body` / `tags` rendered server-side-plain (no Cesium dependency), and the CTA `<a href={APP_HREF}>` on the last stop only.
2. Create the scene **after first paint** (`requestAnimationFrame` → `createScene`), wrapped in try/catch; on failure leave the copy and show the CSS poster.
3. Wire scroll: `passive: true` listener sets `dirty = true`; a single `requestAnimationFrame` loop applies `sampleCamera(LANDING_KEYS, scrollProgress(...))` + `setNarrativeTime(...)` only when `dirty`. Zero allocations per frame.
4. Per-stop copy: opacity driven by the same `p` (fade in/out around each anchor) via inline style; with `reducedMotion() === true` skip the scrub and just toggle visibility with an `IntersectionObserver`.
5. Keep the `1 AU ≈ 20.000 km` chip visible whenever the cone is on screen.

- [ ] **Step 2: Implement `landing.css`**

Poster + gradient backdrop on `--cme-bg`, `#world { position: fixed; inset: 0; }`, stop sections `position: relative; z-index: 10`, copy blocks using `.cme-panel`, `font-family: "Geist Variable"`, accents in `--cme-accent`. No new colours; no `slate-500/600`.

- [ ] **Step 3: Run the whole suite**

Run: `cd apps/web && npx vitest run && npx tsc -b && npm run build && npm run check:entries`
Expected: all vitest tests pass (existing 96 + the new ones); `tsc` clean; `build ok`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/landing/main.ts apps/web/src/landing/landing.css
git commit -m "feat(web): landing wiring, copy overlay and reduced-motion fallback"
```

---

### Task 7: Docs, full verification, PR

**Files:**

- Modify: `README.md`, `README.es.md`, `docs/README.md`

**Interfaces:** none.

- [ ] **Step 1: Update the docs**

Add the landing to the README feature table (`/ = landing, /app = app`, escena canned sin API) and to `docs/README.md`'s index. Mirror in `README.es.md`.

- [ ] **Step 2: Run the full verification suite**

```bash
cd /home/pxtron/Documents/cme-sentinel
source .venv/bin/activate
pytest                      # expect 185 passed, 27 skipped — unchanged
ruff check scripts/ tests/ && ruff format --check scripts/ tests/
mypy scripts/
cd apps/web && npx vitest run && npx tsc -b && npm run build && npm run check:entries
cd ../.. && npx --yes markdownlint-cli2@0.13.0 $(git ls-files '*.md')
```

- [ ] **Step 3: Run the four named QA steps (Review Focus #2–#5)**

`cd apps/web && npm run dev`, then check each one and record the result:

- **A. Reduced motion** — enable `prefers-reduced-motion` (DevTools → Rendering → Emulate CSS media feature) and scroll: the camera must **not** scrub, and each stop's copy stays readable.
- **B. Backend down** — with the API not running, reload the landing: it renders completely and DevTools → Network shows **zero** requests to `/api`.
- **C. Scene throws** — disable WebGL (DevTools → Rendering) so `new Viewer(...)` throws: the copy of all 7 stops must stay readable and the page must not crash.
- **D. Narrow viewport** — set the viewport to 390×844: every stop stays visible (nothing `display:none`), the copy is legible over the globe, and scrolling still drives the scene.

Then open `/index.html` and confirm the app is unchanged (globe, Time Machine, CME cone).

- [ ] **Step 4: Commit and open the PR**

```bash
git add README.md README.es.md docs/README.md
git commit -m "docs: document the landing page route and its canned scene"
git push https://github.com/pxtroniwnl/cme-sentinel.git HEAD:refs/heads/feat/landing
gh pr create --base main --head feat/landing --title "feat(web): landing page con scroll cinematográfico Cesium" --body-file <body>
```

- [ ] **Step 5: Merge when CI is green**

`gh pr checks <n> --watch`, then `gh pr merge <n> --squash --delete-branch`.
