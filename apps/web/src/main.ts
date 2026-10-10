import "cesium/Build/Cesium/Widgets/widgets.css";
import "@phosphor-icons/web/regular";
import "./styles.css";

import "./cesiumWindow";
import { api, ApiError, type CmeEvent, type Mode, type OmniPoint, type RiskLevel, type RiskResponse } from "./api";
import { Globe } from "./globe";
import {
  ClientPropagator,
  buildTleItems,
  shouldRefetchSnapshot,
  type PositionEntry,
} from "./orbit/propagator";
import { renderCmeList, renderOmniSummary, renderRiskCounts, renderRiskPanel, renderSatelliteRows } from "./panels";
import { createRefreshQueue } from "./refreshQueue";
import { CONSTELLATION_FILTERS, type ConstellationFilter } from "./satellites";
import { renderStormSparkline, stormSparklineCaption } from "./stormSparkline";
import { SPEEDS, SPEED_LABELS, formatUtc, fromIsoInput, progressFraction, toIsoInput } from "./timeMachine";

const app = document.getElementById("app")!;

app.innerHTML = `
  <div class="h-full flex flex-col">
    <div id="globe" class="absolute inset-0"></div>

    <header class="hud-capsule z-30 mt-3 shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <span class="brand-mark" aria-hidden="true"><i class="ph ph-sun"></i></span>
        <div class="min-w-0">
          <h1 class="text-sm font-semibold tracking-wide text-slate-100 truncate">CME Sentinel</h1>
          <p class="hud-hint truncate" id="status">Time Machine de clima espacial</p>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <a href="/" class="btn btn-secondary text-xs" title="Volver a la narrativa">
          <i class="ph ph-compass" aria-hidden="true"></i><span>Narrativa</span>
        </a>
        <button id="immersive-toggle" class="btn btn-secondary" aria-pressed="false"
          title="Modo inmersivo (atajo: i)">
          <i class="ph ph-corners-in" aria-hidden="true"></i><span>Inmersivo</span>
        </button>
        <button id="panels-toggle" class="btn btn-secondary" aria-expanded="false">
          <i class="ph ph-sliders-horizontal" aria-hidden="true"></i><span>Paneles</span>
        </button>
        <label class="switch-label">
          <span class="switch">
            <input type="checkbox" id="research-mode" />
            <span class="track"></span>
          </span>
          <span>Investigacion</span>
        </label>
      </div>
    </header>

    <aside class="side-panel absolute top-20 left-3 z-20 w-80 max-h-[62vh] overflow-y-auto glass-panel p-3 stack-2">
      <section>
        <h2 class="panel-title">Ventana temporal (UTC)</h2>
        <div class="flex gap-2 text-xs">
          <label class="flex-1 min-w-0">Desde<input id="start" type="datetime-local" class="ctl w-full mt-1" /></label>
          <label class="flex-1 min-w-0">Hasta<input id="end" type="datetime-local" class="ctl w-full mt-1" /></label>
        </div>
        <button id="reload" class="btn btn-secondary mt-2 w-full">
          <i class="ph ph-arrows-clockwise" aria-hidden="true"></i> Recargar datos
        </button>
      </section>

      <section>
        <h2 class="panel-title">CMEs (DONKI)</h2>
        <div id="cme-list" class="max-h-56 overflow-y-auto"></div>
      </section>

      <section>
        <h2 class="panel-title">Condiciones (OMNI)</h2>
        <div id="omni"></div>
      </section>
    </aside>

    <aside class="side-panel side-panel-right absolute top-20 right-3 z-20 w-96 max-h-[65vh] overflow-y-auto glass-panel p-3">
      <h2 class="panel-title">Riesgo por satelite</h2>
      <div id="risk"></div>
    </aside>

    <footer class="hud-capsule mt-auto mb-3 shrink-0">
      <button id="play" class="btn btn-primary shrink-0" aria-pressed="false"
        title="Reproducir o pausar (atajo: espacio)">
        <i class="ph ph-play" aria-hidden="true"></i><span>Reproducir</span>
      </button>
      <div class="scrub-wrap">
        <div id="storm-spark" class="scrub-spark" aria-hidden="true"></div>
        <input id="scrub" type="range" class="scrub" min="0" max="1000" value="0"
          aria-label="Instante de la ventana temporal" />
      </div>
      <span id="clock" class="clock font-mono-num"></span>
      <select id="speed" class="ctl" aria-label="Velocidad de reproduccion">
        ${SPEEDS.map((s) => `<option value="${s}">${SPEED_LABELS[s]}</option>`).join("")}
      </select>
    </footer>

    <p class="hud-hint z-30 shrink-0 text-center px-3 pb-2">
      Riesgo probabilistico, no es un pronostico ·
      Reconstruccion historica, sin datos en tiempo real ·
      <span>© Gunter Dirk Krebs 1996–2026, Gunter's Space Page</span> ·
      Datos: NOAA SWPC DONKI · OMNI (NASA GSFC) · Space-Track
    </p>
  </div>
`;

