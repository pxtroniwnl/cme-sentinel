import type { Viewer } from "cesium";

export const MAX_DPR = 2;
export const STEP = 0.15;
export const LOW_FPS = 40;
export const HIGH_FPS = 55;
const WINDOW_MS = 2000;
const RAISE_AFTER = 2;

export function scaleBounds(dpr: number): { min: number; max: number } {
  const d = dpr > 0 ? dpr : 1;
  return { min: Math.min(1, 1 / d), max: Math.min(d, MAX_DPR) / d };
}

export function nextScale(fps: number, scale: number, min: number, max: number, highStreak: number): number {
  if (fps < LOW_FPS) return Math.max(min, Math.round((scale - STEP) * 1000) / 1000);
  if (fps > HIGH_FPS && highStreak >= RAISE_AFTER) return Math.min(max, Math.round((scale + STEP) * 1000) / 1000);
  return scale;
}

export function attachQuality(viewer: Viewer, dpr = window.devicePixelRatio): () => void {
  const { min, max } = scaleBounds(dpr);
  viewer.resolutionScale = max;
  let frames = 0;
  let since = performance.now();
  let highStreak = 0;
  return viewer.scene.postRender.addEventListener(() => {
    frames++;
    const now = performance.now();
    if (now - since < WINDOW_MS) return;
    if (document.hidden) {
      frames = 0;
      since = now;
      return;
    }
    const fps = (frames * 1000) / (now - since);
    highStreak = fps > HIGH_FPS ? highStreak + 1 : 0;
    const next = nextScale(fps, viewer.resolutionScale, min, max, highStreak);
    if (next !== viewer.resolutionScale) {
      viewer.resolutionScale = next;
      highStreak = 0;
    }
    frames = 0;
    since = now;
  });
}
