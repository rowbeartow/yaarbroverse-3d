// Yaarbro's hands (tools/grip-hands.mjs): fingers that curl, and nothing about
// him changed until something asks them to.
import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

let document: Document;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  document = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(new Uint8Array(readFileSync('assets/heroes/yaarbro.glb')));
});

const FINGERS = ['Index1', 'Index2', 'Middle1', 'Middle2', 'Ring1', 'Ring2', 'Pinky1', 'Pinky2', 'Thumb1'];

describe("Yaarbro's hands", () => {
  it('have a bone for each knuckle and middle joint and one for each thumb, and each moves some skin', () => {
    const skin = document.getRoot().listSkins()[0];
    const names = skin.listJoints().map((bone) => bone.getName());
    const shape = document.getRoot().listMeshes()[0].listPrimitives()[0];
    const joints = shape.getAttribute('JOINTS_0')!;
    const weights = shape.getAttribute('WEIGHTS_0')!;
    const moves = new Map<number, number>();
    for (let i = 0; i < joints.getCount(); i += 1) {
      const which = joints.getElement(i, []);
      const how = weights.getElement(i, []);
      expect(how.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 2);
      which.forEach((bone, k) => how[k] > 0.5 && moves.set(bone, (moves.get(bone) ?? 0) + 1));
    }
    for (const side of ['Left', 'Right']) {
      for (const finger of FINGERS) {
        const at = names.indexOf(`${side}${finger}`);
        expect(at, `${side}${finger}`).toBeGreaterThanOrEqual(0);
        expect(moves.get(at) ?? 0, `${side}${finger}`).toBeGreaterThan(8);
      }
    }
  });

  it('are where they were until they are asked to grip: no clip moves a finger, and at rest each goes with its hand', () => {
    const skin = document.getRoot().listSkins()[0];
    const bones = skin.listJoints();
    const binds = skin.getInverseBindMatrices()!;
    const fingers = new Set<Node>(bones.filter((bone) => FINGERS.some((finger) => bone.getName().endsWith(finger))));
    for (const clip of document.getRoot().listAnimations()) for (const channel of clip.listChannels()) expect(fingers.has(channel.getTargetNode()!)).toBe(false);
    const carried = (bone: Node): number[] => new Matrix4().fromArray(bone.getWorldMatrix()).multiply(new Matrix4().fromArray(binds.getElement(bones.indexOf(bone), []))).elements;
    for (const bone of fingers) {
      const hand = bones.find((each) => each.getName() === `${bone.getName().startsWith('Left') ? 'Left' : 'Right'}Hand`)!;
      const whole = carried(hand);
      carried(bone).forEach((part, i) => expect(part, bone.getName()).toBeCloseTo(whole[i], 4));
    }
  });
});
