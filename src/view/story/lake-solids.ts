// The storybook lake's solid things: worn granite boulders and crags, dark
// where the water wets them and mossy on top; the rocky point's cave mouths;
// the old pier's silvered boards on their posts; logs and posts that sink; and
// the snags that hold the rope swings.
//
// Looks only. As in the grove, every top is flat where a hero stands and as
// wide as the solid says (`solids.ts`).

import { AdditiveBlending, BoxGeometry, BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Level, Solid } from '../../game/level';
import { LEG, legsOf } from '../../game/reef';
import type { Rope } from '../../game/rope';
import { noise, rough, seeded, smooth } from '../noise';
import { glowPicture } from '../pictures';
import { placeMoving, type MovingView } from '../scenery';
import { Leaves } from './leaves';
import type { StoryMaterials } from './materials';
import type { Plants } from './plants';
import { sheet } from './sheet';
import { bank, log, post, solid, stump, wetLine } from './solids';
import { bough, joined } from './trees';

const TAU = Math.PI * 2;

/** How far under the water a shape reaches: just into the lake's bed. */
const footOf = (s: Solid, level: Level): number => {
  const pool = level.water?.find((w) => s.x >= w.minX - 1 && s.x <= w.maxX + 1 && s.z >= w.minZ - 1 && s.z <= w.maxZ + 1);
  return pool ? pool.floor - 1 : s.top - 5;
};
const surfaceOf = (level: Level): number => level.water?.[0]?.surface ?? 0;

