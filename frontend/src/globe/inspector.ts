import {
  CallbackPositionProperty,
  CallbackProperty,
  Cartesian3,
  Entity,
  JulianDate,
  Matrix3,
  Quaternion,
  ReferenceFrame,
  Transforms,
  type Viewer,
} from "cesium";
import type { CatalogObject } from "../data/types";
import { buildSatrecs, stateEcf, type SatEntry } from "../orbits/propagate";
import { modelFor } from "./models";
import { tintShader } from "./tint";

export interface InspectState {
  position: Cartesian3;
  orientation: Quaternion;
}

export function attitude(entry: SatEntry, date: Date): InspectState | null {
  const s = stateEcf(entry, date);
  if (!s) return null;
  const position = Cartesian3.fromArray(s.position);
  const velocity = Cartesian3.normalize(Cartesian3.fromArray(s.velocity), new Cartesian3());
  const m = Transforms.rotationMatrixFromPositionVelocity(position, velocity, undefined, new Matrix3());
  return { position, orientation: Quaternion.fromRotationMatrix(m) };
}

interface SavedView {
  position: Cartesian3;
  direction: Cartesian3;
  up: Cartesian3;
}

export class Inspector {
  private readonly viewer: Viewer;
  private entity: Entity | null = null;
  private saved: SavedView | null = null;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  inspect(obj: CatalogObject): boolean {
    const entry = buildSatrecs([obj])[0];
    if (!entry.rec) return false;
    const cache = { t: Number.NaN, state: null as InspectState | null };
    const at = (time: JulianDate) => {
      const ms = JulianDate.toDate(time).getTime();
      if (ms !== cache.t) {
        cache.t = ms;
        cache.state = attitude(entry, new Date(ms));
      }
      return cache.state;
    };
    if (!at(this.viewer.clock.currentTime)) return false;
    this.remove();
    if (!this.saved) {
      const c = this.viewer.camera;
      this.saved = {
        position: Cartesian3.clone(c.positionWC),
        direction: Cartesian3.clone(c.directionWC),
        up: Cartesian3.clone(c.upWC),
      };
    }
    const info = modelFor(obj);
    const r = Math.max(info.radius, 1);
    this.entity = this.viewer.entities.add({
      id: `inspect-${obj.id}`,
      name: obj.name,
      position: new CallbackPositionProperty(
        (time, result) => {
          const s = time ? at(time) : null;
          return s ? Cartesian3.clone(s.position, result) : undefined;
        },
        false,
        ReferenceFrame.FIXED,
      ),
      orientation: new CallbackProperty((time, result) => {
        const s = time ? at(time) : null;
        return s ? Quaternion.clone(s.orientation, result) : undefined;
      }, false),
      viewFrom: new Cartesian3(-2.2 * r, -2.2 * r, 1.4 * r),
      model: {
        uri: info.url,
        minimumPixelSize: 0,
        maximumScale: 20000,
        customShader: tintShader(obj.regime),
      },
    });
    this.viewer.trackedEntity = this.entity;
    return true;
  }

  clear(): void {
    if (!this.entity) return;
    this.remove();
    const saved = this.saved;
    this.saved = null;
    if (saved) {
      this.viewer.camera.flyTo({
        destination: saved.position,
        orientation: { direction: saved.direction, up: saved.up },
        duration: 1.5,
      });
    }
  }

  private remove(): void {
    if (!this.entity) return;
    this.viewer.trackedEntity = undefined;
    this.viewer.entities.remove(this.entity);
    this.entity = null;
  }

  destroy(): void {
    this.remove();
    this.saved = null;
  }
}
