import {
  Cartesian2,
  Cartesian3,
  Color,
  DistanceDisplayCondition,
  Ellipsoid,
  EllipsoidalOccluder,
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
      this.offPreUpdate = viewer.scene.preUpdate.addEventListener(() => this.update3DModels());
    }
    if (viewer.scene?.postRender?.addEventListener) {
      this.offPostRender = viewer.scene.postRender.addEventListener(() => this.updateLabels());
    }
  }

  setPositions(buf: Float64Array): void {
    for (let i = 0; i < this.items.length; i++) {
      const x = buf[i * 3];
      const ok = !Number.isNaN(x);
      this.valid[i] = ok ? 1 : 0;
      if (ok) {
        const p = this.items[i];
        scratch.x = x;
        scratch.y = buf[i * 3 + 1];
        scratch.z = buf[i * 3 + 2];
        p.position = scratch;
        const m = this.activeModels.get(i);
        if (m) {
          Matrix4.fromTranslation(scratch, m.modelMatrix);
        }
      }
      const modelActive = this.activeModels.has(i);
      this.items[i].show = ok && !modelActive && i !== this.inspected && (!this.mask || this.mask[i] === 1);
    }
  }

  setVisible(mask: Uint8Array): void {
    this.mask = mask;
    this.items.forEach((p, i) => {
      p.show = this.valid[i] === 1 && !this.activeModels.has(i) && i !== this.inspected && mask[i] === 1;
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
    this.update3DModels();
  }

  setHover(i: number | null): void {
    this.hover = i;
  }

  setInspected(i: number | null): void {
    const prev = this.inspected;
    this.inspected = i;
    for (const k of [prev, i]) {
      if (k === null) continue;
      this.items[k].show = this.valid[k] === 1 && k !== this.inspected && !this.activeModels.has(k) &&
        (!this.mask || this.mask[k] === 1);
    }
    this.update3DModels();
  }

  private update3DModels(): void {
    if (this.destroyed || !this.viewer.camera) return;
    const camPos = this.viewer.camera.positionWC;
    const targetSet = new Set<number>();

    if (this.selected !== null && this.selected !== this.inspected && this.valid[this.selected] === 1 &&
      (!this.mask || this.mask[this.selected] === 1)) {
      targetSet.add(this.selected);
    }

    const camAlt = Cartesian3.magnitude(camPos) - 6371000;
    if (camAlt < 3e6) {
      const candidates: { i: number; d2: number }[] = [];
      for (let i = 0; i < this.items.length; i++) {
        if (i === this.selected || i === this.inspected) continue;
        if (this.valid[i] !== 1 || (this.mask && this.mask[i] !== 1)) continue;
        const p = this.items[i].position;
        const dx = p.x - camPos.x;
        const dy = p.y - camPos.y;
        const dz = p.z - camPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < NEAR_DIST_SQ) {
          candidates.push({ i, d2 });
        }
      }
      candidates.sort((a, b) => a.d2 - b.d2);
      const limit = Math.min(candidates.length, MAX_3D_MODELS);
      for (let k = 0; k < limit; k++) {
        targetSet.add(candidates[k].i);
      }
    }

    for (const [i, model] of this.activeModels.entries()) {
      if (!targetSet.has(i)) {
        this.activeModels.delete(i);
        model.show = false;
        const url = modelUrlFor(this.objs[i]);
        if (!this.freePool.has(url)) this.freePool.set(url, []);
        this.freePool.get(url)!.push(model);
        if (this.valid[i] === 1 && i !== this.inspected && (!this.mask || this.mask[i] === 1)) {
          this.items[i].show = true;
        }
      }
    }

    for (const i of targetSet) {
      if (this.activeModels.has(i)) {
        const m = this.activeModels.get(i)!;
        Matrix4.fromTranslation(this.items[i].position, m.modelMatrix);
        m.show = true;
        this.items[i].show = false;
        continue;
      }
      if (this.loading.has(i)) continue;

      const url = modelUrlFor(this.objs[i]);
      const pool = this.freePool.get(url);
      if (pool && pool.length > 0) {
        const m = pool.pop()!;
        m.id = i;
        m.customShader = tintShader(this.objs[i].regime);
        Matrix4.fromTranslation(this.items[i].position, m.modelMatrix);
        m.show = true;
        this.activeModels.set(i, m);
        this.items[i].show = false;
      } else {
        this.loading.add(i);
        Model.fromGltfAsync({
          url,
          modelMatrix: Matrix4.fromTranslation(this.items[i].position, new Matrix4()),
          minimumPixelSize: i === this.selected ? 36 : 24,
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
            if (targetSet.has(i)) {
              m.id = i;
              m.customShader = tintShader(this.objs[i].regime);
              Matrix4.fromTranslation(this.items[i].position, m.modelMatrix);
              m.show = true;
              this.activeModels.set(i, m);
              this.items[i].show = false;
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
    this.freePool.clear();
    this.loading.clear();
    if (this.viewer.scene?.primitives) {
      this.viewer.scene.primitives.remove(this.points);
      this.viewer.scene.primitives.remove(this.modelsCollection);
    }
  }
}
