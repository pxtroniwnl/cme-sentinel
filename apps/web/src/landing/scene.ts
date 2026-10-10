import {
  CallbackProperty,
  CallbackPositionProperty,
  Cartesian2,
  Cartesian3,
  Color,
  JulianDate,
  Matrix3,
  Matrix4,
  NearFarScalar,
  PolylineGlowMaterialProperty,
  Transforms,
  UrlTemplateImageryProvider,
  Viewer,
} from "cesium";

import type { CmeAnalysis } from "../api";
import {
  cmeAxisVector,
  cmeConeRings,
  cmeFrontPosition,
  cmeImpactRing,
  cmeMagnetopauseArc,
  cmeRingColorRamp,
  cmeSpeedBand,
  coneFrontDistanceAu,
  EARTH_RADIUS_KM,
  isCmeImpacted,
  magnetopauseNoseRE,
  uncertaintyOpacityRamp,
  type Vec3,
} from "../geometry";
import { eciPositionAt, LANDING_ORBITS } from "./orbitMath";
import type { CameraSample } from "./scrollCamera";

const RING_COUNT = 5;
const IMPACT_RADIUS_M = EARTH_RADIUS_KM * 1000 * 1.25;
const CONE_COLOR = "#f97316";
const SATELLITE_COLOR = "#67e8f9";

/** Espacio profundo: mismo negro que la app, para que las dos vistas empaten. */
const DEEP_SPACE_COLOR = "#02040a";

/** Tono propio de la Tierra: legible contra el vacio, nunca igual a el. */
const GLOBE_SURFACE_COLOR = "#070b14";

/** Halo claro y fino: separa el punto del limbo sin tapar el nucleo. */
const SATELLITE_OUTLINE_COLOR = "#e6eaf2";

/** Arco de compresion magnetosferica: cian, para no confundirse con el frente. */
const MAGNETOPAUSE_COLOR = "#67e8f9";

/** Epoch de referencia para rotar ECI -> tierra-fija (rotacion por GMST). */
const REFERENCE_UNIX_MS = Date.UTC(2022, 1, 7, 0, 0, 0);

const DEG = Math.PI / 180;

/**
 * CME ficticia con geometria real: 12 grados de separacion del eje Tierra-Sol
 * dentro de un semiverdadero de 42 grados, asi que `isEarthDirected` la
 * acepta por la misma regla que usa la app.
 */
export const CANNED_CME: CmeAnalysis = {
  latitude: 12,
  longitude: 0,
  half_angle: 42,
  speed_kms: 1400,
  type: "HALO",
  feature_code: "C",
  measurement_technique: null,
  note: null,
  link: null,
};

export interface LandingScene {
  applyCamera(sample: CameraSample): void;
  setNarrativeTime(narrativeMs: number): void;
  destroy(): void;
}

interface Toggleable {
  show: boolean;
}

interface ConeState {
  axis: Vec3 | null;
  ringPositions: Vec3[][];
  bandPositions: [Vec3[], Vec3[]];
  ringEntities: Toggleable[];
  bandEntities: Toggleable[];
  impactEntity: Toggleable | null;
  magnetopauseEntity: Toggleable | null;
}

export interface LandingSceneOptions {
  /** Anillo de impacto pulsante. `false` bajo prefers-reduced-motion. */
  pulse?: boolean;
}

