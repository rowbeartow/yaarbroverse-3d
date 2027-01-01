// What there is to do on the way down a hill, drawn: gates, fallen logs, rocks,
// ice and ramps, each where the rules have it (src/game/course.ts, hill.ts). The
// marmots and their snowballs move, and are in src/view/sledders.ts.

import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COURSE, type Course } from '../../game/course';
import type { Hill } from '../../game/hill';
import { noise, seeded } from '../noise';
import { bendCopies, bendShape } from './bent';
import { skyLit } from './snow-light';

const SNOW = new Color(0xe6edf5);
const RED = 0xe2362f;
const BLUE = 0x2467d8;

/** Colours a shape by which way it faces: snow on what looks up, `under` on the rest. */
const snowedOn = (shape: BufferGeometry, under: number, from = 0.55): BufferGeometry => {
  const plain = shape.index ? shape.toNonIndexed() : shape;
  plain.deleteAttribute('uv');
  plain.computeVertexNormals();
  const normals = plain.getAttribute('normal');
  const own = new Color(under);
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i += 1) (normals.getY(i) > from ? SNOW : own).toArray(colors, i * 3);
  plain.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return plain;
};
const painted = (shape: BufferGeometry, color: number): BufferGeometry => snowedOn(shape, color, 2);

/** A sheet laid on the snow between two places down the hill and two across it, `up` over it. */
const sheet = (height: (x: number, z: number) => number, s: number, to: number, left: number, right: number, up: number, rows: number, columns: number, color: (across: number, along: number) => Color): BufferGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= columns; c += 1) {
      const z = -(s + ((to - s) * r) / rows);
      const x = left + ((right - left) * c) / columns;
      positions.push(x, height(x, z) + up, z);
      colors.push(...color(c / columns, r / rows).toArray());
      if (r === rows || c === columns) continue;
      const a = r * (columns + 1) + c;
      index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
};

