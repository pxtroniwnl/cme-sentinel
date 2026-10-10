import {
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantPositionProperty,
  DistanceDisplayCondition,
  Entity,
  LabelGraphics,
  PointGraphics,
  PolylineGlowMaterialProperty,
  UrlTemplateImageryProvider,
  Viewer,
} from "cesium";

import type { CmeAnalysis, CmeEvent, RiskLevel, SatellitePosition } from "./api";
import {
  cmeArrivalWindow,
  cmeAxisVector,
  cmeConeRings,
  cmeImpactRing,
  cmeMagnetopauseArc,
  cmeRingColorRamp,
  cmeSpeedBand,
  coneFrontDistanceAu,
  EARTH_RADIUS_KM,
  isEarthDirected,
  magnetopauseNoseRE,
  uncertaintyOpacityRamp,
  type Vec3,
} from "./geometry";
import type { PositionEntry, TleItem } from "./orbit/propagator";
import { formatUtc } from "./timeMachine";

const RING_COUNT = 5;
const SATELLITE_ALTITUDE_M = 550_000;
const LABEL_DISTANCE_M = 5_000_000;
const IMPACT_RADIUS_M = EARTH_RADIUS_KM * 1000 * 1.25;

/** Espacio profundo: el negro real, sin niebla ni estrellas falsas. */
const DEEP_SPACE_COLOR = "#02040a";

/**
 * Tono de la Tierra cuando no hay imagen o cuando `enableLighting` apaga la
 * cara nocturna. Tiene que quedar por encima del fondo: si igualara a
 * `DEEP_SPACE_COLOR`, el limbo del planeta se fundiria con el vacio.
 */
const GLOBE_SURFACE_COLOR = "#070b14";

/**
 * `RISK_COLORS` esta calibrado para TEXTO sobre superficie. Como punto de 8 px
 * sobre `#02040a` el gris del nivel 0 se pierde, asi que el punto usa una
 * paleta propia, un escalon mas clara en cada nivel. Mismo orden, mismos
 * tonos, mas contraste contra el fondo.
 */
const POINT_RISK_COLORS: Record<RiskLevel, string> = {
  0: "#94a3b8",
  1: "#60a5fa",
  2: "#fbbf24",
  3: "#f87171",
};

/** Halo del punto: claro y finito, para separarlo del limbo terrestre. */
const POINT_OUTLINE_COLOR = "#e6eaf2";

export interface GlobeOptions {
  /**
   * Pulsos continuos de `performance.now()` (anillo de impacto, arco de
   * magnetosfera). `false` bajo `prefers-reduced-motion`. Por defecto se lee
   * la preferencia del sistema.
   */
  pulse?: boolean;
}

interface CmeRenderState {
  analysis: CmeAnalysis;
  speedKms: number;
  axis: Vec3;
  startMs: number;
  selected: boolean;
  ringPositions: Vec3[][];
  bandPositions: [Vec3[], Vec3[]];
  impactVisible: boolean;
  ringEntities: Entity[];
  bandEntities: Entity[];
  impactEntity: Entity | null;
  magnetopauseEntity: Entity | null;
  labelEntity: Entity | null;
}

export class Globe {
  private readonly viewer: Viewer;
  private readonly pulse: boolean;
  private cmeStates: CmeRenderState[] = [];
  private cmeKey = "";
  private satelliteEntities: Entity[] = [];
  private satelliteByNorad = new Map<number, Entity>();
  private riskByNorad = new Map<number, RiskLevel>();

  constructor(container: HTMLElement, options: GlobeOptions = {}) {
    this.pulse =
      options.pulse ??
      !(typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    this.viewer = new Viewer(container, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      selectionIndicator: false,
      infoBox: false,
      baseLayer: false,
    });
    // NASA GIBS: imagery publica, sin token y sin dependencia de Cesium ion.
    // El TileMatrixSet es Level8 (no Level9): con Level9 GIBS devuelve 400.
    this.viewer.imageryLayers.addImageryProvider(
      new UrlTemplateImageryProvider({
        url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
        maximumLevel: 8,
        credit: "NASA EOSDIS GIBS",
      }),
    );

    const scene = this.viewer.scene;
    // Atmosfera con fisica real: dispersion de Rayleigh en el limbo y
    // terminador dia/noche que sale del angulo solar, no de una textura.
    // `skyAtmosphere` es opcional en los tipos: Cesium lo crea bajo demanda.
    if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
    scene.globe.showGroundAtmosphere = true;
    scene.globe.enableLighting = true;
    scene.globe.baseColor = Color.fromCssColorString(GLOBE_SURFACE_COLOR);
    scene.backgroundColor = Color.fromCssColorString(DEEP_SPACE_COLOR);
  }

