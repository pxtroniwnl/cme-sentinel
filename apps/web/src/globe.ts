import {
  Cartesian2,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantPositionProperty,
  DistanceDisplayCondition,
  Entity,
  UrlTemplateImageryProvider,
  Viewer,
} from "cesium";

import type { CmeEvent, RiskLevel, SatellitePosition } from "./api";
import { coneFrontDistanceAu, coneRing, isEarthDirected, uncertaintyOpacityRamp } from "./geometry";
import type { PositionEntry, TleItem } from "./orbit/propagator";
import { RISK_COLORS } from "./risk";

const RING_COUNT = 5;
const SATELLITE_ALTITUDE_M = 550_000;
const LABEL_DISTANCE_M = 5_000_000;

export class Globe {
  private readonly viewer: Viewer;
  private coneEntities: Entity[] = [];
  private satelliteEntities: Entity[] = [];
  private satelliteByNorad = new Map<number, Entity>();
  private riskByNorad = new Map<number, RiskLevel>();

  constructor(container: HTMLElement) {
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
    this.viewer.scene.globe.baseColor = Color.fromCssColorString("#0b1220");
  }

  setRiskLevels(levels: Map<number, RiskLevel>): void {
    this.riskByNorad = levels;
    for (const entity of this.satelliteEntities) {
      const norad = Number(entity.id?.replace("sat-", ""));
      this._recolor(entity, levels.get(norad));
    }
  }

  renderCmes(events: CmeEvent[], nowMs: number): void {
    this.clearCones();
    for (const event of events) {
      const analysis = event.analysis;
      if (!analysis?.speed_kms || analysis.latitude === null || analysis.longitude === null) continue;

      const elapsedSeconds = (nowMs - Date.parse(event.start_time)) / 1000;
      if (elapsedSeconds <= 0) continue;

      const distanceAu = coneFrontDistanceAu(analysis.speed_kms, elapsedSeconds);
      const color = isEarthDirected(analysis) ? "#f97316" : "#64748b";
      const opacities = uncertaintyOpacityRamp(RING_COUNT);

      for (let i = 0; i < RING_COUNT; i += 1) {
        const shrink = 1 - (i / RING_COUNT) * 0.35;
        const ring = coneRing(analysis, distanceAu * shrink);
        if (ring.length < 2) continue;
        this.coneEntities.push(
          this.viewer.entities.add({
            id: `cone-${event.activity_id}-${i}`,
            polyline: {
              positions: ring.map((p) => Cartesian3.fromDegrees(p.lon, p.lat)),
              width: i === 0 ? 3 : 1.5,
              material: Color.fromCssColorString(color).withAlpha(opacities[i]),
            },
          }),
        );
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
        point: {
          pixelSize: 7,
          color: Color.fromCssColorString(RISK_COLORS[level]),
          outlineColor: Color.WHITE,
          outlineWidth: 1,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: `NORAD ${position.norad_id}`,
          font: "11px sans-serif",
          fillColor: Color.WHITE,
          showBackground: true,
          backgroundColor: Color.fromCssColorString("#0b1020").withAlpha(0.7),
          pixelOffset: new Cartesian2(8, 0),
          scale: 0.8,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, LABEL_DISTANCE_M),
        },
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
        point: {
          pixelSize: 7,
          color: Color.fromCssColorString(RISK_COLORS[level]),
          outlineColor: Color.WHITE,
          outlineWidth: 1,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: `NORAD ${item.norad}`,
          font: "11px sans-serif",
          fillColor: Color.WHITE,
          showBackground: true,
          backgroundColor: Color.fromCssColorString("#0b1020").withAlpha(0.7),
          pixelOffset: new Cartesian2(8, 0),
          scale: 0.8,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, LABEL_DISTANCE_M),
        },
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
    entity.point.color = new ColorMaterialProperty(Color.fromCssColorString(RISK_COLORS[level ?? 0]));
  }

  private clearCones(): void {
    for (const entity of this.coneEntities) this.viewer.entities.remove(entity);
    this.coneEntities = [];
  }

  private clearSatellites(): void {
    for (const entity of this.satelliteEntities) this.viewer.entities.remove(entity);
    this.satelliteEntities = [];
    this.satelliteByNorad.clear();
  }
}