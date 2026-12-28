// Loads the game's models and turns them into shapes ready to be drawn in numbers. The
// rest of the client asks by unit, building or prop; which model stands for each is in
// data/model_catalog.json, and what the packs lack is put together here.

import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import catalog from '../../data/model_catalog.json';
import { BUILDING_KINDS, type BuildingKind, type Civ, type GameState, type UnitKind } from '../sim/types';
import { bake, clipMove, type Figure, type Move } from './scene/figure';
import { painted } from './scene/paint';

/** What a villager can hold or carry, as the numbers the figures hide and show parts by. */
export const PARTS = { axe: 1, pick: 2, hammer: 3, hoe: 4, food: 5, wood: 6, gold: 7 } as const;

/** Those on horseback. */
export const MOUNTED: ReadonlySet<string> = new Set<UnitKind>(['knight', 'paladin', 'horseArcher']);

type Vec3 = readonly [number, number, number];
/** Everything the scene draws with. */
export interface Assets {
  units: Record<UnitKind, Figure>;
  /** A kind of unit as a civilization dresses it; the ordinary one when it has no look of its own, or is not known. */
  dressed(kind: UnitKind, civ: Civ | null | undefined): Figure;
  /** Tiles tall, for bars and rings. */
  heights: Record<UnitKind, number>;
  buildings: Record<BuildingKind, THREE.BufferGeometry>;
  /** Every house there is, in the catalogue's order; the first is the one in the menus. */
  houses: readonly THREE.BufferGeometry[];
  prop(name: string): THREE.BufferGeometry;
  /** The mill without its sails, the sails round their own middle, and where that middle is. */
  mill: { body: THREE.BufferGeometry; sails: THREE.BufferGeometry; hub: Vec3 };
  cart: THREE.BufferGeometry; chest: THREE.BufferGeometry; bush: THREE.BufferGeometry; mine: THREE.BufferGeometry;
  /** A tree of the catalogue's, dressed for the kind of map. */
  tree(theme: GameState['theme'], which: number): THREE.BufferGeometry;
}

