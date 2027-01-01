// A chairlift up a hill (`lift` on its plan): steel towers that stand straight
// up however the snow tilts, two cables hung between them, and chairs riding
// up one and down the other. Scenery only: it stands beside the trail, out of
// reach, and the rules never see it.

import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Hill } from '../../game/hill';
import { laid } from './bent';
import { skyLit } from './snow-light';

export const LIFT = {
  /** Metres between towers, and how high the cables hang over the trail's middle there. */
  apart: 46,
  high: 9.5,
  /** How far to each side of the towers the cables run, and how far they sag between two. */
  aside: 1.9,
  sags: 1.1,
  /** Metres between chairs, and how fast they go. */
  chairs: 17,
  speed: 2.4,
} as const;

const tinted = (shape: BufferGeometry, color: number): BufferGeometry => {
  const plain = shape.index ? shape.toNonIndexed() : shape;
  plain.deleteAttribute('uv');
  const tint = new Color(color);
  plain.setAttribute('color', new Float32BufferAttribute(Array.from({ length: plain.getAttribute('position').count }, () => [tint.r, tint.g, tint.b]).flat(), 3));
  return plain;
};

/** A chair for two, its hanger reaching up to the cable at 0. */
const chairShape = (): BufferGeometry =>
  mergeGeometries([
    tinted(new CylinderGeometry(0.035, 0.035, 2, 5).translate(0, -1, 0), 0x39424e),
    tinted(new BoxGeometry(0.5, 0.07, 1.25).translate(0.1, -2.05, 0), 0xb5452c),
    tinted(new BoxGeometry(0.07, 0.62, 1.25).translate(-0.17, -1.74, 0), 0xb5452c),
    tinted(new BoxGeometry(0.05, 0.05, 1.3).translate(0.34, -2.42, 0), 0x39424e),
    // A cushion of snow on the seat.
    tinted(new BoxGeometry(0.44, 0.06, 1.1).translate(0.1, -1.99, 0), 0xf4f7fc),
  ]);

/** A tower's head: the arm across, its two wheels, and snow on top. Centred where the cables pass. */
const headShape = (): BufferGeometry =>
  mergeGeometries([
    tinted(new BoxGeometry(LIFT.aside * 2 + 0.7, 0.22, 0.26).translate(0, 0.28, 0), 0x2f5d50),
    tinted(new BoxGeometry(LIFT.aside * 2 + 0.6, 0.1, 0.3).translate(0, 0.43, 0), 0xf4f7fc),
    ...[-1, 1].map((hand) => tinted(new CylinderGeometry(0.2, 0.2, 0.12, 9).rotateZ(Math.PI / 2).translate(hand * LIFT.aside, 0.06, 0), 0x39424e)),
  ]);

export class LiftView {
  readonly group = new Group();
  private readonly chairs: InstancedMesh;
  private readonly place = new Object3D();
  private readonly look: MeshLambertMaterial;
  private readonly count: number;
  private readonly tops: { s: number; x: number; y: number }[] = [];

  constructor(
    private readonly hill: Hill,
    private readonly lift: { from: number; to: number; aside: number },
    height: (x: number, z: number) => number,
    simple: boolean,
  ) {
    this.group.name = 'lift';
    const { from, to, aside } = lift;
    const many = Math.max(2, Math.round((to - from) / LIFT.apart) + 1);
    const side = hill.plan.sides[0];
    for (let i = 0; i < many; i += 1) {
      const s = from + ((to - from) * i) / (many - 1);
      const x = side.middle(s) + Math.sign(aside) * side.half + aside;
      this.tops.push({ s, x, y: hill.trail(s, 0) + LIFT.high });
    }
    this.look = skyLit(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), simple);

