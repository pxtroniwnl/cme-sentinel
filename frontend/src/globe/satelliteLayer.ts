import {
  Cartesian2,
  Cartesian3,
  Color,
  DistanceDisplayCondition,
  Ellipsoid,
  EllipsoidalOccluder,
  JulianDate,
  Matrix4,
  Model,
  NearFarScalar,
  PointPrimitive,
  PointPrimitiveCollection,
  PrimitiveCollection,
  SceneTransforms,
  type Viewer,
} from "cesium";
import type { CatalogObject } from "../data/types";
import { modelFor } from "./models";
import { advance, easeOut, pickModelTargets } from "./motion";
import { REGIME_COLORS } from "./regimes";
import { tintShader } from "./tint";

export { REGIME_COLORS };

const RING_SIZE = 5;
const SELECTED_RING_SIZE = 10;
const scratch = new Cartesian3();
const SCALE = new NearFarScalar(1e6, 1.4, 1e8, 0.5);
const NEAR = new DistanceDisplayCondition(0, 1e9);
const MAX_3D_MODELS = 30;
const MAX_LABELS = 12;
const NEAR_DIST_SQ = 4e12; // 2,000 km squared
const KEEP_DIST_SQ = 6.25e12; // 2,500 km squared
const RANK_EVERY_MS = 150;
const FADE_MS = 250;
const PULSE_MS = 1600;
const STILL = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const pulseColor = Color.WHITE.clone();
const LABEL_DIST_SQ = 2.25e12; // 1,500 km squared

export function modelUrlFor(obj: CatalogObject): string {
  return modelFor(obj).url;
}

export class SatelliteLayer {
  private readonly viewer: Viewer;
  private readonly objs: CatalogObject[];
  private readonly points = new PointPrimitiveCollection();
  private readonly modelsCollection = new PrimitiveCollection();
  private readonly items: PointPrimitive[];
  private readonly colors: Color[];
  private readonly valid: Uint8Array;
  private mask: Uint8Array | null = null;
  private selected: number | null = null;
  private hover: number | null = null;
  private inspected: number | null = null;

  private readonly activeModels = new Map<number, Model>();
  private readonly freePool = new Map<string, Model[]>();
  private readonly loading = new Set<number>();
  private readonly fades = new Map<number, { m: Model; start: number; out: boolean; url: string }>();
  private state = new Float64Array(0);
  private stateT = 0;
  private lastRank = 0;
  private destroyed = false;

