// Makes the fish of the lake's shoals (src/view/shoals.ts): scenery a swimmer
// sees underwater, never fished for. Each is one of the kids' picked fish
// (assets/fish/), standing straight, with far fewer triangles, no skeleton and
// no picture of its own: the game draws it with the full model's picture and
// bends it in code, so a whole shoal is one draw.
//
//   node tools/shoal-fish.mjs [triangles]
//
// Reads assets/fish/{perch,bass,trout}.glb and writes assets/fish/shoal.glb:
// one mesh for each, named after it, a metre long, nose to +z. `triangles` is
// how many each would keep at best (360 unless given): it stops earlier, at 700
// to 1,500, where going on would tear the picture along its seams and show as
// black patches. Look at them in the game after, on a dive.

import { readFileSync, writeFileSync } from 'node:fs';
import { Document } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { modelIO } from '../scripts/lib/compress-model.mjs';

const wanted = Number(process.argv[2] ?? 360);
const KINDS = ['perch', 'bass', 'trout'];
const io = await modelIO();
await MeshoptSimplifier.ready;
const out = new Document();
const buffer = out.createBuffer();
const scene = out.createScene();

/** A 4 by 4 grid (columns first) times a point, or times a direction when `w` is 0. */
const times = (m, [x, y, z], w) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);

for (const kind of KINDS) {
  const document = await io.readBinary(new Uint8Array(readFileSync(`assets/fish/${kind}.glb`)));
  const node = document.getRoot().listNodes().find((each) => each.getMesh() && each.getSkin());
  const skin = node.getSkin();
  const [primitive] = node.getMesh().listPrimitives();
  const [position, normal, uv, joints, weights] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((name) => primitive.getAttribute(name));
  const bones = skin.listJoints().map((joint) => joint.getWorldMatrix());
  const binds = bones.map((_, i) => skin.getInverseBindMatrices().getElement(i, []));
  const count = position.getCount();
  const points = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  // Where the skeleton holds each point of the skin as the fish lies at rest.
  for (let i = 0; i < count; i += 1) {
    const [p, n, j, w] = [position, normal, joints, weights].map((accessor) => accessor.getElement(i, []));
    for (let k = 0; k < 4; k += 1) {
      if (!w[k]) continue;
      const at = times(bones[j[k]], times(binds[j[k]], p, 1), 1);
      const way = times(bones[j[k]], times(binds[j[k]], n, 0), 0);
      for (let c = 0; c < 3; c += 1) {
        points[i * 3 + c] += at[c] * w[k];
        normals[i * 3 + c] += way[c] * w[k];
      }
    }
    uvs.set(uv.getElement(i, []), i * 2);
  }
  // About its own middle, a metre long.
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  points.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3], value);
    high[i % 3] = Math.max(high[i % 3], value);
  });
  const long = high[2] - low[2];
  for (let i = 0; i < points.length; i += 1) points[i] = (points[i] - (low[i % 3] + high[i % 3]) / 2) / long;
  for (let i = 0; i < count; i += 1) {
    const size = Math.hypot(...normals.subarray(i * 3, i * 3 + 3)) || 1;
    for (let c = 0; c < 3; c += 1) normals[i * 3 + c] /= size;
  }
  const full = new Uint32Array(primitive.getIndices().getArray());
  // Its picture's edges count too, so the stripes stay where they are.
  const [thin, error] = MeshoptSimplifier.simplifyWithAttributes(full, points, 3, uvs, 2, [0.6, 0.6], null, wanted * 3, 0.12, []);
  // Only the points still used.
  const order = new Map();
  for (const index of thin) if (!order.has(index)) order.set(index, order.size);
  const pick = (from, size) => {
    const kept = new Float32Array(order.size * size);
    for (const [was, now] of order) kept.set(from.subarray(was * size, was * size + size), now * size);
    return kept;
  };
  const accessor = (type, array) => out.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const mesh = out.createMesh(kind).addPrimitive(
    out
      .createPrimitive()
      .setIndices(accessor('SCALAR', new Uint16Array(thin.map((index) => order.get(index)))))
      .setAttribute('POSITION', accessor('VEC3', pick(points, 3)))
      .setAttribute('NORMAL', accessor('VEC3', pick(normals, 3)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', pick(uvs, 2))),
  );
  scene.addChild(out.createNode(kind).setMesh(mesh));
  console.log(`${kind}: ${full.length / 3} triangles to ${thin.length / 3}, ${count} points to ${order.size}, moved at most ${(error * 100).toFixed(1)}%; high ${((high[1] - low[1]) / long).toFixed(2)}, wide ${((high[0] - low[0]) / long).toFixed(2)}`);
}
const bytes = Buffer.from(await io.writeBinary(out));
writeFileSync('assets/fish/shoal.glb', bytes);
console.log(`assets/fish/shoal.glb: ${(bytes.length / 1024).toFixed(0)} KB`);
