import {
  ArcType,
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ConstantProperty,
  CustomDataSource,
  DistanceDisplayCondition,
  EllipsoidGeometry,
  Event,
  GeometryInstance,
  JulianDate,
  LabelStyle,
  Material,
  MaterialAppearance,
  Matrix3,
  Matrix4,
  PolylineDashMaterialProperty,
  Primitive,
  PrimitiveCollection,
  Quaternion,
  SceneTransforms,
  Simon1994PlanetaryPositions,
  TimeInterval,
  Transforms,
  VerticalOrigin,
  type Entity,
  type Viewer,
} from "cesium";
import type { CmeEvent } from "../data/types";
import { parseUtc } from "../lib/freshness";
import { AU, ECLIPTIC_NORTH, cmeDirection, frontRadius, geometry, type Geo, type Vec } from "../lib/helio";

export type ViewMode = "earth" | "sun";

const ORANGE = Color.fromCssColorString("#ff8a3d");
const YELLOW = Color.fromCssColorString("#ffcb47");
const WHITE = Color.fromCssColorString("#fff4d6");
const EARTH = Color.fromCssColorString("#09c");
const NORTH = new Cartesian3(...ECLIPTIC_NORTH);
const FONT = "600 11px Metropolis, Inter, sans-serif";
const VANTAGE = 2.3 * AU;
const FADE_R = 1.6 * AU;
const ELEVATION = (55 * Math.PI) / 180;

type Item = {
  cme: CmeEvent;
  geo: Geo;
  dirI: Cartesian3;
  arrival: number | null;
  line: Cartesian3[];
  nose: Cartesian3;
  q: Quaternion;
  radii: Cartesian3;
  on: boolean;
  fill: Color;
  stroke: Color;
  front?: Primitive;
};

const sunToEarthAt = (ms: number): Vec => {
  const s = Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(JulianDate.fromDate(new Date(ms)));
  return [-s.x, -s.y, -s.z];
};

const IMPACT_BEFORE_MS = 3 * 3600_000;
const IMPACT_AFTER_MS = 6 * 3600_000;