const globe = new Globe(document.getElementById("globe")!);

const state = {
  mode: "divulgativo" as Mode,
  window: {
    start: Date.parse("2022-02-09T00:00:00Z"),
    end: Date.parse("2022-02-12T00:00:00Z"),
  },
  now: Date.parse("2022-02-10T12:00:00Z"),
  playing: false,
  speed: 600,
  cmes: [] as CmeEvent[],
  omni: [] as OmniPoint[],
  selectedCme: null as string | null,
  risk: null as RiskResponse | null,
  riskError: null as string | null,
  riskLoading: false,
  immersive: false,
  riskFilter: { constellation: "all" as ConstellationFilter, query: "" },
};

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const startInput = el<HTMLInputElement>("start");
const endInput = el<HTMLInputElement>("end");
const scrub = el<HTMLInputElement>("scrub");
const clock = el<HTMLSpanElement>("clock");
const status = el<HTMLSpanElement>("status");
const cmeList = el<HTMLDivElement>("cme-list");
const omniBox = el<HTMLDivElement>("omni");
const riskBox = el<HTMLDivElement>("risk");
const sparkBox = el<HTMLDivElement>("storm-spark");
const playButton = el<HTMLButtonElement>("play");
const speedSelect = el<HTMLSelectElement>("speed");
const immersiveToggle = el<HTMLButtonElement>("immersive-toggle");

startInput.value = toIsoInput(state.window.start);
endInput.value = toIsoInput(state.window.end);

function setStatus(text: string): void {
  status.textContent = text;
}

function renderClock(): void {
  clock.textContent = formatUtc(state.now);
  const rounded = Math.round(progressFraction(state.now, state.window) * 1000);
  scrub.value = String(rounded);
  scrub.style.setProperty("--fill", `${(rounded / 10).toFixed(1)}%`);
}

const ICON_PLAY = '<i class="ph ph-play" aria-hidden="true"></i>';
const ICON_PAUSE = '<i class="ph ph-pause" aria-hidden="true"></i>';

function setPlayLabel(playing: boolean): void {
  playButton.innerHTML = `${playing ? ICON_PAUSE : ICON_PLAY}<span>${playing ? "Pausa" : "Reproducir"}</span>`;
  playButton.setAttribute("aria-pressed", String(playing));
}

/**
 * Pinta el mapa de tormentas sobre la pista del scrubber. Comparte el eje X
 * con el range porque usa la misma ventana: columna i y posicion i/1000 del
 * pulgar son el mismo instante. Se repinta solo al cambiar los datos, no por
 * frame: el pulgar de la barra ya marca el instante actual.
 */
function renderSparkline(): void {
  sparkBox.innerHTML = renderStormSparkline(state.omni, {
    start: state.window.start,
    end: state.window.end,
  });
  const caption = stormSparklineCaption(state.omni);
  sparkBox.setAttribute("aria-label", caption);
  scrub.setAttribute("aria-description", caption);
}

function renderAll(): void {
  cmeList.innerHTML = renderCmeList(state.cmes, state.selectedCme);
  omniBox.innerHTML = renderOmniSummary(state.omni);
  renderSparkline();
  renderClock();
  globe.setCmes(state.cmes, state.selectedCme);
  globe.updateCmes(state.now);
}

