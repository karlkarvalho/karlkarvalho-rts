// Loads the game's models and turns them into shapes ready to be drawn in numbers. The
// rest of the client asks by unit, building or prop; which model stands for each is in
// data/model_catalog.json, and what the packs lack is put together here.

import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import catalog from '../../data/model_catalog.json';
import { BUILDING_KINDS, type BuildingKind, type GameState, type UnitKind } from '../sim/types';
import { bake, clipMove, type Figure, type Move } from './scene/figure';
import { painted } from './scene/paint';

/** What a villager can hold or carry, as the numbers the figures hide and show parts by. */
export const PARTS = { axe: 1, pick: 2, hammer: 3, hoe: 4, food: 5, wood: 6, gold: 7 } as const;

/** Those on horseback. */
export const MOUNTED: ReadonlySet<string> = new Set<UnitKind>(['knight', 'paladin', 'horseArcher']);

/** Everything the scene draws with. */
export interface Assets {
  units: Record<UnitKind, Figure>;
  /** Tiles tall, for bars and rings. */
  heights: Record<UnitKind, number>;
  buildings: Record<BuildingKind, THREE.BufferGeometry>;
  prop(name: string): THREE.BufferGeometry;
  cart: THREE.BufferGeometry; chest: THREE.BufferGeometry; bush: THREE.BufferGeometry; mine: THREE.BufferGeometry;
  tree(theme: GameState['theme'], which: 0 | 1): THREE.BufferGeometry;
}

const URLS = {
  town: new URL('../../assets/models/town.glb', import.meta.url).href,
  villager: new URL('../../assets/models/unit_villager.glb', import.meta.url).href,
  archer: new URL('../../assets/models/unit_archer.glb', import.meta.url).href,
  soldier: new URL('../../assets/models/unit_soldier.glb', import.meta.url).href,
  crossbow: new URL('../../assets/models/unit_crossbow.glb', import.meta.url).href,
  berserker: new URL('../../assets/models/unit_berserker.glb', import.meta.url).href,
};

type Paint = { color: string; team?: boolean };
/** A plain shape in one colour, set in place. */
function shape(g: THREE.BufferGeometry, p: Paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(painted(g, p.color, p.team));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
}
const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const rod = (r: number, h: number, sides = 6, top = r): THREE.BufferGeometry => new THREE.CylinderGeometry(top, r, h, sides);
const WOOD = { color: '#8a5a33' }, DARK = { color: '#5d3b22' }, IRON = { color: '#8d97a3' }, GOLD = { color: '#ffcf3d' }, HIDE = { color: '#7a4a2b' }, MANE = { color: '#3b2417' };
const group = (name: string, ...kids: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.name = name; if (kids.length) g.add(...kids); return g; };

/** Joins all the meshes of a model into one shape, in the model's own space. */
export function fuse(root: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const data: Record<'position' | 'normal' | 'color' | '_team', number[]> = { position: [], normal: [], color: [], _team: [] }, index: number[] = [];
  const home = root.matrixWorld.clone().invert(), v = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, start = data.position.length / 3, { position, normal, color, _team } = g.attributes;
    m.multiplyMatrices(home, o.matrixWorld); nm.getNormalMatrix(m);
    for (let i = 0; i < position.count; i++) {
      data.position.push(...v.fromBufferAttribute(position, i).applyMatrix4(m).toArray());
      data.normal.push(...v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize().toArray());
      data.color.push(color.getX(i), color.getY(i), color.getZ(i), 1);
      data._team.push(_team ? _team.getX(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(start + g.index.getX(i));
    else for (let i = 0; i < position.count; i++) index.push(start + i);
  });
  const out = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['color', 4], ['_team', 1]] as const) out.setAttribute(k, new THREE.Float32BufferAttribute(data[k], size));
  out.setIndex(index);
  return out;
}

