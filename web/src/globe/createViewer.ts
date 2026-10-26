import {
  Color,
  ImageryLayer,
  JulianDate,
  SingleTileImageryProvider,
  Viewer,
} from "cesium";

const layer = (url: string, dayAlpha: number, nightAlpha: number) =>
  ImageryLayer.fromProviderAsync(SingleTileImageryProvider.fromUrl(url), {
    dayAlpha,
    nightAlpha,
  });

export function createViewer(container: HTMLElement): Viewer {
  const viewer = new Viewer(container, {
    baseLayer: layer("/textures/earth-day.jpg", 1, 0),
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    timeline: true,
    animation: true,
  });
  viewer.imageryLayers.add(layer("/textures/earth-night.jpg", 0, 1));
  const { scene, clock } = viewer;
  scene.globe.enableLighting = true;
  scene.globe.dynamicAtmosphereLighting = true;
  scene.skyAtmosphere!.show = true;
  scene.backgroundColor = Color.fromCssColorString("#05070d");
  clock.currentTime = JulianDate.now();
  clock.shouldAnimate = true;
  clock.multiplier = 1;
  return viewer;
}
