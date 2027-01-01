// Firs on a lake's shores and islands. The few near the hero are drawn in full;
// every other one is its picture stood up to face the camera (stand-ins.ts),
// and so is every one the water mirrors. They are gathered in squares and drawn
// by how far off they are, because a lake's route goes every way.

import { Color, Group, InstancedMesh, Mesh, Object3D, type BufferGeometry, type Vector3, type WebGLRenderer } from 'three';
import type { StoryMaterials } from './materials';
import { MIRROR } from './lake-water';
import { StandIns, type FarTree } from './stand-ins';
import { firLeaves, firTrunk } from './trees';

const TAU = Math.PI * 2;
const KINDS = 3;
/** Metres across a square of trees, and how near the hero the middle of one is for its trees to be drawn in full. */
const SQUARES = { across: 44, near: 34 };

interface Square {
  x: number;
  z: number;
  full: InstancedMesh[];
  flat: InstancedMesh;
}

export class Firs {
  readonly group = new Group();
  /** Crowns drawn in full, for turning their shadows on and off. */
  readonly crowns: InstancedMesh[] = [];
  private readonly trees: FarTree[] = [];
  private readonly squares: Square[] = [];
  private readonly shapes: BufferGeometry[] = [];
  private standIns: StandIns | null = null;

  constructor(
    private readonly random: () => number,
    private readonly by: { across: number; near: number } = SQUARES,
  ) {}

  private readonly backdrop: FarTree[] = [];

  /** A tree far across the water, that moves with the sky (`far`), so it is never reached. */
  addFar(x: number, y: number, z: number, tall: number, tint: number): void {
    this.backdrop.push({ x, y, z, tall, tint, kind: Math.floor(this.random() * KINDS) });
  }

  /** The trees across the water, for the sky to carry. Drawn once `build` has run. */
  far(): InstancedMesh | null {
    return this.standIns?.plant(this.backdrop, true) ?? null;
  }

  add(x: number, y: number, z: number, tall: number, tint: number): void {
    this.trees.push({ x, y, z, tall, tint, kind: Math.floor(this.random() * KINDS) });
  }

  get count(): number {
    return this.trees.length;
  }

  /** `boughs` and `stems` are for firs in snow: their own boughs, and how far up them the trunk goes, as a share, where bare wood would show at the tip. */
  build(renderer: WebGLRenderer, materials: StoryMaterials, sun: { color: number; strength: number; from: Vector3 }, boughs = materials.boughs, stems = 1): void {
    const { random } = this;
    const simple = materials.simple;
    const trunk = firTrunk(simple ? 5 : 8);
    const tall = 14;
    const crowns = Array.from({ length: KINDS }, (_, kind) =>
      firLeaves(23 + kind * 13, tall, 2.5 + kind * 0.35, 0.15 + kind * 0.03, simple ? 9 : 19 + kind * 2, simple ? 7 : 11, kind === 1 ? 'cedarA' : 'fir', 2).scale(1 / tall, 1 / tall, 1 / tall),
    );
    this.shapes.push(trunk, ...crowns);
    const portrait = (kind: number): Group => {
      const tree = new Group();
      const stem = new Mesh(trunk, materials.bark);
      stem.scale.set(0.022, stems, 0.022);
      tree.add(stem, new Mesh(crowns[kind], boughs));
      return tree;
    };
    this.standIns = new StandIns(renderer, crowns.map((_, kind) => portrait(kind)), sun.color, sun.strength, sun.from, simple ? 0.5 : 1);
    const squares = new Map<string, FarTree[]>();
    for (const tree of this.trees) {
      const key = `${Math.floor(tree.x / this.by.across)}:${Math.floor(tree.z / this.by.across)}`;
      squares.set(key, [...(squares.get(key) ?? []), tree]);
    }
    const place = new Object3D();
    const tint = new Color();
    for (const [key, list] of squares) {
      const [i, k] = key.split(':').map(Number);
      const full: InstancedMesh[] = [];
      for (let kind = 0; kind < KINDS && !simple; kind += 1) {
        const some = list.filter((tree) => tree.kind === kind);
        if (!some.length) continue;
        const crown = new InstancedMesh(crowns[kind], boughs, some.length);
        const trunks = new InstancedMesh(trunk, materials.bark, some.length);
        some.forEach((tree, n) => {
          place.position.set(tree.x, tree.y, tree.z);
          place.rotation.set(0, random() * TAU, 0);
          place.scale.setScalar(tree.tall);
          place.updateMatrix();
          crown.setMatrixAt(n, place.matrix);
          crown.setColorAt(n, tint.setHex(tree.tint));
          place.scale.set(tree.tall * 0.02 + 0.06, tree.tall * stems, tree.tall * 0.02 + 0.06);
          place.updateMatrix();
          trunks.setMatrixAt(n, place.matrix);
        });
        trunks.receiveShadow = true;
        crown.computeBoundingSphere();
        trunks.computeBoundingSphere();
        this.crowns.push(crown);
        full.push(crown, trunks);
      }
      const flat = this.standIns.plant(list);
      // The card stands up from its foot, so its box is the tree's own.
      flat.computeBoundingSphere();
      flat.boundingSphere!.radius += 6;
      flat.frustumCulled = true;
      // Close by, the picture gives way to the tree itself.
      this.group.add(...full, flat);
      this.squares.push({ x: (i + 0.5) * this.by.across, z: (k + 0.5) * this.by.across, full, flat });
    }
    // What the water mirrors is every tree's picture, in one draw.
    const image = this.standIns.plant(this.trees);
    image.layers.set(MIRROR);
    this.group.add(image);
  }

  /** `plain` true draws every tree as its picture. */
  show(x: number, z: number, plain: boolean): void {
    for (const square of this.squares) {
      const close = !plain && square.full.length > 0 && Math.hypot(square.x - x, square.z - z) < this.by.near;
      for (const mesh of square.full) mesh.visible = close;
      square.flat.visible = !close;
    }
  }

  dispose(): void {
    this.standIns?.dispose();
    this.shapes.forEach((shape) => shape.dispose());
  }
}
