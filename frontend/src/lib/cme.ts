import type { CmeEvent } from "../data/types";
import { parseUtc } from "./freshness";

export function headingToEarth(cmes: CmeEvent[], now: Date): CmeEvent[] {
  return cmes
    .filter((c) => c.earth_directed && c.earth_arrival && parseUtc(c.earth_arrival).getTime() > now.getTime())
    .sort((a, b) => parseUtc(a.earth_arrival!).getTime() - parseUtc(b.earth_arrival!).getTime());
}
