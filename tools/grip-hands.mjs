// Gives a hero's hands fingers that curl, so he can grip things. His Meshy
// skeleton ends at the wrist; this adds a bone for each finger's knuckle and
// middle joint and one for each thumb to his committed file, and shares the
// skin of the fingers out between them. At rest nothing moves: the shape, the
// clips and the pictures stay exactly as they are, and only what asks a hand
// to grip (src/view/ride-pose.ts) turns the new bones.
//
//   node tools/grip-hands.mjs <name> tools/<name>.hands.json
//
//   name   the hero: assets/heroes/<name>.glb is changed in place
//
// Run it once, after tools/compress-hero.mjs has made the file again. A file
// that has the bones already is left alone. Every new bone turns about its own
// x axis: a turn above 0 closes the hand.

import { readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { modelIO } from '../scripts/lib/compress-model.mjs';

const [name, guideFile] = process.argv.slice(2);
if (!name || !guideFile) {
  console.error('Usage: node tools/grip-hands.mjs <name> <guide.json>');
  process.exit(1);
}
const file = `assets/heroes/${name}.glb`;
const guide = JSON.parse(readFileSync(guideFile, 'utf8'));
const io = await modelIO();
const document = await io.readBinary(new Uint8Array(readFileSync(file)));
const root = document.getRoot();
const buffer = root.listBuffers()[0];
const [skin] = root.listSkins();
const bones = skin.listJoints();
if (bones.some((bone) => bone.getName().endsWith('Thumb1'))) {
  console.log(`${file} has hands that grip already`);
  process.exit(0);
}
const primitive = root.listMeshes()[0].listPrimitives()[0];
const places = primitive.getAttribute('POSITION');
const joints = primitive.getAttribute('JOINTS_0');
const weights = primitive.getAttribute('WEIGHTS_0');
const binds = bones.map((_, i) => new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i, [])));

const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const apart = (p, a, b) => {
  const line = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(line) / line.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(line, t));
};

const added = [];
/** A bone at `at` in the hand's space, turning about `hinge`, with the finger along its y. */
const addBone = (boneName, hand, parent, parentFrame, at, hinge, along) => {
  const x = hinge.clone().normalize();
  const z = new Vector3().crossVectors(x, along).normalize();
  const y = new Vector3().crossVectors(z, x);
  const frame = new Matrix4().makeBasis(x, y, z).setPosition(at);
  const local = parentFrame.clone().invert().multiply(frame);
  const position = new Vector3();
  const turn = new Quaternion();
  local.decompose(position, turn, new Vector3());
  const node = document.createNode(boneName).setTranslation(position.toArray()).setRotation(turn.toArray());
  parent.addChild(node);
  skin.addJoint(node);
  bones.push(node);
  binds.push(frame.clone().invert().multiply(binds[hand]));
  added.push(boneName);
  return { frame, node, index: bones.length - 1 };
};

const inHand = new Vector3();
const newJoints = new Uint8Array(joints.getCount() * 4);
const newWeights = new Float32Array(joints.getCount() * 4);
const shares = Array.from({ length: joints.getCount() }, (_, i) => {
  const which = joints.getElement(i, []);
  const how = weights.getElement(i, []);
  const mine = new Map();
  which.forEach((bone, k) => how[k] > 0 && mine.set(bone, (mine.get(bone) ?? 0) + how[k]));
  return mine;
});