/** A heap of coins, so wide. */
function coins(r: number, y: number, z: number): THREE.Mesh[] {
  return [[0, 0, 1], [0.45, 0.3, 0.6], [-0.5, 0.15, 0.62], [0.1, -0.5, 0.55], [-0.1, 0.55, 0.5]].map(([x, d, k]) => shape(new THREE.IcosahedronGeometry(r * k, 0), GOLD, x * r, y, z + d * r));
}
/** A cart full of gold behind its horse, going towards +z. */
function cart(): THREE.BufferGeometry {
  const horse = [shape(box(0.3, 0.34, 0.72), HIDE, 0, 0.62, 0.85), shape(box(0.17, 0.42, 0.2), HIDE, 0, 0.9, 1.18, 0.45), shape(box(0.17, 0.18, 0.36), HIDE, 0, 1.09, 1.36, 0.25), shape(box(0.06, 0.4, 0.12), MANE, 0, 0.98, 1.05, 0.45), shape(box(0.07, 0.36, 0.08), MANE, 0, 0.52, 0.46, 0.2), ...[[-0.1, 0.6], [0.1, 0.6], [-0.1, 1.1], [0.1, 1.1]].map(([x, z]) => shape(box(0.09, 0.48, 0.1), HIDE, x, 0.24, z))];
  const wheels = [-0.42, 0.42].flatMap(x => [shape(rod(0.3, 0.08, 12), DARK, x, 0.3, -0.35, 0, 0, Math.PI / 2), shape(rod(0.08, 0.1, 8), IRON, x, 0.3, -0.35, 0, 0, Math.PI / 2)]);
  return fuse(group('cart', ...horse, ...wheels, shape(box(0.72, 0.08, 1), WOOD, 0, 0.42, -0.35), shape(box(0.06, 0.28, 1), WOOD, 0.35, 0.58, -0.35), shape(box(0.06, 0.28, 1), WOOD, -0.35, 0.58, -0.35), shape(box(0.72, 0.28, 0.06), DARK, 0, 0.58, -0.84), shape(box(0.72, 0.28, 0.06), DARK, 0, 0.58, 0.14),
    shape(box(0.05, 0.05, 1.1), DARK, 0.2, 0.52, 0.6), shape(box(0.05, 0.05, 1.1), DARK, -0.2, 0.52, 0.6), ...coins(0.32, 0.72, -0.35)));
}
/** An open chest of gold. */
function chest(): THREE.BufferGeometry {
  return fuse(group('chest', shape(box(0.95, 0.42, 0.6), WOOD, 0, 0.21), ...[-0.34, 0.34].flatMap(x => [shape(box(0.09, 0.45, 0.64), IRON, x, 0.22), shape(box(0.09, 0.66, 0.1), IRON, x, 0.68, -0.4, -0.35)]), shape(box(0.95, 0.62, 0.09), DARK, 0, 0.68, -0.38, -0.35), shape(box(0.16, 0.18, 0.05), GOLD, 0, 0.32, 0.32), ...coins(0.24, 0.44, 0)));
}

/** Scales a shape to so many tiles across and stands it on the ground, centred. */
function fit(g: THREE.BufferGeometry, span: number): THREE.BufferGeometry {
  g.computeBoundingBox();
  const b = g.boundingBox!, k = span / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
  g.translate(-(b.min.x + b.max.x) / 2, -Math.max(b.min.y, 0), -(b.min.z + b.max.z) / 2).scale(k, k, k);
  g.computeBoundingBox();
  return g;
}

/** Changes the colours of a shape, vertex by vertex. */
function recolor(g: THREE.BufferGeometry, f: (c: THREE.Color, up: number) => void): THREE.BufferGeometry {
  const out = g.clone(), c = new THREE.Color(), a = out.attributes.color, n = out.attributes.normal;
  for (let i = 0; i < a.count; i++) { c.setRGB(a.getX(i), a.getY(i), a.getZ(i)); f(c, n.getY(i)); a.setXYZ(i, c.r, c.g, c.b); }
  return out;
}

