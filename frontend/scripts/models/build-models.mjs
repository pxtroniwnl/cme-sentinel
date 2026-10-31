import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { center, dedup, flatten, getBounds, join as joinPrimitives, meshopt, normals, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const OUT = resolve(import.meta.dirname, "../../public/models");
const SRC = process.env.NASA_SRC ?? "/tmp/nasa-src";
const MAX_TRIS = 32000;
const MAX_BYTES = 700 * 1024;
const KEEP_MATERIAL = /solar|array|cell|shiny_panel|irosa|dish|antenna|mirror|glass|lens|reflector|transparen|wingblue/i;

const NASA = [
  { key: "terra", size: 27, label: "NASA Terra" },
  { key: "aqua", size: 17, label: "NASA Aqua" },
  { key: "aura", size: 17, label: "NASA Aura" },
  { key: "landsat", size: 10, label: "NASA Landsat 8" },
  { key: "suomi-npp", size: 9, label: "NASA Suomi NPP" },
  { key: "goes", size: 12, label: "NASA GOES-R" },
  { key: "tdrs", size: 21, label: "NASA TDRS" },
  { key: "icesat2", size: 7.5, label: "NASA ICESat-2" },
  { key: "grace", size: 3.1, label: "NASA GRACE" },
  { key: "jason", size: 5.1, label: "NASA Sentinel-6" },
  { key: "oco2", size: 9, label: "NASA OCO-2" },
  { key: "swift", size: 5.6, label: "NASA Swift" },
  { key: "geo-comsat", size: 26, label: "NASA SSL-1300" },
  { key: "cubesat", size: 0.35, label: "NASA CubeSat 2U" },
];
const RETINT = ["iss", "hubble"];

const MATERIALS = {
  body: { color: [0.8, 0.81, 0.83, 1], metal: 0.55, rough: 0.45, tint: 1 },
  foil: { color: [0.86, 0.66, 0.27, 1], metal: 0.85, rough: 0.35, tint: 1 },
  frame: { color: [0.22, 0.23, 0.25, 1], metal: 0.6, rough: 0.5, tint: 1 },
  solar: { color: [0.05, 0.09, 0.26, 1], metal: 0.35, rough: 0.22, tint: 0 },
  antenna: { color: [0.93, 0.93, 0.9, 1], metal: 0.1, rough: 0.6, tint: 0 },
  nozzle: { color: [0.3, 0.3, 0.32, 1], metal: 0.8, rough: 0.4, tint: 1 },
};

const box = (w, h, d) => {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const faces = [
    [[1, 0, 0], [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]]],
    [[-1, 0, 0], [[-x, -y, z], [-x, y, z], [-x, y, -z], [-x, -y, -z]]],
    [[0, 1, 0], [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]]],
    [[0, -1, 0], [[-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z]]],
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]],
  ];
  const pos = [], nor = [], idx = [];
  faces.forEach(([n, vs], f) => {
    vs.forEach((v) => { pos.push(...v); nor.push(...n); });
    idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  return { pos, nor, idx };
};

const cylinder = (r0, r1, h, seg = 24, caps = true) => {
  const pos = [], nor = [], idx = [];
  const slope = (r0 - r1) / h;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const l = Math.hypot(1, slope);
    pos.push(r0 * c, -h / 2, r0 * s, r1 * c, h / 2, r1 * s);
    nor.push(c / l, slope / l, s / l, c / l, slope / l, s / l);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  if (caps) {
    for (const [y, r, ny] of [[-h / 2, r0, -1], [h / 2, r1, 1]]) {
      if (r <= 0) continue;
      const base = pos.length / 3;
      pos.push(0, y, 0);
      nor.push(0, ny, 0);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        pos.push(r * Math.cos(a), y, r * Math.sin(a));
        nor.push(0, ny, 0);
      }
      for (let i = 0; i < seg; i++) {
        idx.push(...(ny > 0 ? [base, base + i + 2, base + i + 1] : [base, base + i + 1, base + i + 2]));
      }
    }
  }
  return { pos, nor, idx };
};