const URLS = {
  town: new URL('../../assets/models/town.glb', import.meta.url).href,
  villager: new URL('../../assets/models/unit_villager.glb', import.meta.url).href,
  archer: new URL('../../assets/models/unit_archer.glb', import.meta.url).href,
  soldier: new URL('../../assets/models/unit_soldier.glb', import.meta.url).href,
  crossbow: new URL('../../assets/models/unit_crossbow.glb', import.meta.url).href,
  berserker: new URL('../../assets/models/unit_berserker.glb', import.meta.url).href,
  parts: new URL('../../assets/models/unit_parts.glb', import.meta.url).href,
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
/** A rounded lump of so many sides. */
const lump = (w: number, h: number, l: number): THREE.BufferGeometry => new THREE.SphereGeometry(1, 8, 4).rotateX(Math.PI / 2).scale(w, h, l);
/** A horse standing, going towards +z, in the pieces that move. */
function horse(hide: Paint, mane: Paint): { body: THREE.Group; neck: THREE.Group; tail: THREE.Group; legs: THREE.Group[] } {
  const leg = (x: number, z: number, hind: boolean): THREE.Group => { const l = group('leg', shape(trunk(0.09, 0.5, 6, hind ? 0.2 : 0.16), hide, 0, -0.18, hind ? -0.03 : 0, hind ? 0.16 : 0), shape(trunk(0.065, 0.42, 5, 0.085), hide, 0, -0.62, hind ? -0.07 : 0), shape(trunk(0.12, 0.15, 6, 0.09), mane, 0, -0.89, hind ? -0.07 : 0.01)); l.position.set(x, 1, z); return l; };
  const legs = [leg(-0.25, 0.72, false), leg(0.25, 0.72, false), leg(-0.25, -0.72, true), leg(0.25, -0.72, true)];
  const neck = group('neck', shape(trunk(0.31, 1.05, 7, 0.17), hide, 0, 0.34, 0.12, 0.5), shape(lump(0.18, 0.21, 0.27), hide, 0, 0.86, 0.42, 0.35), shape(rod(0.17, 0.5, 6, 0.11), hide, 0, 0.74, 0.7, Math.PI / 2 + 0.4), shape(lump(0.12, 0.11, 0.12), mane, 0, 0.64, 0.92, 0.4),
    shape(box(0.09, 0.95, 0.24), mane, 0, 0.5, -0.1, 0.5), shape(box(0.1, 0.12, 0.26), mane, 0, 1.03, 0.44, 0.4), ...[-0.1, 0.1].flatMap(x => [shape(new THREE.ConeGeometry(0.055, 0.2, 4), hide, x, 1.1, 0.32, -0.1), shape(box(0.04, 0.06, 0.06), { color: '#17120e' }, x * 1.65, 0.9, 0.54)]));
  neck.position.set(0, 1.55, 0.85);
  const tail = group('tail', shape(trunk(0.05, 0.85, 5, 0.11), mane, 0, -0.38)); tail.position.set(0, 1.6, -1.02);
  return { body: group('body', shape(lump(0.4, 0.42, 1.05), hide, 0, 1.36), shape(lump(0.38, 0.46, 0.44), hide, 0, 1.38, 0.68), shape(lump(0.41, 0.46, 0.5), hide, 0, 1.42, -0.62), neck, tail), neck, tail, legs };
}
/** The horse at the stable's door. */
function mount(x: number, z: number): THREE.Object3D { const h = horse(HIDE, MANE), g = group('mount', h.body, ...h.legs); g.scale.setScalar(0.24); g.position.set(x, 0.02, z); g.rotation.y = 0.9; return g; }
/** A cart full of gold behind its horse, going towards +z. */
function cart(): THREE.BufferGeometry {
  const h = horse(HIDE, MANE), stride = [0.35, -0.3, -0.3, 0.35]; h.legs.forEach((l, i) => { l.rotation.x = stride[i]; });
  const beast = group('horse', h.body, ...h.legs); beast.scale.setScalar(0.46); beast.position.set(0, 0.03, 0.88);
  const wheels = [-0.42, 0.42].flatMap(x => [shape(rod(0.3, 0.08, 12), DARK, x, 0.3, -0.35, 0, 0, Math.PI / 2), shape(rod(0.08, 0.1, 8), IRON, x, 0.3, -0.35, 0, 0, Math.PI / 2)]);
  return fuse(group('cart', beast, ...wheels, shape(box(0.72, 0.08, 1), WOOD, 0, 0.42, -0.35), shape(box(0.06, 0.28, 1), WOOD, 0.35, 0.58, -0.35), shape(box(0.06, 0.28, 1), WOOD, -0.35, 0.58, -0.35), shape(box(0.72, 0.28, 0.06), DARK, 0, 0.58, -0.84), shape(box(0.72, 0.28, 0.06), DARK, 0, 0.58, 0.14),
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
  const [town, villager, archer, soldier, crossbow, berserker, parts] = await Promise.all((['town', 'villager', 'archer', 'soldier', 'crossbow', 'berserker', 'parts'] as const).map(k => load(URLS[k])));

  const props = new Map<string, THREE.Object3D>(town.scene.children.map(o => [o.name, o]));
  const piece = (name: string, x = 0, z = 0, size = 1, ry = 0): THREE.Object3D => {
    const o = props.get(name);
    if (!o) throw new Error(`No model named ${name} in town.glb`);
    const c = group(name, o.clone()); c.position.set(x, 0, z); c.scale.setScalar(size); c.rotation.y = ry;
    return c;
  };

  const houses = catalog.houses.map(h => fit(fuse(piece(h.node)), h.span)), buildings = { house: houses[0] } as Assets['buildings'];
  const stats = catalog.buildings as Record<string, { node: string; span: number }>;
  for (const kind of BUILDING_KINDS) {
    if (kind === 'house') continue;
    if (kind === 'farm') { buildings.farm = farm(); continue; }
    const { node, span } = stats[kind === 'townCenter' ? 'town_center' : kind], parts = [piece(node)];
    if (kind === 'townCenter') parts.push(piece('barrel', 0.6, 0.35, 1.1), piece('crate_A_small', 0.62, 0.15, 1.1));
    if (kind === 'stable') parts.push(piece('fence_wood_straight', 0.75, 0.1, 0.45, Math.PI / 2), piece('fence_wood_straight', 0.52, 0.62, 0.45), mount(0.5, 0.28), piece('wheelbarrow', -0.62, 0.45, 1.1, 0.6));
    buildings[kind] = fit(fuse(group(kind, ...parts)), span);
  }

  const made = new Map<string, THREE.BufferGeometry>();
  const prop = (name: string): THREE.BufferGeometry => {
    let g = made.get(name);
    if (!g) made.set(name, g = fuse(piece(name)));
    return g;
  };
  const own: Record<string, () => THREE.BufferGeometry> = { pine: () => fit(pine(), 1), oak: () => fit(oak(), 1.05) };
  const themed = (theme: GameState['theme'], g: THREE.BufferGeometry, pines: boolean): THREE.BufferGeometry => theme === 'meadow' ? g : recolor(g, (c, up) => {
    if (c.g <= c.r) return; // the trunk
    if (theme === 'autumn') c.set(pines ? '#c9962f' : '#d9722b').multiplyScalar(0.7 + c.g * 0.6);
    else if (up > 0.25) c.set('#eef4fa');
  });
  const seasons = new Map<string, THREE.BufferGeometry>();

  /** Those who may dress otherwise: the body each is made from, and how. */
  const people = {
    villager: { from: villager, make: g => villagerFigure(g, piece) }, archer: { from: archer, make: figureOf }, spearman: { from: soldier, make: spearman },
    knight: { from: soldier, make: g => rider(g, { hide: HIDE, mane: MANE, strike: 'slash' }) }, horseArcher: { from: archer, make: g => rider(g, { hide: { color: '#4a3a33' }, mane: { color: '#1e1714' }, strike: 'attack' }) },
  } satisfies Partial<Record<UnitKind, { from: Model; make(g: Model): Figure }>>;
  const units = {
    ...Object.fromEntries(Object.entries(people).map(([k, p]) => [k, p.make(p.from)])) as Record<keyof typeof people, Figure>,
    ram: ram(), catapult: catapult(props.get('building_tower_catapult')!), paladin: rider(soldier, { hide: { color: '#efe9dc' }, mane: { color: '#cfc4ae' }, strike: 'slash', armour: true }),
    crossbow: figureOf(crossbow), berserker: berserk(berserker),
  };
  const wardrobe = new Map<string, THREE.Object3D>(parts.scene.children.map(o => [o.name, o])), dressed = new Map<string, Figure>(), looks = catalog.civs as Partial<Record<Civ, Partial<Record<UnitKind, Wear>>>>;
  onProgress(1);
  return {
    units, heights: { villager: 1.15, archer: 1.2, spearman: 1.25, knight: 1.75, ram: 1.1, catapult: 1.2, crossbow: 1.2, berserker: 1.35, paladin: 1.8, horseArcher: 1.75 },
    dressed(kind, civ) {
      const look = civ ? looks[civ]?.[kind] : undefined, p = people[kind as keyof typeof people] as { from: Model; make(g: Model): Figure } | undefined; if (!look || !p) return units[kind];
      const k = `${civ} ${kind}`; let f = dressed.get(k);
      if (!f) dressed.set(k, f = p.make(wear(p.from, look, wardrobe)));
      return f;
    },
    buildings, houses, prop, mill: mill(piece('building_windmill')), cart: cart(), chest: chest(), bush: bush(), mine: mine(prop),
    tree(theme, which) {
      const k = theme + which;
      let g = seasons.get(k);
      if (!g) {
        const { node, bare, tall } = catalog.trees[which] as { node: string; bare?: string; tall?: number };
        seasons.set(k, g = themed(theme, own[node]?.() ?? packTree(prop(theme !== 'meadow' && bare ? bare : node), tall!), node === 'pine'));
      }
      return g;
    },
  };
}

/** The pack's mill in two parts, so that its sails can turn. */
function mill(whole: THREE.Object3D): Assets['mill'] {
  whole.updateMatrixWorld(true);
  let fan: THREE.Object3D | null = null; whole.traverse(o => { if (/fan/.test(o.name)) fan ??= o; });
  if (!fan) throw new Error('The mill in town.glb has no sails');
  const found: THREE.Object3D = fan, hub = found.getWorldPosition(new THREE.Vector3()), sails = fuse(found); found.removeFromParent();
  return { body: fuse(whole), sails, hub: [hub.x, hub.y, hub.z] };
}

const LOOPS = new Set(['idle', 'walk', 'run', 'chop', 'mine', 'build', 'farm', 'pick', 'sit', 'cheer']);
function movesOf(root: THREE.Object3D, clips: THREE.AnimationClip[], names: readonly string[]): Record<string, Move> {
  return Object.fromEntries(names.map(n => {
    const c = clips.find(x => x.name === n);
    if (!c) throw new Error(`No animation named ${n}`);
    const move = clipMove(root, c, LOOPS.has(n));
    return [n, n === 'cheer' ? armsUp(root, move) : move];
  }));
}
/** The pack's cheer is lost on a phone: this one throws both arms up, one after the other, and the weapon with them. */
function armsUp(root: THREE.Object3D, move: Move): Move {
  const from = new THREE.Vector3(), to = new THREE.Vector3(), turn = new THREE.Quaternion(), was = new THREE.Quaternion(), over = new THREE.Quaternion();
  /** Points a bone at the next one this way; without a next one, what it holds. */
  const aim = (bone: string, next: string | null, x: number, y: number): void => {
    const b = root.getObjectByName(bone), n = next === null ? null : root.getObjectByName(next); if (!b?.parent || n === undefined) throw new Error(`No arm bone named ${bone}`);
    root.updateMatrixWorld(true); b.getWorldQuaternion(was);
    if (n) { b.getWorldPosition(from); n.getWorldPosition(to); to.sub(from).normalize(); } else to.set(0, 1, 0).applyQuaternion(was);
    b.parent.getWorldQuaternion(over);
    // Turned in the body's own directions, whichever way it faces.
    const face = root.getWorldQuaternion(new THREE.Quaternion());
    turn.setFromUnitVectors(to, new THREE.Vector3(x, y, 0.15).normalize().applyQuaternion(face)); b.quaternion.copy(over.invert().multiply(turn).multiply(was));
  };
  return { ...move, pose(t) {
    move.pose(t); const beat = t / move.seconds * Math.PI * 2 * Math.max(1, Math.round(move.seconds / 0.7));
    for (const [side, x, k] of [['l', 1, 0], ['r', -1, Math.PI]] as const) { const out = 0.75 + 0.3 * Math.sin(beat + k); aim(`upperarm${side}`, `lowerarm${side}`, x * out, 1); aim(`lowerarm${side}`, `wrist${side}`, x * out * 0.4, 1); if (side === 'r') aim('handslotr', null, x * out * 0.3, 1); }
  } };
}
/** The northerner, in a cloak and a belt of his player's colour: his own clothes are all fur. */
function berserk(g: GLTF): Figure {
  const root = clone(g.scene), cloth = { color: '#fff', team: true };
  root.getObjectByName('chest')!.add(shape(box(0.95, 1.15, 0.07), cloth, 0, -0.15, -0.5, 0.14), shape(box(1.02, 0.2, 0.75), cloth, 0, 0.36, -0.1));
  root.getObjectByName('hips')!.add(shape(box(0.4, 0.55, 0.07), cloth, 0, -0.12, 0.42));
  return figureOf({ scene: root, animations: g.animations });
}

/** What a civilization changes in a body, by the names of data/model_catalog.json. */
interface Wear { head?: string; hat?: string; shield?: string }
/** A body with another head, hat or shield. The head comes from another of the pack's people, whose bones are the same. */
function wear(g: Model, look: Wear, wardrobe: ReadonlyMap<string, THREE.Object3D>): Model {
  const root = clone(g.scene), take = (name: string): THREE.Object3D => { const o = wardrobe.get(name); if (!o) throw new Error(`No part named ${name} in unit_parts.glb`); return o; };
  if (look.head) {
    const old: THREE.Object3D[] = [], bone = root.getObjectByName('head')!; root.traverse(o => { if (/_(Head|Helmet|HelmetVisor|Mask)$/.test(o.name)) old.push(o); }); for (const o of old) o.removeFromParent();
    let found: THREE.SkinnedMesh | undefined; take(look.head).traverse(o => { if (o instanceof THREE.SkinnedMesh) found = o; });
    const at = found?.skeleton.bones.findIndex(b => /^head(_\d+)?$/.test(b.name)) ?? -1; if (!found || at < 0) throw new Error(`${look.head} is not a head`);
    // Modelled where a standing body has it; from the bone it sits on, it follows every nod.
    const from = found.skeleton.boneInverses[at], head = found.geometry.clone().applyMatrix4(from); head.deleteAttribute('skinIndex'); head.deleteAttribute('skinWeight');
    bone.add(new THREE.Mesh(head));
    for (const h of look.hat ? HATS[look.hat]() : []) { h.updateMatrix(); bone.add(new THREE.Mesh(h.geometry.applyMatrix4(h.matrix).applyMatrix4(from))); }
  }
  if (look.shield) { const held = root.getObjectByName('hold_shield')!; held.clear(); held.add(take(look.shield).clone()); }
  return { scene: root, animations: g.animations };
}
/** Hats, where the head of a standing body is. */
const HATS: Record<string, () => THREE.Mesh[]> = {
  turban: () => [shape(new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.53, 0.36, 0.53), { color: '#efe6d2' }, 0, 2.02, -0.03), shape(new THREE.TorusGeometry(0.47, 0.13, 3, 9).rotateX(Math.PI / 2), { color: '#fff', team: true }, 0, 1.95, 0, 0.16), shape(new THREE.OctahedronGeometry(0.1), GOLD, 0, 1.95, 0.58)],
  fur: () => [shape(new THREE.CylinderGeometry(0.3, 0.52, 0.36, 8, 1), { color: '#6d4c34' }, 0, 2.08, -0.02), shape(new THREE.TorusGeometry(0.51, 0.12, 3, 9).rotateX(Math.PI / 2), { color: '#b89a76' }, 0, 1.9, -0.02, 0.1)],
  helm: () => [shape(new THREE.ConeGeometry(0.54, 0.62, 8, 1), { color: '#a7b0ba' }, 0, 2.14, -0.02), shape(new THREE.CylinderGeometry(0.54, 0.56, 0.12, 8, 1, true), { color: '#fff', team: true }, 0, 1.87, -0.02), shape(box(0.1, 0.3, 0.06), IRON, 0, 1.72, 0.53)],
  straw: () => [shape(new THREE.CylinderGeometry(0.44, 0.8, 0.14, 9, 1), { color: '#d9b45c' }, 0, 2.0, 0), shape(new THREE.CylinderGeometry(0.34, 0.44, 0.3, 8, 1), { color: '#e6c674' }, 0, 2.2, 0), shape(new THREE.CylinderGeometry(0.45, 0.46, 0.09, 8, 1, true), { color: '#fff', team: true }, 0, 2.11, 0)],
  iron: () => [shape(new THREE.CylinderGeometry(0.46, 0.76, 0.17, 10, 1), IRON, 0, 1.99, 0), shape(new THREE.SphereGeometry(0.47, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), { color: '#a7b0ba' }, 0, 2.03, 0), shape(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 10, 1, true), { color: '#fff', team: true }, 0, 2.09, 0)],
};
/** A body and its animations. */
type Model = Pick<GLTF, 'animations'> & { scene: THREE.Object3D };
function figureOf(g: Model): Figure { const root = clone(g.scene); return bake(root, movesOf(root, g.animations, ['idle', 'walk', 'attack', 'death', 'cheer'])); }

function villagerFigure(g: Model, piece: (name: string, x?: number, z?: number, size?: number) => THREE.Object3D): Figure {
  const root = clone(g.scene), hand = root.getObjectByName('handslotr')!, back = root.getObjectByName('chest')!;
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
  return bake(root, movesOf(root, g.animations, clips), { hold_axe: PARTS.axe, pick: PARTS.pick, hammer: PARTS.hammer, hoe: PARTS.hoe, food: PARTS.food, wood: PARTS.wood, gold: PARTS.gold });
}

function spearman(g: Model): Figure {
  const root = clone(g.scene);
  root.getObjectByName('hold_sword')!.removeFromParent();
  root.getObjectByName('handslotr')!.add(shape(rod(0.05, 2.9), WOOD, 0, 0.5), shape(new THREE.ConeGeometry(0.13, 0.42, 4), IRON, 0, 2.1), shape(box(0.05, 0.3, 0.42), { color: '#fff', team: true }, 0, 1.65, 0.22));
  return bake(root, movesOf(root, g.animations, ['idle', 'walk', 'attack', 'death', 'cheer']));
}

/** A soldier on a horse of plain shapes: sitting still from the waist down, the arms his own. `armour` dresses the horse for war. */
function rider(g: Model, { hide: HIDE, mane: MANE, strike, armour = false }: { hide: Paint; mane: Paint; strike: 'slash' | 'attack'; armour?: boolean }): Figure {
  const rider = clone(g.scene), saddle = group('saddle', rider), S = 1.15;
  saddle.position.set(0, 0.95 * S, -0.1);
  const { body, neck, tail, legs } = horse(HIDE, MANE);
  if (armour) neck.add(shape(lump(0.2, 0.22, 0.29), GOLD, 0, 0.89, 0.44, 0.35), shape(new THREE.ConeGeometry(0.1, 0.42, 5), { color: '#fff', team: true }, 0, 1.25, 0.32, -0.2), shape(rod(0.36, 0.75, 7, 0.26), { color: '#fff', team: true }, 0, 0.22, 0.08, 0.5));
  body.add(shape(lump(0.47, 0.44, 0.6), { color: '#fff', team: true }, 0, 1.44, -0.1), shape(box(0.6, 0.12, 0.7), DARK, 0, 1.84, -0.1), saddle);
  const skirt = (r: number, top: number, h: number): THREE.BufferGeometry => rod(r, h, 10, top).scale(1, 1, 2.1);
  if (armour) body.add(shape(skirt(0.56, 0.47, 0.85), { color: '#fff', team: true }, 0, 1.14, 0), shape(skirt(0.575, 0.565, 0.1), GOLD, 0, 0.7, 0));
  const root = group('knight', body, ...legs); root.scale.setScalar(S);
  const lower = (b: string): boolean => /hips|leg|foot|toes|root/.test(b), clip = (n: string): THREE.AnimationClip => g.animations.find(c => c.name === n)!;
  const sit = clipMove(rider, clip('sit'), true, lower), still = clipMove(rider, clip('idle'), true, b => !lower(b)), slash = clipMove(rider, clip(strike), false, b => !lower(b)), joy = armsUp(rider, clipMove(rider, clip('cheer'), true, b => !lower(b)));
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
    idle: move(1.6, true, 0, still), walk: move(0.55, true, 0.75, still), attack: move(slash.seconds, false, 0.1, slash), cheer: move(joy.seconds, true, 0, joy),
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

/** A repeatable number from 0 to 1. */
const chance = (i: number, k = 0): number => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
/** A trunk, open at both ends, which are never seen. */
const trunk = (r: number, h: number, sides: number, top: number): THREE.BufferGeometry => new THREE.CylinderGeometry(top, r, h, sides, 1, true);
/** A pine: tiers of drooping branches, each with its own ragged edge, lighter towards the top. */
function pine(): THREE.BufferGeometry {
  const g = group('pine', shape(trunk(0.075, 0.5, 5, 0.06), { color: '#6b4a30' }, 0, 0.2)), greens = ['#2f6a3c', '#357543', '#3e8149', '#498d4e', '#57994f'], points = [7, 7, 6, 6, 5];
  greens.forEach((color, i) => {
    const POINTS = points[i], r = 0.52 * (1 - i * 0.17), low = 0.34 + i * 0.3, tip = low + 0.56 - i * 0.03, at: number[] = [];
    const edge = (k: number): [number, number, number] => { const s = k % (POINTS * 2), a = (s + i * 0.8) / (POINTS * 2) * Math.PI * 2, out = r * (s % 2 ? 0.66 : 0.92 + chance(s, i) * 0.2); return [Math.sin(a) * out, low + (s % 2 ? 0.07 : -0.02 - chance(s, i + 9) * 0.05), Math.cos(a) * out]; };
    for (let k = 0; k < POINTS * 2; k++) at.push(0, tip, 0, ...edge(k), ...edge(k + 1));
    g.add(shape(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), { color }));
  });
  return fuse(g);
}
/** A broad tree: a trunk under a crown of uneven clumps of leaves. */
function oak(): THREE.BufferGeometry {
  const g = group('oak', shape(trunk(0.095, 0.6, 5, 0.06), { color: '#7a5638' }, 0, 0.3));
  const clump = (r: number, x: number, y: number, z: number, color: string, i: number): void => {
    const ball = new THREE.IcosahedronGeometry(r, r > 0.3 ? 1 : 0), p = ball.attributes.position;
    // The same corner is pushed the same way in every face it belongs to, so the clump stays closed.
    for (let k = 0; k < p.count; k++) { const w = 0.86 + chance(Math.round(p.getX(k) * 97) + Math.round(p.getY(k) * 89) * 3 + Math.round(p.getZ(k) * 83) * 7, i) * 0.28; p.setXYZ(k, p.getX(k) * w, p.getY(k) * w * 0.86, p.getZ(k) * w); }
    g.add(shape(ball, { color }, x, y, z, 0, i));
  };
  clump(0.36, 0, 1.02, 0, '#5d9440', 1); clump(0.27, 0.29, 0.84, 0.1, '#527f38', 2); clump(0.27, -0.26, 0.86, 0.14, '#578a3b', 3); clump(0.25, 0.02, 0.8, -0.3, '#4d7a36', 4); clump(0.27, -0.02, 1.27, 0, '#6fa549', 5);
  return fuse(g);
}
/** One of the pack's trees, so tall, in the greens and browns of the others. */
function packTree(g: THREE.BufferGeometry, tall: number): THREE.BufferGeometry {
  const out = recolor(g, c => { if (c.g <= c.r) c.setRGB(c.r * 0.45, c.g * 0.75, c.b * 0.7); else c.setRGB(c.r * 0.72, c.g * 0.62, c.b * 0.85); });
  out.computeBoundingBox(); const b = out.boundingBox!, k = tall / b.max.y;
  out.scale(k, k, k); return out;
}
/** One stalk of wheat, thin below and with its ear on top. */
function wheat(tall: number): THREE.BufferGeometry {
  const rings: [number, number][] = [[0.012, 0], [0.014, 0.55], [0.05, 0.68], [0, 1]], at: number[] = [];
  for (let i = 0; i < 3; i++) for (let s = 0; s < 3; s++) {
    const p = (ring: number, side: number): number[] => { const [r, y] = rings[ring], a = side * Math.PI * 2 / 3; return [Math.sin(a) * r, y * tall, Math.cos(a) * r]; };
    at.push(...p(i, s), ...p(i, s + 1), ...p(i + 1, s)); if (i < 2) at.push(...p(i, s + 1), ...p(i + 1, s + 1), ...p(i + 1, s));
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
}
function farm(): THREE.BufferGeometry {
  const g = group('farm', shape(box(2.8, 0.08, 2.8), { color: '#7d5533' }, 0, 0.04));
  for (let r = 0; r < 5; r++) {
    g.add(shape(box(2.5, 0.1, 0.2), { color: '#65422a' }, 0, 0.1, -1.1 + r * 0.55));
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { const a = i * 2.4 + k * 2.09 + r, far = 0.075 + (i * 5 + k * 3 + r) % 3 * 0.02; g.add(shape(wheat(0.5 + ((i * 7 + r * 3 + k * 5) % 5) * 0.035), { color: (i + r + k) % 3 ? '#efc04a' : '#d9a236' }, -1.15 + i * 0.29 + Math.cos(a) * far, 0.12, -1.1 + r * 0.55 + Math.sin(a) * far, Math.sin(a) * 0.2, a, -Math.cos(a) * 0.2)); }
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
