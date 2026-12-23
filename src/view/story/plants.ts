// The storybook undergrowth: ferns, bushes, flowers, clover, grass that parts
// round the hero's feet, and boulders. Each kind is one shape drawn many times,
// a stretch of the route at a time, so what the haze hides costs nothing.

import { BufferGeometry, Color, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Object3D, type Material } from 'three';
import { noise, rough, seeded, smooth } from '../noise';
import { STRETCH, inDetail, inView } from '../route';
import type { Sprig } from './foliage-sheet';
import { Leaves } from './leaves';
import type { StoryMaterials } from './materials';

const TAU = Math.PI * 2;

/** Fronds arching out from one point, about a metre across. */
const fernShape = (far = false): BufferGeometry => {
  const leaves = new Leaves();
  const random = seeded(5);
  const ring = (fronds: number, long: number, rise: number, start: number): void => {
    for (let k = 0; k < fronds; k += 1) {
      const turn = start + ((k + (random() - 0.5) * 0.5) / fronds) * TAU;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const size = long * (0.85 + random() * 0.3);
      leaves.add({
        picture: 'fern',
        steps: far ? 2 : 3,
        fold: far ? 0 : 0.16,
        mirror: k % 2 === 0,
        side: { x: -sin, z: cos },
        path: (a) => ({ x: cos * size * a * 0.92, y: size * rise * Math.sin(a * 2.25) * (1 - 0.2 * a), z: sin * size * a * 0.92, half: size * 0.25 }),
        normal: (a, across) => ({ x: cos * 0.6 * a - sin * across * 0.2, y: 0.9, z: sin * 0.6 * a + cos * across * 0.2 }),
        light: (a) => 0.3 + 0.7 * smooth(0, 0.6, a),
        sway: (a) => a * a,
      });
    }
  };
  ring(far ? 6 : 8, 1, 0.52, 0);
  if (!far) ring(4, 0.72, 0.95, 0.4);
  return leaves.build();
};

/** A bush: sprigs of leaves leaning out all round, darker inside. About a metre and a half across and one high. */
const bushShape = (picture: Sprig, seed: number, sprigs = 9, far = false): BufferGeometry => {
  const leaves = new Leaves();
  const random = seeded(seed);
  for (let k = 0; k < sprigs; k += 1) {
    const turn = k * 2.39996;
    const lean = 0.15 + 0.75 * Math.sqrt((k + 0.5) / sprigs);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const size = 0.85 + random() * 0.4;
    const out = Math.sin(lean) * size;
    const up = Math.cos(lean) * size;
    // Turned a little toward the camera's side, so no sprig is seen edge on.
    const face = turn + (random() - 0.5) * 0.8;
    leaves.add({
      picture,
      steps: far ? 1 : 2,
      fold: far ? 0 : 0.12,
      mirror: random() < 0.5,
      side: { x: -Math.sin(face), z: Math.cos(face) },
      path: (a) => ({ x: cos * (0.08 + out * a), y: up * a - 0.06 + 0.08 * Math.sin(a * 3), z: sin * (0.08 + out * a), half: size * 0.5 }),
      normal: (a, across) => ({ x: cos * (0.4 + lean * 0.6) - Math.sin(face) * across * 0.3, y: 0.45 + 0.6 * a, z: sin * (0.4 + lean * 0.6) + Math.cos(face) * across * 0.3 }),
      light: (a) => 0.22 + 0.78 * smooth(0.1, 0.9, a),
      sway: (a) => a * a * 0.8,
    });
  }
  return leaves.build();
};

/** Pictures standing up from one point, crossed so they are seen from any side. */
const standing = (picture: Sprig, count: number, tall: number, wide: number, lean: number, seed: number): BufferGeometry => {
  const leaves = new Leaves();
  const random = seeded(seed);
  for (let k = 0; k < count; k += 1) {
    const turn = (k / count) * Math.PI + random() * 0.5;
    const size = tall * (0.8 + 0.4 * random());
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const off = (random() - 0.5) * lean * 2;
    leaves.add({
      picture,
      steps: 2,
      side: { x: cos, z: sin },
      mirror: random() < 0.5,
      path: (a) => ({ x: -sin * off * a, y: size * a, z: cos * off * a, half: (size * wide) / 2 }),
      normal: (_a, across) => ({ x: cos * across * 0.4, y: 0.95, z: sin * across * 0.4 }),
      light: (a) => 0.35 + 0.65 * smooth(0, 0.5, a),
      sway: (a) => a * a,
    });
  }
  return leaves.build();
};

