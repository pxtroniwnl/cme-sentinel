import "cesium/Build/Cesium/Widgets/widgets.css";
import "@phosphor-icons/web/regular";
import "./styles.css";

import "./cesiumWindow";
import { api, ApiError, type CmeEvent, type Mode, type OmniPoint, type RiskLevel } from "./api";
import { Globe } from "./globe";
import {
  ClientPropagator,
  buildTleItems,
  shouldRefetchSnapshot,
  type PositionEntry,
} from "./orbit/propagator";
import { renderCmeList, renderOmniSummary, renderRiskPanel } from "./panels";
import { createRefreshQueue } from "./refreshQueue";
import { SPEEDS, SPEED_LABELS, formatUtc, fromIsoInput, progressFraction, toIsoInput } from "./timeMachine";

const app = document.getElementById("app")!;

app.innerHTML = `
  <div class="h-full flex flex-col">
    <div id="globe" class="absolute inset-0"></div>

    <header class="z-30 flex items-center justify-between gap-3 px-4 py-2 cme-panel m-3">
      <div class="flex items-center gap-3 min-w-0">
        <span class="brand-mark" aria-hidden="true"><i class="ph ph-sun"></i></span>
        <div class="min-w-0">
          <h1 class="text-sm font-semibold tracking-wide text-slate-100">CME Sentinel</h1>
          <p class="text-xs text-slate-400 truncate">Time Machine de clima espacial · reconstruccion historica</p>
        </div>
      </div>
      <div class="flex items-center gap-3 text-xs shrink-0">
        <span id="status" class="text-slate-400"></span>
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

    <aside class="side-panel absolute top-20 left-3 z-20 w-80 max-h-[62vh] overflow-y-auto cme-panel p-3 space-y-4">
      <section>
        <h2 class="panel-title">Ventana temporal (UTC)</h2>
        <div class="flex gap-2 text-xs">
          <label class="flex-1">Desde<input id="start" type="datetime-local" class="ctl w-full mt-1" /></label>
          <label class="flex-1">Hasta<input id="end" type="datetime-local" class="ctl w-full mt-1" /></label>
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

    <aside class="side-panel absolute top-20 right-3 z-20 w-96 max-h-[65vh] overflow-y-auto cme-panel p-3">
      <h2 class="panel-title">Riesgo por satelite</h2>
      <div id="risk"></div>
    </aside>

    <footer class="z-30 mt-auto cme-panel m-3 p-3 space-y-2">
      <div class="flex items-center gap-3 text-xs">
        <button id="play" class="btn btn-primary shrink-0"><i class="ph ph-play" aria-hidden="true"></i><span>Reproducir</span></button>
        <input id="scrub" type="range" class="scrub flex-1" min="0" max="1000" value="0" />
        <span id="clock" class="clock font-mono-num"></span>
        <select id="speed" class="ctl">
          ${SPEEDS.map((s) => `<option value="${s}">${SPEED_LABELS[s]}</option>`).join("")}
        </select>
      </div>
      <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <span>© Gunter Dirk Krebs 1996–2026, Gunter's Space Page</span>
        <span>Datos: NOAA SWPC DONKI · OMNI (NASA GSFC) · Space-Track</span>
        <span class="text-slate-400">Riesgo probabilistico, no es un pronostico</span>
      </div>
    </footer>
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
  riskError: null as string | null,
  riskLoading: false,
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
const playButton = el<HTMLButtonElement>("play");
const speedSelect = el<HTMLSelectElement>("speed");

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

function renderAll(): void {
  cmeList.innerHTML = renderCmeList(state.cmes, state.selectedCme);
  omniBox.innerHTML = renderOmniSummary(state.omni);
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
    const levels = new Map<number, RiskLevel>();
    for (const sat of risk.satellites) levels.set(sat.norad_id, sat.level);
    globe.setRiskLevels(levels);
    riskBox.innerHTML = renderRiskPanel(risk, false, null);
  } catch (error) {
    state.riskError = describeError(error);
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

window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    playButton.click();
  }
});

renderAll();
void loadData();
requestAnimationFrame(loop);

if (import.meta.env.DEV) {
  Object.assign(window, { __cme: { globe, state, satelliteQueue, propagator } });
}