const rotate = ({ pos, nor, idx }, axis) => {
  const map = {
    x: ([x, y, z]) => [y, -x, z],
    z: ([x, y, z]) => [x, z, -y],
  }[axis];
  const tf = (arr) => {
    const out = [];
    for (let i = 0; i < arr.length; i += 3) out.push(...map(arr.slice(i, i + 3)));
    return out;
  };
  return { pos: tf(pos), nor: tf(nor), idx };
};

const translate = ({ pos, nor, idx }, [tx, ty, tz]) => ({
  pos: pos.map((v, i) => v + [tx, ty, tz][i % 3]),
  nor,
  idx,
});

const PARTS = {
  box: ({ size }) => box(...size),
  cyl: ({ r, r1 = r, h, axis = "y" }) => (axis === "y" ? cylinder(r, r1, h) : rotate(cylinder(r, r1, h), axis)),
};

function procedural(name, parts) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(name);
  const mats = Object.fromEntries(Object.entries(MATERIALS).map(([k, m]) => [k, doc.createMaterial(k)
    .setBaseColorFactor(m.color).setMetallicFactor(m.metal).setRoughnessFactor(m.rough)]));
  const mesh = doc.createMesh(name);
  for (const part of parts) {
    const g = translate(PARTS[part.kind](part), part.at ?? [0, 0, 0]);
    const n = g.pos.length / 3;
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.pos)).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.nor)).setBuffer(buffer))
      .setAttribute("_TINT", doc.createAccessor().setType("SCALAR").setArray(new Uint8Array(n).fill(MATERIALS[part.mat].tint * 255)).setNormalized(true).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(g.idx)).setBuffer(buffer))
      .setMaterial(mats[part.mat]);
    mesh.addPrimitive(prim);
  }
  scene.addChild(doc.createNode(name).setMesh(mesh));
  return doc;
}

const wings = (span, chord, gap, y = 0, z = 0, mat = "solar") => [
  { kind: "box", size: [span, 0.04, chord], at: [gap + span / 2, y, z], mat },
  { kind: "box", size: [span, 0.04, chord], at: [-gap - span / 2, y, z], mat },
  { kind: "cyl", r: 0.04, h: gap * 2, axis: "x", at: [0, y, z], mat: "frame" },
];