export class CmeLayer {
  private readonly still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  readonly changed = new Event();
  mode: ViewMode = "earth";
  arrivalText: (arrival: number, t: number) => string = () => "";
  private readonly viewer: Viewer;
  private readonly ds = new CustomDataSource("cmes");
  private readonly fronts = new PrimitiveCollection();
  private items: Item[] = [];
  private selected: string | null = null;
  private readonly stamp = new JulianDate(0, -1);
  private readonly R = new Matrix3();
  private readonly sunI = new Cartesian3();
  private readonly sunF = new Cartesian3();
  private readonly T = new Matrix4();
  private tMs = 0;
  private next: string | null = null;
  private readonly sun: Entity;
  private readonly earth: Entity;
  private untrack: (() => void) | null = null;
  private readonly offFronts: () => void;
  private readonly offTags: () => void;
  private readonly tags: HTMLElement;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    viewer.dataSources.add(this.ds);
    viewer.scene.primitives.add(this.fronts);
    this.offFronts = viewer.scene.preUpdate.addEventListener((_, time) => this.updateFronts(time));
    this.tags = document.createElement("div");
    this.tags.className = "cme-tags";
    this.tags.innerHTML = "<span></span><span></span>";
    viewer.container.appendChild(this.tags);
    this.offTags = viewer.scene.postRender.addEventListener(() => this.updateTags());
    const sunPos = new CallbackProperty((time) => (this.frame(time!), this.sunF), false);
    const sunView = new DistanceDisplayCondition(5e9, Number.POSITIVE_INFINITY);
    this.sun = viewer.entities.add({
      position: sunPos as never,
      point: {
        pixelSize: new CallbackProperty(() => 12 + 3 * this.breath(5200), false),
        color: YELLOW.withAlpha(0.95),
        outlineColor: new CallbackProperty(() => YELLOW.withAlpha(0.18 + 0.12 * this.breath(5200)), false),
        outlineWidth: new CallbackProperty(() => 7 + 6 * this.breath(5200), false),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: sunView,
      },
      label: {
        text: "",
        font: FONT,
        fillColor: YELLOW,
        style: LabelStyle.FILL,
        verticalOrigin: VerticalOrigin.TOP,
        pixelOffset: new Cartesian2(0, 18),
        distanceDisplayCondition: new DistanceDisplayCondition(5e9, Number.POSITIVE_INFINITY),
      },
    });
    const far = new DistanceDisplayCondition(5e7, Number.POSITIVE_INFINITY);
    this.earth = viewer.entities.add({
      position: Cartesian3.ZERO,
      point: {
        pixelSize: new CallbackProperty(() => (this.impact() ? 7 + 9 * this.breath(1400) : 7), false),
        color: EARTH,
        outlineColor: new CallbackProperty(() => (this.impact() ? YELLOW.withAlpha(0.35 + 0.45 * this.breath(1400)) : Color.WHITE), false),
        outlineWidth: new CallbackProperty(() => (this.impact() ? 2 + 4 * this.breath(1400) : 1), false),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: far,
      },
      label: {
        text: "",
        font: FONT,
        fillColor: Color.WHITE,
        style: LabelStyle.FILL,
        verticalOrigin: VerticalOrigin.TOP,
        pixelOffset: new Cartesian2(0, 10),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: far,
      },
    });
  }

  private breath(periodMs: number): number {
    return this.still ? 0.5 : 0.5 + 0.5 * Math.sin((performance.now() / periodMs) * Math.PI * 2);
  }

  private impact(): boolean {
    return this.items.some((it) => it.on && it.arrival !== null && this.tMs >= it.arrival - IMPACT_BEFORE_MS && this.tMs <= it.arrival + IMPACT_AFTER_MS);
  }

  setLabels(sun: string, earth: string): void {
    this.sun.label!.text = new ConstantProperty(sun);
    this.earth.label!.text = new ConstantProperty(earth);
  }

  private frame(time: JulianDate): void {
    if (JulianDate.equals(time, this.stamp)) return;
    JulianDate.clone(time, this.stamp);
    if (!Transforms.computeIcrfToFixedMatrix(time, this.R)) Transforms.computeTemeToPseudoFixedMatrix(time, this.R);
    Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time, this.sunI);
    Matrix3.multiplyByVector(this.R, this.sunI, this.sunF);
    const x = Cartesian3.normalize(Cartesian3.negate(this.sunI, new Cartesian3()), new Cartesian3());
    const y = Cartesian3.normalize(Cartesian3.cross(NORTH, x, new Cartesian3()), new Cartesian3());
    Cartesian3.cross(y, NORTH, x);
    const E = new Matrix3(x.x, y.x, NORTH.x, x.y, y.y, NORTH.y, x.z, y.z, NORTH.z);
    const mid = Matrix3.multiplyByVector(this.R, Cartesian3.multiplyByScalar(this.sunI, 0.5, new Cartesian3()), new Cartesian3());
    Matrix4.fromRotationTranslation(Matrix3.multiply(this.R, E, E), mid, this.T);
    this.tMs = JulianDate.toDate(time).getTime();
    const d = new Cartesian3();
    const axis = new Cartesian3();
    let soonest = Infinity;
    this.next = null;
    for (const it of this.items) {
      Matrix3.multiplyByVector(this.R, it.dirI, d);
      Cartesian3.clone(this.sunF, it.line[0]);
      Cartesian3.add(this.sunF, Cartesian3.multiplyByScalar(d, 1.5 * AU, it.line[1]), it.line[1]);
      const r = frontRadius(it.geo.t21_5, it.geo.speed, this.tMs);
      it.on = r !== null;
      if (r === null) continue;
      if (it.arrival !== null && it.arrival > this.tMs && it.arrival < soonest) {
        soonest = it.arrival;
        this.next = it.cme.id;
      }
      Cartesian3.fromElements(r, r, r, it.radii);
      Cartesian3.add(this.sunF, Cartesian3.multiplyByScalar(d, r, it.nose), it.nose);
      Cartesian3.cross(Cartesian3.UNIT_Z, d, axis);
      const m = Cartesian3.magnitude(axis);
      if (m < 1e-9) Quaternion.clone(d.z > 0 ? Quaternion.IDENTITY : Quaternion.fromAxisAngle(Cartesian3.UNIT_X, Math.PI), it.q);
      else Quaternion.fromAxisAngle(Cartesian3.divideByScalar(axis, m, axis), Math.acos(Math.min(1, Math.max(-1, d.z))), it.q);
      const sel = it.cme.id === this.selected;
      const base = it.cme.earth_directed ? YELLOW : ORANGE;
      const fade = Math.pow(Math.max(0, 1 - r / FADE_R), 1.6);
      Color.clone(base, it.fill).alpha = (sel ? 0.55 : it.cme.earth_directed ? 0.42 : 0.22) * fade;
      it.on = it.fill.alpha > 0.02;
    }
  }

  setCmes(cmes: CmeEvent[], range?: [number, number]): void {
    if (range) Transforms.preloadIcrfFixed(new TimeInterval({ start: JulianDate.fromDate(new Date(range[0])), stop: JulianDate.fromDate(new Date(range[1])) })).catch(() => {});
    this.ds.entities.removeAll();
    this.fronts.removeAll();
    this.items = [];
    this.stamp.dayNumber = -1;
    for (const cme of cmes) {
      const geo = geometry(cme);
      if (!geo) continue;
      const dirI = new Cartesian3(...cmeDirection(sunToEarthAt(geo.t21_5), ECLIPTIC_NORTH, geo.lon, geo.lat));
      const it: Item = {
        cme,
        geo,
        dirI,
        arrival: cme.earth_arrival ? parseUtc(cme.earth_arrival).getTime() : null,
        line: [new Cartesian3(), new Cartesian3()],
        nose: new Cartesian3(),
        q: new Quaternion(),
        radii: new Cartesian3(1, 1, 1),
        on: false,
        fill: ORANGE.withAlpha(0.2),
        stroke: Color.clone(cme.earth_directed ? YELLOW : ORANGE).withAlpha(cme.earth_directed ? 0.75 : 0.22),
      };
      this.items.push(it);
      this.add(it);
    }
    this.setSelected(this.selected);
  }

  private add(it: Item): void {
    const cb = <T>(f: () => T) => new CallbackProperty((time) => (this.frame(time!), f()), false);
    const half = (it.geo.half * Math.PI) / 180;
    this.ds.entities.add({
      id: `${it.cme.id}:line`,
      polyline: {
        show: cb(() => it.on || it.cme.id === this.selected),
        positions: cb(() => it.line),
        arcType: ArcType.NONE,
        width: new CallbackProperty(() => (it.cme.id === this.selected ? 2.5 : it.cme.earth_directed ? 1.5 : 1), false),
        material: new PolylineDashMaterialProperty({
          color: new CallbackProperty(() => (it.cme.id === this.selected ? WHITE : it.stroke), false),
          dashLength: 20,
        }),
      },
    });
    const appearance = new MaterialAppearance({
      flat: true,
      translucent: true,
      closed: false,
      materialSupport: MaterialAppearance.MaterialSupport.BASIC,
      material: Material.fromType("Color", { color: it.fill }),
    });
    it.front = this.fronts.add(
      new Primitive({
        geometryInstances: new GeometryInstance({
          geometry: new EllipsoidGeometry({
            radii: new Cartesian3(1, 1, 1),
            maximumCone: half,
            slicePartitions: 48,
            stackPartitions: 12,
            vertexFormat: appearance.vertexFormat,
          }),
        }),
        appearance,
        asynchronous: false,
        show: false,
      }),
    );
  }

  private updateFronts(time: JulianDate): void {
    this.frame(time);
    for (const it of this.items) {
      const f = it.front!;
      f.show = it.on;
      if (!it.on) continue;
      Matrix4.fromTranslationQuaternionRotationScale(it.line[0], it.q, it.radii, f.modelMatrix);
      const c = Color.clone(it.fill, (f.appearance as MaterialAppearance).material.uniforms.color);
      c.alpha = it.fill.alpha * (0.8 + 0.4 * this.breath(2600 + (it.arrival ?? 0) % 900));
    }
  }

  private updateTags(): void {
    const ids = [...new Set([this.selected, this.next])];
    const spans = this.tags.children as HTMLCollectionOf<HTMLElement>;
    for (let k = 0; k < spans.length; k++) {
      const it = this.items.find((x) => x.cme.id === ids[k]);
      const p = it?.on && it.arrival !== null && SceneTransforms.worldToWindowCoordinates(this.viewer.scene, it.nose);
      spans[k].hidden = !p;
      if (!p) continue;
      spans[k].textContent = this.arrivalText(it.arrival!, this.tMs);
      spans[k].style.transform = `translate(${Math.round(p.x + 10)}px, ${Math.round(p.y - 28)}px)`;
    }
  }

  setSelected(id: string | null): void {
    this.selected = id;
    this.stamp.dayNumber = -1;
  }

  setMode(mode: ViewMode, fly = true): void {
    const camera = this.viewer.camera;
    camera.cancelFlight();
    this.untrack?.();
    this.untrack = null;
    camera.lookAtTransform(Matrix4.IDENTITY);
    if (mode === "sun") {
      const time = this.viewer.clock.currentTime;
      this.frame(time);
      const local = new Cartesian3(0, -VANTAGE * Math.cos(ELEVATION), VANTAGE * Math.sin(ELEVATION));
      const track = () => {
        camera.lookAtTransform(Matrix4.clone(this.T), fly ? local : Cartesian3.clone(camera.position));
        fly = false;
        const off = this.viewer.scene.postUpdate.addEventListener((_, t) => {
          this.frame(t);
          camera.lookAtTransform(this.T, Cartesian3.clone(camera.position));
        });
        this.untrack = off;
      };
      const dest = Matrix4.multiplyByPoint(this.T, local, new Cartesian3());
      const center = Matrix4.getTranslation(this.T, new Cartesian3());
      camera.flyTo({
        destination: dest,
        orientation: {
          direction: Cartesian3.normalize(Cartesian3.subtract(center, dest, new Cartesian3()), new Cartesian3()),
          up: Matrix3.multiplyByVector(this.R, NORTH, new Cartesian3()),
        },
        duration: fly ? 2.5 : 0,
        complete: track,
      });
    } else if (fly && this.mode === "sun") {
      camera.flyHome(2);
    }
    this.mode = mode;
    this.changed.raiseEvent(mode);
  }

  destroy(): void {
    this.untrack?.();
    this.offFronts();
    this.offTags();
    this.tags.remove();
    this.viewer.scene.primitives.remove(this.fronts);
    this.viewer.dataSources.remove(this.ds, true);
    this.viewer.entities.remove(this.sun);
    this.viewer.entities.remove(this.earth);
  }
}