  setRiskLevels(levels: Map<number, RiskLevel>): void {
    this.riskByNorad = levels;
    for (const entity of this.satelliteEntities) {
      const norad = Number(entity.id?.replace("sat-", ""));
      this._recolor(entity, levels.get(norad));
    }
  }

  /**
   * Crea una vez las entidades del cono viajero por CME (5 anillos + banda
   * min/max + anillo de impacto + etiqueta de la seleccionada). No recrea
   * nada si recibe el mismo conjunto y seleccion.
   */
  setCmes(events: CmeEvent[], selectedId: string | null): void {
    const key = `${events.map((e) => e.activity_id).join(",")}|${selectedId ?? ""}`;
    if (key === this.cmeKey) return;
    this.cmeKey = key;

    for (const state of this.cmeStates) {
      for (const entity of [...state.ringEntities, ...state.bandEntities]) {
        this.viewer.entities.remove(entity);
      }
      if (state.impactEntity) this.viewer.entities.remove(state.impactEntity);
      if (state.magnetopauseEntity) this.viewer.entities.remove(state.magnetopauseEntity);
      if (state.labelEntity) this.viewer.entities.remove(state.labelEntity);
    }
    this.cmeStates = [];

    const ramp = uncertaintyOpacityRamp(RING_COUNT);
    for (const event of events) {
      const analysis = event.analysis;
      const axis = cmeAxisVector(analysis);
      const speedKms = analysis?.speed_kms;
      if (!analysis || !axis || !speedKms) continue;

      const color = isEarthDirected(analysis) ? "#f97316" : "#64748b";
      const colors = cmeRingColorRamp(color, RING_COUNT);
      const selected = event.activity_id === selectedId;
      const alpha = selected ? 0.95 : 0.6;
      const base = `cme-${event.activity_id}`;

      const state: CmeRenderState = {
        analysis,
        speedKms,
        axis,
        startMs: Date.parse(event.start_time),
        selected,
        ringPositions: ramp.map(() => [] as Vec3[]),
        bandPositions: [[], []],
        impactVisible: false,
        ringEntities: [],
        bandEntities: [],
        impactEntity: null,
        magnetopauseEntity: null,
        labelEntity: null,
      };

      // El frente se dibuja con glow: el nucleo blanco-caido marca la parte
      // densa y el ultimo anillo se pierde en el borde, con la misma caida de
      // opacidad (mismo exponente) para que color y luz bajen juntos.
      const ringEntities: Entity[] = [];
      for (let i = 0; i < RING_COUNT; i += 1) {
        const index = i;
        ringEntities.push(
          this.viewer.entities.add({
            id: `${base}-ring-${i}`,
            show: false,
            polyline: {
              positions: new CallbackProperty(() => state.ringPositions[index] ?? [], false),
              width: i === 0 ? (selected ? 4 : 3) : Math.max(1, 2.4 - i * 0.35),
              material: new PolylineGlowMaterialProperty({
                color: Color.fromCssColorString(colors[index]).withAlpha(ramp[i] * alpha),
                // Nucleo mas cerrado que el borde: el halo se abre hacia afuera.
                glowPower: 0.32 - i * 0.05,
              }),
            },
          }),
        );
      }
      state.ringEntities = ringEntities;

      // Bandas de velocidad: misma materia, casi sin luz. Marcan el
      // incertidumbre del tiempo de llegada, no el frente.
      const bandColor = Color.fromCssColorString(colors[1] ?? color);
      const bandEntities: Entity[] = [];
      for (let i = 0; i < 2; i += 1) {
        const index = i;
        bandEntities.push(
          this.viewer.entities.add({
            id: `${base}-band-${i}`,
            show: false,
            polyline: {
              positions: new CallbackProperty(() => state.bandPositions[index] ?? [], false),
              width: 1.5,
              material: new PolylineGlowMaterialProperty({
                color: bandColor.withAlpha(0.16),
                glowPower: 0.05,
              }),
            },
          }),
        );
      }
      state.bandEntities = bandEntities;

      const impactColor = Color.fromCssColorString(colors[0] ?? color);
      state.impactEntity = this.viewer.entities.add({
        id: `${base}-impact`,
        show: false,
        polyline: {
          positions: new CallbackProperty(() => {
            const pulse = this.pulse ? 1 + 0.1 * Math.sin(performance.now() / 500) : 1;
            return cmeImpactRing(state.axis, IMPACT_RADIUS_M * pulse, 48);
          }, false),
          width: 3,
          material: new PolylineGlowMaterialProperty({
            color: impactColor.withAlpha(0.85),
            glowPower: 0.3,
          }),
        },
      });

      // Compresion magnetosferica: arco diurno que nace en la nariz subsolar
      // del lado del Sol y se abre hacia la cola. El lado de llegada es -eje
      // (el Sol esta en -VISUAL_AU_M * eje, ADR-0005).
      const noseRE = magnetopauseNoseRE(speedKms);
      state.magnetopauseEntity = this.viewer.entities.add({
        id: `${base}-magnetopause`,
        show: false,
        polyline: {
          positions: new CallbackProperty(() => {
            const squash = this.pulse ? 1 + 0.03 * Math.sin(performance.now() / 700) : 1;
            return cmeMagnetopauseArc(state.axis, noseRE * squash, 64);
          }, false),
          width: 2,
          material: new PolylineGlowMaterialProperty({
            color: Color.fromCssColorString("#67e8f9").withAlpha(selected ? 0.5 : 0.28),
            glowPower: 0.2,
          }),
        },
      });

      if (selected) {
        const window = cmeArrivalWindow(speedKms);
        const text = window
          ? `Llegada: ${formatUtc(state.startMs + window.minS * 1000)} – ${formatUtc(state.startMs + window.maxS * 1000)}`
          : "Llegada: desconocida";
        state.labelEntity = this.viewer.entities.add({
          id: `${base}-label`,
          position: Cartesian3.fromDegrees(0, 0, EARTH_RADIUS_KM * 1000 + 400_000),
          label: {
            text,
            font: "12px sans-serif",
            fillColor: Color.WHITE,
            showBackground: true,
            backgroundColor: Color.fromCssColorString(DEEP_SPACE_COLOR).withAlpha(0.8),
            pixelOffset: new Cartesian2(12, -12),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        });
      }

      this.cmeStates.push(state);
    }
  }

  /**
   * Por frame: asigna posiciones de polilinea y `show` de los conos sin
   * recrear entidades (el coste de render no depende del numero de frames).
   */
  updateCmes(nowMs: number): void {
    for (const state of this.cmeStates) {
      const elapsedSeconds = (nowMs - state.startMs) / 1000;
      const show = elapsedSeconds > 0;
      state.impactVisible = false;

      if (show) {
        const distanceAu = coneFrontDistanceAu(state.speedKms, elapsedSeconds);
        const { rings } = cmeConeRings(state.analysis, distanceAu, RING_COUNT, 40);
        state.ringPositions = rings;

        const band = cmeSpeedBand(state.speedKms);
        if (band) {
          const fastAu = coneFrontDistanceAu(band.maxKms, elapsedSeconds);
          const slowAu = coneFrontDistanceAu(band.minKms, elapsedSeconds);
          state.bandPositions = [
            cmeConeRings(state.analysis, fastAu, 1, 40).rings[0] ?? [],
            cmeConeRings(state.analysis, slowAu, 1, 40).rings[0] ?? [],
          ];
        }
        state.impactVisible = distanceAu >= 1;
      }

      for (const entity of state.ringEntities) entity.show = show;
      for (const entity of state.bandEntities) entity.show = show;
      if (state.impactEntity) state.impactEntity.show = show && state.impactVisible;
      // El arco de magnetosfera aparece con el impacto: antes no hay nada que
      // comprimir, y un arco flotando al lado del cono seria ruido.
      if (state.magnetopauseEntity) {
        state.magnetopauseEntity.show = show && state.impactVisible;
      }
    }
  }

  renderSatellites(positions: SatellitePosition[]): void {
    this.clearSatellites();
    for (const position of positions) {
      const { latitude_deg: lat, longitude_deg: lon } = position;
      if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        continue;
      }
      const level = this.riskByNorad.get(position.norad_id) ?? 0;
      const entity = this.viewer.entities.add({
        id: `sat-${position.norad_id}`,
        position: Cartesian3.fromDegrees(
          lon,
          lat,
          (position.altitude_km ?? SATELLITE_ALTITUDE_M / 1000) * 1000,
        ),
        point: this._pointGraphics(level),
        label: this._labelGraphics(position.norad_id),
      });
      this.satelliteEntities.push(entity);
      this.satelliteByNorad.set(position.norad_id, entity);
    }
  }