const SATELLITE_REFRESH_MS = 1500;
const SATELLITE_DEBOUNCE_MS = 300;

const propagator = new ClientPropagator({
  onPositions: (entries: PositionEntry[]) => globe.updateSatellitePositions(entries),
});

let satelliteSource: "local" | "server" = "local";
let snapshotAtMs = Number.NaN;

const satelliteQueue = createRefreshQueue({
  load: () => loadSatellites(),
  minIntervalMs: SATELLITE_REFRESH_MS,
  debounceMs: SATELLITE_DEBOUNCE_MS,
});

async function loadData(): Promise<void> {
  setStatus("Cargando...");
  const start = fromIsoInput(startInput.value);
  const end = fromIsoInput(endInput.value);
  state.window = { start, end };
  state.now = Math.min(Math.max(state.now, start), end);

  try {
    const [cmes, omni] = await Promise.all([
      api.cmes(new Date(start).toISOString(), new Date(end).toISOString(), false, state.mode),
      api.omniRange(new Date(start).toISOString(), new Date(end).toISOString(), 3, state.mode),
    ]);
    state.cmes = cmes.items;
    state.omni = omni.items;
    if (state.omni.length > 0) {
      state.now = Date.parse(state.omni[0].time);
    }
    setStatus(`${cmes.count} CMEs · ${omni.count} puntos OMNI`);
    renderAll();
    satelliteQueue.requestIfDue();
  } catch (error) {
    setStatus(describeError(error));
  }
}

async function loadSatellites(): Promise<void> {
  const atMs = state.now;
  const atIso = new Date(atMs).toISOString();
  try {
    const snapshot = await api.tleSnapshot(atIso, state.mode);
    const items = buildTleItems(snapshot);
    snapshotAtMs = atMs;
    satelliteSource = "local";
    propagator.setTles(items);
    globe.syncSatellites(items);
    propagator.tick(state.now);
  } catch (error) {
    console.error("Snapshot TLE no disponible; se usan posiciones del servidor:", error);
    satelliteSource = "server";
    try {
      const response = await api.positions(atIso, null, state.mode);
      globe.renderSatellites(response.items);
    } catch (positionsError) {
      console.error("No se pudieron cargar los satelites:", positionsError);
    }
  }
}

async function selectCme(activityId: string): Promise<void> {
  state.selectedCme = activityId;
  state.riskLoading = true;
  state.riskError = null;
  riskBox.innerHTML = renderRiskPanel(null, true, null);
  cmeList.innerHTML = renderCmeList(state.cmes, state.selectedCme);
  globe.setCmes(state.cmes, state.selectedCme);
  globe.updateCmes(state.now);

  try {
    const risk = await api.risk(activityId, state.mode);
    state.risk = risk;
    const levels = new Map<number, RiskLevel>();
    for (const sat of risk.satellites) levels.set(sat.norad_id, sat.level);
    globe.setRiskLevels(levels);
    riskBox.innerHTML = renderRiskPanel(risk, false, null, state.riskFilter);
  } catch (error) {
    state.riskError = describeError(error);
    state.risk = null;
    riskBox.innerHTML = renderRiskPanel(null, false, state.riskError);
  } finally {
    state.riskLoading = false;
  }
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return `API ${error.status}: ${error.message.slice(0, 120)}`;
  if (error instanceof Error) return error.message;
  return "Error desconocido";
}

cmeList.addEventListener("click", (event) => {
  const target = (event.target as HTMLElement).closest("[data-cme]");
  const id = target?.getAttribute("data-cme");
  if (id) void selectCme(id);
});

riskBox.addEventListener("click", (event) => {
  const target = (event.target as HTMLElement).closest("[data-constellation]");
  const id = target?.getAttribute("data-constellation") as ConstellationFilter | null;
  if (!id || !CONSTELLATION_FILTERS.some((o) => o.id === id)) return;
  state.riskFilter.constellation = id;
  for (const chip of riskBox.querySelectorAll("[data-constellation]")) {
    const active = chip.getAttribute("data-constellation") === id;
    chip.classList.toggle("is-active", active);
    chip.setAttribute("aria-pressed", String(active));
  }
  paintRiskFilter();
});