/** A picture lying flat, a little above the ground. */
const lying = (picture: Sprig): BufferGeometry => {
  const leaves = new Leaves();
  leaves.add({
    picture,
    steps: 1,
    side: { x: 1, z: 0 },
    path: (a) => ({ x: 0, y: 0.05 + 0.03 * a, z: 0.5 - a, half: 0.5 }),
    normal: () => ({ x: 0, y: 1, z: 0 }),
    light: () => 0.95,
    sway: () => 0,
  });
  return leaves.build();
};

/** A tuft of broad soft blades, a unit tall, dark at the root and bright at the tip. */
const tuftShape = (blades: number, steps: number): BufferGeometry => {
  const random = seeded(77);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const sways: number[] = [];
  const lights: number[] = [];
  const index: number[] = [];
  const root = new Color(0x35600f);
  const tip = new Color(0xa8c544);
  const tone = new Color();
  for (let k = 0; k < blades; k += 1) {
    const turn = k * 2.39996 + random();
    const out = 0.3 * Math.sqrt((k + 0.4) / blades);
    const lean = 0.18 + random() * 0.4;
    const tall = 0.65 + random() * 0.45;
    const x = Math.cos(turn) * out;
    const z = Math.sin(turn) * out;
    const face = turn + (random() - 0.5) * 1.4;
    const start = positions.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const a = i / steps;
      const half = 0.085 * (1 - a ** 1.7) + 0.002;
      const cx = x + Math.cos(turn) * lean * a * a;
      const cz = z + Math.sin(turn) * lean * a * a;
      for (const side of i === steps ? [0] : [-1, 1]) {
        positions.push(cx - Math.sin(face) * half * side, tall * a * (1 - 0.18 * a), cz + Math.cos(face) * half * side);
        normals.push(Math.cos(turn) * 0.25, 0.95, Math.sin(turn) * 0.25);
        tone.copy(root).lerp(tip, a ** 1.3 * (0.75 + 0.25 * random()));
        colors.push(tone.r, tone.g, tone.b);
        sways.push(a * a);
        lights.push(0.55 + 0.45 * a);
      }
      if (i < steps - 1) index.push(start + i * 2, start + i * 2 + 1, start + i * 2 + 2, start + i * 2 + 1, start + i * 2 + 3, start + i * 2 + 2);
      else if (i === steps - 1) index.push(start + i * 2, start + i * 2 + 1, start + i * 2 + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('sway', new Float32BufferAttribute(sways, 1));
  geometry.setAttribute('light', new Float32BufferAttribute(lights, 1));
  geometry.setIndex(index);
  return geometry;
};

/** A boulder about two metres across: worn, with flat faces, mossy where it faces the sky. */
export const boulderShape = (seed: number, detail = 3): BufferGeometry => {
  // Flat-faced shapes carry a separate point for each face; the places match, so the lumps do too.
  const geometry = new IcosahedronGeometry(1, detail);
  const position = geometry.getAttribute('position');
  const normal = new Float32Array(position.count * 3);
  const wear = new Float32Array(position.count * 3);
  const uv = new Float32Array(position.count * 2);
  const random = seeded(seed);
  const cuts = Array.from({ length: 9 }, () => {
    const u = random() * 2 - 1;
    const a = random() * TAU;
    const r = Math.sqrt(1 - u * u);
    return { x: Math.cos(a) * r, y: u, z: Math.sin(a) * r, far: 0.62 + random() * 0.3 };
  });
  const place = (x: number, y: number, z: number): [number, number, number] => {
    const length = Math.hypot(x, y, z);
    x /= length;
    y /= length;
    z /= length;
    let out = 1 + 0.16 * rough(x * 1.4 + seed, y * 1.4, z * 1.4);
    // Planes chop the ball into faces, with a soft corner where they meet.
    for (const cut of cuts) {
      const d = x * cut.x + y * cut.y + z * cut.z;
      if (d > 0.05) {
        const limit = cut.far / d;
        const k = 0.05;
        const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (limit - out)) / k));
        out = limit * (1 - h) + out * h - k * h * (1 - h);
      }
    }
    return [x * out, y * out * 0.78, z * out];
  };
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const here = place(x, y, z);
    // Which way the surface faces, from two places close by.
    const ax = Math.abs(y) < 0.9 ? 0 : 1;
    const ay = 1 - ax;
    let tx = ay * z;
    let ty = -ax * z;
    let tz = ax * y - ay * x;
    const tl = Math.hypot(tx, ty, tz);
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = y * tz - z * ty;
    const by = z * tx - x * tz;
    const bz = x * ty - y * tx;
    const e = 0.03;
    const p = place(x + tx * e, y + ty * e, z + tz * e);
    const q = place(x + bx * e, y + by * e, z + bz * e);
    const ux = p[0] - here[0];
    const uy = p[1] - here[1];
    const uz = p[2] - here[2];
    const vx = q[0] - here[0];
    const vy = q[1] - here[1];
    const vz = q[2] - here[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) * (nx * x + ny * y + nz * z < 0 ? -1 : 1) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    position.setXYZ(i, ...here);
    normal.set([nx, ny, nz], i * 3);
    wear.set([smooth(0.2, 0.75, y) * (0.35 + 0.5 * noise(x * 2 + seed, y * 2, z * 2)), 0.42 + 0.58 * smooth(-0.75, 0.25, y), 0], i * 3);
    uv.set([(Math.atan2(z, x) / TAU) * 1.5, y * 0.45], i * 2);
  }
  // A face that spans the back, where the picture's ends meet, takes both from the same end.
  for (let i = 0; i < position.count; i += 3) {
    const s = [uv[i * 2], uv[i * 2 + 2], uv[i * 2 + 4]];
    if (Math.max(...s) - Math.min(...s) > 0.75) for (let k = 0; k < 3; k += 1) if (s[k] < 0) uv[(i + k) * 2] += 1.5;
  }
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('wear', new Float32BufferAttribute(wear, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geometry;
};

export type PlantKind = 'fern' | 'bush' | 'gold' | 'berry' | 'reeds' | 'umbel' | 'daisy' | 'bell' | 'clover' | 'fiddle' | 'tuft' | 'boulder';

interface Placed {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
  tint: number;
  tall: number;
}

interface PlantStretch {
  group: Group;
  meshes: Array<{ kind: PlantKind; mesh: InstancedMesh; count: number; far: InstancedMesh | null }>;
}

/** Kinds left out on the slowest machines. */
const EXTRAS: ReadonlySet<PlantKind> = new Set(['daisy', 'bell', 'clover', 'fiddle', 'umbel', 'tuft']);

/** Gathers where everything grows, then draws each kind in one go for each stretch of the route. */
export class Plants {
  readonly group = new Group();
  private readonly lists = new Map<number, Map<PlantKind, Placed[]>>();
  private readonly stretches = new Map<number, PlantStretch>();
  private readonly shapes: BufferGeometry[] = [];

  put(kind: PlantKind, x: number, y: number, z: number, size: number, turn: number, tint = 0xffffff, tall = 1): void {
    const index = Math.floor(-z / STRETCH);
    let kinds = this.lists.get(index);
    if (!kinds) this.lists.set(index, (kinds = new Map()));
    const list = kinds.get(kind) ?? [];
    list.push({ x, y, z, size, turn, tint, tall });
    kinds.set(kind, list);
  }

  build(materials: StoryMaterials): void {
    const simple = materials.simple;
    const shapes: Record<PlantKind, () => BufferGeometry> = {
      fern: fernShape,
      bush: () => bushShape('leafA', 3, simple ? 5 : 9),
      gold: () => bushShape('leafB', 4, simple ? 5 : 9),
      berry: () => bushShape('berry', 6, simple ? 4 : 6),
      reeds: () => standing('grass', 3, 0.9, 1, 0.2, 8),
      umbel: () => standing('umbel', 2, 1.7, 0.5, 0.15, 9),
      daisy: () => standing('daisy', 2, 0.42, 1, 0.1, 10),
      bell: () => standing('bell', 2, 0.42, 1, 0.1, 11),
      clover: () => lying('clover'),
      fiddle: () => standing('fiddle', 2, 0.7, 1, 0.1, 12),
      tuft: () => tuftShape(6, 2),
      boulder: () => boulderShape(3, simple ? 1 : 2),
    };
    /** Lighter shapes for the same kinds further off. */
    const lighter: Partial<Record<PlantKind, () => BufferGeometry>> = {
      fern: () => fernShape(true),
      bush: () => bushShape('leafA', 3, 6, true),
      gold: () => bushShape('leafB', 4, 6, true),
      berry: () => bushShape('berry', 6, 5, true),
      boulder: () => boulderShape(3, 1),
    };
    const made = new Map<PlantKind, BufferGeometry>();
    const madeFar = new Map<PlantKind, BufferGeometry>();
    const surface = (kind: PlantKind): Material => (kind === 'boulder' ? materials.rock : kind === 'tuft' ? materials.blades : materials.plants);
    const place = new Object3D();
    const tint = new Color();
    for (const [index, kinds] of this.lists) {
      const stretch: PlantStretch = { group: new Group(), meshes: [] };
      for (const [kind, list] of kinds) {
        if (simple && EXTRAS.has(kind)) continue;
        let shape = made.get(kind);
        if (!shape) {
          made.set(kind, (shape = shapes[kind]()));
          this.shapes.push(shape);
        }
        const mesh = new InstancedMesh(shape, surface(kind), list.length);
        list.forEach((item, i) => {
          place.position.set(item.x, item.y, item.z);
          place.rotation.set(0, item.turn, 0);
          place.scale.set(item.size, item.size * item.tall, item.size);
          place.updateMatrix();
          mesh.setMatrixAt(i, place.matrix);
          mesh.setColorAt(i, tint.setHex(item.tint));
        });
        mesh.receiveShadow = true;
                mesh.computeBoundingSphere();
        stretch.group.add(mesh);
        let far: InstancedMesh | null = null;
        const make = simple ? undefined : lighter[kind];
        if (make) {
          let light = madeFar.get(kind);
          if (!light) {
            madeFar.set(kind, (light = make()));
            this.shapes.push(light);
          }
          far = new InstancedMesh(light, surface(kind), list.length);
          far.instanceMatrix = mesh.instanceMatrix;
          far.instanceColor = mesh.instanceColor;
          far.receiveShadow = true;
          far.computeBoundingSphere();
          stretch.group.add(far);
        }
        stretch.meshes.push({ kind, mesh, count: list.length, far });
      }
      this.group.add(stretch.group);
      this.stretches.set(index, stretch);
    }
    this.lists.clear();
  }

  /** Draws only a share of the small things (0 to 1), for slower devices. */
  setDetail(share: number): void {
    const kept = share < 0.3 ? share : 0.3 + 0.7 * share;
    for (const stretch of this.stretches.values()) for (const each of stretch.meshes) if (each.kind !== 'boulder') {
      each.mesh.count = Math.ceil(each.count * kept);
      if (each.far) each.far.count = each.mesh.count;
    }
  }

  /** Draws only what is near enough to the hero to be seen. */
  show(heroZ: number): void {
    for (const [index, stretch] of this.stretches) {
      const near = -index * STRETCH;
      stretch.group.visible = inView(near, near - STRETCH, heroZ);
      // The smallest things go first.
      const close = near >= heroZ - 40;
      const detail = inDetail(near, heroZ);
      const full = near >= heroZ - 26;
      for (const each of stretch.meshes) {
        const seen = EXTRAS.has(each.kind) ? close : detail || each.kind === 'gold' || each.kind === 'bush';
        each.mesh.visible = seen && (full || !each.far);
        if (each.far) each.far.visible = seen && !full;
      }
    }
  }
}