/** Loads everything; `onProgress` hears 0 to 1. */
export async function loadAssets(onProgress: (f: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  let done = 0;
  const steps = Object.keys(URLS).length + 1;
  const load = async (url: string): Promise<GLTF> => { const g = await loader.loadAsync(url); onProgress(++done / steps); return g; };
  const [town, villager, archer, soldier, crossbow, berserker] = await Promise.all((['town', 'villager', 'archer', 'soldier', 'crossbow', 'berserker'] as const).map(k => load(URLS[k])));

  const props = new Map<string, THREE.Object3D>(town.scene.children.map(o => [o.name, o]));
  const piece = (name: string, x = 0, z = 0, size = 1, ry = 0): THREE.Object3D => {
    const o = props.get(name);
    if (!o) throw new Error(`No model named ${name} in town.glb`);
    const c = group(name, o.clone()); c.position.set(x, 0, z); c.scale.setScalar(size); c.rotation.y = ry;
    return c;
  };

  const buildings = {} as Assets['buildings'];
  const stats = catalog.buildings as Record<string, { node: string; span: number }>;
  for (const kind of BUILDING_KINDS) {
    if (kind === 'farm') { buildings.farm = farm(); continue; }
    const { node, span } = stats[kind === 'townCenter' ? 'town_center' : kind], parts = [piece(node)];
    if (kind === 'townCenter') parts.push(piece('barrel', 0.6, 0.35, 1.1), piece('crate_A_small', 0.62, 0.15, 1.1));
    if (kind === 'stable') parts.push(piece('fence_wood_straight', 0.75, 0.1, 0.45, Math.PI / 2), piece('sack', 0.6, 0.55, 1.3), piece('wheelbarrow', -0.62, 0.45, 1.1, 0.6));
    buildings[kind] = fit(fuse(group(kind, ...parts)), span);
  }

  const made = new Map<string, THREE.BufferGeometry>();
  const prop = (name: string): THREE.BufferGeometry => {
    let g = made.get(name);
    if (!g) made.set(name, g = fuse(piece(name)));
    return g;
  };
  const trees = [fit(prop('tree_single_A').clone(), 1), fit(prop('tree_single_B').clone(), 1.05)] as const;
  const themed = (theme: GameState['theme'], g: THREE.BufferGeometry, which: number): THREE.BufferGeometry => theme === 'meadow' ? g : recolor(g, (c, up) => {
    if (c.g <= c.r) return; // the trunk
    if (theme === 'autumn') c.set(which ? '#d9722b' : '#c9962f').multiplyScalar(0.7 + c.g * 0.6);
    else if (up > 0.25) c.set('#eef4fa');
  });
  const seasons = new Map<string, THREE.BufferGeometry>();

  const units = {
    villager: villagerFigure(villager, piece), archer: figureOf(archer),
    spearman: spearman(soldier), ram: ram(), catapult: catapult(props.get('building_tower_catapult')!),
    knight: rider(soldier, { hide: HIDE, mane: MANE, strike: 'slash' }), paladin: rider(soldier, { hide: { color: '#efe9dc' }, mane: { color: '#cfc4ae' }, strike: 'slash', armour: true }),
    horseArcher: rider(archer, { hide: { color: '#4a3a33' }, mane: { color: '#1e1714' }, strike: 'attack' }),
    crossbow: figureOf(crossbow), berserker: berserk(berserker),
  };
  onProgress(1);
  return {
    units, heights: { villager: 1.15, archer: 1.2, spearman: 1.25, knight: 1.75, ram: 1.1, catapult: 1.2, crossbow: 1.2, berserker: 1.35, paladin: 1.8, horseArcher: 1.75 },
    buildings, prop, cart: cart(), chest: chest(), bush: bush(), mine: mine(prop),
    tree(theme, which) {
      const k = theme + which;
      let g = seasons.get(k);
      if (!g) seasons.set(k, g = themed(theme, trees[which], which));
      return g;
    },
  };
}

const LOOPS = new Set(['idle', 'walk', 'run', 'chop', 'mine', 'build', 'farm', 'pick', 'sit']);
function movesOf(root: THREE.Object3D, clips: THREE.AnimationClip[], names: readonly string[]): Record<string, Move> {
  return Object.fromEntries(names.map(n => {
    const c = clips.find(x => x.name === n);
    if (!c) throw new Error(`No animation named ${n}`);
    return [n, clipMove(root, c, LOOPS.has(n))];
  }));
}
/** The northerner, in a cloak and a belt of his player's colour: his own clothes are all fur. */
function berserk(g: GLTF): Figure {
  const root = clone(g.scene), cloth = { color: '#fff', team: true };
  root.getObjectByName('chest')!.add(shape(box(0.95, 1.15, 0.07), cloth, 0, -0.15, -0.5, 0.14), shape(box(1.02, 0.2, 0.75), cloth, 0, 0.36, -0.1));
  root.getObjectByName('hips')!.add(shape(box(0.4, 0.55, 0.07), cloth, 0, -0.12, 0.42));
  return figureOf({ scene: root, animations: g.animations });
}
function figureOf(g: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }): Figure { const root = clone(g.scene); return bake(root, movesOf(root, g.animations, ['idle', 'walk', 'attack', 'death'])); }

