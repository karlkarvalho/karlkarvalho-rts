// Turns the downloaded KayKit packs (assets/source/, never committed) into the few
// files the game ships: assets/models/*.glb. What goes in is data/model_catalog.json.
//   node tools/asset-pipeline/build-models.mjs
// Fails when the result passes 15 MB, or when a name in the catalog is not in the packs.
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { dedup, mergeDocuments, prune, resample, simplify, simplifyPrimitive, unpartition, weld, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { getPixels } from 'ndarray-pixels';

const SOURCE = 'assets/source', OUT = 'assets/models', LIMIT = 15 * 1024 * 1024;
const UNIT_TRIANGLES = 950; // per character: a hundred of them share the screen of a phone
const BUILDING_TRIANGLES = 1500; // per part of a building
const catalog = JSON.parse(readFileSync('data/model_catalog.json', 'utf8'));
const io = new NodeIO();

/** Every glTF file of the packs by name; the four colours of a building have four names. */
const files = new Map();
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(gltf|glb)$/.test(e.name)) files.set(basename(e.name).replace(/\.\w+$/, ''), p);
  }
})(SOURCE);
const read = async name => {
  const p = files.get(name);
  if (!p) throw new Error(`"${name}" is not in the packs under ${SOURCE}`);
  return io.read(p);
};

/** Adds a pack's file to a document under one new node, and drops its scene. */
async function add(doc, name, as) {
  const map = mergeDocuments(doc, await read(name));
  const holder = doc.createNode(as);
  for (const scene of doc.getRoot().listScenes().slice(1)) {
    for (const n of scene.listChildren()) holder.addChild(n);
    scene.dispose();
  }
  return { holder, map };
}

const triangles = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

/** Drops things and what only they used; the library keeps loose data otherwise. */
const scrap = (...things) => things.forEach(t => t?.dispose());

async function character(spec) {
  const doc = await read(spec.from), root = doc.getRoot();
  for (const n of root.listNodes()) if (spec.drop.includes(n.getName())) n.dispose();
  const bones = new Map(root.listNodes().map(n => [n.getName(), n]));
  for (const [as, { model, slot }] of Object.entries(spec.hold)) bones.get(slot).addChild((await add(doc, model, `hold_${as}`)).holder);

  const wanted = new Map(Object.entries(spec.clips).map(([k, v]) => [v, k]));
  const sets = [...files.keys()].filter(k => k.startsWith('Rig_Medium_'));
  for (const set of sets) {
    const { holder } = await add(doc, set, 'clips');
    for (const a of root.listAnimations()) {
      if (a.getExtras().kept) continue;
      const as = wanted.get(a.getName());
      if (!as) { scrap(...a.listSamplers(), ...a.listChannels(), a); continue; }
      wanted.delete(a.getName());
      a.setName(as).setExtras({ kept: true });
      for (const c of a.listChannels()) {
        const bone = bones.get(c.getTargetNode()?.getName());
        if (bone && c.getTargetPath() !== 'scale') c.setTargetNode(bone); else scrap(c.getSampler(), c);
      }
    }
    const extra = []; holder.traverse(n => extra.push(n));
    scrap(...extra.flatMap(n => [n.getMesh(), n.getSkin(), n].filter(Boolean)));
  }
  if (wanted.size) throw new Error(`${spec.from}: no clip named ${[...wanted.keys()].join(', ')}`);
  await paint(doc, worn(spec));
  const ratio = UNIT_TRIANGLES / triangles(doc);
  await doc.transform(prune({ keepAttributes: true }), dedup(), resample(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.1 }), prune({ keepAttributes: true }), unpartition());
  return doc;
}

/** Whatever is of the catalog's hue is worn in the player's colour. */
function worn(spec) {
  const hue = { red: 0, green: 1, blue: 2 }[spec.team_hue], above = spec.team_above ?? 1.6; // how far that hue stands over the other two
  return (p, i, c) => hue !== undefined && c[hue] > 0.03 && c.every((v, k) => k === hue || c[hue] > v * above);
}

/** Heads and shields the civilizations put on the bodies above, in one file: no animations, the bodies have them. */
async function parts() {
  let all = null;
  for (const [name, spec] of Object.entries(catalog.parts)) {
    const doc = await read(spec.from), root = doc.getRoot();
    if (spec.node) {
      if (!root.listNodes().some(n => n.getName() === spec.node)) throw new Error(`${spec.from} has no part named ${spec.node}`);
      for (const n of root.listNodes()) if (n.getMesh() && n.getName() !== spec.node) n.dispose();
    }
    for (const a of root.listAnimations()) scrap(...a.listSamplers(), ...a.listChannels(), a);
    await paint(doc, worn(spec));
    await doc.transform(prune({ keepAttributes: true }), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, spec.triangles / triangles(doc)), error: 0.1 }), prune({ keepAttributes: true }));
    if (!all) { all = doc; const scene = root.listScenes()[0], holder = doc.createNode(name); for (const n of scene.listChildren()) holder.addChild(n); scene.addChild(holder); continue; }
    mergeDocuments(all, doc);
    const holder = all.createNode(name), [first, extra] = all.getRoot().listScenes();
    for (const n of extra.listChildren()) holder.addChild(n);
    extra.dispose(); first.addChild(holder);
  }
  await all.transform(dedup(), prune({ keepAttributes: true }), unpartition());
  return all;
}