export function createLandingScene(
  container: HTMLElement,
  options: LandingSceneOptions = {},
): LandingScene {
  const pulse = options.pulse !== false;

  const viewer = new Viewer(container, {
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
  viewer.imageryLayers.addImageryProvider(
    new UrlTemplateImageryProvider({
      url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
      maximumLevel: 8,
      credit: "NASA EOSDIS GIBS",
    }),
  );
  // Espacio profundo para el fondo, pero la Tierra necesita un tono propio:
  // con `enableLighting` el lado nocturno se apaga y, si `baseColor` igualara
  // al fondo, el limbo del planeta se fundiria con el vacio. `--cme-surface`.
  viewer.scene.backgroundColor = Color.fromCssColorString(DEEP_SPACE_COLOR);
  viewer.scene.globe.baseColor = Color.fromCssColorString(GLOBE_SURFACE_COLOR);
  // dispersion Rayleigh en el limbo y terminador dia/noche del angulo solar.
  // `skyAtmosphere` es opcional en los tipos: Cesium lo crea bajo demanda.
  if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = true;
  viewer.scene.globe.showGroundAtmosphere = true;
  viewer.scene.globe.enableLighting = true;

  const speedKms = CANNED_CME.speed_kms ?? 1400;

  // --- satelites sinteticos -------------------------------------------------
  let narrativeSeconds = 0;
  const scratch = new Cartesian3();
  const icrfToFixed3 = new Matrix3();
  const icrfToFixed4 = new Matrix4();
  const referenceDate = JulianDate.fromDate(new Date(REFERENCE_UNIX_MS));
  const satPositions = LANDING_ORBITS.map(() => new Cartesian3());

  LANDING_ORBITS.forEach((orbit, index) => {
    viewer.entities.add({
      id: `landing-sat-${index}`,
      position: new CallbackPositionProperty(() => {
        const eci = eciPositionAt(orbit, narrativeSeconds);
        scratch.x = eci.x;
        scratch.y = eci.y;
        scratch.z = eci.z;
        Transforms.computeIcrfToFixedMatrix(referenceDate, icrfToFixed3);
        Matrix4.fromRotationTranslation(icrfToFixed3, Cartesian3.ZERO, icrfToFixed4);
        return Matrix4.multiplyByPoint(icrfToFixed4, scratch, satPositions[index]);
      }, false),
      point: {
        pixelSize: 6,
        color: Color.fromCssColorString(SATELLITE_COLOR),
        outlineColor: Color.fromCssColorString(SATELLITE_OUTLINE_COLOR).withAlpha(0.65),
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  });

  // --- cono de CME ----------------------------------------------------------
  const cone: ConeState = {
    axis: cmeAxisVector(CANNED_CME),
    ringPositions: Array.from({ length: RING_COUNT }, () => [] as Vec3[]),
    bandPositions: [[], []],
    ringEntities: [],
    bandEntities: [],
    impactEntity: null,
    magnetopauseEntity: null,
  };

  const opacityRamp = uncertaintyOpacityRamp(RING_COUNT);
  // Nucleo blanco-caido -> borde en el color de la eyeccion: el frente se lee
  // como un cuerpo iluminado, no como cinco circulos superpuestos.
  const ringColors = cmeRingColorRamp(CONE_COLOR, RING_COUNT);

  // El Sol: en t=0 el frente esta ahi (`-VISUAL_AU_M * eje`). El primer tramo
  // se titula "El Sol no esta en calma", asi que hace falta verlo.
  if (cone.axis) {
    const sunPos = cmeFrontPosition(cone.axis, 0, speedKms);
    viewer.entities.add({
      id: "landing-sun",
      position: new Cartesian3(sunPos.x, sunPos.y, sunPos.z),
      point: {
        pixelSize: 11,
        color: Color.fromCssColorString("#fbbf24"),
        outlineColor: Color.fromCssColorString("#f97316"),
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: "Sol",
        font: "12px Geist Mono Variable, monospace",
        fillColor: Color.fromCssColorString("#fcd34d"),
        showBackground: true,
        backgroundColor: Color.fromCssColorString(DEEP_SPACE_COLOR).withAlpha(0.8),
        pixelOffset: new Cartesian2(14, -10),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new NearFarScalar(1.0e5, 1.0, 8.0e7, 0.4),
      },
    });
  }

  for (let i = 0; i < RING_COUNT; i += 1) {
    const index = i;
    const entity = viewer.entities.add({
      id: `landing-cone-ring-${i}`,
      show: false,
      polyline: {
        positions: new CallbackProperty(() => cone.ringPositions[index] ?? [], false),
        width: i === 0 ? 3 : Math.max(1, 2.4 - i * 0.35),
        material: new PolylineGlowMaterialProperty({
          color: Color.fromCssColorString(ringColors[index]).withAlpha(opacityRamp[i] * 0.75),
          glowPower: 0.32 - i * 0.05,
        }),
      },
    });
    cone.ringEntities.push(entity);
  }

  const bandColor = Color.fromCssColorString(ringColors[1] ?? CONE_COLOR);
  for (let i = 0; i < 2; i += 1) {
    const index = i;
    const entity = viewer.entities.add({
      id: `landing-cone-band-${i}`,
      show: false,
      polyline: {
        positions: new CallbackProperty(() => cone.bandPositions[index] ?? [], false),
        width: 1.5,
        material: new PolylineGlowMaterialProperty({
          color: bandColor.withAlpha(0.16),
          glowPower: 0.05,
        }),
      },
    });
    cone.bandEntities.push(entity);
  }

  cone.impactEntity = viewer.entities.add({
    id: "landing-cone-impact",
    show: false,
    polyline: {
      positions: new CallbackProperty(() => {
        const scale = pulse ? 1 + 0.08 * Math.sin(performance.now() / 500) : 1;
        return cone.axis ? cmeImpactRing(cone.axis, IMPACT_RADIUS_M * scale, 48) : [];
      }, false),
      width: 3,
      material: new PolylineGlowMaterialProperty({
        color: Color.fromCssColorString(ringColors[0] ?? CONE_COLOR).withAlpha(0.85),
        glowPower: 0.3,
      }),
    },
  });

  // Compresion magnetosferica: arco diurno con la nariz del lado del Sol
  // (ADR-0005 pone el Sol en -VISUAL_AU_M * eje) que se abre hacia la cola.
  // El nariz se achica con la velocidad del frente: 1400 km/s aprieta mas que
  // una eyeccion lenta.
  const noseRE = magnetopauseNoseRE(speedKms);
  cone.magnetopauseEntity = viewer.entities.add({
    id: "landing-cone-magnetopause",
    show: false,
    polyline: {
      positions: new CallbackProperty(() => {
        const squash = pulse ? 1 + 0.03 * Math.sin(performance.now() / 700) : 1;
        return cone.axis ? cmeMagnetopauseArc(cone.axis, noseRE * squash, 64) : [];
      }, false),
      width: 2,
      material: new PolylineGlowMaterialProperty({
        color: Color.fromCssColorString(MAGNETOPAUSE_COLOR).withAlpha(0.42),
        glowPower: 0.2,
      }),
    },
  });

  const band = cmeSpeedBand(speedKms);

  function setNarrativeTime(narrativeMs: number): void {
    narrativeSeconds = Math.max(0, narrativeMs / 1000);

    const frontAu = coneFrontDistanceAu(speedKms, narrativeSeconds);
    const rings = cmeConeRings(CANNED_CME, frontAu, RING_COUNT, 64);
    const visible = rings.rings.length > 0;
    for (let i = 0; i < RING_COUNT; i += 1) {
      cone.ringPositions[i] = rings.rings[i] ?? [];
      cone.ringEntities[i].show = visible;
    }

    if (band) {
      const speeds = [band.minKms, band.maxKms];
      for (let i = 0; i < 2; i += 1) {
        const au = coneFrontDistanceAu(speeds[i], narrativeSeconds);
        cone.bandPositions[i] = cmeConeRings(CANNED_CME, au, 1, 64).rings[0] ?? [];
        // La banda solo tiene sentido mientras el frente esta en camino.
        cone.bandEntities[i].show = au > 0 && au < 1;
      }
    }

    if (cone.impactEntity) {
      cone.impactEntity.show = isCmeImpacted(CANNED_CME, narrativeMs) && cone.axis !== null;
    }
    // El arco acompana al anillo de impacto: antes del choque no hay campo que
    // comprimir y un arco suelto al lado del cono seria ruido visual.
    if (cone.magnetopauseEntity) {
      cone.magnetopauseEntity.show = cone.impactEntity?.show === true;
    }
  }

  // --- camara ---------------------------------------------------------------
  const cameraDestination = new Cartesian3();

  function applyCamera(sample: CameraSample): void {
    Cartesian3.fromDegrees(
      sample.longitudeDeg,
      sample.latitudeDeg,
      sample.heightM,
      viewer.ellipsoid,
      cameraDestination,
    );
    viewer.camera.setView({
      destination: cameraDestination,
      orientation: {
        heading: sample.headingDeg * DEG,
        pitch: sample.pitchDeg * DEG,
        roll: 0,
      },
    });
  }

  setNarrativeTime(0);

  return {
    applyCamera,
    setNarrativeTime,
    destroy: () => viewer.destroy(),
  };
}