function villagerFigure(g: GLTF, piece: (name: string, x?: number, z?: number, size?: number) => THREE.Object3D): Figure {
  const hand = g.scene.getObjectByName('handslotr')!, back = g.scene.getObjectByName('chest')!;
  const handle = (): THREE.Mesh => shape(rod(0.05, 1), WOOD, 0, 0.3);
  hand.add(
    group('pick', handle(), shape(box(0.75, 0.1, 0.1), IRON, 0, 0.75), shape(new THREE.ConeGeometry(0.07, 0.25, 4), IRON, 0.48, 0.72, 0, 0, 0, -1.9)),
    group('hammer', shape(rod(0.05, 0.6), WOOD, 0, 0.15), shape(box(0.4, 0.22, 0.22), IRON, 0, 0.5)),
    group('hoe', handle(), shape(box(0.1, 0.32, 0.3), IRON, 0.12, 0.72)),
  );
  const load = (name: string, o: THREE.Object3D, y: number): THREE.Group => { const c = group(name, o); c.position.set(0, y, -0.55); return c; };
  back.add(
    load('food', piece('sack', 0, 0, 2.6), -0.1),
    load('wood', piece('resource_lumber', 0, 0, 1.7), 0.1),
    load('gold', group('ore', shape(new THREE.DodecahedronGeometry(0.3), GOLD, -0.14, 0.25), shape(new THREE.DodecahedronGeometry(0.24), GOLD, 0.2, 0.2)), 0),
  );
  const clips = Object.keys(catalog.units.villager.clips);
  return bake(g.scene, movesOf(g.scene, g.animations, clips), { hold_axe: PARTS.axe, pick: PARTS.pick, hammer: PARTS.hammer, hoe: PARTS.hoe, food: PARTS.food, wood: PARTS.wood, gold: PARTS.gold });
}

function spearman(g: GLTF): Figure {
  const root = clone(g.scene);
  root.getObjectByName('hold_sword')!.removeFromParent();
  root.getObjectByName('handslotr')!.add(shape(rod(0.05, 2.9), WOOD, 0, 0.5), shape(new THREE.ConeGeometry(0.13, 0.42, 4), IRON, 0, 2.1), shape(box(0.05, 0.3, 0.42), { color: '#fff', team: true }, 0, 1.65, 0.22));
  return bake(root, movesOf(root, g.animations, ['idle', 'walk', 'attack', 'death']));
}

