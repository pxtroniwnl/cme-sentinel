import { useEffect, useState } from "react";
import type { CatalogObject } from "../data/types";

export function useFleetExposure(objs: CatalogObject[] | null, enabled: boolean): Float32Array | null {
  const [profiles, setProfiles] = useState<Float32Array | null>(null);
  const start = enabled && objs !== null && profiles === null;

  useEffect(() => {
    if (!start || !objs) return;
    const w = new Worker(new URL("../orbits/exposure.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Float32Array>) => {
      setProfiles(e.data);
      w.terminate();
    };
    w.postMessage({ omms: objs.map((o) => o.omm), t: Date.now() });
    return () => w.terminate();
  }, [start, objs]);

  return profiles;
}