riskBox.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (input.id !== "sat-search") return;
  state.riskFilter.query = input.value;
  paintRiskFilter();
});

el<HTMLButtonElement>("reload").addEventListener("click", () => void loadData());

el<HTMLInputElement>("research-mode").addEventListener("change", (event) => {
  state.mode = (event.target as HTMLInputElement).checked ? "investigacion" : "divulgativo";
  setStatus("Modo: " + state.mode);
});

const panelsToggle = el<HTMLButtonElement>("panels-toggle");
panelsToggle.addEventListener("click", () => {
  const open = document.body.classList.toggle("panels-open");
  panelsToggle.setAttribute("aria-expanded", String(open));
});

scrub.addEventListener("input", () => {
  state.playing = false;
  setPlayLabel(false);
  const fraction = Number(scrub.value) / 1000;
  state.now = state.window.start + fraction * (state.window.end - state.window.start);
  renderClock();
  globe.updateCmes(state.now);
  if (satelliteSource === "local") propagator.tick(state.now);
  satelliteQueue.request();
});

speedSelect.value = String(state.speed);
speedSelect.addEventListener("change", () => {
  state.speed = Number(speedSelect.value);
});

let lastTick = performance.now();
function loop(): void {
  const now = performance.now();
  const deltaSeconds = (now - lastTick) / 1000;
  lastTick = now;

  if (state.playing) {
    state.now += state.speed * deltaSeconds * 1000;
    if (state.now >= state.window.end) {
      state.now = state.window.end;
      state.playing = false;
      setPlayLabel(false);
      satelliteQueue.request();
    }
    renderClock();
    globe.updateCmes(state.now);
    if (satelliteSource === "local") {
      propagator.tick(state.now);
      if (shouldRefetchSnapshot({ nowMs: state.now, snapshotAtMs, playing: true })) {
        satelliteQueue.requestIfDue();
      }
    } else {
      satelliteQueue.requestIfDue();
    }
  }
  requestAnimationFrame(loop);
}

playButton.addEventListener("click", () => {
  state.playing = !state.playing;
  setPlayLabel(state.playing);
  if (!state.playing) {
    if (satelliteSource === "local") propagator.tick(state.now);
    satelliteQueue.request();
  }
});

/* --- Modo inmersivo ------------------------------------------------------- */

function setImmersive(on: boolean): void {
  state.immersive = on;
  document.body.classList.toggle("immersive", on);
  immersiveToggle.setAttribute("aria-pressed", String(on));
  immersiveToggle.querySelector("span")!.textContent = on ? "Salir" : "Inmersivo";
}

immersiveToggle.addEventListener("click", () => setImmersive(!state.immersive));

/* --- Filtros del panel de riesgo ------------------------------------------ */

/**
 * Repinta solo filas y contadores. NO se vuelve a montar el panel entero:
 * eso recrearia el input de busqueda y perderia el foco en cada tecla.
 * Los ids (`#risk-counts`, `#risk-rows`) los emite `panels.ts`.
 */
function paintRiskFilter(): void {
  const risk = state.risk;
  if (!risk || risk.satellites.length === 0) return;
  const counts = riskBox.querySelector("#risk-counts");
  if (counts) counts.innerHTML = renderRiskCounts(risk.satellites, state.riskFilter);
  const rows = riskBox.querySelector("#risk-rows");
  if (rows) rows.innerHTML = renderSatelliteRows(risk.satellites, state.riskFilter);
}

window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    playButton.click();
    return;
  }

  const target = event.target as HTMLElement | null;
  const typing =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target?.isContentEditable === true;

  if (event.key === "i" && !typing) {
    setImmersive(!state.immersive);
    return;
  }
  // Tab tambien alterna, pero no mientras se escribe: secuestrarlo rompe la
  // navegacion por teclado de los propios paneles.
  if (event.code === "Tab" && !typing) {
    event.preventDefault();
    setImmersive(!state.immersive);
  }
});

renderAll();
void loadData();
requestAnimationFrame(loop);

if (import.meta.env.DEV) {
  Object.assign(window, { __cme: { globe, state, satelliteQueue, propagator } });
}