/** A soldier on a horse of plain shapes: sitting still from the waist down, the arms his own. `armour` dresses the horse for war. */
function rider(g: GLTF, { hide: HIDE, mane: MANE, strike, armour = false }: { hide: Paint; mane: Paint; strike: 'slash' | 'attack'; armour?: boolean }): Figure {
  const rider = clone(g.scene), saddle = group('saddle', rider), S = 1.15;
  saddle.position.set(0, 0.95 * S, -0.1);
  const leg = (x: number, z: number): THREE.Group => { const l = group('leg', shape(box(0.26, 0.85, 0.28), HIDE, 0, -0.4), shape(box(0.28, 0.2, 0.32), MANE, 0, -0.86)); l.position.set(x, 1, z); return l; };
  const legs = [leg(-0.3, 0.75), leg(0.3, 0.75), leg(-0.3, -0.75), leg(0.3, -0.75)];
  const neck = group('neck', shape(box(0.36, 0.95, 0.46), HIDE, 0, 0.35, 0.12, 0.45), shape(box(0.34, 0.38, 0.8), HIDE, 0, 0.85, 0.52, 0.25), shape(box(0.12, 0.95, 0.3), MANE, 0, 0.5, -0.12, 0.45), shape(box(0.36, 0.2, 0.3), { color: '#4b2d1a' }, 0, 0.74, 0.85, 0.25));
  neck.position.set(0, 1.55, 0.85);
  if (armour) neck.add(shape(box(0.4, 0.44, 0.5), GOLD, 0, 0.93, 0.5, 0.25), shape(new THREE.ConeGeometry(0.1, 0.42, 5), { color: '#fff', team: true }, 0, 1.25, 0.32, -0.2), shape(box(0.42, 0.7, 0.52), { color: '#fff', team: true }, 0, 0.22, 0.12, 0.45));
  const tail = group('tail', shape(box(0.18, 0.8, 0.18), MANE, 0, -0.35)); tail.position.set(0, 1.6, -1.08);
  const body = group('body', shape(box(0.85, 0.8, 2.05), HIDE, 0, 1.35), shape(box(0.96, 0.62, 1.1), { color: '#fff', team: true }, 0, 1.36, -0.12), shape(box(0.6, 0.12, 0.7), DARK, 0, 1.78, -0.1), neck, tail, saddle);
  if (armour) body.add(shape(box(1, 0.95, 2.12), { color: '#fff', team: true }, 0, 1.12, 0), shape(box(1.03, 0.1, 2.15), GOLD, 0, 0.66, 0));
  const root = group('knight', body, ...legs); root.scale.setScalar(S);
  const lower = (b: string): boolean => /hips|leg|foot|toes|root/.test(b), clip = (n: string): THREE.AnimationClip => g.animations.find(c => c.name === n)!;
  const sit = clipMove(rider, clip('sit'), true, lower), still = clipMove(rider, clip('idle'), true, b => !lower(b)), slash = clipMove(rider, clip(strike), false, b => !lower(b));
  const move = (seconds: number, loop: boolean, gait: number, upper: Move, extra?: (f: number) => void): Move => ({
    seconds, loop, pose(t) {
      // Both of the rider's halves at once: one mixer would undo the other, so the legs come last.
      upper.pose(upper.loop ? t % upper.seconds : t);
      const arms = snapshot(rider, b => !lower(b));
      sit.pose(0); restore(arms);
      const w = t / seconds * Math.PI * 2;
      legs.forEach((l, i) => { l.rotation.x = Math.sin(w + (i % 3 === 0 ? 0 : Math.PI)) * gait; });
      body.position.y = Math.abs(Math.sin(w)) * gait * 0.18; body.rotation.set(Math.sin(w) * gait * 0.06, 0, 0); root.rotation.z = 0; root.position.y = 0;
      neck.rotation.x = Math.sin(w) * 0.07; tail.rotation.x = 0.35 + Math.sin(w) * 0.18;
      extra?.(t / seconds);
    },
  });
  return bake(root, {
    idle: move(1.6, true, 0, still), walk: move(0.55, true, 0.75, still), attack: move(slash.seconds, false, 0.1, slash),
    death: move(0.9, false, 0.2, still, f => { const e = f * f; root.rotation.z = e * 1.45; root.position.y = e * 0.5; }),
  });
}
type Still = { o: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[];
function snapshot(root: THREE.Object3D, keep: (bone: string) => boolean): Still { const out: Still = []; root.traverse(o => { if (o instanceof THREE.Bone && keep(o.name)) out.push({ o, q: o.quaternion.clone(), p: o.position.clone() }); }); return out; }
function restore(s: Still): void { for (const { o, q, p } of s) { o.quaternion.copy(q); o.position.copy(p); } }

const wheel = (r: number, x: number, z: number): THREE.Group => { const w = group('wheel', shape(rod(r, 0.16, 8), DARK, 0, 0, 0, 0, 0, Math.PI / 2), shape(rod(r * 0.35, 0.2, 6), IRON, 0, 0, 0, 0, 0, Math.PI / 2), shape(box(0.18, r * 1.7, 0.08), WOOD)); w.position.set(x, r, z); return w; };
/** Moves for an engine on wheels, whose working part swings or slides. */
function engine(root: THREE.Object3D, wheels: THREE.Object3D[], attack: number, work: (f: number) => void): Record<string, Move> {
  const at = (seconds: number, loop: boolean, turn: number, w: (f: number) => void): Move => ({ seconds, loop, pose(t) { const f = t / seconds; for (const x of wheels) x.rotation.x = f * turn; root.rotation.z = 0; root.position.y = 0; w(f); } });
  return { idle: at(0.1, true, 0, () => work(0)), walk: at(1.2, true, Math.PI, () => work(0)), attack: at(attack, false, 0, work), death: at(0.7, false, 0, f => { root.rotation.z = f * f * 0.5; root.position.y = -f * f * 0.5; }) };
}

function ram(): Figure {
  const wheels = [wheel(0.32, -0.62, 0.7), wheel(0.32, 0.62, 0.7), wheel(0.32, -0.62, -0.7), wheel(0.32, 0.62, -0.7)];
  const log = group('log', shape(rod(0.2, 2.5, 8), WOOD, 0, 0.75, 0.15, Math.PI / 2), shape(new THREE.ConeGeometry(0.28, 0.5, 6), IRON, 0, 0.75, 1.6, Math.PI / 2));
  const posts = [[-0.5, 0.8], [0.5, 0.8], [-0.5, -0.8], [0.5, -0.8]].map(([x, z]) => shape(box(0.12, 1.2, 0.12), DARK, x, 0.85, z));
  const roof = [-1, 1].map(k => shape(box(0.85, 0.1, 2.1), WOOD, k * 0.34, 1.62, 0, 0, 0, -k * 0.6));
  const root = group('ram', shape(box(1.1, 0.16, 2), WOOD, 0, 0.36), ...posts, ...roof, shape(box(0.16, 0.12, 2.16), { color: '#fff', team: true }, 0, 1.88), ...wheels, log);
  return bake(root, engine(root, wheels, 0.9, f => { log.position.z = f < 0.45 ? -f * 1.1 : f < 0.6 ? -0.5 + (f - 0.45) / 0.15 * 1.05 : 0.55 * (1 - (f - 0.6) / 0.4); }));
}

/** The pack's tower catapult, taken off its tower and set on wheels. */
function catapult(tower: THREE.Object3D): Figure {
  const parts: THREE.Object3D[] = []; tower.updateMatrixWorld(true);
  tower.traverse(o => { if (o instanceof THREE.Mesh) parts.push(o); });
  const box3 = (o: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(o);
  const [arm, frame] = parts.filter(o => box3(o).min.y > 1).sort((a, b) => box3(b).max.y - box3(a).max.y);
  const wheels = [wheel(0.34, -0.72, 0.6), wheel(0.34, 0.72, 0.6), wheel(0.34, -0.72, -0.6), wheel(0.34, 0.72, -0.6)];
  const put = (o: THREE.Object3D | undefined, k: number): THREE.Object3D => { const c = new THREE.Group(); if (o) { const m = o.clone(); o.matrixWorld.decompose(m.position, m.quaternion, m.scale); m.position.y -= 1.28; c.add(m); } c.scale.setScalar(k); return c; };
  const base = put(frame, 2), spoon = put(arm, 2), pivot = group('arm');
  const at = spoon.children[0]?.position.clone().multiplyScalar(2) ?? new THREE.Vector3();
  pivot.position.copy(at); spoon.position.sub(at); pivot.add(spoon);
  const top = group('top', base, pivot); top.position.y = 0.42;
  const root = group('catapult', shape(box(1.2, 0.18, 1.9), WOOD, 0, 0.4), shape(box(1.26, 0.1, 0.3), { color: '#fff', team: true }, 0, 0.45, 0.85), ...wheels, top);
  return bake(root, engine(root, wheels, 1.4, f => { pivot.rotation.x = f < 0.12 ? f / 0.12 * 1.2 : 1.2 * (1 - (f - 0.12) / 0.88); }));
}

function farm(): THREE.BufferGeometry {
  const g = group('farm', shape(box(2.8, 0.08, 2.8), { color: '#7d5533' }, 0, 0.04));
  for (let r = 0; r < 5; r++) {
    g.add(shape(box(2.5, 0.1, 0.2), { color: '#65422a' }, 0, 0.1, -1.1 + r * 0.55));
    for (let i = 0; i < 9; i++) g.add(shape(new THREE.ConeGeometry(0.11, 0.42 + ((i * 7 + r * 3) % 4) * 0.04, 4), { color: (i + r) % 3 ? '#efc04a' : '#d9a236' }, -1.15 + i * 0.29, 0.34, -1.1 + r * 0.55, 0, i));
  }
  for (const [x, z] of [[-1.36, -1.36], [1.36, -1.36], [-1.36, 1.36], [1.36, 1.36]]) g.add(shape(box(0.1, 0.5, 0.1), WOOD, x, 0.25, z));
  return fuse(g);
}

function bush(): THREE.BufferGeometry {
  const g = group('bush'), leaf = (r: number, x: number, y: number, z: number, c: string): void => { g.add(shape(new THREE.IcosahedronGeometry(r, 1), { color: c }, x, y, z)); };
  leaf(0.34, 0, 0.28, 0, '#3f8f3a'); leaf(0.25, 0.26, 0.2, 0.14, '#4aa043'); leaf(0.26, -0.24, 0.22, -0.1, '#377f35'); leaf(0.2, -0.06, 0.2, 0.3, '#52ab49');
  for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.3 + (i % 3) * 0.06; g.add(shape(new THREE.OctahedronGeometry(0.065), { color: '#e5304a' }, Math.cos(a) * r, 0.24 + (i % 4) * 0.09, Math.sin(a) * r)); }
  return fuse(g);
}

function mine(prop: (name: string) => THREE.BufferGeometry): THREE.BufferGeometry {
  const g = group('mine'), rock = (name: string, k: number, x: number, z: number, ry: number): void => { const m = new THREE.Mesh(prop(name)); m.scale.setScalar(k); m.position.set(x, 0, z); m.rotation.y = ry; g.add(m); };
  rock('rock_single_E', 3.6, 0, 0, 0.4); rock('rock_single_C', 3.2, -0.4, 0.3, 1.5); rock('rock_single_D', 3.4, 0.42, -0.25, 2.2);
  for (const [x, y, z, r] of [[0.05, 0.62, 0.1, 0.24], [-0.4, 0.5, 0.42, 0.19], [0.5, 0.42, -0.02, 0.2], [0.2, 0.22, 0.52, 0.17], [-0.2, 0.42, -0.42, 0.18]]) g.add(shape(new THREE.OctahedronGeometry(r), GOLD, x, y, z, x * 3, z * 4));
  return fuse(g);
}