  /**
   * Crea solo las entidades faltantes y borra las que salieron del set:
   * el estado local de propagacion no puede depender de recrear 2000
   * entidades Cesium (coste de render y perdida de estado).
   */
  syncSatellites(items: TleItem[]): void {
    const desired = new Set(items.map((item) => item.norad));
    for (const entity of [...this.satelliteEntities]) {
      const norad = Number(entity.id?.replace("sat-", ""));
      if (desired.has(norad)) continue;
      this.viewer.entities.remove(entity);
      this.satelliteByNorad.delete(norad);
      this.satelliteEntities = this.satelliteEntities.filter((e) => e !== entity);
    }
    for (const item of items) {
      if (this.satelliteByNorad.has(item.norad)) continue;
      const level = this.riskByNorad.get(item.norad) ?? 0;
      const entity = this.viewer.entities.add({
        id: `sat-${item.norad}`,
        point: this._pointGraphics(level),
        label: this._labelGraphics(item.norad),
      });
      this.satelliteEntities.push(entity);
      this.satelliteByNorad.set(item.norad, entity);
    }
  }

  updateSatellitePositions(entries: PositionEntry[]): void {
    for (const entry of entries) {
      const entity = this.satelliteByNorad.get(entry.norad);
      if (!entity) continue;
      const cartesian = Cartesian3.fromDegrees(entry.lon, entry.lat, entry.altKm * 1000);
      const property = entity.position;
      if (property instanceof ConstantPositionProperty) {
        property.setValue(cartesian);
      } else {
        entity.position = new ConstantPositionProperty(cartesian);
      }
    }
  }

