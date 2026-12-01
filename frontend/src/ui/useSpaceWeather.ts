import { useEffect, useState } from "react";
import { loadSpaceWeather } from "../data/load";
import type { SpaceWeatherPayload } from "../data/types";

const REFRESH_MS = 5 * 60 * 1000;

export function useSpaceWeather(): { sw: SpaceWeatherPayload | null; now: Date } {
  const [sw, setSw] = useState<SpaceWeatherPayload | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let dead = false;
    const run = () =>
      loadSpaceWeather()
        .then((p) => !dead && setSw(p))
        .catch(() => !dead && setSw(null))
        .finally(() => !dead && setNow(new Date()));
    run();
    const i = setInterval(run, REFRESH_MS);
    return () => {
      dead = true;
      clearInterval(i);
    };
  }, []);

  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(i);
  }, []);

  return { sw, now };
}
