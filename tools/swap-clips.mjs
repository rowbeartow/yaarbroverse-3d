// Puts named clips from a freshly rigged model into a hero's committed file,
// and leaves everything else in that file as it is: the shape, the skin, the
// pictures and every other clip. For a change to a clip or two, so that nothing
// the owner has approved is made again.
//
//   node tools/swap-clips.mjs <rigged.glb> <name> <clip> [<clip> ...]
//
//   rigged.glb   the output of tools/rig-quadruped.py, with the same joints as the committed file
//   name         the hero: assets/heroes/<name>.glb is changed in place
//   clip         a clip to take. One the file does not have yet is added
//
// It stops if the two skeletons do not stand the same at rest.

import { readFileSync, writeFileSync } from 'node:fs';
import { dedup, prune, resample } from '@gltf-transform/functions';
import { modelIO } from '../scripts/lib/compress-model.mjs';

const [from, name, ...clips] = process.argv.slice(2);
if (!from || !name || clips.length === 0) {
  console.error('Usage: node tools/swap-clips.mjs <rigged.glb> <name> <clip> [<clip> ...]');
  process.exit(1);
}
const to = `assets/heroes/${name}.glb`;
const io = await modelIO();
const source = await io.readBinary(new Uint8Array(readFileSync(from)));
const target = await io.readBinary(new Uint8Array(readFileSync(to)));
await source.transform(resample());

const bones = new Map(target.getRoot().listNodes().map((node) => [node.getName(), node]));
for (const node of source.getRoot().listNodes()) {
  const mine = bones.get(node.getName());
  if (!mine || node.getMesh()) continue;
  const moved = Math.max(...node.getTranslation().map((part, i) => Math.abs(part - mine.getTranslation()[i])));
  const turned = 1 - Math.abs(node.getRotation().reduce((sum, part, i) => sum + part * mine.getRotation()[i], 0));
  if (moved > 0.002 || turned > 1e-4) throw new Error(`${node.getName()} does not rest in the same place in the two files: rig the whole model again instead`);
}

const buffer = target.getRoot().listBuffers()[0];
for (const clipName of clips) {
  const clip = source.getRoot().listAnimations().find((each) => each.getName() === clipName);
  if (!clip) throw new Error(`${from} has no clip called ${clipName}`);
  const old = target.getRoot().listAnimations().find((each) => each.getName() === clipName);
  if (old) {
    for (const part of [...old.listChannels(), ...old.listSamplers()]) part.dispose();
    old.dispose();
  }
  const copy = target.createAnimation(clipName);
  const accessor = (each) => target.createAccessor().setType(each.getType()).setArray(each.getArray().slice()).setNormalized(each.getNormalized()).setBuffer(buffer);
  for (const channel of clip.listChannels()) {
    const bone = bones.get(channel.getTargetNode().getName());
    if (!bone) throw new Error(`${to} has no bone called ${channel.getTargetNode().getName()}`);
    const was = channel.getSampler();
    const sampler = target.createAnimationSampler().setInput(accessor(was.getInput())).setOutput(accessor(was.getOutput())).setInterpolation(was.getInterpolation());
    copy.addSampler(sampler).addChannel(target.createAnimationChannel().setTargetNode(bone).setTargetPath(channel.getTargetPath()).setSampler(sampler));
  }
}
await target.transform(dedup({ propertyTypes: ['Accessor'] }), prune({ keepLeaves: true, keepExtras: true }));
const bytes = Buffer.from(await io.writeBinary(target));
const before = readFileSync(to).length;
writeFileSync(to, bytes);
console.log(`${to}: ${(before / 1048576).toFixed(2)} MB before, ${(bytes.length / 1048576).toFixed(2)} MB now. Clips: ${target.getRoot().listAnimations().map((clip) => clip.getName()).join(', ')}`);
