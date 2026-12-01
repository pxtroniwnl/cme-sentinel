const MU = 3.986004418e14;
export const MAX_EXTRAPOLATION_S = 20;

export type Vec3 = { x: number; y: number; z: number };

export function advance(state: Float64Array, i: number, dt: number, out: Vec3): Vec3 {
  const o = i * 6;
  const x = state[o];
  const y = state[o + 1];
  const z = state[o + 2];
  if (dt === 0 || Math.abs(dt) > MAX_EXTRAPOLATION_S) {
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }
  const r = Math.hypot(x, y, z);
  const g = (-0.5 * MU * dt * dt) / (r * r * r);
  out.x = x + state[o + 3] * dt + g * x;
  out.y = y + state[o + 4] * dt + g * y;
  out.z = z + state[o + 5] * dt + g * z;
  return out;
}

export type TargetQuery = {
  positions: (i: number) => Vec3 | null;
  count: number;
  camera: Vec3;
  active: ReadonlySet<number>;
  forced: number | null;
  skip: number | null;
  max: number;
  enterSq: number;
  keepSq: number;
};

export function pickModelTargets(q: TargetQuery): Set<number> {
  const out = new Set<number>();
  if (q.forced !== null && q.forced !== q.skip && q.positions(q.forced)) out.add(q.forced);
  const kept: { i: number; d2: number }[] = [];
  const fresh: { i: number; d2: number }[] = [];
  for (let i = 0; i < q.count; i++) {
    if (i === q.forced || i === q.skip) continue;
    const p = q.positions(i);
    if (!p) continue;
    const dx = p.x - q.camera.x;
    const dy = p.y - q.camera.y;
    const dz = p.z - q.camera.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (q.active.has(i) && d2 < q.keepSq) kept.push({ i, d2 });
    else if (d2 < q.enterSq) fresh.push({ i, d2 });
  }
  kept.sort((a, b) => a.d2 - b.d2);
  fresh.sort((a, b) => a.d2 - b.d2);
  for (const c of [...kept, ...fresh]) {
    if (out.size >= q.max) break;
    out.add(c.i);
  }
  return out;
}

export const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
