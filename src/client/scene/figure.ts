// Turns an animated model into one still shape plus a table of poses, so that a hundred
// of them, each at its own moment of its own animation, are one draw call.

import * as THREE from 'three';

const RATE = 30; // poses a second

/** One animation as rows of the pose table. */
export interface Clip { row: number; rows: number; seconds: number; loop: boolean }
/** A model ready to be drawn many times. */
export interface Figure {
  geometry: THREE.BufferGeometry; poses: THREE.DataTexture; clips: Record<string, Clip>;
  /** In each row of the pose table, how far the body reaches from where it stands and how high, in the model's units: never too little. */
  reach: Float32Array; tall: Float32Array;
}
/** How to pose a model at a moment of an animation. */
export interface Move { seconds: number; loop: boolean; pose(t: number): void }

/** Poses from a model's own animations; `only` keeps the parts of the body it names. */
export function clipMove(root: THREE.Object3D, clip: THREE.AnimationClip, loop: boolean, only?: (bone: string) => boolean): Move {
  const c = only ? new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter(t => only(t.name.split('.')[0]))) : clip;
  const mixer = new THREE.AnimationMixer(root);
  return { seconds: c.duration, loop, pose(t) { mixer.stopAllAction(); mixer.clipAction(c).play(); mixer.setTime(Math.min(t, c.duration - 1e-3)); } };
}

/** Works a model out into a Figure. `parts` numbers the held things that can be hidden, by name. */
export function bake(root: THREE.Object3D, moves: Record<string, Move>, parts: Record<string, number> = {}): Figure {
  root.updateMatrixWorld(true);
  const bones: { node: THREE.Object3D; inverse: THREE.Matrix4 }[] = [], known = new Map<THREE.Object3D, number>();
  const bone = (node: THREE.Object3D, inverse: THREE.Matrix4): number => {
    let i = known.get(node);
    if (i === undefined) { known.set(node, i = bones.length); bones.push({ node, inverse }); }
    return i;
  };
  const position: number[] = [], normal: number[] = [], color: number[] = [], team: number[] = [], index: number[] = [], part: number[] = [], ids: number[] = [], weights: number[] = [];
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, start = position.length / 3, n = g.attributes.position.count, v = new THREE.Vector4();
    let shows = 0;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) shows ||= parts[p.name] ?? 0;
    const skinned = o instanceof THREE.SkinnedMesh ? o : null, self = skinned ? 0 : bone(o, new THREE.Matrix4());
    for (let i = 0; i < n; i++) {
      position.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      normal.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      const c = g.attributes.color;
      color.push(c.getX(i), c.getY(i), c.getZ(i), 1);
      team.push(g.attributes._team ? g.attributes._team.getX(i) : 0);
      part.push(shows);
      if (skinned) {
        v.fromBufferAttribute(g.attributes.skinIndex as THREE.BufferAttribute, i);
        for (const k of [v.x, v.y, v.z, v.w]) ids.push(bone(skinned.skeleton.bones[k], skinned.skeleton.boneInverses[k]));
        v.fromBufferAttribute(g.attributes.skinWeight as THREE.BufferAttribute, i);
        const sum = v.x + v.y + v.z + v.w || 1;
        weights.push(v.x / sum, v.y / sum, v.z / sum, v.w / sum);
      } else { ids.push(self, 0, 0, 0); weights.push(1, 0, 0, 0); }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(start + g.index.getX(i));
    else for (let i = 0; i < n; i++) index.push(start + i);
  });

  // The box round what each bone moves, as it was modelled: a posed point is always between the places its bones take it to.
  const boxes = bones.map(() => new THREE.Box3()), corner = new THREE.Vector3(), reach: number[] = [], tall: number[] = [];
  weights.forEach((w, k) => { if (w > 0) { const i = (k >> 2) * 3; boxes[ids[k]].expandByPoint(corner.set(position[i], position[i + 1], position[i + 2])); } });

  const clips: Record<string, Clip> = {}, rows: number[] = [], m = new THREE.Matrix4();
  for (const [name, move] of Object.entries(moves)) {
    const count = Math.max(1, Math.round(move.seconds * RATE));
    clips[name] = { row: rows.length / (bones.length * 12), rows: count, seconds: move.seconds, loop: move.loop };
    for (let f = 0; f < count; f++) {
      move.pose(move.loop ? f / count * move.seconds : f / Math.max(1, count - 1) * move.seconds);
      root.updateMatrixWorld(true);
      let far = 0, high = 0;
      for (const [i, b] of bones.entries()) {
        const e = m.multiplyMatrices(b.node.matrixWorld, b.inverse).elements;
        rows.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
        const { min, max } = boxes[i];
        if (!boxes[i].isEmpty()) for (let k = 0; k < 8; k++) {
          corner.set(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z).applyMatrix4(m);
          far = Math.max(far, Math.hypot(corner.x, corner.z)); high = Math.max(high, corner.y);
        }
      }
      reach.push(far); tall.push(high);
    }
  }
  const poses = new THREE.DataTexture(new Float32Array(rows), bones.length * 3, rows.length / (bones.length * 12), THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  const set = (name: string, data: number[], size: number): void => { geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size)); };
  set('position', position, 3); set('normal', normal, 3); set('color', color, 4); set('_team', team, 1); set('aPart', part, 1); set('aBones', ids, 4); set('aWeights', weights, 4);
  geometry.setIndex(index);
  return { geometry, poses, clips, reach: new Float32Array(reach), tall: new Float32Array(tall) };
}

/** The pose table's row for a clip, `t` seconds in. */
export function rowAt(c: Clip, t: number): number {
  const f = Math.floor(t * RATE);
  return c.row + (c.loop ? ((f % c.rows) + c.rows) % c.rows : Math.min(c.rows - 1, Math.max(0, f)));
}
