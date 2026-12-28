// Many copies of one shape in one draw call. Each frame: begin, add each copy, end.

import * as THREE from 'three';
import { NOBODY } from './paint';

/** A growing set of copies, redrawn from scratch each frame. */
export class Batch {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private look!: THREE.InstancedBufferAttribute;
  private pose: THREE.InstancedBufferAttribute | null = null;

  constructor(private parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
    private o: { shadow?: boolean; /** Lies on the ground: shadows fall on it, and it throws none. */ flat?: boolean; posed?: boolean; depth?: THREE.Material; order?: number } = {}) {
    this.mesh = this.make(geometry, material, 16);
  }

  private make(geometry: THREE.BufferGeometry, material: THREE.Material, room: number): THREE.InstancedMesh {
    const g = geometry.clone(), m = new THREE.InstancedMesh(g, material, room);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2);
    g.setAttribute('aLook', this.look);
    if (this.o.posed) g.setAttribute('aPose', this.pose = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2));
    m.frustumCulled = false; // the scene only adds what is on screen
    m.castShadow = this.o.shadow ?? false; m.receiveShadow = !this.o.posed && (this.o.shadow ?? this.o.flat ?? false);
    if (this.o.depth) m.customDepthMaterial = this.o.depth;
    if (this.o.order !== undefined) m.renderOrder = this.o.order;
    this.parent.add(m);
    return m;
  }

  /** Forgets last frame's copies. */
  begin(): void { this.n = 0; }

  /** One more copy: where, whose, and for a figure the pose's row and what it holds. */
  add(matrix: THREE.Matrix4, player = NOBODY, glow = 0, row = 0, holds = 0): void {
    if (this.n >= this.mesh.instanceMatrix.count) this.grow();
    const i = this.n++;
    this.mesh.setMatrixAt(i, matrix);
    this.look.setXY(i, player, glow);
    this.pose?.setXY(i, row, holds);
  }

  /** Hands this frame's copies to the graphics card. */
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.mesh.instanceMatrix, this.look, this.pose]) if (a) a.needsUpdate = true;
  }

  /** Takes it off the scene. */
  dispose(): void { this.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }

  private grow(): void {
    const old = this.mesh, look = this.look, pose = this.pose;
    this.mesh = this.make(old.geometry, old.material as THREE.Material, old.instanceMatrix.count * 2);
    (this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array);
    (this.look.array as Float32Array).set(look.array);
    if (pose) (this.pose!.array as Float32Array).set(pose.array);
    this.parent.remove(old); old.geometry.dispose(); old.dispose();
  }
}
