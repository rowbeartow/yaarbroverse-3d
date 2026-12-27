// The hero model files in assets/heroes/: each holds a skeleton and the clips
// its entry in src/view/hero-model.ts asks for, and stays small. This catches
// a file compressed from the wrong original, or a script that lost a clip.

import { readFileSync, statSync } from 'node:fs';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HERO_MODELS, findClip } from '../src/view/hero-model';

const path = (file: string): string => `assets/heroes/${file}`;
const files = new Map<string, Document>();

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const spec of Object.values(HERO_MODELS)) {
    files.set(spec.file, await io.readBinary(new Uint8Array(readFileSync(path(spec.file)))));
  }
});

const clipNames = (file: string): string[] => files.get(file)!.getRoot().listAnimations().map((clip) => clip.getName());
const boneNames = (file: string): string[] => files.get(file)!.getRoot().listSkins().flatMap((skin) => skin.listJoints().map((joint) => joint.getName()));

describe('the hero model files', () => {
  for (const [hero, spec] of Object.entries(HERO_MODELS)) {
    it(`${hero}: the file is compressed, with a skeleton, and well under the size the originals were`, () => {
      const root = files.get(spec.file)!.getRoot();
      expect(statSync(path(spec.file)).size).toBeLessThan(2 * 1024 * 1024);
      expect(root.listExtensionsUsed().map((extension) => extension.extensionName)).toEqual(
        expect.arrayContaining(['EXT_meshopt_compression', 'KHR_texture_basisu']),
      );
      expect(root.listSkins().length).toBe(1);
      expect(boneNames(spec.file).length).toBeGreaterThan(10);
    });

    it(`${hero}: has a clip for walking and one for running`, () => {
      const clips = clipNames(spec.file).map((name) => ({ name }));
      expect(findClip(clips as never, spec.clips.walk)).not.toBeNull();
      expect(findClip(clips as never, spec.clips.run)).not.toBeNull();
    });
  }

  it('Yaarbro: holds one clip from each of his Meshy files, his four swimming clips and his four rope clips', () => {
    expect(clipNames('yaarbro.glb').sort()).toEqual(['climb', 'fish_cast', 'fish_reel', 'fish_show', 'idle', 'jump', 'landing', 'roll', 'rope_catch', 'rope_hang', 'rope_reach', 'rope_release', 'run', 'swim', 'tread', 'underwater', 'walblum_launch', 'walk']);
  });

  it('the new button leaves from a place on each hero that is there: under his arm as the guide file has it, and a front paw', () => {
    const guide = JSON.parse(readFileSync('tools/yaarbro.guide.json', 'utf8')) as { armpit: { bone: string; at: number[] } };
    expect(HERO_MODELS.Yaarbro!.strike!.from).toEqual({ bone: guide.armpit.bone, at: guide.armpit.at });
    for (const spec of Object.values(HERO_MODELS)) {
      if (!spec.strike) continue;
      const bones = boneNames(spec.file);
      expect(bones).toEqual(expect.arrayContaining([spec.strike.from.bone, ...spec.strike.over]));
    }
  });

  it('Yaarbro: every clip happens on the spot, because the rules own where he is', () => {
    const root = files.get('yaarbro.glb')!.getRoot();
    // The bone the whole body hangs from, in the units of the file (centimetres).
    for (const clip of root.listAnimations()) {
      for (const channel of clip.listChannels()) {
        if (channel.getTargetPath() !== 'translation' || channel.getTargetNode()!.getName() !== 'Hips') continue;
        const output = channel.getSampler()!.getOutput()!;
        const low = [Infinity, Infinity, Infinity];
        const high = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < output.getCount(); i += 1) {
          output.getElement(i, []).forEach((part, k) => {
            low[k] = Math.min(low[k], part);
            high[k] = Math.max(high[k], part);
          });
        }
        // Side to side and forward: a sway of a few centimetres, never a journey.
        expect(high[0] - low[0], `${clip.getName()} sideways`).toBeLessThan(15);
        expect(high[2] - low[2], `${clip.getName()} forward`).toBeLessThan(15);
        // Up and down: he may crouch or tuck, but never leaves for the sky. Hanging from a rope the
        // game holds him by his hands (src/view/ropes.ts), so how high the hips are does not matter there.
        if (!['rope_catch', 'rope_hang'].includes(clip.getName())) expect(high[1], `${clip.getName()} height`).toBeLessThan(200);
      }
    }
  });

  it('Yaarbro: the clips that repeat end where they began', () => {
    const root = files.get('yaarbro.glb')!.getRoot();
    for (const clip of root.listAnimations()) {
      if (!['idle', 'walk', 'run'].includes(clip.getName())) continue;
      for (const sampler of clip.listSamplers()) {
        const output = sampler.getOutput()!;
        const first = output.getElement(0, []);
        const last = output.getElement(output.getCount() - 1, []);
        const same = Math.max(...last.map((part, k) => Math.abs(part - first[k])));
        const flipped = Math.max(...last.map((part, k) => Math.abs(part + first[k])));
        // A turn can be written two ways round (all four numbers negated), which is not a difference.
        expect(last.length === 4 ? Math.min(same, flipped) : same, clip.getName()).toBeLessThan(0.01);
      }
    }
  });

  it('Caputo: holds every clip the rig script writes', () => {
    expect(clipNames('caputo.glb').sort()).toEqual(['claw_slash', 'falling', 'fish_cast', 'fish_reel', 'fish_show', 'idle', 'jump', 'landing', 'paddle', 'pounce', 'pounce_land', 'rope_catch', 'rope_hang', 'rope_reach', 'rope_release', 'run', 'shake', 'trot', 'underwater', 'walk']);
  });

  it('Caputo: has a spine, neck and head, a jaw that opens, shoulder blades, ears, four legs of three bones, and a tail of at least five', () => {
    const bones = boneNames('caputo.glb');
    expect(bones).toEqual(expect.arrayContaining(['hips', 'spine1', 'spine2', 'chest', 'neck', 'head']));
    expect(bones).toEqual(expect.arrayContaining(['blade_l', 'blade_r', 'ear_l', 'ear_r', 'jaw']));
    for (const leg of ['front', 'hind']) {
      for (const side of ['l', 'r']) {
        expect(bones).toEqual(expect.arrayContaining([`${leg}_upper_${side}`, `${leg}_lower_${side}`, `${leg}_paw_${side}`]));
      }
    }
    expect(bones.filter((name) => /^tail\d+$/.test(name)).length).toBeGreaterThanOrEqual(5);
  });

  it('Caputo: every clip moves, and the ones that repeat end where they began', () => {
    const root = files.get('caputo.glb')!.getRoot();
    for (const clip of root.listAnimations()) {
      const repeats = ['idle', 'walk', 'trot', 'run', 'falling'].includes(clip.getName());
      let moves = false;
      for (const sampler of clip.listSamplers()) {
        const output = sampler.getOutput()!;
        const first = output.getElement(0, []);
        // How far a later key is from the first. A turn can be written two
        // ways round (all four numbers negated), which is not a difference.
        const apart = (value: number[]): number => {
          const same = Math.max(...value.map((part, k) => Math.abs(part - first[k])));
          const flipped = Math.max(...value.map((part, k) => Math.abs(part + first[k])));
          return value.length === 4 ? Math.min(same, flipped) : same;
        };
        // A looping clip ends where it began, so it can repeat without a jump.
        if (repeats) expect(apart(output.getElement(output.getCount() - 1, [])), clip.getName()).toBeLessThan(0.002);
        for (let i = 1; i < output.getCount(); i += 1) {
          if (apart(output.getElement(i, [])) > 0.002) moves = true;
        }
      }
      // Never a frozen pose, standing or in the air.
      expect(moves, clip.getName()).toBe(true);
    }
  });

  it('Caputo: in the run each paw lands by itself, left hind, right hind, right front, left front', () => {
    const root = files.get('caputo.glb')!.getRoot();
    const clip = root.listAnimations().find((one) => one.getName() === 'run')!;
    const seconds = Math.max(...clip.listSamplers().map((sampler) => sampler.getInput()!.getMax([])[0]));
    /** Where a paw's toes are at a moment, worked down from the top of the skeleton. */
    const toes = (paw: Node, at: number): number => {
      const world = new Matrix4();
      for (let node: Node | null = paw; node; node = node.getParentNode()) {
        const parts = { translation: node.getTranslation() as number[], rotation: node.getRotation() as number[], scale: node.getScale() as number[] };
        for (const channel of clip.listChannels()) {
          if (channel.getTargetNode() !== node) continue;
          const times = channel.getSampler()!.getInput()!.getArray()!;
          const output = channel.getSampler()!.getOutput()!;
          let k = 0;
          while (k < times.length - 2 && times[k + 1] <= at) k += 1;
          const next = Math.min(k + 1, times.length - 1);
          const share = next === k ? 0 : Math.min(1, Math.max(0, (at - times[k]) / (times[next] - times[k])));
          const [a, b] = [output.getElement(k, []), output.getElement(next, [])];
          const path = channel.getTargetPath() as keyof typeof parts;
          parts[path] = path === 'rotation' ? new Quaternion(...a).slerp(new Quaternion(...b), share).toArray() : a.map((part, i) => part + (b[i] - part) * share);
        }
        world.premultiply(new Matrix4().compose(new Vector3(...parts.translation), new Quaternion(...parts.rotation), new Vector3(...parts.scale)));
      }
      // A paw's bone runs from the wrist to the toes.
      return new Vector3(0, paw.getName().startsWith('front') ? 0.253 : 0.267, 0).applyMatrix4(world).y;
    };
    const landings = ['hind_paw_l', 'hind_paw_r', 'front_paw_r', 'front_paw_l'].map((name) => {
      const paw = root.listNodes().find((node) => node.getName() === name)!;
      const steps = 200;
      const heights = Array.from({ length: steps }, (_, i) => toes(paw, (i / steps) * seconds));
      const ground = Math.min(...heights) + 0.03;
      const down = heights.map((height, i) => (height < ground && heights[(i + steps - 1) % steps] >= ground ? i / steps : -1)).filter((share) => share >= 0);
      expect(down, `${name} lands once a stride`).toHaveLength(1);
      return down[0];
    });
    // The owner's rule: four footfalls, never two paws together. An eighth of a stride is about 70 ms.
    const gaps = landings.map((share, i) => (landings[(i + 1) % 4] - share + 1) % 1);
    for (const gap of gaps) expect(gap).toBeGreaterThan(0.09);
    expect(gaps.reduce((sum, gap) => sum + gap, 0)).toBeCloseTo(1, 6);
  });

  it('Caputo: no clip carries him away from the spot, because the rules own where he is', () => {
    const root = files.get('caputo.glb')!.getRoot();
    for (const clip of root.listAnimations()) {
      for (const channel of clip.listChannels()) {
        if (channel.getTargetPath() !== 'translation' || channel.getTargetNode()!.getName() !== 'hips') continue;
        const output = channel.getSampler()!.getOutput()!;
        const low = [Infinity, Infinity, Infinity];
        const high = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < output.getCount(); i += 1) {
          output.getElement(i, []).forEach((part, k) => {
            low[k] = Math.min(low[k], part);
            high[k] = Math.max(high[k], part);
          });
        }
        // His file is in metres. A sway, a crouch or a bound, never a journey.
        for (const k of [0, 1, 2]) expect(high[k] - low[k], `${clip.getName()} axis ${k}`).toBeLessThan(0.4);
      }
    }
  });
});