/** `height` is the snow as it is drawn. */
export const buildCourse = (course: Course, hill: Hill, height: (x: number, z: number) => number, simple: boolean): { group: Group; dispose(): void } => {
  const { bend } = hill.plan;
  const group = new Group();
  group.name = 'course';
  const random = seeded(77);
  const matt = skyLit(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), simple);
  const stripes = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  skyLit(stripes, simple);
  const glass = simple ? new MeshLambertMaterial({ vertexColors: true }) : new MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const add = (shape: BufferGeometry | null, look: MeshLambertMaterial | MeshStandardMaterial, casts: boolean): void => {
    if (!shape) return;
    const mesh = new Mesh(bendShape(shape, bend), look);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // Gates: two tall poles with a flag outside each, and a stripe across the snow between them, red and blue by turns, so the way through is plain from far off.
  const place = new Object3D();
  for (const [color, turn] of [[RED, 0], [BLUE, 1]] as const) {
    const mine = course.gates.filter((_, i) => i % 2 === turn);
    if (!mine.length) continue;
    const flag = new BufferGeometry();
    flag.setAttribute('position', new Float32BufferAttribute([0, 2.35, 0, 0, 1.35, 0, 0.95, 1.35, 0.06, 0, 2.35, 0, 0.95, 1.35, 0.06, 0.95, 2.35, 0.06], 3));
    const pole = mergeGeometries([painted(new CylinderGeometry(0.055, 0.065, 2.5, 7).translate(0, 1.25, 0), color), painted(flag, color)])!;
    const poles = new InstancedMesh(pole, matt, mine.length * 2);
    mine.forEach((gate, i) =>
      [-1, 1].forEach((hand, k) => {
        const x = gate.x + hand * (gate.half + 0.25);
        place.position.set(x, height(x, -gate.s) - 0.15, -gate.s);
        place.rotation.set(0, hand > 0 ? 0 : Math.PI, 0);
        place.updateMatrix();
        poles.setMatrixAt(i * 2 + k, place.matrix);
      }),
    );
    poles.castShadow = true;
    bendCopies(poles, bend);
    group.add(poles);
    const dye = new Color(color);
    add(mergeGeometries(mine.map((gate) => sheet(height, gate.s - 0.22, gate.s + 0.22, gate.x - gate.half, gate.x + gate.half, 0.05, 1, 6, () => dye))), stripes, false);
  }

  // Logs: fallen firs with snow along the top and the stubs of their boughs.
  const { high, half } = COURSE.log;
  add(
    course.logs.length
      ? mergeGeometries(
          course.logs.map((log) => {
            const long = log.to - log.from;
            const stubs = Array.from({ length: Math.round(long / 1.1) }, (_, i) => {
              const round = 0.6 + random() * 1.9;
              return new CylinderGeometry(0.03, 0.06, 0.6, 5).translate(0, half + 0.18, 0).rotateX(round * (i % 2 ? 1 : -1)).translate(-long / 2 + (i + 0.5) * 1.1, 0, 0);
            });
            const trunk = new CylinderGeometry(half * 0.8, half, long, 11, Math.max(2, Math.round(long / 1.5))).rotateZ(-Math.PI / 2);
            const left = height(log.from, -log.s);
            const right = height(log.to, -log.s);
            return snowedOn(mergeGeometries([trunk, ...stubs].map((part) => part.toNonIndexed()))!, 0x8f6443, 0.5)
              .rotateZ(Math.atan2(right - left, long))
              .translate((log.from + log.to) / 2, (left + right) / 2 + high - half, -log.s);
          }),
        )
      : null,
    matt,
    true,
  );

  // Rocks: broken lumps with snow on their tops.
  const rocks = hill.plan.trees.filter((tree) => tree.rock);
  for (let kind = 0; kind < 3; kind += 1) {
    const mine = rocks.filter((_, i) => i % 3 === kind);
    if (!mine.length) continue;
    const lump = new IcosahedronGeometry(1, 2);
    const at = lump.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const out = 0.8 + 0.42 * noise(x * 1.3 + kind * 7, y * 1.3 + 3, z * 1.3);
      at.setXYZ(i, x * out, Math.max(-0.4, y * out), z * out);
    }
    const mesh = new InstancedMesh(snowedOn(lump, 0x6a7180, 0.62), matt, mine.length);
    mine.forEach((rock, i) => {
      place.position.set(rock.x, height(rock.x, rock.z), rock.z);
      place.rotation.set(0, random() * Math.PI * 2, 0);
      place.scale.set(rock.radius * 1.12, rock.tall, rock.radius * 1.12);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    });
    place.scale.setScalar(1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bendCopies(mesh, bend);
    group.add(mesh);
  }

  // Ice: clear and blue, pale at its ragged edges.
  const deep = new Color(0x6fb2d6);
  const pale = new Color(0xcfe8f4);
  add(
    course.ice.length
      ? mergeGeometries(
          course.ice.map((ice) =>
            sheet(height, ice.s, ice.to, ice.left, ice.right, 0.045, Math.ceil((ice.to - ice.s) / 1.2), Math.ceil((ice.right - ice.left) / 0.7), (across, along) => {
              const edge = Math.min(across, 1 - across, along, 1 - along) * 9 - 0.4;
              const crack = Math.abs(noise(across * 6 + ice.s, along * 9, 2) - 0.5) < 0.035 ? 0.7 : 0;
              return new Color().lerpColors(pale, deep, Math.min(1, Math.max(0, edge + noise(across * 11, along * 17, ice.s) - 0.4))).lerp(pale, crack);
            }),
          ),
        )
      : null,
    glass,
    false,
  );

  // Ramps: packed snow, an orange line up each side and along the lip.
  const orange = new Color(0xff7a1a);
  add(
    (hill.plan.ramps ?? []).length
      ? mergeGeometries(
          hill.plan.ramps!.flatMap((ramp) => {
            const top = (x: number, z: number): number => height(x, z) + hill.ramp(x, z);
            const end = ramp.s + ramp.long;
            const left = ramp.x - ramp.half;
            const right = ramp.x + ramp.half;
            const slope = sheet(top, ramp.s, end - 0.01, left + 0.02, right - 0.02, 0.04, 10, 12, (across, along) => (Math.abs(across - 0.5) > 0.4 || along > 0.93 ? orange : SNOW));
            // The front of it, from the lip down to the snow.
            const face = new BufferGeometry();
            const front = [left + 0.5, ramp.x, right - 0.5];
            const corners = front.flatMap((x) => [[x, top(x, -end + 0.01) + 0.04, -end], [x, height(x, -end) - 0.3, -end]]);
            face.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3));
            face.setAttribute('color', new Float32BufferAttribute(corners.flatMap((_, i) => (i % 2 ? SNOW : orange).toArray()), 3));
            face.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
            face.computeVertexNormals();
            return [slope, face];
          }),
        )
      : null,
    matt,
    true,
  );

  return {
    group,
    dispose() {
      group.traverse((node) => (node as Mesh).geometry?.dispose());
      matt.dispose();
      stripes.dispose();
      glass.dispose();
    },
  };
};
