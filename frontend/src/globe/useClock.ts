import { useEffect, useState } from "react";
import { JulianDate, type Viewer } from "cesium";

export type ClockState = { t: number; rate: number; playing: boolean };

const read = (v: Viewer): ClockState => ({
  t: JulianDate.toDate(v.clock.currentTime).getTime(),
  rate: v.clock.multiplier,
  playing: v.clock.shouldAnimate,
});

export function useClock(viewer: Viewer, everyMs: number): ClockState {
  const [s, set] = useState(() => read(viewer));
  useEffect(() => {
    let last = 0;
    let raf = 0;
    const off = viewer.clock.onTick.addEventListener(() => {
      if (raf || performance.now() - last < everyMs) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        last = performance.now();
        set(read(viewer));
      });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [viewer, everyMs]);
  return s;
}

export function setClock(viewer: Viewer, patch: { t?: number; rate?: number; playing?: boolean }): void {
  const c = viewer.clock;
  if (patch.t !== undefined) c.currentTime = JulianDate.fromDate(new Date(patch.t));
  if (patch.rate !== undefined) c.multiplier = patch.rate;
  if (patch.playing !== undefined) c.shouldAnimate = patch.playing;
}
