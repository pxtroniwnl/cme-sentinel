import {
  Cartesian2,
  Cartesian3,
  Color,
  DistanceDisplayCondition,
  NearFarScalar,
  PointPrimitive,
  PointPrimitiveCollection,
  type Viewer,
} from "cesium";
import type { CatalogObject, Regime } from "../data/types";

export const REGIME_COLORS: Record<Regime, string> = {
  LEO: "#5ec8ff",
  MEO: "#b28cff",
  GEO: "#ffc857",
  HEO: "#ff7aa8",
  UNKNOWN: "#8a8f98",
};

const SIZE = 2.5;
const SELECTED_SIZE = 8;
const scratch = new Cartesian3();
const SCALE = new NearFarScalar(1e6, 1.6, 1e8, 0.6);
const NEAR = new DistanceDisplayCondition(0, 1e9);

export class SatelliteLayer {
  private readonly points = new PointPrimitiveCollection();
  private readonly items: PointPrimitive[];
  private readonly colors: Color[];
  private readonly valid: Uint8Array;
  private mask: Uint8Array | null = null;
  private selected: number | null = null;

  private readonly viewer: Viewer;

  constructor(viewer: Viewer, objs: CatalogObject[]) {
    this.viewer = viewer;
    this.colors = objs.map((o) => Color.fromCssColorString(REGIME_COLORS[o.regime]));
    this.valid = new Uint8Array(objs.length);
    this.items = objs.map((_, i) =>
      this.points.add({
        id: i,
        show: false,
        position: Cartesian3.ZERO,
        pixelSize: SIZE,
        color: this.colors[i],
        scaleByDistance: SCALE,
        distanceDisplayCondition: NEAR,
      }),
    );
    viewer.scene.primitives.add(this.points);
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
      }
      this.items[i].show = ok && (!this.mask || this.mask[i] === 1);
    }
  }

  setVisible(mask: Uint8Array): void {
    this.mask = mask;
    this.items.forEach((p, i) => {
      p.show = this.valid[i] === 1 && mask[i] === 1;
    });
  }

  positionOf(i: number): Cartesian3 | null {
    return this.valid[i] === 1 ? Cartesian3.clone(this.items[i].position) : null;
  }

  pick(windowPos: Cartesian2): number | null {
    const hit = this.viewer.scene.pick(windowPos);
    if (hit && hit.primitive instanceof PointPrimitive && this.items.includes(hit.primitive)) {
      return hit.id as number;
    }
    return null;
  }

  setSelected(i: number | null): void {
    if (this.selected !== null) {
      const p = this.items[this.selected];
      p.pixelSize = SIZE;
      p.outlineWidth = 0;
    }
    this.selected = i;
    if (i !== null) {
      const p = this.items[i];
      p.pixelSize = SELECTED_SIZE;
      p.outlineColor = Color.WHITE;
      p.outlineWidth = 2;
    }
  }

  destroy(): void {
    this.viewer.scene.primitives.remove(this.points);
  }
}
