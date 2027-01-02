import "cesium/Build/Cesium/Widgets/widgets.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { JulianDate, ScreenSpaceEventHandler, ScreenSpaceEventType, type Viewer } from "cesium";
import { createViewer } from "./globe/createViewer";
import { SatelliteLayer } from "./globe/satelliteLayer";
import { CmeLayer } from "./globe/cmeLayer";
import { AuroraLayer } from "./globe/aurora";
import { Inspector } from "./globe/inspector";
import { OrbitTrail } from "./globe/orbitTrail";
import { modelFor } from "./globe/models";
import { parseSat } from "./lib/route";
import CmeView from "./ui/CmeView";
import { loadCatalog } from "./data/load";
import type { Catalog } from "./data/types";
import { applyFilters, constellationGroups, type Filters } from "./lib/filters";
import { useT } from "./i18n";
import FilterPanel from "./ui/FilterPanel";
import SearchBox from "./ui/SearchBox";
import type { Highlight } from "./lib/fleetRisk";
import type { Level } from "./lib/status";
import FleetRisk from "./ui/FleetRisk";
import { useFleetExposure } from "./ui/useFleetExposure";
import SatelliteCard from "./ui/SatelliteCard";
import TopBar from "./ui/TopBar";
import DesktopNote from "./ui/DesktopNote";
import Help from "./ui/Help";
import NowCard from "./ui/NowCard";
import { nowStatus } from "./lib/status";
import type { CmeEvent } from "./data/types";
import { useSpaceWeather } from "./ui/useSpaceWeather";

const noFilters = (): Filters => ({
  regimes: new Set(),
  types: new Set(),
  owners: new Set(),
  groups: new Set(),
  query: "",
});