/**
 * Swaps the textures, which only hold small gradients, for a colour on each vertex: one
 * material then draws everything. Parts in the player's colour are marked _TEAM and keep
 * only their light and shade.
 */
async function paint(doc, isTeam) {
  const images = new Map();
  for (const t of doc.getRoot().listTextures()) images.set(t, await getPixels(t.getImage(), t.getMimeType()));
  const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  for (const p of new Set(doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()))) {
    const px = images.get(p.getMaterial()?.getBaseColorTexture()), uv = p.getAttribute('TEXCOORD_0');
    if (!px || !uv) continue;
    const [w, h] = px.shape, n = uv.getCount(), color = new Uint16Array(n * 4), team = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const [u, v] = uv.getElement(i, []), x = Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)), y = Math.min(h - 1, Math.floor((v - Math.floor(v)) * h));
      let c = [0, 1, 2].map(k => linear(px.get(x, y, k) / 255));
      if (isTeam(p, i, c)) { team[i] = 1; const light = Math.min(1, (c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15) * 4 + 0.35); c = [light, light, light]; }
      color.set([...c, 1].map(k => Math.round(k * 65535)), i * 4);
    }
    const buffer = uv.getBuffer();
    p.setAttribute('TEXCOORD_0', null);
    p.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(color).setBuffer(buffer));
    p.setAttribute('_TEAM', doc.createAccessor().setType('SCALAR').setArray(new Float32Array(team)).setBuffer(buffer));
    p.setMaterial(null);
  }
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const m of doc.getRoot().listMaterials()) m.dispose();
}

/** Data nothing points at any more. */
function sweep(doc) {
  for (const a of doc.getRoot().listAccessors()) if (a.listParents().every(p => p.propertyType === 'Root' || p.propertyType === 'Buffer')) a.dispose();
}

/** Buildings and props in one file. */
async function town() {
  const names = [...new Set([...Object.values(catalog.buildings), ...catalog.houses].map(b => b.node)), ...catalog.props];
  const moved = new Map(); // which vertices of a mesh carry the player's colour
  let doc = null;
  for (const name of names) {
    const blue = files.has(`${name}_blue`), file = blue ? `${name}_blue` : name;
    if (!doc) { doc = await read(file); doc.getRoot().listScenes()[0].listChildren().forEach(n => n.setName(name)); }
    else doc.getRoot().listScenes()[0].addChild((await add(doc, file, name)).holder);
    if (!blue) continue;
    // The red version is the same model with the player's parts moved along the texture.
    const red = (await read(`${name}_red`)).getRoot().listMeshes().flatMap(m => m.listPrimitives());
    const nodes = []; doc.getRoot().listScenes()[0].listChildren().find(n => n.getName() === name).traverse(n => nodes.push(n));
    const mine = nodes.filter(n => n.getMesh()).flatMap(n => n.getMesh().listPrimitives());
    for (const p of mine) {
      const uv = p.getAttribute('TEXCOORD_0'), same = red.find(r => r.getAttribute('TEXCOORD_0').getCount() === uv.getCount());
      const other = same.getAttribute('TEXCOORD_0');
      moved.set(p, i => Math.abs(other.getElement(i, [])[0] - uv.getElement(i, [])[0] - 0.125) < 0.01);
    }
  }
  await paint(doc, (p, i) => moved.get(p)?.(i) ?? false);
  // The big buildings carry far more edges than a phone shows: each is brought near a budget.
  const most = new Map();
  for (const top of doc.getRoot().listScenes()[0].listChildren()) if (catalog.budgets[top.getName()]) top.traverse(n => { if (n.getMesh()) most.set(n.getMesh(), catalog.budgets[top.getName()]); });
  for (const mesh of new Set(doc.getRoot().listMeshes())) for (const p of mesh.listPrimitives()) {
    weldPrimitive(p);
    const n = p.getIndices().getCount() / 3, budget = most.get(mesh) ?? BUILDING_TRIANGLES;
    if (n > budget) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: budget / n, error: most.has(mesh) ? 0.05 : 0.02 });
  }
  await doc.transform(dedup(), prune({ keepAttributes: true }), unpartition());
  return doc;
}

await MeshoptSimplifier.ready;
mkdirSync(OUT, { recursive: true });
await Promise.all([
  ...Object.values(catalog.units).map(async u => { const d = await character(u); sweep(d); await io.write(`${OUT}/${u.file}.glb`, d); console.log(u.file, triangles(d), 'triangles'); }),
  parts().then(d => { sweep(d); return io.write(`${OUT}/unit_parts.glb`, d); }),
  town().then(d => io.write(`${OUT}/town.glb`, d)),
]);
let total = 0;
for (const f of readdirSync(OUT)) { const n = statSync(join(OUT, f)).size; total += n; console.log(f, Math.round(n / 1024), 'KB'); }
if (total > LIMIT) throw new Error(`the models take ${(total / 1048576).toFixed(1)} MB; the limit is 15`);