  flyTo(latitude: number, longitude: number): void {
    this.viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(longitude, latitude, 24_000_000),
      duration: 1.5,
    });
  }

  zoomToSatellites(): void {
    if (this.satelliteEntities.length === 0) return;
    this.viewer.flyTo(this.satelliteEntities, { duration: 1.5 });
  }

  resetView(): void {
    this.viewer.camera.flyHome(1.5);
  }

  destroy(): void {
    if (!this.viewer.isDestroyed()) this.viewer.destroy();
  }

  private _recolor(entity: Entity, level: RiskLevel | undefined): void {
    if (!entity.point) return;
    entity.point.color = new ColorMaterialProperty(
      Color.fromCssColorString(POINT_RISK_COLORS[level ?? 0]),
    );
  }

  /**
   * Punto del satelite. Nucleo de 8 px con la paleta calibrada contra el fondo
   * `#02040a` y un halo claro de 1 px: sin halo el punto se pegaria al limbo
   * iluminado, con halo de 2 px pasaria a ser un disco blanco.
   */
  private _pointGraphics(level: RiskLevel): PointGraphics {
    return new PointGraphics({
      pixelSize: 8,
      color: Color.fromCssColorString(POINT_RISK_COLORS[level]),
      outlineColor: Color.fromCssColorString(POINT_OUTLINE_COLOR).withAlpha(0.65),
      outlineWidth: 1,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
  }

  private _labelGraphics(norad: number): LabelGraphics {
    return new LabelGraphics({
      text: `NORAD ${norad}`,
      font: "11px sans-serif",
      fillColor: Color.WHITE,
      showBackground: true,
      backgroundColor: Color.fromCssColorString(DEEP_SPACE_COLOR).withAlpha(0.7),
      pixelOffset: new Cartesian2(8, 0),
      scale: 0.8,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: new DistanceDisplayCondition(0, LABEL_DISTANCE_M),
    });
  }

  private clearSatellites(): void {
    for (const entity of this.satelliteEntities) this.viewer.entities.remove(entity);
    this.satelliteEntities = [];
    this.satelliteByNorad.clear();
  }
}