const ARCHETYPES = {
  starlink: { label: "Starlink", parts: [
    { kind: "box", size: [1.4, 0.25, 2.8], mat: "body" },
    { kind: "box", size: [1.2, 0.05, 2.4], at: [0, -0.15, 0], mat: "antenna" },
    { kind: "cyl", r: 0.03, h: 0.8, axis: "x", at: [1.1, 0.2, 0], mat: "frame" },
    { kind: "box", size: [8.1, 0.04, 2.8], at: [5.55, 0.25, 0], mat: "solar" },
  ] },
  oneweb: { label: "OneWeb", parts: [
    { kind: "box", size: [1.0, 1.3, 1.0], mat: "body" },
    { kind: "box", size: [0.8, 0.06, 0.8], at: [0, -0.68, 0], mat: "antenna" },
    ...wings(2.2, 0.9, 0.6, 0.2),
  ] },
  gnss: { label: "GNSS", parts: [
    { kind: "box", size: [2.0, 2.2, 1.8], mat: "foil" },
    { kind: "box", size: [1.6, 0.25, 1.4], at: [0, -1.22, 0], mat: "antenna" },
    { kind: "cyl", r: 0.12, h: 0.5, at: [0.5, -1.55, 0.4], mat: "antenna" },
    { kind: "cyl", r: 0.12, h: 0.5, at: [-0.5, -1.55, -0.4], mat: "antenna" },
    ...wings(5.0, 2.0, 1.2),
  ] },
  iridium: { label: "Iridium", parts: [
    { kind: "box", size: [1.1, 1.0, 3.1], mat: "body" },
    { kind: "box", size: [0.9, 0.05, 1.9], at: [0.75, -0.2, 0], mat: "antenna" },
    { kind: "box", size: [0.9, 0.05, 1.9], at: [-0.75, -0.2, 0], mat: "antenna" },
    { kind: "box", size: [3.4, 0.04, 1.0], at: [2.3, 0.6, -1.2], mat: "solar" },
    { kind: "box", size: [3.4, 0.04, 1.0], at: [-2.3, 0.6, -1.2], mat: "solar" },
  ] },
  smallsat: { label: "smallsat", parts: [
    { kind: "box", size: [0.9, 0.9, 1.1], mat: "body" },
    { kind: "cyl", r: 0.22, h: 0.35, at: [0, -0.62, 0.2], mat: "frame" },
    { kind: "box", size: [0.9, 0.04, 1.1], at: [0, 0.5, 0], mat: "solar" },
    ...wings(1.4, 0.9, 0.45),
  ] },
  "generic-sat": { label: "generic", parts: [
    { kind: "box", size: [1.8, 1.8, 2.2], mat: "foil" },
    { kind: "cyl", r: 0.7, r1: 0.05, h: 0.5, at: [0, -1.2, 0], mat: "antenna" },
    { kind: "box", size: [0.3, 0.3, 0.3], at: [0, 1.05, 0], mat: "frame" },
    ...wings(4.0, 1.6, 1.0),
  ] },
  "generic-rocket": { label: "rocket body", parts: [
    { kind: "cyl", r: 1.5, h: 9, axis: "z", mat: "body" },
    { kind: "cyl", r: 1.5, r1: 1.1, h: 1.0, axis: "z", at: [0, 0, 5.0], mat: "frame" },
    { kind: "cyl", r: 0.3, r1: 0.9, h: 1.6, axis: "z", at: [0, 0, -5.3], mat: "nozzle" },
  ] },
  "generic-debris": { label: "debris", parts: [
    { kind: "box", size: [0.7, 0.12, 0.45], mat: "body" },
    { kind: "box", size: [0.35, 0.3, 0.06], at: [0.3, 0.15, 0.2], mat: "foil" },
    { kind: "box", size: [0.5, 0.03, 0.3], at: [-0.35, 0.1, -0.15], mat: "solar" },
  ] },
};

const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

async function readPatched(io, path) {
  const glb = await readFile(path);
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
  const images = json.images ?? [];
  if (!images.some((im) => im.uri && !im.uri.startsWith("data:"))) return io.readBinary(new Uint8Array(glb));
  json.images = images.map((im) => (im.uri && !im.uri.startsWith("data:") ? { uri: PIXEL } : im));
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4) text += " ";
  const jsonBuf = Buffer.from(text);
  const rest = glb.subarray(20 + jsonLen);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonBuf.length + rest.length, 8);
  header.writeUInt32LE(jsonBuf.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return io.readBinary(new Uint8Array(Buffer.concat([header, jsonBuf, rest])));
}

function tintAttribute(doc, flatPanels = false) {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      const name = `${prim.getMaterial()?.getName() ?? ""} ${mesh.getName() ?? ""}`;
      let keep = KEEP_MATERIAL.test(name);
      if (!keep && flatPanels) {
        const ext = pos.getMax([]).map((v, i) => v - pos.getMin([])[i]).sort((a, b) => a - b);
        keep = ext[0] < 0.03 * ext[2] && ext[1] > 0.2 * ext[2];
      }
      prim.setAttribute("_TINT", doc.createAccessor().setType("SCALAR")
        .setArray(new Uint8Array(pos.getCount()).fill(keep ? 0 : 255)).setNormalized(true).setBuffer(buffer));
    }
  }
}

