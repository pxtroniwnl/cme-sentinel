/**
 * CesiumJS necesita una variable global `CESIUM_BASE_URL` antes de que se
 * cargue el bundle: de ahi baja los workers, shaders y texturas del globo.
 * En dev se sirve desde node_modules; en build, desde `public/cesium`.
 */
function cesiumBaseUrl(): string {
  const configured = import.meta.env.VITE_CESIUM_BASE_URL;
  if (configured) return configured;
  if (import.meta.env.DEV) {
    return "/node_modules/cesium/Build/Cesium";
  }
  return "/cesium";
}

if (typeof window !== "undefined") {
  (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = cesiumBaseUrl();
}

export {};