/** A boulder standing out of the lake: flat on top as wide as its footing, rounding over and swelling as it goes down, cut by the odd flat face. */
const boulder = (s: Solid, materials: StoryMaterials, level: Level, plants: Plants): Group => {
  const group = new Group();
  const water = surfaceOf(level);
  const seed = s.x * 1.3 + s.z * 0.7;
  const random = seeded(Math.round(Math.abs(seed) * 997) + 3);
  const foot = footOf(s, level);
  const height = s.top - foot;
  const around = materials.simple ? 22 : Math.max(36, Math.round(s.halfX * 24));
  // Flat faces, as rock breaks: each a slice off the side.
  const faces = Array.from({ length: 7 }, (_, i) => ({ turn: ((i + random() * 0.8) / 7) * TAU, far: 0.93 + random() * 0.14, tilt: (random() - 0.35) * 0.16 }));
  const radius = (angle: number, depth: number): number => {
    const over = Math.min(1, depth / 0.42);
    // The shoulder: off the flat top in a quarter circle.
    const shoulder = 0.86 + 0.16 * Math.sqrt(1 - (1 - over) ** 2);
    let r = shoulder * (1.02 + 0.055 * depth) + 0.07 * rough(Math.cos(angle) * 1.8 + seed, depth * 0.7, Math.sin(angle) * 1.8) * over;
    for (const face of faces) {
      const facing = Math.cos(angle - face.turn);
      if (facing > 0.3) r = Math.min(r, (face.far + face.tilt * depth + 0.07 * depth) / facing + (1 - over) * 0.05);
    }
    return Math.max(r, 0.86 * shoulder) * s.halfX;
  };
  group.add(
    solid(
      sheet(
        materials.simple ? 9 : 24,
        around,
        (across, down, point) => {
          const angle = across * TAU;
          // The first quarter of the rows cross the top; the rest go down the side.
          const onTop = down < 0.25;
          const share = Math.sqrt(down * 4);
          const depth = onTop ? 0 : ((down - 0.25) / 0.75) ** 1.7 * height;
          const r = onTop ? radius(angle, 0) * share : radius(angle, depth);
          point.x = Math.cos(angle) * r;
          point.y = s.top - depth;
          point.z = Math.sin(angle) * r;
          point.s = (point.x + s.x) / 5 + depth * 0.14 * Math.cos(angle);
          point.t = (point.z + s.z) / 5 + depth * 0.2 * (Math.sin(angle) < 0 ? -1 : 1) * Math.min(1, Math.abs(Math.sin(angle)) * 3);
          const over = point.y - water;
          const patch = noise(point.x * 1.3 + seed, point.y * 1.1, point.z * 1.3);
          // Moss keeps to one side and the edges, so the middle reads as rock to stand on.
          point.moss = smooth(0.25, 0.5, over) * (smooth(0.5, 0.72, patch) * 0.75 + 0.35 * smooth(0.6, 1, share) * (onTop ? 1 : 0));
          point.light = (0.72 + 0.28 * smooth(0.25, 0.7, patch)) * (onTop ? 1 : wetLine(over));
        },
        { closed: true },
      ),
      materials.granite,
    ),
  );
  if (s.halfX > 1.4) {
    // A big one keeps a little garden in its cracks, off the way across.
    for (let i = 0; i < s.halfX * 7; i += 1) {
      const angle = random() * TAU;
      const r = s.halfX * (0.8 + random() * 0.14);
      plants.put(i % 5 === 0 ? 'fern' : 'tuft', s.x + Math.cos(angle) * r, s.top - 0.05, s.z + Math.sin(angle) * r, i % 5 === 0 ? 0.3 + random() * 0.2 : 0.2 + random() * 0.14, random() * TAU, 0xf2f6d0);
    }
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

/** How a bank or a crag stands in the lake: a low shore of earth and roots, or rock from its edge down. */
const lakeBank = (s: Solid, materials: StoryMaterials, level: Level, plants: Plants, random: () => number): Group => {
  const water = surfaceOf(level);
  const over = s.top - water;
  return bank(s, materials, plants, random, { under: footOf(s, level), spread: 0.13, hang: Math.min(1, over * 0.9), rock: s.kind === 'crag' ? 0.5 : Math.max(0.35, over * 0.9), water });
};

/**
 * Rock over a way through the water: a slab from its top to its underside. On
 * every face with open water before it there is a cave mouth at the waterline,
 * ringed with stones, with daylight low in it and a lane of light on the water,
 * so a player sees there is a way under.
 */
const arch = (s: Solid, materials: StoryMaterials, level: Level, plants: Plants, random: () => number): Group => {
  const group = new Group();
  const water = surfaceOf(level);
  group.add(bank({ ...s, safe: false }, materials, plants, random, { under: s.bottom, spread: 0, hang: 0, rock: 0.4, water }));
  // The underside, seen by a swimmer going through.
  const roof = solid(
    sheet(8, 8, (across, down, point) => {
      point.x = s.x + (across * 2 - 1) * (s.halfX + 0.25);
      point.z = s.z + (down * 2 - 1) * (s.halfZ + 0.25);
      const edge = Math.max(Math.abs(across * 2 - 1), Math.abs(down * 2 - 1));
      point.y = s.bottom + (1 - edge) * 0.25 * noise(point.x * 0.9, point.z * 0.9);
      point.s = point.x / 3;
      point.t = point.z / 3;
      point.light = 0.55;
    }),
    materials.granite,
  );
  group.add(roof);
  const pool = level.water?.find((w) => s.x >= w.minX && s.x <= w.maxX && s.z >= w.minZ && s.z <= w.maxZ);
  if (!pool || s.bottom >= water) return group;
  const dark = new MeshBasicMaterial({ color: 0x04141a });
  const daylight = new MeshBasicMaterial({ color: 0x9fe6d8, transparent: true, opacity: 0.8 });
  const glow = glowPicture('arch-light', 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const wide = dx ? s.halfZ : s.halfX;
    const out = dx ? s.halfX : s.halfZ;
    const blocked = level.solids.some((o) => o !== s && Math.abs(s.x + dx * (out + 0.5) - o.x) < o.halfX && Math.abs(s.z + dz * (out + 0.5) - o.z) < o.halfZ);
    if (blocked) continue;
    const across = wide * 0.72;
    const rise = Math.min(1.05, s.top - water - 0.45);
    const mouth = new CircleGeometry(1, 40, 0, Math.PI);
    const turn = Math.atan2(dx, dz);
    const at = (away: number): Vector3 => new Vector3(s.x + dx * (out + away), water, s.z + dz * (out + away));
    const opening = new Mesh(mouth, dark);
    opening.name = 'arch-opening';
    opening.scale.set(across, rise, 1);
    opening.position.copy(at(0.5));
    opening.rotation.y = turn;
    const through = new Mesh(mouth, daylight);
    through.name = 'arch-daylight';
    through.scale.set(across * 0.6, rise * 0.3, 1);
    through.position.copy(at(0.52));
    through.rotation.y = turn;
    const light = new Mesh(new PlaneGeometry(across * 1.8, 4.4), new MeshBasicMaterial({ map: glow, color: 0x9ff0dc, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, fog: false }));
    light.name = 'arch-light';
    light.rotation.set(-Math.PI / 2, 0, turn);
    light.position.copy(at(1.7)).setY(water + 0.09);
    light.renderOrder = 3;
    group.add(opening, through, light);
    // The stones round it, leaning on each other.
    const stones = 11;
    for (let i = 0; i < stones; i += 1) {
      const a = (i / (stones - 1)) * Math.PI;
      const side = Math.cos(a) * (across + 0.12);
      plants.put('boulder', s.x + dx * (out + 0.42) + dz * side, water + Math.sin(a) * (rise + 0.1) - 0.12, s.z + dz * (out + 0.42) - dx * side, 0.34 + random() * 0.18, random() * TAU);
    }
  }
  return group;
};

/** A box of wood from a board's middle, its grain along it, for joining with others. */
const plank = (wide: number, thick: number, long: number, random: () => number, shade: number): BufferGeometry => {
  const geometry = new BoxGeometry(wide, thick, long, 1, 1, 1);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const wear = new Float32Array(position.count * 3);
  const offS = random();
  const offT = random();
  for (let i = 0; i < position.count; i += 1) {
    const flat = Math.abs(normal.getY(i)) > 0.5;
    const end = Math.abs(normal.getZ(i)) > 0.5;
    uv.setXY(i, offS + (flat || end ? position.getX(i) : position.getY(i)) / 1.6, offT + (end ? position.getY(i) * 0.2 : position.getZ(i)) / 1.6);
    wear[i * 3 + 1] = shade * (normal.getY(i) > 0.5 ? 1 : normal.getY(i) < -0.5 ? 0.35 : 0.55);
  }
  geometry.setAttribute('wear', new Float32BufferAttribute(wear, 3));
  return geometry;
};

/** The old pier: boards laid across, silvered and a little uneven, on beams and rope-barked posts that go down into the lake. */
const deck = (s: Solid, materials: StoryMaterials, level: Level): Group => {
  const group = new Group();
  const random = seeded(Math.round(Math.abs(s.x * 31 + s.z * 17)) + 5);
  const water = surfaceOf(level);
  const foot = footOf(s, level);
  const alongX = s.halfX > s.halfZ;
  // Built as if the pier ran along z, then turned.
  const half = alongX ? s.halfZ : s.halfX;
  const long = (alongX ? s.halfX : s.halfZ) * 2;
  const wood: BufferGeometry[] = [];
  let at = -long / 2;
  while (at < long / 2 - 0.02) {
    const wide = Math.min(0.24 + random() * 0.13, long / 2 - at);
    // Never past the solid's own edge by more than a few centimetres, and never above its top.
    const over = 0.02 + random() * 0.07;
    const board = plank(half * 2 + over * 2, 0.1, wide - 0.022, random, 0.8 + random() * 0.2);
    // Its grain runs across the pier: the picture is turned with it.
    const uv = board.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getY(i), uv.getX(i));
    wood.push(board.rotateY((random() - 0.5) * 0.012).translate((random() - 0.5) * 0.03, s.top - 0.05 - random() * 0.014, at + wide / 2));
    at += wide;
  }
  for (const side of [-1, 1]) {
    wood.push(plank(0.18, 0.26, long - 0.1, random, 0.75).translate(side * (half - 0.28), s.top - 0.24, 0));
  }
  const posts: BufferGeometry[] = [];
  // Its posts stand where the rules have them, so a swimmer bumps into the ones they see: a pair at each beam, but for
  // any that the next deck's legs stand in for.
  const legs = legsOf(s);
  const stands = (leg: { x: number; z: number }): boolean => !level.pillars || level.pillars.some((p) => p.kind === 'leg' && Math.hypot(p.x - leg.x, p.z - leg.z) < 0.05);
  const count = legs.length / 2;
  for (let i = 0; i < count; i += 1) {
    const z = -long / 2 + LEG.inEnd + (i / (count - 1)) * (long - LEG.inEnd * 2);
    // A cross beam at each pair of posts.
    wood.push(plank(half * 2 + 0.3, 0.2, 0.18, random, 0.7).translate(0, s.top - 0.46, z));
    for (const side of [-1, 1]) {
      if (!stands(legs[i * 2 + (side > 0 ? 1 : 0)])) continue;
      const radius = LEG.radius * (0.86 + random() * 0.14);
      const shape = post(materials, radius, radius * 1.12, foot, s.top - 0.16, i * 3.3 + side, { lean: (random() - 0.5) * 0.02 });
      // Wet at the waterline, green just over it.
      const wear = shape.getAttribute('wear');
      const place = shape.getAttribute('position');
      for (let k = 0; k < wear.count; k += 1) {
        const over = place.getY(k) - water;
        wear.setX(k, 0.7 * smooth(0.55, 0.3, over) * smooth(-0.1, 0.12, over));
        wear.setY(k, wear.getY(k) * wetLine(over));
      }
      posts.push(shape.translate(side * (half - LEG.inSide), 0, z));
    }
    // A brace from post to post, above the water.
    if (s.top - water > 2 && i + 1 < count) {
      const gap = (long - LEG.inEnd * 2) / (count - 1);
      for (const side of [-1, 1]) {
        const reach = Math.hypot(gap, 1.5);
        const brace = plank(0.07, 0.13, reach, random, 0.6);
        brace.rotateX((i % 2 ? 1 : -1) * Math.atan2(1.5, gap)).translate(side * (half - 0.06), s.top - 1.3, z + gap / 2);
        wood.push(brace);
      }
    }
  }
  group.add(solid(joined(wood), materials.wood), solid(joined(posts), materials.drift));
  if (alongX) group.rotation.y = Math.PI / 2;
  group.position.set(s.x, 0, s.z);
  return group;
};

/** A floating log whichever way it lies, its top at the group's origin. */
const floating = (s: Solid, materials: StoryMaterials, random: () => number): Group => {
  const across = s.halfX > s.halfZ;
  const group = new Group();
  const shape = log({ ...s, halfX: across ? s.halfZ : s.halfX, halfZ: across ? s.halfX : s.halfZ, bottom: s.bottom - s.top, top: 0 }, materials, random, { drift: true });
  if (across) shape.rotation.y = Math.PI / 2;
  group.add(shape);
  return group;
};

/**
 * A step that swings down from a deck's edge: boards on two battens, hinged at
 * its back, with a rope from each front corner up to the deck. Folded, it
 * hangs flat against the deck's side.
 */
const loweredStep = (s: Solid, materials: StoryMaterials, level: Level): { shape: Group; view: MovingView } => {
  const random = seeded(Math.round(Math.abs(s.x * 53)) + 11);
  const by = s.motion?.kind === 'lower' ? s.motion.by : [];
  const from = Math.max(...level.solids.filter((each) => by.includes(each.id)).map((each) => each.top));
  const wood: BufferGeometry[] = [];
  const boards = Math.max(3, Math.round((s.halfZ * 2) / 0.3));
  const wide = (s.halfZ * 2) / boards;
  for (let i = 0; i < boards; i += 1) wood.push(plank(s.halfX * 2 - 0.06, 0.09, wide - 0.025, random, 0.85 + random() * 0.15).translate(0, -0.05, (i + 0.5) * wide));
  for (const side of [-1, 1]) wood.push(plank(0.14, 0.14, s.halfZ * 2 - 0.1, random, 0.7).translate(side * (s.halfX - 0.25), -0.16, s.halfZ));
  const shape = new Group();
  const holder = new Group();
  const body = new Group();
  body.add(solid(joined(wood), materials.wood));
  // The ropes, a metre long as made and stretched to reach.
  const ropes = [-1, 1].map((side) => {
    const rope = solid(post(materials, 0.028, 0.028, 0, 1, side * 2.3, { moss: 0 }), materials.drift);
    shape.add(rope);
    return rope;
  });
  holder.add(body);
  shape.add(holder);
  const view = { solid: s, holder, body, hung: { from, ropes } };
  placeMoving(view, 0);
  return { shape, view };
};

/** A log or post that sinks: the piece as it stands, moved whole. */
export const sinkingPiece = (s: Solid, materials: StoryMaterials, random: () => number, level: Level): { shape: Group; view: MovingView } => {
  if (s.motion?.kind === 'lower') return loweredStep(s, materials, level);
  const shape = new Group();
  const holder = new Group();
  let body: Group;
  if (s.kind === 'stump') {
    body = stump({ ...s, top: 0 }, materials, random, undefined, footOf(s, level) - s.top - 1);
    body.position.set(0, 0, 0);
  } else body = floating(s, materials, random);
  holder.add(body);
  shape.add(holder);
  const view = { solid: s, holder, body };
  placeMoving(view, 0);
  return { shape, view };
};

/** A lake's own kinds of solid, or null for one drawn as in the grove. */
export const lakeSolid = (s: Solid, materials: StoryMaterials, level: Level, plants: Plants, random: () => number): Group | null => {
  switch (s.kind) {
    case 'boulder':
      return boulder(s, materials, level, plants);
    case 'bank':
    case 'crag':
      return lakeBank(s, materials, level, plants, random);
    case 'arch':
      return arch(s, materials, level, plants, random);
    case 'deck':
      return deck(s, materials, level);
    // A wooded island is part of the surroundings: `lake.ts` draws it.
    case 'island':
      return new Group();
    case 'log': {
      const lying = floating(s, materials, random);
      lying.position.set(s.x, s.top, s.z);
      return lying;
    }
    default:
      return null;
  }
};

/** What holds a rope swing: an old snag to one side, a few boughs still green, and one bare bough out to where the rope is tied. */
export const ropeSnag = (rope: Rope, base: number, materials: StoryMaterials): Group => {
  const group = new Group();
  const foot = rope.foot ?? { x: rope.x, z: rope.z - 3 };
  const seed = rope.x * 0.37;
  const random = seeded(Math.round(Math.abs(rope.x) * 13) + 1);
  const top = rope.y + 4.6;
  const trunk = solid(post(materials, 0.14, 0.62, base, top, seed, { moss: 0.5 }), materials.bark);
  trunk.position.set(foot.x, 0, foot.z);
  group.add(trunk);
  const from = new Vector3(foot.x, rope.y + 0.55, foot.z);
  const reach = new Vector3(rope.x, rope.y + 0.12, rope.z).sub(from);
  const long = reach.length() + 0.7;
  const arm = solid(post(materials, 0.09, 0.2, -long / 2, long / 2, seed + 4, { moss: 0.7 }), materials.bark);
  const way = reach.clone().normalize();
  arm.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way));
  arm.position.copy(from).addScaledVector(way, long / 2);
  group.add(arm);
  const leaves = new Leaves();
  // Green toward the top, and none on the side the rope swings.
  const armTurn = Math.atan2(reach.z, reach.x);
  for (let i = 0; i < 34; i += 1) {
    const share = i / 33;
    const y = rope.y + 1.1 + share * 4;
    const turn = i * 2.39996;
    const size = 2.3 * (1 - share) + 0.5;
    if (share < 0.25 && Math.cos(turn - armTurn) > 0.4) continue;
    bough(leaves, { x: foot.x, y, z: foot.z }, turn, size * (0.8 + random() * 0.4), { wide: 0.5, drop: 0.32, lift: 0.12, picture: random() < 0.6 ? 'fir' : 'cedarA', light: 0.92, mirror: random() < 0.5 });
  }
  const green = new Mesh(leaves.build(), materials.boughs);
  group.add(green);
  return group;
};