  private readonly labelsContainer: HTMLElement | null = null;
  private readonly labelElements: HTMLElement[] = [];
  private readonly offPreUpdate?: () => void;
  private readonly offPostRender?: () => void;
  private readonly occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, Cartesian3.ZERO);

  constructor(viewer: Viewer, objs: CatalogObject[]) {
    this.viewer = viewer;
    this.objs = objs;
    this.colors = objs.map((o) => Color.fromCssColorString(REGIME_COLORS[o.regime]));
    this.valid = new Uint8Array(objs.length);
    this.items = objs.map((_, i) =>
      this.points.add({
        id: i,
        show: false,
        position: Cartesian3.ZERO,
        pixelSize: RING_SIZE,
        color: this.colors[i].withAlpha(0.18),
        outlineColor: this.colors[i],
        outlineWidth: 1.2,
        scaleByDistance: SCALE,
        distanceDisplayCondition: NEAR,
      }),
    );
    viewer.scene?.primitives?.add(this.points);
    viewer.scene?.primitives?.add(this.modelsCollection);

    if (viewer.container) {
      this.labelsContainer = document.createElement("div");
      this.labelsContainer.className = "sat-labels";
      for (let i = 0; i < MAX_LABELS; i++) {
        const el = document.createElement("div");
        el.className = "sat-tag";
        el.hidden = true;
        el.innerHTML = '<span class="sat-tag-dot"></span><span class="sat-tag-name"></span>';
        this.labelsContainer.appendChild(el);
        this.labelElements.push(el);
      }
      viewer.container.appendChild(this.labelsContainer);
    }

    if (viewer.scene?.preUpdate?.addEventListener) {
      this.offPreUpdate = viewer.scene.preUpdate.addEventListener((_scene, time) => {
        const now = JulianDate.toDate(time).getTime();
        this.extrapolate(now);
        this.update3DModels(false);
        this.stepFades();
      });
    }
    if (viewer.scene?.postRender?.addEventListener) {
      this.offPostRender = viewer.scene.postRender.addEventListener(() => this.updateLabels());
    }
  }

  setPositions(buf: Float64Array, t: number = Date.now()): void {
    if (this.state.length !== buf.length) this.state = new Float64Array(buf.length);
    this.state.set(buf);
    this.stateT = t;
    for (let i = 0; i < this.items.length; i++) {
      this.valid[i] = Number.isNaN(this.state[i * 6]) ? 0 : 1;
    }
    this.extrapolate(t);
    for (let i = 0; i < this.items.length; i++) this.items[i].show = this.pointVisible(i);
  }

  private extrapolate(nowMs: number): void {
    if (this.state.length === 0) return;
    const dt = (nowMs - this.stateT) / 1000;
    for (let i = 0; i < this.items.length; i++) {
      if (this.valid[i] !== 1) continue;
      advance(this.state, i, dt, scratch);
      this.items[i].position = scratch;
      const m = this.activeModels.get(i) ?? this.fades.get(i)?.m;
      if (m) Matrix4.fromTranslation(scratch, m.modelMatrix);
    }
  }

  private pointVisible(i: number): boolean {
    if (this.valid[i] !== 1 || i === this.inspected || (this.mask && this.mask[i] !== 1)) return false;
    if (!this.activeModels.has(i)) return true;
    const f = this.fades.get(i);
    return !!f && !f.out && performance.now() - f.start < FADE_MS * 0.6;
  }

  private fadeIn(i: number, m: Model): void {
    m.color = Color.WHITE.withAlpha(0);
    this.fades.set(i, { m, start: performance.now(), out: false, url: modelUrlFor(this.objs[i]) });
  }

  private stepFades(): void {
    const now = performance.now();
    for (const [i, f] of this.fades) {
      const a = easeOut((now - f.start) / FADE_MS);
      if (a < 1) {
        f.m.color = Color.WHITE.withAlpha(f.out ? 1 - a : a);
        if (!f.out) this.items[i].show = this.pointVisible(i);
        continue;
      }
      this.fades.delete(i);
      f.m.color = Color.WHITE;
      if (f.out) {
        f.m.show = false;
        if (!this.freePool.has(f.url)) this.freePool.set(f.url, []);
        this.freePool.get(f.url)!.push(f.m);
      } else {
        this.items[i].show = this.pointVisible(i);
      }
    }
    if (this.selected !== null && !STILL) {
      const p = this.items[this.selected];
      const b = 0.5 + 0.5 * Math.sin((now / PULSE_MS) * Math.PI * 2);
      p.pixelSize = SELECTED_RING_SIZE + 6 * b;
      pulseColor.alpha = 1 - 0.65 * b;
      p.outlineColor = pulseColor;
    }
  }

  setColors(css: (string | null)[] | null): void {
    const cache = new Map<string, Color>();
    this.objs.forEach((o, i) => {
      const key = css?.[i] ?? REGIME_COLORS[o.regime];
      let c = cache.get(key);
      if (!c) cache.set(key, (c = Color.fromCssColorString(key)));
      this.colors[i] = c;
      if (i === this.selected) return;
      this.items[i].color = c.withAlpha(0.18);
      this.items[i].outlineColor = c;
    });
  }

  setVisible(mask: Uint8Array): void {
    this.mask = mask;
    this.items.forEach((p, i) => {
      p.show = this.pointVisible(i);
    });
  }

  positionOf(i: number): Cartesian3 | null {
    return this.valid[i] === 1 ? Cartesian3.clone(this.items[i].position) : null;
  }

  pick(windowPos: Cartesian2): number | null {
    const hit = this.viewer.scene?.pick?.(windowPos);
    if (!hit) return null;
    if (typeof hit.id === "number" && hit.id >= 0 && hit.id < this.items.length) {
      return hit.id;
    }
    if (hit.primitive instanceof PointPrimitive && typeof hit.primitive.id === "number") {
      return hit.primitive.id;
    }
    return null;
  }

  setSelected(i: number | null): void {
    if (this.selected !== null) {
      const p = this.items[this.selected];
      p.pixelSize = RING_SIZE;
      p.color = this.colors[this.selected].withAlpha(0.18);
      p.outlineColor = this.colors[this.selected];
      p.outlineWidth = 1.2;
    }
    this.selected = i;
    if (i !== null) {
      const p = this.items[i];
      p.pixelSize = SELECTED_RING_SIZE;
      p.color = Color.WHITE.withAlpha(0.25);
      p.outlineColor = Color.WHITE;
      p.outlineWidth = 2;
    }
    this.update3DModels(true);
  }

  setHover(i: number | null): void {
    this.hover = i;
  }

  setInspected(i: number | null): void {
    const prev = this.inspected;
    this.inspected = i;
    for (const k of [prev, i]) {
      if (k === null) continue;
      this.items[k].show = this.pointVisible(k);
    }
    this.update3DModels(true);
  }

  private update3DModels(force: boolean): void {
    if (this.destroyed || !this.viewer.camera) return;
    const now = performance.now();
    if (!force && now - this.lastRank < RANK_EVERY_MS) return;
    this.lastRank = now;
    const camPos = this.viewer.camera.positionWC;
    const camAlt = Cartesian3.magnitude(camPos) - 6371000;
    const usable = (i: number) => this.valid[i] === 1 && (!this.mask || this.mask[i] === 1);
    const targetSet = pickModelTargets({
      positions: (i) => (usable(i) ? this.items[i].position : null),
      count: camAlt < 3e6 ? this.items.length : 0,
      camera: camPos,
      active: new Set(this.activeModels.keys()),
      forced: this.selected,
      skip: this.inspected,
      max: MAX_3D_MODELS,
      enterSq: NEAR_DIST_SQ,
      keepSq: KEEP_DIST_SQ,
    });
    if (this.selected !== null && this.selected !== this.inspected && usable(this.selected)) targetSet.add(this.selected);

    for (const [i, model] of this.activeModels.entries()) {
      if (targetSet.has(i)) continue;
      this.activeModels.delete(i);
      this.fades.set(i, { m: model, start: now, out: true, url: modelUrlFor(this.objs[i]) });
      this.items[i].show = this.pointVisible(i);
    }

    for (const i of targetSet) {
      if (this.activeModels.has(i) || this.loading.has(i)) continue;
      const fading = this.fades.get(i);
      if (fading?.out) {
        this.activeModels.set(i, fading.m);
        this.fadeIn(i, fading.m);
        continue;
      }
      const url = modelUrlFor(this.objs[i]);
      const pool = this.freePool.get(url);
      if (pool && pool.length > 0) {
        this.activate(i, pool.pop()!);
        continue;
      }
      this.loading.add(i);
      Model.fromGltfAsync({
        url,
        modelMatrix: Matrix4.fromTranslation(this.items[i].position, new Matrix4()),
        minimumPixelSize: 24,
        maximumScale: 5000,
        id: i,
        allowPicking: true,
        customShader: tintShader(this.objs[i].regime),
      })
        .then((m) => {
          this.loading.delete(i);
          if (this.destroyed) {
            m.destroy?.();
            return;
          }
          this.modelsCollection.add(m);
          if (this.wanted(i)) {
            this.activate(i, m);
          } else {
            m.show = false;
            if (!this.freePool.has(url)) this.freePool.set(url, []);
            this.freePool.get(url)!.push(m);
          }
        })
        .catch(() => {
          this.loading.delete(i);
        });
    }
  }

  private wanted(i: number): boolean {
    return this.valid[i] === 1 && i !== this.inspected && (!this.mask || this.mask[i] === 1) &&
      (i === this.selected || Cartesian3.distanceSquared(this.items[i].position, this.viewer.camera.positionWC) < KEEP_DIST_SQ);
  }

  private activate(i: number, m: Model): void {
    m.id = i;
    m.customShader = tintShader(this.objs[i].regime);
    m.minimumPixelSize = i === this.selected ? 36 : 24;
    Matrix4.fromTranslation(this.items[i].position, m.modelMatrix);
    m.show = true;
    this.activeModels.set(i, m);
    this.fadeIn(i, m);
  }

  private updateLabels(): void {
    if (this.destroyed || !this.viewer.camera || !this.labelsContainer) return;
    const cam = this.viewer.camera;
    const camPos = cam.positionWC;
    this.occluder.cameraPosition = camPos;

    const targets: { i: number; kind: "selected" | "hover" | "near" }[] = [];

    if (this.selected !== null && this.valid[this.selected] === 1 && (!this.mask || this.mask[this.selected] === 1)) {
      targets.push({ i: this.selected, kind: "selected" });
    }

    if (
      this.hover !== null &&
      this.hover !== this.selected &&
      this.valid[this.hover] === 1 &&
      (!this.mask || this.mask[this.hover] === 1)
    ) {
      targets.push({ i: this.hover, kind: "hover" });
    }

    const camAlt = Cartesian3.magnitude(camPos) - 6371000;
    if (camAlt < 2.5e6) {
      const candidates: { i: number; d2: number }[] = [];
      for (let i = 0; i < this.items.length; i++) {
        if (i === this.selected || i === this.hover) continue;
        if (this.valid[i] !== 1 || (this.mask && this.mask[i] !== 1)) continue;
        const p = this.items[i].position;
        const dx = p.x - camPos.x;
        const dy = p.y - camPos.y;
        const dz = p.z - camPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < LABEL_DIST_SQ) {
          candidates.push({ i, d2 });
        }
      }
      candidates.sort((a, b) => a.d2 - b.d2);
      const remaining = Math.min(candidates.length, MAX_LABELS - targets.length);
      for (let k = 0; k < remaining; k++) {
        targets.push({ i: candidates[k].i, kind: "near" });
      }
    }

    let rendered = 0;
    for (const t of targets) {
      if (rendered >= this.labelElements.length) break;
      const pos = this.items[t.i].position;
      if (!this.occluder.isPointVisible(pos)) continue;

      const scr = SceneTransforms.worldToWindowCoordinates(this.viewer.scene, pos);
      if (!scr || scr.x < -100 || scr.y < -100 || scr.x > window.innerWidth + 100 || scr.y > window.innerHeight + 100) {
        continue;
      }

      const el = this.labelElements[rendered];
      const obj = this.objs[t.i];
      el.hidden = false;
      el.className = `sat-tag ${t.kind}`;
      el.style.transform = `translate(${Math.round(scr.x + 10)}px, ${Math.round(scr.y - 12)}px)`;
      const dot = el.querySelector(".sat-tag-dot") as HTMLElement;
      if (dot) dot.style.backgroundColor = REGIME_COLORS[obj.regime];
      const name = el.querySelector(".sat-tag-name") as HTMLElement;
      if (name) name.textContent = obj.name;
      rendered++;
    }

    for (let k = rendered; k < this.labelElements.length; k++) {
      this.labelElements[k].hidden = true;
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.offPreUpdate?.();
    this.offPostRender?.();
    this.labelsContainer?.remove();
    this.activeModels.clear();
    this.fades.clear();
    this.freePool.clear();
    this.loading.clear();
    if (this.viewer.scene?.primitives) {
      this.viewer.scene.primitives.remove(this.points);
      this.viewer.scene.primitives.remove(this.modelsCollection);
    }
  }
}