const top = (m: Map<string, number>, n: number) =>
  [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

export default function App() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const layerRef = useRef<SatelliteLayer | null>(null);
  const inspectorRef = useRef<Inspector | null>(null);
  const objsRef = useRef<Catalog["objects"]>([]);
  const [cme, setCme] = useState<{ viewer: Viewer; layer: CmeLayer } | null>(null);
  const cmeRef = useRef<CmeLayer | null>(null);
  const auroraRef = useRef<AuroraLayer | null>(null);
  const trailRef = useRef<OrbitTrail | null>(null);
  const { sw, now, failed: swFailed } = useSpaceWeather();
  const [cmes, setCmes] = useState<CmeEvent[]>([]);
  const radiation = useMemo(() => nowStatus(sw, cmes, now, "ok").electronics, [sw, cmes, now]);
  const [failed, setFailed] = useState(false);
  const [cat, setCat] = useState<Catalog | null>(null);
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [selected, setSelected] = useState<number | null>(null);
  const [fleetWanted, setFleetWanted] = useState(false);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [cmeRisk, setCmeRisk] = useState<{ level: Level; kp: number | null } | null>(null);

  const select = useCallback((i: number | null) => {
    const layer = layerRef.current;
    const inspector = inspectorRef.current;
    if (!layer || !inspector) return;
    layer.setSelected(i);
    setSelected(i);
    setCmeRisk(null);
    trailRef.current?.set(i === null ? null : objsRef.current[i]);
    if (i === null) {
      layer.setInspected(null);
      inspector.clear();
      return;
    }
    cmeRef.current?.setMode("earth", false);
    const ok = inspector.inspect(objsRef.current[i]);
    layer.setInspected(ok ? i : null);
  }, []);

  useEffect(() => {
    const viewer = createViewer(ref.current!);
    viewerRef.current = viewer;
    const cmeLayer = new CmeLayer(viewer);
    const inspector = new Inspector(viewer);
    inspectorRef.current = inspector;
    cmeRef.current = cmeLayer;
    const aurora = new AuroraLayer(viewer);
    auroraRef.current = aurora;
    trailRef.current = new OrbitTrail(viewer);
    const offMode = cmeLayer.changed.addEventListener((m: string) => aurora.setVisible(m === "earth"));
    setCme({ viewer, layer: cmeLayer });
    let worker: Worker | null = null;
    let layer: SatelliteLayer | null = null;
    let off: (() => void) | null = null;
    let handler: ScreenSpaceEventHandler | null = null;
    let dead = false;

    loadCatalog()
      .then((c) => {
        if (dead) return;
        const w = new Worker(new URL("./orbits/propagator.worker.ts", import.meta.url), {
          type: "module",
        });
        worker = w;
        const l = new SatelliteLayer(viewer, c.objects);
        layer = l;
        layerRef.current = l;
        objsRef.current = c.objects;
        handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
        handler.setInputAction((click: ScreenSpaceEventHandler.PositionedEvent) => {
          select(l.pick(click.position));
        }, ScreenSpaceEventType.LEFT_CLICK);
        handler.setInputAction((movement: ScreenSpaceEventHandler.MotionEvent) => {
          const hit = l.pick(movement.endPosition);
          l.setHover(hit);
          viewer.scene.canvas.style.cursor = hit !== null ? "pointer" : "default";
        }, ScreenSpaceEventType.MOUSE_MOVE);
        setCat(c);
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
            l.setPositions(m.buf, m.t);
            w.postMessage({ type: "recycle", buf: m.buf }, [m.buf.buffer]);
            busy = false;
          }
        };
        w.postMessage({ type: "init", omms: c.objects.map((o) => o.omm) });
        const sat = parseSat(window.location.search);
        const idx = sat === null ? -1 : c.objects.findIndex((o) => o.id === sat);
        if (idx >= 0) select(idx);
      })
      .catch((err) => {
        console.error(err);
        if (!dead) setFailed(true);
      });

    return () => {
      dead = true;
      off?.();
      handler?.destroy();
      worker?.terminate();
      layer?.destroy();
      layerRef.current = null;
      inspector.destroy();
      inspectorRef.current = null;
      viewerRef.current = null;
      cmeRef.current = null;
      offMode();
      aurora.destroy();
      auroraRef.current = null;
      trailRef.current?.destroy();
      trailRef.current = null;
      cmeLayer.destroy();
      viewer.destroy();
    };
  }, [select]);

  useEffect(() => {
    auroraRef.current?.setKp(sw?.latest.kp ?? null);
  }, [sw]);

  const mask = useMemo(() => (cat ? applyFilters(cat.objects, filters) : null), [cat, filters]);
  const count = useMemo(() => (mask ? mask.reduce((a, b) => a + b, 0) : 0), [mask]);

  useEffect(() => {
    const m = highlight?.mask ?? mask;
    if (m) layerRef.current?.setVisible(m);
    layerRef.current?.setColors(highlight?.colors ?? null);
  }, [mask, highlight]);

  const profiles = useFleetExposure(cat?.objects ?? null, fleetWanted);
  const needFleet = useCallback(() => setFleetWanted(true), []);

  const facets = useMemo(() => {
    if (!cat) return null;
    const owners = new Map<string, number>();
    const types = new Set<string>();
    for (const o of cat.objects) {
      owners.set(o.owner, (owners.get(o.owner) ?? 0) + 1);
      types.add(o.type);
    }
    return {
      owners: top(owners, 14),
      types: [...types].sort(),
      groups: top(constellationGroups(cat.objects), 10),
    };
  }, [cat]);

  const positionOf = useCallback(
    () => (selected === null ? null : (layerRef.current?.positionOf(selected) ?? null)),
    [selected],
  );
  const setQuery = useCallback((query: string) => setFilters((f) => (f.query === query ? f : { ...f, query })), []);
  const close = useCallback(() => select(null), [select]);

  return (
    <>
      <div id="globe" ref={ref} />
      <TopBar>
        {cat && <SearchBox objs={cat.objects} onSelect={select} onQuery={setQuery} />}
        <Help />
      </TopBar>
      <DesktopNote />
      {failed && <div id="catalog-error" role="alert">{t("catalogError")}</div>}
      <div className={`hud${selected !== null ? " sat-open" : ""}`}>
        {cme && (
          <CmeView
            viewer={cme.viewer}
            layer={cme.layer}
            onCmes={setCmes}
            detail={(c, storms) =>
              cat && (
                <FleetRisk
                  key={c.id}
                  cme={c}
                  storms={storms}
                  objs={cat.objects}
                  profiles={profiles}
                  onNeed={needFleet}
                  onSelect={(idx, level, kp) => {
                    select(idx);
                    setCmeRisk({ level, kp });
                  }}
                  onHighlight={setHighlight}
                />
              )
            }
            left={(ctx) =>
              cat && (
                <>
                  <NowCard catalog={cat} viewer={cme.viewer} sw={sw} swFailed={swFailed} now={now} {...ctx} />
                  {facets && <FilterPanel filters={filters} onChange={setFilters} count={count} {...facets} />}
                </>
              )
            }
          />
        )}
        {cat && selected !== null && (
          <SatelliteCard
            key={selected}
            obj={cat.objects[selected]}
            model={modelFor(cat.objects[selected])}
            radiation={radiation}
            kp={sw?.latest.kp ?? null}
            cmeRisk={cmeRisk}
            positionOf={positionOf}
            onClose={close}
          />
        )}
      </div>
    </>
  );
}