    const poles = new InstancedMesh(tinted(new CylinderGeometry(0.22, 0.3, 1, 8, 1, true).translate(0, 0.5, 0), 0x2f5d50), this.look, many);
    const heads = new InstancedMesh(headShape(), this.look, many);
    const { place } = this;
    this.tops.forEach(({ s, x, y }, i) => {
      const on = laid(hill.plan.bend, x, -s);
      const foot = Math.max(y - 60, height(x, -s) - 1);
      place.rotation.set(0, on.turn, 0);
      place.position.set(on.x, foot, on.z);
      place.scale.set(1, y + 0.3 - foot, 1);
      place.updateMatrix();
      poles.setMatrixAt(i, place.matrix);
      place.position.y = y;
      place.scale.setScalar(1);
      place.updateMatrix();
      heads.setMatrixAt(i, place.matrix);
    });
    for (const mesh of [poles, heads]) {
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }

    // The cables: flat ribbons stood on edge, seen as lines.
    const points: number[] = [];
    const normals: number[] = [];
    const faces: number[] = [];
    for (const hand of [-1, 1]) {
      const steps = (many - 1) * 8;
      for (let i = 0; i <= steps; i += 1) {
        const at = this.at(from + ((to - from) * i) / steps, hand);
        points.push(at.x, at.y + 0.035, at.z, at.x, at.y - 0.035, at.z);
        normals.push(0, 1, 0, 0, 1, 0);
        if (i < steps) {
          const a = points.length / 3 - 2;
          faces.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        }
      }
    }
    const ropes = new BufferGeometry();
    ropes.setAttribute('position', new Float32BufferAttribute(points, 3));
    ropes.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    ropes.setAttribute('color', new Float32BufferAttribute(points.map(() => 0.03), 3));
    ropes.setIndex(faces);
    this.group.add(new Mesh(ropes, this.look));

    this.count = Math.floor((to - from) / LIFT.chairs);
    this.chairs = new InstancedMesh(chairShape(), this.look, this.count * 2);
    this.update(0);
    this.chairs.computeBoundingSphere();
    // They never leave the line of the cables.
    if (this.chairs.boundingSphere) this.chairs.boundingSphere.radius += LIFT.chairs;
    this.group.add(this.chairs);
  }

  /** Where a cable is at `s`: straight between towers, and sagging in the middle. */
  private at(s: number, hand: number): { x: number; y: number; z: number; turn: number } {
    const { tops } = this;
    const { from, to } = this.lift;
    const along = Math.min(0.99999, Math.max(0, (s - from) / (to - from))) * (tops.length - 1);
    const a = tops[Math.floor(along)];
    const b = tops[Math.floor(along) + 1];
    const t = along - Math.floor(along);
    const [p, q] = [laid(this.hill.plan.bend, a.x + hand * LIFT.aside, -a.s), laid(this.hill.plan.bend, b.x + hand * LIFT.aside, -b.s)];
    return { x: p.x + (q.x - p.x) * t, y: a.y + (b.y - a.y) * t - LIFT.sags * 4 * t * (1 - t), z: p.z + (q.z - p.z) * t, turn: Math.atan2(-(q.z - p.z), q.x - p.x) };
  }

  update(seconds: number): void {
    const { from, to } = this.lift;
    const long = to - from;
    const gone = (seconds * LIFT.speed) % LIFT.chairs;
    for (let i = 0; i < this.count; i += 1) {
      for (const hand of [-1, 1]) {
        // Up the hill on one side, down it on the other. The chairs face the way they go.
        const on = ((i * LIFT.chairs + gone) / (this.count * LIFT.chairs)) * long;
        const at = this.at(hand > 0 ? from + on : to - on, hand);
        this.place.position.set(at.x, at.y, at.z);
        this.place.rotation.set(0, at.turn + (hand > 0 ? 0 : Math.PI), Math.sin(seconds * 1.3 + i * 2.1) * 0.03);
        this.place.updateMatrix();
        this.chairs.setMatrixAt(i * 2 + (hand > 0 ? 1 : 0), this.place.matrix);
      }
    }
    this.chairs.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((part) => (part as Mesh).geometry?.dispose());
    this.look.dispose();
  }
}
