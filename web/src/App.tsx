import { useEffect, useRef, useState } from "react";
import { JulianDate } from "cesium";
import { createViewer } from "./globe/createViewer";
import { SatelliteLayer } from "./globe/satelliteLayer";
import { loadCatalog } from "./data/load";

export default function App() {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const viewer = createViewer(ref.current!);
    let worker: Worker | null = null;
    let layer: SatelliteLayer | null = null;
    let off: (() => void) | null = null;
    let dead = false;

    loadCatalog()
      .then((cat) => {
        if (dead) return;
        const w = new Worker(new URL("./orbits/propagator.worker.ts", import.meta.url), {
          type: "module",
        });
        worker = w;
        const l = new SatelliteLayer(viewer, cat.objects);
        layer = l;
        let busy = false;
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === "ready") {
            off = viewer.clock.onTick.addEventListener((clock) => {
              if (busy) return;
              busy = true;
              w.postMessage({ type: "tick", t: JulianDate.toDate(clock.currentTime).getTime() });
            });
          } else if (m.type === "positions") {
            l.setPositions(m.buf);
            w.postMessage({ type: "recycle", buf: m.buf }, [m.buf.buffer]);
            busy = false;
          }
        };
        w.postMessage({ type: "init", omms: cat.objects.map((o) => o.omm) });
      })
      .catch((err) => {
        console.error(err);
        if (!dead) setFailed(true);
      });

    return () => {
      dead = true;
      off?.();
      worker?.terminate();
      layer?.destroy();
      viewer.destroy();
    };
  }, []);

  return (
    <>
      <div id="globe" ref={ref} />
      {failed && <div id="catalog-error" />}
    </>
  );
}
