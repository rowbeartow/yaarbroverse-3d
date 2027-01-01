// What a ride does to the snow: the tracks behind the skis or the board, and
// the powder thrown up by turning, braking, landing and tumbling. Looks only.
// The tracks are one draw and the powder another.

import { BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import type { Bend } from '../game/bend';
import type { HeroName } from '../game/hero';
import { laid } from './story/bent';

/** Metres between two marks of a track, and how many are kept. */
const EVERY = 0.4;
const MARKS = 190;
/** The most bits of powder in the air at once, and how long each lasts, seconds. */
const MOST = 150;
const LASTS = 0.75;

/** How far each track runs from the middle, and how wide it is. */
const TRACKS: Record<HeroName, { out: number; wide: number }[]> = {
  Yaarbro: [
    { out: -0.17, wide: 0.11 },
    { out: 0.17, wide: 0.11 },
  ],
  Caputo: [{ out: 0, wide: 0.46 }],
};

interface Bit {
  at: Vector3;
  way: Vector3;
  size: number;
  age: number;
}

/** What a frame of a ride asks for. */
export interface RideSnowFrame {
  x: number;
  z: number;
  facing: number;
  vx: number;
  vz: number;
  grounded: boolean;
  /** Sliding sideways, metres a second: what digs snow up. Above 0 to the hero's right. */
  slide: number;
  brake: number;
  /** Metres off the groomed trail, and down in the snow after a tumble. */
  off: number;
  down: boolean;
  /** In a pounce: it leaves a plume behind it, low over the snow. */
  leaping: boolean;
}

export class RideSnow {
  readonly group = new Group();
  private readonly trackShape = new BufferGeometry();
  private readonly trackLook = new MeshBasicMaterial({ color: 0x7f9cc6, transparent: true, opacity: 0.5, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  private readonly tracks: Mesh;
  private readonly bitShape = new IcosahedronGeometry(1, 0);
  private readonly bitLook = new MeshLambertMaterial({ color: 0xffffff, emissive: 0x6f7f99, transparent: true, opacity: 0.85 });
  private readonly bits: InstancedMesh;
  private readonly live: Bit[] = [];
  private readonly marks: Float32Array;
  private next = 0;
  private last: { x: number; z: number } | null = null;
  private edge: number[] | null = null;
  private owed = 0;
  private seed = 7;
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly scale = new Vector3();
  private readonly spot = new Vector3();

  constructor(
    private readonly hero: HeroName,
    private readonly ground: (x: number, z: number) => number,
    private readonly bend?: Bend,
  ) {
    const lines = TRACKS[hero].length;
    this.marks = new Float32Array(MARKS * lines * 6 * 3);
    const places = new Float32BufferAttribute(this.marks, 3);
    places.array = this.marks;
    places.setUsage(DynamicDrawUsage);
    this.trackShape.setAttribute('position', places);
    this.tracks = new Mesh(this.trackShape, this.trackLook);
    this.tracks.frustumCulled = false;
    this.tracks.renderOrder = 3;
    this.bits = new InstancedMesh(this.bitShape, this.bitLook, MOST);
    this.bits.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bits.frustumCulled = false;
    this.bits.visible = false;
    this.group.add(this.tracks, this.bits);
  }

  /** Throws powder up from a place, drifting along `way`. */
  burst(x: number, z: number, way: { x: number; z: number }, count: number, strength: number): void {
    const y = this.ground(x, z);
    for (let i = 0; i < count; i += 1) {
      const round = this.random() * Math.PI * 2;
      const out = (0.8 + this.random() * 2) * strength;
      this.add(x + Math.cos(round) * 0.4, y, z + Math.sin(round) * 0.4, Math.cos(round) * out + way.x, (1.2 + this.random() * 2.4) * strength, Math.sin(round) * out + way.z, strength);
    }
  }

  private add(x: number, y: number, z: number, vx: number, vy: number, vz: number, strength: number): void {
    if (this.live.length >= MOST) this.live.shift();
    this.live.push({ at: new Vector3(x, y + 0.05, z), way: new Vector3(vx, vy, vz), size: (0.05 + this.random() * 0.09) * strength, age: 0 });
  }

  update(now: RideSnowFrame, dt: number): void {
    const ahead = { x: Math.sin(now.facing), z: Math.cos(now.facing) };
    const right = { x: -ahead.z, z: ahead.x };
    const speed = Math.hypot(now.vx, now.vz);
    if (now.grounded && speed > 0.5 && !now.down) {
      if (!this.last || Math.hypot(now.x - this.last.x, now.z - this.last.z) >= EVERY) {
        const jumped = this.last !== null && Math.hypot(now.x - this.last.x, now.z - this.last.z) > 3;
        const edge: number[] = [];
        for (const { out, wide } of TRACKS[this.hero]) {
          for (const side of [-0.5, 0.5]) {
            const x = now.x + right.x * (out + side * wide) - ahead.x * 0.4;
            const z = now.z + right.z * (out + side * wide) - ahead.z * 0.4;
            const at = laid(this.bend, x, z);
            edge.push(at.x, this.ground(x, z) + 0.035, at.z);
          }
        }
        if (this.edge && !jumped) this.lay(this.edge, edge);
        this.edge = edge;
        this.last = { x: now.x, z: now.z };
      }
      // Powder off the edges: from sliding sideways, from braking, and from ploughing through deep snow.
      const dig = Math.min(1, Math.abs(now.slide) / 5) * 60 + now.brake * Math.min(1, speed / 6) * 80 + Math.min(1, now.off / 2) * Math.min(1, speed / 8) * 70;
      this.owed = Math.min(12, this.owed + dig * dt);
      while (this.owed >= 1) {
        this.owed -= 1;
        const hand = now.brake > 0.3 ? (this.random() < 0.5 ? -1 : 1) : Math.sign(now.slide || 1);
        const back = (this.random() - 0.5) * 1.3;
        this.add(
          now.x + ahead.x * back + right.x * hand * 0.25,
          this.ground(now.x, now.z),
          now.z + ahead.z * back + right.z * hand * 0.25,
          now.vx * 0.5 + right.x * hand * (1.4 + this.random() * 2),
          1.1 + this.random() * 2,
          now.vz * 0.5 + right.z * hand * (1.4 + this.random() * 2),
          1,
        );
      }
    } else {
      if (now.leaping) {
        this.owed = Math.min(6, this.owed + 170 * dt);
        while (this.owed >= 1) {
          this.owed -= 1;
          this.add(now.x - ahead.x * 1.1 + (this.random() - 0.5) * 0.6, this.ground(now.x, now.z), now.z - ahead.z * 1.1 + (this.random() - 0.5) * 0.6, now.vx * 0.45, 0.8 + this.random() * 1.8, now.vz * 0.45, 0.8 + this.random() * 0.9);
        }
      }
      this.edge = null;
      this.last = null;
    }
    for (const bit of this.live) {
      bit.age += dt;
      bit.way.y -= 9 * dt;
      bit.at.addScaledVector(bit.way, dt);
      bit.way.multiplyScalar(Math.exp(-1.6 * dt));
    }
    while (this.live.length > 0 && this.live[0].age >= LASTS) this.live.shift();
    this.live.forEach((bit, i) => {
      const t = Math.min(1, bit.age / LASTS);
      const at = laid(this.bend, bit.at.x, bit.at.z);
      this.bits.setMatrixAt(i, this.matrix.compose(this.spot.set(at.x, bit.at.y, at.z), this.turn, this.scale.setScalar(Math.max(1e-4, bit.size * (0.7 + 1.6 * t) * (1 - t * t)))));
    });
    this.bits.count = this.live.length;
    this.bits.visible = this.live.length > 0;
    if (this.bits.visible) this.bits.instanceMatrix.needsUpdate = true;
  }

  /** Lays one more mark of every track, over the oldest. */
  private lay(from: number[], to: number[]): void {
    const lines = TRACKS[this.hero].length;
    let at = this.next * lines * 18;
    for (let i = 0; i < lines; i += 1) {
      const a = from.slice(i * 6, i * 6 + 3);
      const b = from.slice(i * 6 + 3, i * 6 + 6);
      const c = to.slice(i * 6, i * 6 + 3);
      const d = to.slice(i * 6 + 3, i * 6 + 6);
      for (const p of [a, b, c, b, d, c]) {
        this.marks.set(p, at);
        at += 3;
      }
    }
    this.next = (this.next + 1) % MARKS;
    this.trackShape.getAttribute('position').needsUpdate = true;
  }

  /** How much powder is in the air, for the checks. */
  get count(): number {
    return this.live.length;
  }

  dispose(): void {
    this.trackShape.dispose();
    this.trackLook.dispose();
    this.bitShape.dispose();
    this.bitLook.dispose();
    this.bits.dispose();
  }

  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
}
