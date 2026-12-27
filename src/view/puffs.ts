// Puffs of dust off the ground: where a pounce pushes off and where it comes
// down. Looks only. Every puff on the screen is one draw, and none at all
// while there are none.

import { Color, DynamicDrawUsage, Group, InstancedMesh, IcosahedronGeometry, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';

const MOST = 28;
/** Seconds a puff lasts. */
const LASTS = 0.5;

interface Puff {
  at: Vector3;
  way: Vector3;
  size: number;
  age: number;
}

export class Puffs {
  readonly group = new Group();
  private readonly look = new MeshLambertMaterial({ color: new Color(0xcdbf9c), emissive: new Color(0x4a4334), transparent: true, opacity: 0.62, depthWrite: false });
  private readonly shape = new IcosahedronGeometry(1, 1);
  private readonly mesh = new InstancedMesh(this.shape, this.look, MOST);
  private readonly live: Puff[] = [];
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly scale = new Vector3();
  private seed = 1;

  constructor() {
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.group.add(this.mesh);
  }

  /** A ring of puffs at a place, going out from it and drifting along `way` (metres a second). */
  burst(x: number, y: number, z: number, way: { x: number; z: number }, count: number, strength: number): void {
    for (let i = 0; i < count; i += 1) {
      if (this.live.length >= MOST) this.live.shift();
      const round = (i / count) * Math.PI * 2 + this.random() * 0.6;
      const out = (1.4 + this.random() * 1.3) * strength;
      this.live.push({
        at: new Vector3(x + Math.cos(round) * 0.35, y + 0.08, z + Math.sin(round) * 0.35),
        way: new Vector3(Math.cos(round) * out + way.x, (0.5 + this.random() * 0.9) * strength, Math.sin(round) * out + way.z),
        size: (0.16 + this.random() * 0.14) * strength,
        age: -this.random() * 0.05,
      });
    }
  }

  update(dt: number): void {
    for (const puff of this.live) {
      puff.age += dt;
      puff.at.addScaledVector(puff.way, dt);
      // The air stops it soon.
      puff.way.multiplyScalar(Math.exp(-4.5 * dt));
    }
    while (this.live.length > 0 && this.live[0].age >= LASTS) this.live.shift();
    this.live.forEach((puff, i) => {
      const t = Math.min(1, Math.max(0, puff.age / LASTS));
      // It swells, then thins away to nothing.
      const size = puff.size * (0.5 + 1.1 * Math.sqrt(t)) * (1 - t * t * t);
      this.mesh.setMatrixAt(i, this.matrix.compose(puff.at, this.turn, this.scale.setScalar(Math.max(size, 1e-4))));
    });
    this.mesh.count = this.live.length;
    this.mesh.visible = this.live.length > 0;
    if (this.mesh.visible) this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** How many are in the air, for the checks. */
  get count(): number {
    return this.live.length;
  }

  clear(): void {
    this.live.length = 0;
    this.update(0);
  }

  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
}
