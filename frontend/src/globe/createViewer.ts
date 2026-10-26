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

export function localizeClock(viewer: Viewer, lang: string): void {
  const opts = { timeZone: "UTC" } as const;
  const date = new Intl.DateTimeFormat(lang, { ...opts, day: "numeric", month: "short", year: "numeric" });
  const time = new Intl.DateTimeFormat(lang, { ...opts, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const label = new Intl.DateTimeFormat(lang, { ...opts, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const vm = viewer.animation.viewModel;
  vm.dateFormatter = (d) => date.format(JulianDate.toDate(d));
  vm.timeFormatter = (d) => `${time.format(JulianDate.toDate(d))} UTC`;
  const tl = viewer.timeline as Viewer["timeline"] & { makeLabel: (d: JulianDate) => string };
  tl.makeLabel = (d) => `${label.format(JulianDate.toDate(d))} UTC`;
  tl.zoomTo(viewer.clock.startTime, viewer.clock.stopTime);
}
