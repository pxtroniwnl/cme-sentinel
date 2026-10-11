import type { CmeEvent, OmniPoint, RiskResponse, SatelliteRisk } from "./api";
import { RISK_LABELS, RISK_EXPLANATIONS, describeDataQuality, riskClass } from "./risk";
import { formatUtc } from "./timeMachine";
import { cmeArrivalWindow, VISUAL_AU_M } from "./geometry";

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
    <div class="scale-chip text-[10px] text-slate-400 border border-slate-700 rounded px-2 py-1 inline-block leading-tight">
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
      const flag = event.earth_directed
        ? '<span class="text-orange-400">Earth-directed</span>'
        : '<span class="text-slate-400">no dirigido</span>';
      const arrival = active ? arrivalWindowHtml(event) : "";
      return `
        <button data-cme="${esc(event.activity_id)}"
          class="w-full text-left px-3 py-2 rounded hover:bg-slate-800/60 ${active ? "bg-slate-800" : ""}">
          <div class="flex justify-between items-baseline">
            <span class="text-sm font-mono">${esc(event.start_time.slice(0, 16).replace("T", " "))}Z</span>
            ${flag}
          </div>
          <div class="text-xs text-slate-400">${esc(where)} · ${esc(speed)}</div>
          ${arrival}
        </button>`;
    })
    .join("");
  return `<div class="space-y-2">${scaleChip()}<div class="space-y-1">${rows}</div></div>`;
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

export function renderRiskPanel(
  risk: RiskResponse | null,
  loading: boolean,
  error: string | null,
): string {
  if (loading) {
    return `
      <div class="space-y-2" role="status" aria-label="Calculando riesgo">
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
    return '<p class="text-slate-400 text-sm">Selecciona un CME para evaluar riesgo.</p>';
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

  const rows = risk.satellites
    .slice(0, 50)
    .map((sat: SatelliteRisk) => {
      const trace = sat.tle_trace;
      const tle = trace
        ? `TLE ${trace.tle_epoch.slice(0, 10)} · ${trace.delta_days_to_tle.toFixed(1)} d de diferencia`
        : "sin TLE";
      const sep = sat.angular_separation_deg !== null ? `${sat.angular_separation_deg.toFixed(0)}° del eje` : "separacion desconocida";
      return `
        <tr class="border-t border-slate-800">
          <td class="py-1 pr-2 font-mono">${sat.norad_id}</td>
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

  return `
    <div class="space-y-3">
      ${arrivals}
      ${context}
      <table class="w-full text-sm">
        <thead>
          <tr class="text-xs text-slate-400 text-left">
            <th class="py-1 pr-2">NORAD</th>
            <th class="py-1 pr-2">Drag</th>
            <th class="py-1 pr-2">SEP</th>
            <th class="py-1 pr-2">Cono</th>
            <th class="py-1">Trazabilidad</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="text-xs text-slate-400">
        ${esc(risk.disclaimer)}
      </p>
      <p class="text-xs text-slate-400">Fuentes: ${esc(risk.sources.join(", "))}</p>
    </div>`;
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