for (const [handName, side] of Object.entries(guide.hands)) {
  const hand = bones.findIndex((bone) => bone.getName() === handName);
  if (hand < 0) throw new Error(`${file} has no bone called ${handName}`);
  const at = ([x, y, z]) => new Vector3(x * side, y, z);
  const palm = new Vector3(side, 0, 0);
  const prefix = handName.replace('Hand', '');
  const fingers = Object.entries(guide.fingers).map(([finger, spots]) => {
    const [knuckle, middle, tip] = spots.map(at);
    const along = tip.clone().sub(knuckle).normalize();
    const hinge = new Vector3().crossVectors(along, palm);
    const first = addBone(`${prefix}${finger}1`, hand, bones[hand], new Matrix4(), knuckle, hinge, along);
    const second = addBone(`${prefix}${finger}2`, hand, first.node, first.frame, middle, hinge, along);
    return { knuckle, middle, tip, first, second };
  });
  const [thumbRoot, thumbTip] = guide.thumb.bone.map(at);
  const [hx, hy, hz] = guide.thumb.hinge;
  const thumbWay = thumbTip.clone().sub(thumbRoot).normalize();
  // Mirrored, a turn goes the other way about: the hinge keeps its x and changes the rest. It closes over the fingers.
  const thumb = addBone(`${prefix}Thumb1`, hand, bones[hand], new Matrix4(), thumbRoot, new Vector3(-hx, -hy * side, -hz * side), thumbWay);
  const { blend } = guide;
  let moved = 0;
  for (let i = 0; i < shares.length; i += 1) {
    const whole = shares[i].get(hand) ?? 0;
    if (whole <= 0) continue;
    inHand.fromArray(places.getElement(i, [])).applyMatrix4(binds[hand]);
    const near = fingers.map((finger) => Math.min(apart(inHand, finger.knuckle, finger.middle), apart(inHand, finger.middle, finger.tip)));
    const finger = fingers[near.indexOf(Math.min(...near))];
    const parts = [];
    const up = inHand.clone().sub(thumbRoot).dot(thumbWay);
    if (apart(inHand, thumbRoot, thumbTip) < Math.min(...near) && up > -blend.thumb[0] && inHand.x * side > guide.thumb.past) {
      parts.push([thumb.index, smooth(-blend.thumb[0], blend.thumb[1], up)]);
    } else {
      const bent = smooth(finger.knuckle.y - blend.knuckle[0], finger.knuckle.y + blend.knuckle[1], inHand.y);
      const over = smooth(finger.middle.y - blend.middle[0], finger.middle.y + blend.middle[1], inHand.y);
      parts.push([finger.first.index, bent * (1 - over)], [finger.second.index, bent * over]);
    }
    const taken = parts.reduce((sum, [, share]) => sum + share, 0);
    if (taken < 0.004) continue;
    moved += 1;
    shares[i].set(hand, whole * (1 - taken));
    for (const [bone, share] of parts) if (share > 0) shares[i].set(bone, whole * share);
  }
  console.log(`${handName}: ${moved} points shared out among the fingers`);
}

shares.forEach((mine, i) => {
  const most = [...mine].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = most.reduce((total, [, share]) => total + share, 0);
  most.forEach(([bone, share], k) => {
    newJoints[i * 4 + k] = bone;
    newWeights[i * 4 + k] = share / sum;
  });
});
// Weights are kept as whole numbers out of 255 that add up exactly.
const packed = new Uint8Array(newWeights.length);
for (let i = 0; i < newWeights.length; i += 4) {
  let left = 255;
  for (let k = 3; k > 0; k -= 1) {
    packed[i + k] = Math.round(newWeights[i + k] * 255);
    left -= packed[i + k];
  }
  packed[i] = left;
}
joints.setArray(newJoints);
weights.setArray(packed).setNormalized(true);
const matrices = new Float32Array(binds.length * 16);
binds.forEach((bind, i) => matrices.set(bind.elements, i * 16));
skin.setInverseBindMatrices(document.createAccessor().setType('MAT4').setArray(matrices).setBuffer(buffer));

const before = readFileSync(file).length;
const bytes = Buffer.from(await io.writeBinary(document));
writeFileSync(file, bytes);
console.log(`${file}: ${(before / 1048576).toFixed(2)} MB before, ${(bytes.length / 1048576).toFixed(2)} MB now. New bones: ${added.join(', ')}`);
