import { useEffect, useState } from "react";
import { Cartographic, type Cartesian3 } from "cesium";
import type { CatalogObject } from "../data/types";
import { REGIME_COLORS } from "../globe/satelliteLayer";

const T = {
  close: "Cerrar ficha",
  norad: "NORAD",
  cospar: "COSPAR",
  type: "Tipo",
  owner: "Dueño",
  regime: "Régimen",
  perigee: "Perigeo",
  apogee: "Apogeo",
  altitude: "Altitud actual",
  epoch: "Época del TLE",
  noData: "sin datos",
  types: { PAY: "Carga útil", "R/B": "Cohete", DEB: "Escombro", UNK: "Desconocido" } as Record<string, string>,
  age: (ms: number) => {
    const h = ms / 3.6e6;
    return h < 48 ? `hace ${Math.max(0, Math.round(h))} h` : `hace ${(h / 24).toFixed(1)} d`;
  },
};

const km = (v: number) => `${v.toLocaleString("es", { maximumFractionDigits: 1 })} km`;
const epochMs = (s: string) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z");
const epochIso = (s: string) => new Date(epochMs(s)).toISOString().replace(/\.\d+Z$/, "Z");

type Props = { obj: CatalogObject; positionOf: () => Cartesian3 | null; onClose: () => void };

export default function SatelliteCard({ obj, positionOf, onClose }: Props) {
  const [alt, setAlt] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      const p = positionOf();
      setAlt(p ? Cartographic.fromCartesian(p).height / 1000 : null);
    };
    read();
    const id = setInterval(read, 1000);
    return () => clearInterval(id);
  }, [obj, positionOf]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows: [string, string][] = [
    [T.norad, String(obj.id)],
    [T.cospar, obj.cospar],
    [T.type, T.types[obj.type] ?? obj.type],
    [T.owner, obj.owner],
    [T.perigee, km(obj.perigee_km)],
    [T.apogee, km(obj.apogee_km)],
    [T.altitude, alt === null ? T.noData : km(alt)],
    [T.epoch, `${epochIso(obj.omm.EPOCH)} (${T.age(Date.now() - epochMs(obj.omm.EPOCH))})`],
  ];

  return (
    <aside className="panel card" aria-label={obj.name}>
      <header>
        <div>
          <h2>{obj.name}</h2>
          <span className="regime" style={{ color: REGIME_COLORS[obj.regime] }}>
            {T.regime} {obj.regime}
          </span>
        </div>
        <button type="button" className="close" aria-label={T.close} onClick={onClose}>
          ×
        </button>
      </header>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
