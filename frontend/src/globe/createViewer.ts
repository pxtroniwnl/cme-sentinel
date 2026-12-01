import {
  Color,
  ImageryLayer,
  JulianDate,
  PerspectiveFrustum,
  SingleTileImageryProvider,
  Viewer,
} from "cesium";
import { attachQuality } from "./quality";

const HIGH_RES_TEXTURE = 8192;

const layer = (url: string, dayAlpha: number, nightAlpha: number) =>
  ImageryLayer.fromProviderAsync(SingleTileImageryProvider.fromUrl(url), {
    dayAlpha,
    nightAlpha,
  });

function maxTextureSize(): number {
  const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
  const size = gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 0;
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return size;
}

export function createViewer(container: HTMLElement): Viewer {
  const viewer = new Viewer(container, {
    baseLayer: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    timeline: false,
    animation: false,
    orderIndependentTranslucency: false,
    useBrowserRecommendedResolution: false,
    msaaSamples: 4,
  });
  const { scene, clock } = viewer;
  const suffix = maxTextureSize() >= HIGH_RES_TEXTURE ? "-8k" : "";
  viewer.imageryLayers.add(layer(`/textures/earth-day${suffix}.jpg`, 1, 0));
  viewer.imageryLayers.add(layer(`/textures/earth-night${suffix}.jpg`, 0, 1));
  scene.postProcessStages.fxaa.enabled = true;
  attachQuality(viewer);
  (viewer.bottomContainer as HTMLElement).style.display = "none";
  (viewer.camera.frustum as PerspectiveFrustum).far = 5e12;
  scene.globe.enableLighting = true;
  scene.globe.dynamicAtmosphereLighting = true;
  scene.skyAtmosphere!.show = true;
  scene.backgroundColor = Color.fromCssColorString("#05070d");
  clock.currentTime = JulianDate.now();
  clock.shouldAnimate = true;
  clock.multiplier = 1;
  return viewer;
}
