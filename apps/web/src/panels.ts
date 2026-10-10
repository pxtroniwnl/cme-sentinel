import type { CmeEvent, OmniPoint, RiskResponse, SatelliteRisk } from "./api";
import { renderDirectionRadar } from "./cmeRadar";
import { RISK_LABELS, RISK_EXPLANATIONS, describeDataQuality, riskClass } from "./risk";
import { formatUtc } from "./timeMachine";
import { cmeArrivalWindow, VISUAL_AU_M } from "./geometry";
import {
  CONSTELLATION_FILTERS,
  familyLabel,
  filterSatellites,
  riskSummary,
  speedSeverity,
  type ConstellationFilter,
} from "./satellites";

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Agrupa miles en es-ES (20.000) sin depender de ICU del runtime. */
function thousands(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** ADR-0005: la escala comprimida se declara siempre que hay conos. */
function scaleChip(): string {
  return `
    <div class="scale-chip chip">
      Escala de distancia comprimida: 1 AU ≈ ${thousands(Math.round(VISUAL_AU_M / 1000))} km
    </div>`;
}

function arrivalWindowHtml(event: CmeEvent): string {
  const speed = event.analysis?.speed_kms;
  if (!speed) return "";
  const w = cmeArrivalWindow(speed);
  if (!w) return "";
  const startMs = Date.parse(event.start_time);
  return `
    <div class="text-xs text-slate-300 mt-1">
      Llegada estimada: ${formatUtc(startMs + w.minS * 1000)} – ${formatUtc(startMs + w.maxS * 1000)}
    </div>`;
}

/** Badge de severidad de velocidad: clase del tramo, no pronostico. */
function speedBadge(event: CmeEvent): string {
  const speed = event.analysis?.speed_kms ?? null;
  const severity = speedSeverity(speed);
  if (!severity || speed === null) return "";
  const tone =
    severity === "rapida" ? "badge badge-high" : severity === "media" ? "badge badge-mid" : "badge";
  return `<span class="${tone}" title="Tramo de velocidad del frente, no pronostico">${severity}</span>`;
}

/** Badge de direccion a Tierra: derivado de la geometria del cono. */
function directionBadge(event: CmeEvent): string {
  return event.earth_directed
    ? '<span class="badge badge-high" title="El cono cubre la Tierra segun su geometria">a Tierra</span>'
    : '<span class="badge" title="El cono no cubre la Tierra">fuera</span>';
}

export function renderCmeList(events: CmeEvent[], selectedId: string | null): string {
  if (events.length === 0) {
    return '<p class="text-slate-400 text-sm">Sin CMEs en la ventana seleccionada.</p>';
  }
  const rows = events
    .map((event) => {
      const active = event.activity_id === selectedId;
      const analysis = event.analysis;
      const where = analysis?.latitude !== null && analysis?.longitude !== null
        ? `lat ${analysis?.latitude?.toFixed(0)} lon ${analysis?.longitude?.toFixed(0)}`
        : "sin geometria";
      const speed = analysis?.speed_kms ? `${Math.round(analysis.speed_kms)} km/s` : "sin velocidad";
      const arrival = active ? arrivalWindowHtml(event) : "";
      return `
        <button data-cme="${esc(event.activity_id)}"
          class="cme-row${active ? " is-active" : ""}"
          aria-pressed="${active}">
          ${renderDirectionRadar(analysis)}
          <div class="cme-row-body">
            <div class="cme-row-head">
              <span class="font-mono text-xs">${esc(event.start_time.slice(0, 16).replace("T", " "))}Z</span>
              <span class="badge-row">${directionBadge(event)}${speedBadge(event)}</span>
            </div>
            <div class="text-xs text-slate-400">${esc(where)} · ${esc(speed)}</div>
            ${arrival}
          </div>
        </button>`;
    })
    .join("");
  return `<div class="stack-2">${scaleChip()}<div class="stack-1">${rows}</div></div>`;
}

export function renderOmniSummary(points: OmniPoint[]): string {
  if (points.length === 0) return '<p class="text-slate-400 text-sm">Sin datos OMNI.</p>';
  const latest = points[points.length - 1];
  const minSymH = min(points.map((p) => p.sym_h));
  const maxAe = max(points.map((p) => p.ae_index_max));
  const minBz = min(points.map((p) => p.bz_gsm_min));
  const protonQuality = describeDataQuality(latest.proton_data_quality);

  const stormClass = latest.is_storm ? "text-red-400" : "text-slate-300";
  const protonClass = latest.proton_data_quality === "valid" ? "" : "data-quality-null";

  return `
    <dl class="text-sm space-y-1">
      <div class="flex justify-between">
        <dt class="text-slate-400">SYM_H min</dt>
        <dd class="${stormClass}">${fmt(minSymH, "nT")}</dd>
      </div>
      <div class="flex justify-between">
        <dt class="text-slate-400">AE max</dt>
        <dd class="${maxAe !== null && maxAe >= 1000 ? "text-red-400" : ""}">${fmt(maxAe, "nT")}</dd>
      </div>
      <div class="flex justify-between">
        <dt class="text-slate-400">BZ_GSM min</dt>
        <dd>${fmt(minBz, "nT")}</dd>
      </div>
      <div class="flex justify-between">
        <dt class="text-slate-400">Flujo solar</dt>
        <dd>${fmt(latest.flow_speed, "km/s")}</dd>
      </div>
      <div class="flex justify-between">
        <dt class="text-slate-400">Protones 10 MeV</dt>
        <dd class="${protonClass}">${fmt(latest.pr_flx_10_max, "pfu")} · ${esc(protonQuality)}</dd>
      </div>
    </dl>
    <p class="text-xs text-slate-400 mt-2">
      Umbral de tormenta: SYM-H &le; -50 nT o AE &ge; 1000 nT.
      OMNI no expone Dst ni Kp.
    </p>`;
}

export interface RiskPanelFilter {
  constellation: ConstellationFilter;
  query: string;
}

export const NO_RISK_FILTER: RiskPanelFilter = { constellation: "all", query: "" };

export function renderRiskPanel(
  risk: RiskResponse | null,
  loading: boolean,
  error: string | null,
  filter: RiskPanelFilter = NO_RISK_FILTER,
): string {
  if (loading) {
    return `
      <div class="stack-2" role="status" aria-label="Calculando riesgo">
        <div class="skeleton h-3 w-32 mb-3"></div>
        <div class="skeleton h-9 w-full"></div>
        <div class="skeleton h-9 w-full"></div>
        <div class="skeleton h-3 w-24 mt-3"></div>
      </div>`;
  }
  if (error) {
    return `<p class="text-red-400 text-sm flex items-center gap-1.5"><i class="ph ph-warning" aria-hidden="true"></i>${esc(error)}</p>`;
  }
  if (!risk) {
    return '<p class="text-slate-400 text-sm">Selecciona una CME para evaluar riesgo.</p>';
  }

  const arrivals = `
    <div class="text-xs text-slate-400 space-y-1">
      <div>Ventana de llegada estimada</div>
      <div class="font-mono text-slate-200">${esc(formatUtc(Date.parse(risk.arrival_window.min)))}</div>
      <div class="font-mono text-slate-200">${esc(formatUtc(Date.parse(risk.arrival_window.max)))}</div>
      <div class="text-slate-400">
        Velocidad ${fmt(risk.arrival_window.velocity_min_kms, "km/s")} a
        ${fmt(risk.arrival_window.velocity_max_kms, "km/s")}
      </div>
    </div>`;

  const context = `
    <div class="text-xs text-slate-400">
      <div>SYM_H min ${fmt(risk.geomagnetic_context.min_sym_h, "nT")} ·
           AE max ${fmt(risk.geomagnetic_context.max_ae_index, "nT")}</div>
      <div>Horas de tormenta en ventana: ${risk.geomagnetic_context.storm_hours} de
           ${risk.geomagnetic_context.sampled_hours} muestreadas</div>
    </div>`;

  if (risk.satellites.length === 0) {
    return `
      <div class="space-y-3">
        ${arrivals}
        ${context}
        <p class="text-slate-400 text-sm">
          Sin satelites para evaluar: el catalogo orbital historico no esta descargado.
        </p>
        <p class="text-xs text-slate-400">
          El riesgo por satelite necesita TLEs historicos (gp_history, clase 1/lifetime).
        </p>
        <p class="text-xs text-slate-400">${esc(risk.disclaimer)}</p>
      </div>`;
  }

  return `
    <div class="space-y-3">
      ${arrivals}
      ${context}
      ${renderSatelliteTable(risk.satellites, filter, risk.disclaimer, risk.sources)}
    </div>`;
}

/**
 * Cabecera numerica. Va aparte de la tabla para que el filtro pueda repintar
 * los numeros sin volver a montar los controles (y sin perder el foco del
 * input de busqueda).
 */
export function renderRiskCounts(sats: readonly SatelliteRisk[], filter: RiskPanelFilter): string {
  const summary = riskSummary(sats);
  const visible = filterSatellites(sats, filter.constellation, filter.query);
  return `
    <span class="risk-count"><b class="font-mono-num">${summary.total}</b> satelites</span>
    <span class="risk-tally">
      <span class="risk-high"><b class="font-mono-num">${summary.high}</b> alto</span>
      <span class="risk-medium"><b class="font-mono-num">${summary.medium}</b> medio</span>
      <span class="risk-low"><b class="font-mono-num">${summary.low}</b> bajo</span>
      <span class="risk-none"><b class="font-mono-num">${summary.none}</b> sin riesgo</span>
    </span>
    <span class="risk-footnote">
      Muestra <b class="font-mono-num">${visible.length}</b> de
      <b class="font-mono-num">${summary.total}</b>. Familia y regimen se infieren de
      NORAD y altitud: no hay catalogo de constelaciones en la respuesta.
    </span>`;
}

/** Filas ya filtradas (top 50). `main.ts` la usa para el repintado incremental. */
export function renderSatelliteRows(
  sats: readonly SatelliteRisk[],
  filter: RiskPanelFilter,
): string {
  return filterSatellites(sats, filter.constellation, filter.query)
    .slice(0, 50)
    .map((sat: SatelliteRisk) => {
      const trace = sat.tle_trace;
      const tle = trace
        ? `TLE ${trace.tle_epoch.slice(0, 10)} · ${trace.delta_days_to_tle.toFixed(1)} d de diferencia`
        : "sin TLE";
      const sep = sat.angular_separation_deg !== null
        ? `${sat.angular_separation_deg.toFixed(0)}° del eje`
        : "separacion desconocida";
      return `
        <tr class="risk-row">
          <td class="py-1 pr-2 font-mono-num">${sat.norad_id}</td>
          <td class="py-1 pr-2 text-xs text-slate-400">${esc(familyLabel(sat))}</td>
          <td class="py-1 pr-2 ${riskClass(sat.drag.level)}" title="${esc(RISK_EXPLANATIONS[sat.drag.level])}">
            ${esc(RISK_LABELS[sat.drag.level])}
          </td>
          <td class="py-1 pr-2 ${riskClass(sat.sep.level)}" title="${esc(RISK_EXPLANATIONS[sat.sep.level])}">
            ${esc(RISK_LABELS[sat.sep.level])}
          </td>
          <td class="py-1 text-xs text-slate-400">${esc(sep)}</td>
          <td class="py-1 text-xs text-slate-400">${esc(tle)}</td>
        </tr>`;
    })
    .join("");
}

/** Resumen numerico + filtros + tabla. Se separa para que el filtro cambie solo
 *  la parte de datos sin volver a pintar contexto ni disclaimer. */
function renderSatelliteTable(
  satellites: readonly SatelliteRisk[],
  filter: RiskPanelFilter,
  disclaimer: string,
  sources: string[],
): string {
  const chips = CONSTELLATION_FILTERS.map((option) => {
    const active = option.id === filter.constellation;
    return `<button type="button" class="chip${active ? " is-active" : ""}"
      data-constellation="${option.id}" aria-pressed="${active}"
      title="${esc(option.hint)}">${esc(option.label)}</button>`;
  }).join("");

  const head = `
    <div id="risk-counts" class="risk-head">${renderRiskCounts(satellites, filter)}</div>
    <div class="risk-controls">
      <div class="chip-row" role="group" aria-label="Filtrar por familia o regimen">${chips}</div>
      <label class="search">
        <i class="ph ph-magnifying-glass" aria-hidden="true"></i>
        <input id="sat-search" type="search" value="${esc(filter.query)}"
          placeholder="NORAD o familia" autocomplete="off" spellcheck="false"
          aria-label="Buscar satelite por NORAD o familia" />
      </label>
    </div>`;

  const visible = filterSatellites(satellites, filter.constellation, filter.query);

  if (visible.length === 0) {
    return `
      ${head}
      <p class="text-slate-400 text-sm">Ningun satelite coincide con el filtro.</p>
      <p class="text-xs text-slate-400">${esc(disclaimer)}</p>
      <p class="text-xs text-slate-400">Fuentes: ${esc(sources.join(", "))}</p>`;
  }

  return `
    ${head}
    <table class="w-full text-sm">
      <thead>
        <tr class="text-xs text-slate-400 text-left">
          <th class="py-1 pr-2">NORAD</th>
          <th class="py-1 pr-2">Familia</th>
          <th class="py-1 pr-2">Drag</th>
          <th class="py-1 pr-2">SEP</th>
          <th class="py-1 pr-2">Cono</th>
          <th class="py-1">Trazabilidad</th>
        </tr>
      </thead>
      <tbody id="risk-rows">${renderSatelliteRows(satellites, filter)}</tbody>
    </table>
    <p class="text-xs text-slate-400">
      ${esc(disclaimer)}
    </p>
    <p class="text-xs text-slate-400">Fuentes: ${esc(sources.join(", "))}</p>`;
}

function fmt(value: number | null, unit: string): string {
  if (value === null || Number.isNaN(value)) return '<span class="data-quality-null">sin dato</span>';
  return `${value.toFixed(1)} ${unit}`;
}

function min(values: (number | null)[]): number | null {
  const clean = values.filter((v): v is number => v !== null);
  return clean.length === 0 ? null : Math.min(...clean);
}

function max(values: (number | null)[]): number | null {
  const clean = values.filter((v): v is number => v !== null);
  return clean.length === 0 ? null : Math.max(...clean);
}