function scaleTo(doc, meters) {
  const b = getBounds(doc.getRoot().listScenes()[0]);
  const largest = Math.max(...b.max.map((v, i) => v - b.min[i]));
  const k = meters / largest;
  for (const node of doc.getRoot().listScenes()[0].listChildren()) {
    node.setScale(node.getScale().map((v) => v * k));
    node.setTranslation(node.getTranslation().map((v) => v * k));
  }
}

function triangles(doc) {
  let n = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    n += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
  }
  return Math.round(n);
}

async function finish(io, doc, key, info, report, quantize = true) {
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  for (const ext of doc.getRoot().listExtensionsUsed()) {
    if (ext.extensionName === "KHR_draco_mesh_compression") ext.dispose();
  }
  if (quantize) {
    await doc.transform(center({ pivot: "center" }), dedup(), prune({ keepAttributes: true }));
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  }
  const path = join(OUT, `${key}.glb`);
  await io.write(path, doc);
  const check = await io.read(path);
  const b = getBounds(check.getRoot().listScenes()[0]);
  const size = b.max.map((v, i) => v - b.min[i]);
  const off = Math.max(...b.max.map((v, i) => Math.abs(v + b.min[i]) / 2));
  const missing = check.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => !p.getAttribute("_TINT")).length;
  const bytes = (await stat(path)).size;
  report.push({ key, ...info, bytes, tris: triangles(check), size: size.map((v) => +v.toFixed(2)) });
  if (missing) throw new Error(`${key}: ${missing} primitivas sin _TINT`);
  if (off > 0.05 * Math.max(...size)) throw new Error(`${key}: no está centrado`);
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
  "draco3d.decoder": await draco3d.createDecoderModule(),
});
const only = process.argv.slice(2);
const want = (k) => only.length === 0 || only.includes(k);
const report = [];

for (const [key, a] of Object.entries(ARCHETYPES)) {
  if (!want(key)) continue;
  await finish(io, procedural(key, a.parts), key, { source: "procedural", label: a.label }, report);
}

for (const m of NASA) {
  if (!want(m.key)) continue;
  const doc = await readPatched(io, join(SRC, `${m.key}.glb`));
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  await doc.transform(dedup(), flatten(), joinPrimitives(), prune(), weld());
  for (const error of [0.004, 0.01, 0.02, 0.04]) {
    const tris = triangles(doc);
    if (tris <= MAX_TRIS * 1.1) break;
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: MAX_TRIS / tris, error }));
  }
  if (triangles(doc) > MAX_TRIS * 1.1) {
    for (const p of doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
      const textured = Boolean(p.getMaterial()?.getBaseColorTexture());
      for (const s of p.listSemantics()) {
        if (s !== "POSITION" && !(textured && s === "TEXCOORD_0")) p.setAttribute(s, null);
      }
    }
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: MAX_TRIS / triangles(doc), error: 0.01 }),
      normals({ overwrite: true }));
  }
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], quality: 80 }));
  scaleTo(doc, m.size);
  tintAttribute(doc);
  await finish(io, doc, m.key, { source: "nasa", label: m.label }, report);
}

for (const key of RETINT) {
  if (!want(key)) continue;
  const path = join(OUT, `${key}.glb`);
  const doc = await io.read(path);
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) p.setAttribute("_TINT", null);
  tintAttribute(doc, key === "hubble");
  await finish(io, doc, key, { source: "nasa", label: `NASA ${key.toUpperCase()}` }, report, false);
}

let total = 0;
for (const r of report) {
  total += r.bytes;
  const flag = r.bytes > MAX_BYTES && r.key !== "iss" ? "  ⚠ > 700 KB" : "";
  console.log(`${r.key.padEnd(16)} ${(r.bytes / 1024).toFixed(0).padStart(6)} KB ${String(r.tris).padStart(7)} tris  ${JSON.stringify(r.size)}  ${r.source}${flag}`);
}
console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);
