// The storybook grove's solid things: banks bound by roots, standing on crags
// that rise out of the valley; fallen logs, stumps and root shelves with bark
// like twisted rope; moss that spills over every edge; mushroom springs.
//
// Looks only. Every top is where the rules have it: flat where a hero stands
// and as wide as the solid says, with the edge drawn by bank-outline.ts. What
// hangs, bulges or grows is beside or below it, starting downward at once, so
// nothing beside a top looks like more ground to stand on.

import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import { MOVE } from '../../game/hero';
import type { Level, Solid } from '../../game/level';
import { bankOutline, bankSeed, type BankOutline } from '../bank-outline';
import { noise, rough, seeded, smooth } from '../noise';
import { goldenLeaf, placeMoving, type LevelSolids, type MovingView, type MushroomView } from '../scenery';
import type { Materials } from '../materials';
import { through } from '../surface';
import { Leaves } from './leaves';
import type { StoryMaterials } from './materials';
import { boulderShape, type Plants } from './plants';
import { sheet } from './sheet';
import { bough as treeBough, joined, ropeTrunk } from './trees';

const TAU = Math.PI * 2;
/** How far down shapes go: out of sight in the valley's haze. */
export const UNDER = -34;

export const solid = (geometry: BufferGeometry, material: Material, fine = false): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (fine) mesh.userData.fine = true;
  return mesh;
};

// ---------- Moss over an edge ----------

/** Metres of edge that one length of the fringe picture covers, and how far down it hangs. */
const FRINGE = { long: 4.4, drop: 0.74 };

/**
 * Moss hanging from an edge. `edge` gives a place `along` metres round it and
 * the way out from it. Two layers: a long one against the side, and a short
 * bright one over it. Each leaves the edge going down.
 */
export const fringe = (leaves: Leaves, length: number, edge: (along: number) => { x: number; y: number; z: number; outX: number; outZ: number }, options: { long?: number; closed?: boolean; seed?: number } = {}): void => {
  const seed = options.seed ?? 0;
  for (const layer of [
    { out: 0.05, drop: 1, repeat: 1, shift: 0, light: 0.72 },
    { out: 0.13, drop: 0.62, repeat: 1.35, shift: 0.41, light: 1 },
  ]) {
    const pieces = Math.max(1, Math.round((length / FRINGE.long) * layer.repeat));
    const each = length / pieces;
    const columns = Math.max(3, Math.round(each / 0.42));
    for (let p = 0; p < pieces; p += 1) {
      leaves.curtain('fringe', columns, 2, (across, down) => {
        const place = edge((((p + across + layer.shift) * each) % length + length) % length);
        const hang = FRINGE.drop * layer.drop * (options.long ?? 1) * (0.75 + 0.5 * noise(place.x * 0.8 + seed, place.z * 0.8, layer.shift * 9));
        const out = layer.out * Math.sin(Math.min(1, down * 1.6) * Math.PI * 0.5) + 0.05 * down;
        return {
          x: place.x + place.outX * out,
          y: place.y + 0.012 + layer.shift * 0.01 - hang * down,
          z: place.z + place.outZ * out,
          nx: place.outX * (0.25 + 0.6 * down),
          ny: 0.95 - 0.5 * down,
          nz: place.outZ * (0.25 + 0.6 * down),
          light: layer.light * (1 - 0.35 * down),
          sway: down * 0.35,
        };
      });
    }
  }
};

// ---------- Banks ----------

/** Grass, clover and flowers on a bank's top: thick at the edges, thin where feet go. */
const carpet = (s: Solid, outline: BankOutline, plants: Plants, random: () => number): void => {
  /** Whether a place is on the top with `inset` metres to spare. */
  const inside = (x: number, z: number, inset: number): boolean => {
    const dx = Math.max(0, Math.abs(x) - (s.halfX - 1.4));
    const dz = Math.max(0, Math.abs(z) - (s.halfZ - 1.4));
    return Math.hypot(dx, dz) < 1.4 - inset;
  };
  const area = s.halfX * s.halfZ * 4;
  for (let i = 0; i < area * 15; i += 1) {
    const x = (random() * 2 - 1) * s.halfX;
    const z = (random() * 2 - 1) * s.halfZ;
    if (!inside(x, z, 0.02)) continue;
    // How near the side edges: the grass is long there and short along the way through.
    const side = smooth(s.halfX * 0.35, s.halfX, Math.abs(x) + 0.5 * rough((x + s.x) * 0.5, (z + s.z) * 0.5, 4.2));
    const patch = noise((x + s.x) * 0.55 + 7, (z + s.z) * 0.55);
    if (random() > 0.3 + 0.7 * side + 0.35 * (patch - 0.4)) continue;
    const size = 0.17 + 0.2 * side * (0.6 + 0.6 * patch) + random() * 0.07;
    const tint = patch > 0.62 ? 0xfff3b0 : patch < 0.32 ? 0xb8dca0 : 0xf2f6d0;
    plants.put('tuft', s.x + x, s.top - 0.02, s.z + z, size * 1.6, random() * TAU, tint, 0.72);
  }
  const count = (rate: number): number => Math.round(area * rate);
  for (let i = 0; i < count(0.42); i += 1) {
    const x = (random() * 2 - 1) * s.halfX;
    const z = (random() * 2 - 1) * s.halfZ;
    if (inside(x, z, 0.35)) plants.put('clover', s.x + x, s.top, s.z + z, 0.38 + random() * 0.3, random() * TAU);
  }
  // Flowers in little families, off the way through.
  for (let i = 0; i < count(0.05); i += 1) {
    const hand = random() < 0.5 ? -1 : 1;
    const cx = hand * s.halfX * (0.55 + random() * 0.4);
    const cz = (random() * 2 - 1) * s.halfZ * 0.92;
    const kind = random() < 0.6 ? 'daisy' : 'bell';
    for (let k = 0; k < 5; k += 1) {
      const x = cx + (random() - 0.5) * 0.9;
      const z = cz + (random() - 0.5) * 0.9;
      if (inside(x, z, 0.15)) plants.put(kind, s.x + x, s.top - 0.02, s.z + z, 0.8 + random() * 0.5, random() * TAU);
    }
  }
  // Ferns at the two side edges, leaning out over the drop, with a few young curls.
  for (let i = 0; i < Math.round(s.halfZ * 1.5); i += 1) {
    const hand = i % 2 === 0 ? -1 : 1;
    const across = (hand > 0 ? 0 : 0.5) + (random() - 0.5) * 0.42 * (s.halfZ / (s.halfX + s.halfZ));
    const edge = outline.at(across);
    const inset = 0.1 + random() * 0.25;
    if (i % 4 === 3) plants.put('fiddle', s.x + edge.x - edge.outX * inset, s.top - 0.02, s.z + edge.z - edge.outZ * inset, 0.7 + random() * 0.4, random() * TAU);
    else plants.put('fern', s.x + edge.x - edge.outX * inset, s.top - 0.06, s.z + edge.z - edge.outZ * inset, 0.55 + random() * 0.4, random() * TAU);
  }
};

export interface BankShape {
  /** How far down its side goes. */
  under: number;
  /** How much its crag spreads and steps on the way down: 1 in the deep valley, less beside water a hero swims in. */
  spread: number;
  /** How far the moss hangs over its edge: 1 is full length. */
  hang: number;
  /** How far down the earth gives way to rock. Left out: as deep as the grove's. */
  rock?: number;
  /** The height of the water it stands in: nothing grows below it, and the rock is dark where it is wet. */
  water?: number;
}

/** How dark rock is `over` metres above the water it stands in: wet just over the line and under it. */
export const wetLine = (over: number): number => 1 - 0.5 * smooth(0.3, 0.08, over);

export const bank = (s: Solid, materials: StoryMaterials, plants: Plants, random: () => number, shape: BankShape = { under: UNDER, spread: 1, hang: 1 }): Group => {
  const group = new Group();
  const seed = bankSeed(s.x, s.z);
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(44, Math.round(outline.length / (materials.simple ? 0.7 : 0.34)));
  const height = s.top - shape.under;

  // The top: flat, its picture laid in world metres, a little worn along the middle.
  group.add(
    solid(
      sheet(7, around, (across, down, point) => {
        const edge = outline.at(across);
        const share = Math.sqrt(down);
        point.x = edge.x * share;
        point.y = s.top;
        point.z = edge.z * share;
        point.s = (point.x + s.x) / (s.safe ? 2.4 : 4);
        point.t = (point.z + s.z) / (s.safe ? 2.4 : 4);
        // Shade in soft patches, and where the grass is long at the edges.
        point.light = 0.86 + 0.14 * noise((point.x + s.x) * 0.5, (point.z + s.z) * 0.5) - 0.12 * smooth(0.75, 1, share);
        point.moss = s.safe ? 0 : 0.6 * smooth(0.55, 0.8, noise((point.x + s.x) * 0.6 + 3, (point.z + s.z) * 0.6));
      }),
      s.safe ? materials.moss : materials.rock,
    ),
  );

  /**
   * The side, `depth` metres down and `across` of the way round: straight off
   * the edge and tucked in under the moss, then earth held by roots, then a
   * crag with ledges and buttresses that spreads as it drops into the valley.
   */
  const sideAt = (across: number, depth: number): { x: number; y: number; z: number; outX: number; outZ: number; hollow: number } => {
    const edge = outline.at(across);
    const angle = Math.atan2(edge.z / s.halfZ, edge.x / s.halfX);
    const round = 0.85 * smooth(1, 9, depth);
    let x = edge.x + (Math.cos(angle) * s.halfX * 1.06 - edge.x) * round;
    let z = edge.z + (Math.sin(angle) * s.halfZ * 1.06 - edge.z) * round;
    const y = s.top - depth;
    const wx = x + s.x;
    const wz = z + s.z;
    const tuck = -0.3 * smooth(0, 0.5, depth) * (1 - smooth(1, 2.6, depth));
    const buttress = rough(wx * 0.19 + seed, y * 0.05, wz * 0.19) * 2.9 * smooth(1.2, 5, depth);
    // Ledges: the crag steps out, holds, and steps out again.
    // Where it steps differs from one side to the next, so no ledge runs all the way round.
    const stepAt = depth * 0.3 + 3.4 * noise(wx * 0.2, wz * 0.2, 3.3);
    const ledge = (Math.floor(stepAt) + smooth(0.6, 0.95, stepAt - Math.floor(stepAt)) - 1.7) * 0.8 * smooth(2.4, 4.5, depth);
    const lumps = 0.34 * rough(wx * 0.62 + seed, y * 0.62, wz * 0.62) * smooth(0.3, 1.6, depth);
    const out = tuck + (buttress + ledge + 0.004 * depth * depth) * shape.spread + lumps;
    x += edge.outX * out;
    z += edge.outZ * out;
    return { x, y, z, outX: edge.outX, outZ: edge.outZ, hollow: smooth(-0.9, 0.5, buttress + lumps * 1.6) };
  };
  const tiles = Math.max(2, Math.round(outline.length / 4));
  group.add(
    solid(
      sheet(
        materials.simple ? 12 : 30,
        around,
        (across, down, point) => {
          const depth = down ** 2.1 * height;
          const at = sideAt(across, depth);
          point.x = at.x;
          point.y = at.y;
          point.z = at.z;
          point.s = across * tiles;
          // The crag widens as it drops, so its picture is let out downward by as much: blocks grow, and never stretch.
          point.t = (tiles / 1.57) * Math.log(1 + (1.57 * depth) / outline.length);
          point.blend =
            shape.rock === undefined
              ? smooth(1.7, 3.6, depth + 1.1 * rough(at.x * 0.5 + seed, at.z * 0.5, 7))
              : smooth(shape.rock * 0.5, shape.rock, depth + 0.3 * rough(at.x * 0.5 + seed, at.z * 0.5, 7));
          const patches = smooth(0.52, 0.78, noise(at.x * 0.42 + seed, at.y * 0.3, at.z * 0.42));
          point.moss = Math.max(patches * 0.8, 0.9 * (1 - smooth(0.15, 0.7, depth)));
          point.light = (0.3 + 0.7 * smooth(0.1, 2.2, depth)) * (0.5 + 0.5 * at.hollow);
          if (shape.water !== undefined) {
            point.light = (0.62 + 0.38 * at.hollow) * wetLine(at.y - shape.water);
            if (at.y < shape.water + 0.12) point.moss *= 0.3;
          }
        },
        { closed: true },
      ),
      materials.side,
    ),
  );

  if (!materials.simple && shape.water === undefined) {
    // Roots as thick as an arm, out from under the moss and down the earth.
    const rootCount = Math.round(outline.length / 1.7);
    const roots: BufferGeometry[] = [];
    for (let i = 0; i < rootCount; i += 1) {
      const start = (i + random() * 0.9) / rootCount;
      const long = 1.6 + random() * 3.4;
      const thick = 0.07 + random() * random() * 0.2;
      const drift = ((random() - 0.5) * 3) / outline.length;
      const wiggle = random() * TAU;
      roots.push(
        sheet(
          Math.round(long / 0.34),
          6,
          (across, down, point) => {
            const depth = 0.42 + down * long;
            const place = sideAt(start + drift * down + (0.22 / outline.length) * Math.sin(down * 6 + wiggle), depth);
            const angle = across * TAU;
            const r = thick * (1 - 0.75 * down) * (1 + 0.16 * Math.sin(angle * 3 + down * 7 + wiggle));
            // Standing off the earth, so each casts a shade of its own.
            const lift = r * 0.75 - 0.3 * smooth(0.12, 0, down) + 0.1 * Math.max(0, Math.sin(down * 5 + wiggle * 2));
            const cx = place.x + place.outX * lift;
            const cz = place.z + place.outZ * lift;
            point.x = cx + (place.outX * Math.cos(angle) - place.outZ * Math.sin(angle)) * r;
            point.y = place.y;
            point.z = cz + (place.outZ * Math.cos(angle) + place.outX * Math.sin(angle)) * r;
            point.s = across;
            point.t = depth / 2;
            point.moss = 0.8 * (1 - smooth(0.4, 1.4, depth));
            point.light = 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(angle)) * smooth(0.1, 1, depth);
          },
          { closed: true },
        ),
      );
    }
    if (roots.length) {
      const gripping = solid(joined(roots), materials.bark, true);
      gripping.castShadow = false;
      group.add(gripping);
    }

    // Boulders held in the earth and lodged on the ledges, well below the top.
    for (let i = 0; i < Math.round(outline.length / 3.2); i += 1) {
      const size = 0.3 + random() * random() * 0.8;
      const depth = 1.3 + size * 1.5 + random() * 4.5;
      const place = sideAt(random(), depth);
      plants.put('boulder', s.x + place.x - place.outX * size * 0.3, place.y, s.z + place.z - place.outZ * size * 0.3, size, random() * TAU);
    }
    // Ferns and small bushes that have seeded themselves in the side.
    for (let i = 0; i < Math.round(outline.length * 0.9); i += 1) {
      const depth = 1.1 + random() * random() * 9;
      const place = sideAt(random(), depth);
      const kind = random() < 0.6 ? 'fern' : random() < 0.6 ? 'bush' : 'gold';
      plants.put(kind, s.x + place.x - place.outX * 0.1, place.y - 0.1, s.z + place.z - place.outZ * 0.1, (kind === 'fern' ? 0.42 : 0.3) + random() * 0.35, random() * TAU, 0xe6f0d8);
    }
  }

  if (s.safe) {
    const leaves = new Leaves();
    fringe(
      leaves,
      outline.length,
      (along) => {
        const edge = outline.at(along / outline.length);
        return { x: edge.x, y: s.top, z: edge.z, outX: edge.outX, outZ: edge.outZ };
      },
      { seed, long: shape.hang },
    );
    const moss = new Mesh(leaves.build(), materials.hanging);
    moss.receiveShadow = true;
    group.add(moss);
    carpet(s, outline, plants, random);
  } else {
    // A bare bank: a few stones and a little fern at the sides only.
    for (let i = 0; i < 7; i += 1) {
      const hand = i % 2 === 0 ? -1 : 1;
      const x = s.x + hand * (s.halfX - 0.3 - random() * 0.5);
      const z = s.z + (random() * 2 - 1) * (s.halfZ - 0.9);
      if (i % 3 === 0) plants.put('fern', x, s.top - 0.04, z, 0.45 + random() * 0.25, random() * TAU);
      else plants.put('boulder', x, s.top, z, 0.14 + random() * 0.16, random() * TAU);
    }
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Logs and boughs ----------

/** A log end-on, `across` of the way round: flat on top as wide as the footing, round below. */
const logSection = (across: number, halfX: number, thickness: number): { x: number; y: number; up: number } => {
  const angle = across * TAU;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = halfX * 1.05 * Math.sign(s) * Math.abs(s) ** 0.8;
  const y = c >= 0 ? -thickness * 0.5 * (1 - c ** 0.14) : -thickness * 0.5 * (1 + (-c) ** 0.85);
  return { x, y, up: c };
};

interface LogOptions {
  /** Extra length past the far end (the last bough runs on into its cedar). */
  extend?: number;
  thickness?: number;
  /** Plants on it are drawn with the level's; a piece that moves carries none. */
  plants?: Plants;
  /** Driftwood: a log that has lain in a lake, silvered on top, with moss only here and there. */
  drift?: boolean;
}

/** A log with its top at `s.top`, its middle at x = z = 0. */
export const log = (s: Solid, materials: StoryMaterials, random: () => number, options: LogOptions = {}): Group => {
  const group = new Group();
  const thickness = options.thickness ?? s.top - s.bottom;
  const length = s.halfZ * 2 + (options.extend ?? 0);
  const middleZ = -(options.extend ?? 0) / 2;
  const simple = materials.simple;
  const rows = Math.max(6, Math.round(length / (simple ? 0.9 : 0.4)));
  const around = simple ? 18 : 40;
  const seed = s.z * 0.37 + s.x;
  const tilesAround = Math.max(1, Math.round((s.halfX * 4 + thickness * 2) / 2));
  const ropes = Math.max(9, Math.round((s.halfX * 4 + thickness * 2) / 0.42));
  const jag = (down: number, across: number): number => (Math.min(down, 1 - down) * length < 0.01 ? 0.24 * rough(across * 9 + seed, down * 3, 1.7) : 0);

  const body = sheet(
    rows,
    around,
    (across, down, point) => {
      const section = logSection(across, s.halfX, thickness);
      const z = middleZ - length / 2 + down * length;
      const below = smooth(0.25, -0.35, section.up);
      // Ropes of bark along it, twisting, below the walking top only.
      const angle = across * TAU + 0.09 * z + 0.2 * Math.sin(z * 0.8 + seed);
      const rope = Math.abs(Math.sin((angle * ropes) / 2));
      const swell = 1 + (0.11 * rope ** 0.7 - 0.03 + 0.07 * rough(z * 0.35 + seed, across * 3)) * below;
      point.x = section.x * swell;
      point.y = s.top + (section.y + thickness * 0.5) * swell - thickness * 0.5;
      if (section.up > 0.2) point.y = s.top + section.y;
      point.z = z + (down < 0.5 ? -1 : 1) * jag(down, across);
      point.s = across * tilesAround;
      point.t = z / 2;
      const shoulder = smooth(0.4, 0.95, Math.abs(section.x) / s.halfX);
      const patch = smooth(0.3, 0.6, noise(z * 0.5 + seed, across * 2.5));
      point.moss = smooth(-0.1, 0.3, section.up) * (options.drift ? 0.9 * smooth(0.45, 0.7, patch * (0.4 + shoulder * 0.7)) : Math.min(1, 0.35 + shoulder * 0.7 + patch * 0.6));
      point.light = (0.4 + 0.6 * smooth(-1, 0.1, section.up)) * (section.up > 0.2 ? 1 : 0.42 + 0.58 * rope ** 0.6);
    },
    { closed: true, flip: true },
  );
  group.add(solid(body, options.drift ? materials.drift : materials.bark));

  for (const end of [-1, 1]) {
    const cap = sheet(
      4,
      around,
      (across, down, point) => {
        const section = logSection(across, s.halfX, thickness);
        const share = 1 - down;
        point.x = section.x * share;
        point.y = s.top + (section.y + thickness * 0.5) * share - thickness * 0.5;
        point.z = middleZ + end * (length / 2 + jag(end < 0 ? 0 : 1, across) * share * share - (1 - share) * 0.14);
        point.s = 0.5 + (section.x / (s.halfX * 2.1)) * share * 0.92;
        point.t = 0.5 + ((section.y + thickness * 0.5) / thickness) * share * 0.92;
      },
      { closed: true, flip: end > 0 },
    );
    group.add(solid(cap, materials.rings));
  }

  if (options.drift) return group;
  // Moss spilling down both sides, and lichen under it.
  const leaves = new Leaves();
  const lichen = new Leaves();
  for (const hand of [-1, 1]) {
    fringe(leaves, length - 0.2, (along) => ({ x: hand * s.halfX * 1.02, y: s.top - 0.03, z: middleZ - (length - 0.2) / 2 + along, outX: hand, outZ: 0 }), { long: 0.85, seed: seed + hand });
    const drapes = Math.round(length * 0.55);
    for (let i = 0; i < drapes && !simple; i += 1) {
      const z = middleZ + (random() - 0.5) * (length - 0.8);
      const drape = 0.5 + random() * 0.9;
      const x = hand * s.halfX * (0.5 + 0.45 * random());
      lichen.add({
        picture: random() < 0.5 ? 'beardA' : 'beardB',
        steps: 2,
        side: { x: 0.3 * hand, z: 1 },
        path: (a) => ({ x, y: s.top - thickness * 0.75 - drape * (1 - a), z, half: 0.1 + drape * 0.08 }),
        normal: () => ({ x: hand * 0.7, y: 0.4, z: 0.4 }),
        light: () => 0.7,
        sway: (a) => (1 - a) * 1.2,
      });
    }
  }
  const moss = new Mesh(leaves.build(), materials.hanging);
  moss.receiveShadow = true;
  group.add(moss);
  if (lichen.triangles) group.add(new Mesh(lichen.build(), materials.beards));

  // Small things along the shoulders, clear of the way through.
  const plants = options.plants;
  if (plants && s.halfX > 0.6) {
    for (let i = 0; i < length * 5; i += 1) {
      const hand = random() < 0.5 ? -1 : 1;
      const x = hand * s.halfX * (0.72 + 0.25 * random());
      const z = middleZ + (random() - 0.5) * (length - 0.3);
      plants.put('tuft', s.x + x, s.top - 0.03, s.z + z, 0.2 + random() * 0.12, random() * TAU, 0xfff6c0, 0.8);
      if (i % 9 === 0) plants.put('clover', s.x + x * 0.9, s.top - 0.01, s.z + z, 0.3 + random() * 0.15, random() * TAU);
      if (i % 13 === 0) plants.put('fern', s.x + hand * s.halfX * 1.02, s.top - 0.12, s.z + z, 0.32 + random() * 0.18, random() * TAU);
    }
  }
  return group;
};

/** An upright trunk with rope bark, from `bottom` to `top`, its middle at x = z = 0. */
export const post = (materials: StoryMaterials, radiusTop: number, radiusBottom: number, bottom: number, top: number, seed: number, options: { moss?: number; lean?: number } = {}): BufferGeometry => {
  const height = top - bottom;
  const rope = ropeTrunk(seed, 1, Math.max(7, Math.round(radiusTop * 9)), 0.12);
  const middle = (radiusTop + radiusBottom) / 2;
  return sheet(
    Math.max(6, Math.round(height / (materials.simple ? 4 : 1.3))),
    materials.simple ? 12 : Math.max(18, Math.min(40, Math.round(radiusTop * 30))),
    (across, down, point) => {
      const angle = across * TAU;
      const depth = down ** 1.3 * height;
      const { out, groove } = rope(angle, 30 + depth);
      const r = (radiusTop + (radiusBottom - radiusTop) * smooth(0, height, depth)) * out;
      point.x = Math.cos(angle) * r + (options.lean ?? 0) * depth;
      point.y = top - depth;
      point.z = Math.sin(angle) * r;
      point.s = across * Math.max(1, Math.round((TAU * middle) / 2));
      point.t = depth / 2;
      point.light = groove * (0.55 + 0.45 * smooth(0, 1.6, depth));
      const patch = noise(Math.cos(angle) * 1.3 + seed, depth * 0.3, Math.sin(angle) * 1.3);
      point.moss = Math.max((options.moss ?? 0) * (1 - smooth(0, 1.6, depth)), smooth(0.56, 0.8, patch) * 0.85);
    },
    { closed: true },
  );
};

/** True when the end of a log (`end` is -1 for the far end, 1 for the near one) rests on a bank or a shelf at its own height. */
const endRests = (s: Solid, end: number, level: Level): boolean => {
  const edge = s.z + end * s.halfZ;
  return level.solids.some(
    (other) =>
      (other.kind === 'bank' || other.kind === 'shelf') &&
      Math.abs(other.top - s.top) < 0.6 &&
      Math.abs(other.x - s.x) < other.halfX + s.halfX &&
      Math.abs(edge - (other.z - end * other.halfZ)) < 0.5,
  );
};

/** Snags that hold a log up, under each end that rests on nothing else. */
const logPosts = (s: Solid, materials: StoryMaterials, rests: (end: number) => boolean): Group => {
  const group = new Group();
  const pieces: BufferGeometry[] = [];
  for (const end of [-1, 1]) {
    if (rests(end)) continue;
    pieces.push(post(materials, 0.42, 1, UNDER, s.bottom + 0.3, s.z + end, { moss: 0.9, lean: end * 0.014 }).translate(0, 0, end * (s.halfZ - 0.8)));
  }
  if (pieces.length) group.add(solid(joined(pieces), materials.bark));
  return group;
};

/** A log lying on the route, with its snags, in its place in the level. */
const lyingLog = (s: Solid, materials: StoryMaterials, plants: Plants, random: () => number, level: Level): Group => {
  const group = new Group();
  group.add(log(s, materials, random, { plants }), logPosts(s, materials, (end) => endRests(s, end, level)));
  group.position.set(s.x, 0, s.z);
  return group;
};

/** A high bough to walk along. One that lies across the route is the same shape turned a quarter turn. */
const limb = (s: Solid, materials: StoryMaterials, random: () => number, level: Level): Group => {
  const across = s.halfX > s.halfZ;
  const along: Solid = across ? { ...s, halfX: s.halfZ, halfZ: s.halfX } : s;
  const group = new Group();
  group.add(log(along, materials, random), logPosts(along, materials, (end) => !across && endRests(s, end, level)));
  // Sprays of green off its sides, below the top.
  const leaves = new Leaves();
  for (let i = 0; i < Math.round(along.halfZ * 1.6); i += 1) {
    const hand = i % 2 === 0 ? -1 : 1;
    const z = (random() * 2 - 1) * (along.halfZ - 0.6);
    treeBough(leaves, { x: hand * along.halfX * 0.8, y: s.top - 0.45, z }, (hand > 0 ? 0 : Math.PI) + (random() - 0.5) * 0.9, 1.3 + random() * 0.9, {
      wide: 0.6,
      drop: 0.5 + random() * 0.3,
      lift: 0.1,
      picture: random() < 0.5 ? 'cedarA' : 'cedarB',
      light: 0.9,
      mirror: random() < 0.5,
    });
  }
  group.add(new Mesh(leaves.build(), materials.boughs));
  if (across) group.rotation.y = Math.PI / 2;
  group.position.set(s.x, 0, s.z);
  return group;
};

/** The last bough, thick as a road, growing from the great cedar that holds the golden leaf. */
const greatBough = (s: Solid, materials: StoryMaterials, plants: Plants, random: () => number): Group => {
  const group = log(s, materials, random, { extend: 4, thickness: (s.top - s.bottom) * 1.5, plants });
  const cedar = post(materials, 2.5, 5, UNDER, s.top + 30, 5.5);
  group.add(solid(cedar.translate(0, 0, -s.halfZ - 3.8), materials.bark));
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Root shelves and stumps ----------

/** A root shelf: the flat top of a great burl, its edge drawn as a bank's is, tucking in below to a rope-barked trunk. */
const shelf = (s: Solid, materials: StoryMaterials, plants: Plants, random: () => number): Group => {
  const group = new Group();
  const seed = bankSeed(s.x, s.z);
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(40, Math.round(outline.length / 0.24));
  group.add(
    solid(
      sheet(5, around, (across, down, point) => {
        const edge = outline.at(across);
        const share = Math.sqrt(down);
        point.x = edge.x * share;
        point.y = s.top;
        point.z = edge.z * share;
        point.s = (point.x + s.x) / 2;
        point.t = (point.z + s.z) / 2;
        const patch = smooth(0.42, 0.66, noise(point.x * 0.9 + seed, point.z * 0.9, 2.2));
        point.moss = Math.min(1, 0.3 + 0.7 * smooth(0.55, 0.95, share) + 0.5 * patch);
        point.light = 0.9;
      }),
      materials.bark,
    ),
  );
  const height = s.top - UNDER;
  const waist = Math.min(s.halfX, s.halfZ) * 0.62;
  const rope = ropeTrunk(seed, 1, 11, 0.14);
  group.add(
    solid(
      sheet(
        materials.simple ? 10 : 24,
        around,
        (across, down, point) => {
          const depth = down ** 2 * height;
          const edge = outline.at(across);
          const angle = Math.atan2(edge.z, edge.x);
          const { out, groove } = rope(angle, 20 + depth);
          const r = waist * out * (1 + 0.026 * depth);
          const round = smooth(0.05, 2, depth);
          // Ropes of root run up the flare and take hold of the top.
          const pull = 1 - 0.1 * (1 - groove) * smooth(0.1, 0.9, depth);
          point.x = (edge.x + (Math.cos(angle) * r - edge.x) * round) * pull;
          point.y = s.top - depth;
          point.z = (edge.z + (Math.sin(angle) * r - edge.z) * round) * pull;
          point.s = across * Math.max(1, Math.round(outline.length / 2.2));
          point.t = depth / 2;
          const patch = noise(Math.cos(angle) * 1.2 + seed, depth * 0.35, Math.sin(angle) * 1.2);
          point.moss = Math.max(smooth(0.5, 0.75, patch) * 0.85, 1 - smooth(0, 0.6, depth));
          point.light = groove * (0.35 + 0.65 * smooth(0.2, 2.6, depth));
        },
        { closed: true },
      ),
      materials.bark,
    ),
  );
  const leaves = new Leaves();
  fringe(leaves, outline.length, (along) => {
    const edge = outline.at(along / outline.length);
    return { x: edge.x, y: s.top, z: edge.z, outX: edge.outX, outZ: edge.outZ };
  }, { long: 0.8, seed });
  const moss = new Mesh(leaves.build(), materials.hanging);
  moss.receiveShadow = true;
  group.add(moss);
  for (let i = 0; i < outline.length * 3.5; i += 1) {
    const edge = outline.at(random());
    const inset = 0.08 + random() * 0.35;
    plants.put('tuft', s.x + edge.x - edge.outX * inset, s.top - 0.03, s.z + edge.z - edge.outZ * inset, 0.2 + random() * 0.12, random() * TAU, 0xfff6c0, 0.8);
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

/** An old stump: rope bark, a pale cut top to aim a jump at, and moss round its rim. */
export const stump = (s: Solid, materials: StoryMaterials, random: () => number, plants?: Plants, under = UNDER): Group => {
  const group = new Group();
  const seed = s.x * 1.7 + s.z * 0.31;
  const outline = (angle: number): number => s.halfX * (1.02 + 0.03 * Math.sin(angle * 3 + seed) + 0.018 * Math.sin(angle * 7 + seed * 1.9));
  const height = s.top - under;
  const ropes = Math.max(9, Math.round(s.halfX * 11));
  const rope = ropeTrunk(seed, 1, ropes, 0.1);
  const around = materials.simple ? 20 : 40;
  group.add(
    solid(
      sheet(
        materials.simple ? 9 : 18,
        around,
        (across, down, point) => {
          const angle = across * TAU;
          const depth = down ** 1.8 * height;
          const { out, groove } = rope(angle, 25 + depth);
          const settle = smooth(0, 0.5, depth);
          const r = outline(angle) * (1 + (out - 1) * settle) * (1 + 0.016 * depth);
          point.x = Math.cos(angle) * r;
          point.y = s.top - depth;
          point.z = Math.sin(angle) * r;
          point.s = across * Math.max(1, Math.round((TAU * s.halfX) / 2));
          point.t = depth / 2;
          const patch = noise(Math.cos(angle) * 1.2 + seed, depth * 0.32, Math.sin(angle) * 1.2);
          point.moss = Math.max(smooth(0.5, 0.74, patch) * 0.9, 1 - smooth(0.05, 0.5, depth));
          point.light = (1 - settle * (1 - groove)) * (0.6 + 0.4 * smooth(0, 1.4, depth));
        },
        { closed: true },
      ),
      materials.bark,
    ),
  );
  group.add(
    solid(
      sheet(4, around, (across, down, point) => {
        const angle = across * TAU;
        const r = outline(angle) * down;
        point.x = Math.cos(angle) * r;
        point.y = s.top;
        point.z = Math.sin(angle) * r;
        point.s = 0.5 + Math.cos(angle) * down * 0.49;
        point.t = 0.5 + Math.sin(angle) * down * 0.49;
      }),
      materials.rings,
    ),
  );
  const leaves = new Leaves();
  const length = TAU * s.halfX;
  fringe(leaves, length, (along) => {
    const angle = (along / length) * TAU;
    const r = outline(angle);
    return { x: Math.cos(angle) * r, y: s.top + 0.01, z: Math.sin(angle) * r, outX: Math.cos(angle), outZ: Math.sin(angle) };
  }, { long: 0.85, seed });
  const moss = new Mesh(leaves.build(), materials.hanging);
  moss.receiveShadow = true;
  group.add(moss);
  if (plants) {
    for (let i = 0; i < length * 7; i += 1) {
      const angle = random() * TAU;
      const r = outline(angle) * (0.86 + 0.13 * random());
      plants.put('tuft', s.x + Math.cos(angle) * r, s.top - 0.03, s.z + Math.sin(angle) * r, 0.17 + random() * 0.1, random() * TAU, 0xfff6c0, 0.75);
    }
    for (let i = 0; i < 3; i += 1) {
      const angle = random() * TAU;
      plants.put('fern', s.x + Math.cos(angle) * s.halfX, s.top - 0.5 - random() * 2.5, s.z + Math.sin(angle) * s.halfX, 0.4 + random() * 0.25, random() * TAU);
    }
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Mushroom springs ----------

const mushroom = (s: Solid, materials: StoryMaterials, plants: Plants, random: () => number): { group: Group; view: MushroomView } => {
  const group = new Group();
  const radius = s.halfX;
  const stemHeight = 1;
  if (s.bottom < s.top - stemHeight - 0.5) {
    group.add(solid(post(materials, radius * 0.7, radius * 1.2, UNDER, s.top - stemHeight + 0.04, s.z * 0.9, { moss: 1 }), materials.bark));
  }
  const cap = new Group();
  cap.position.y = s.top - stemHeight;
  // A stout stem, narrow under the cap and swelling to a bulb.
  cap.add(
    solid(
      sheet(
        8,
        22,
        (across, down, point) => {
          const angle = across * TAU;
          const r = radius * (0.3 + 0.2 * down ** 2.2 + 0.05 * Math.sin(down * 7)) * (1 + 0.03 * Math.sin(angle * 5));
          point.x = Math.cos(angle) * r;
          point.y = (stemHeight - 0.24) * (1 - down);
          point.z = Math.sin(angle) * r;
          point.s = across;
          point.t = down;
        },
        { closed: true },
      ),
      materials.stem,
    ),
  );
  // From the stem out along the gills, round the rim and over the top. The top
  // is nearly flat as far as the footing goes; past it the cap rolls down.
  const profile: Array<[number, number]> = [
    [radius * 0.28, stemHeight - 0.3],
    [radius * 0.7, stemHeight - 0.42],
    [radius * 1.04, stemHeight - 0.56],
    [radius * 1.16, stemHeight - 0.5],
    [radius * 1.17, stemHeight - 0.34],
    [radius * 1.08, stemHeight - 0.13],
    [radius * 0.92, stemHeight - 0.01],
    [radius * 0.62, stemHeight + 0.08],
    [radius * 0.3, stemHeight + 0.115],
    [0, stemHeight + 0.12],
  ];
  const underShare = 0.27;
  const part = (rows: number, from: number, to: number, material: Material): Mesh =>
    solid(
      sheet(
        rows,
        40,
        (across, down, point) => {
          const angle = across * TAU;
          const [r, y] = through(profile, from + (to - from) * down);
          const wave = 1 + 0.018 * Math.sin(angle * 5 + s.z) * smooth(radius * 0.7, radius, r);
          point.x = Math.cos(angle) * Math.max(r, 0) * wave;
          point.y = y;
          point.z = Math.sin(angle) * Math.max(r, 0) * wave;
          // The gills are pictured from below; the cap from its middle out along its curve, so spots at the rim stay round.
          const reach = material === materials.gills ? r / (radius * 2.36) : 0.49 * (1 - down);
          point.s = 0.5 + Math.cos(angle) * reach;
          point.t = 0.5 + Math.sin(angle) * reach;
        },
        { closed: true, flip: true },
      ),
      material,
    );
  cap.add(part(4, 0, underShare, materials.gills), part(18, underShare, 1, materials.cap));
  group.add(cap);
  // Moss and ferns round its foot.
  if (s.bottom >= s.top - stemHeight - 0.5) {
    for (let i = 0; i < 26; i += 1) {
      const angle = random() * TAU;
      const r = radius * (0.5 + random() * 0.35);
      plants.put('tuft', s.x + Math.cos(angle) * r, s.bottom - 0.02, s.z + Math.sin(angle) * r, 0.22 + random() * 0.14, random() * TAU, 0xfff6c0);
    }
  }
  group.position.set(s.x, 0, s.z);
  return { group, view: { cap, sinceBounce: 10 } };
};

// ---------- Pieces that move ----------

/** A log balanced on a snag at its middle, its top at the holder's origin, where the rules tilt it. */
export const tippingLog = (s: Solid, materials: StoryMaterials, random: () => number): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const body = log({ ...s, x: 0, z: 0, top: 0, bottom: s.bottom - s.top }, materials, random);
  holder.add(body);
  const snag = solid(post(materials, 0.44, 1.1, UNDER, s.bottom + 0.2, s.z * 0.37 + s.x, { moss: 0.8 }), materials.bark);
  snag.position.set(s.x, 0, s.z);
  shape.add(holder, snag);
  const view = { solid: s, holder, body };
  placeMoving(view, 0);
  return { shape, view };
};

/** Crumbling moss: a thick mat on two rotten sticks that stay put when it falls. */
const mossPad = (s: Solid, materials: StoryMaterials): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const body = new Group();
  const thickness = s.top - s.bottom;
  const seed = bankSeed(s.x, s.z);
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(36, Math.round(outline.length / 0.25));
  body.add(
    solid(
      sheet(5, around, (across, down, point) => {
        const edge = outline.at(across);
        const share = Math.sqrt(down);
        point.x = edge.x * share;
        point.y = -0.05 * (1 - share) * noise(edge.x * 2 + seed, edge.z * 2);
        point.z = edge.z * share;
        point.s = (point.x + s.x) / 2.4;
        point.t = (point.z + s.z) / 2.4;
        // Bare, crumbly patches, so it never looks as sound as a bank.
        point.light = 0.6 + 0.4 * smooth(0.3, 0.55, noise(point.x * 1.6 + seed, point.z * 1.6));
      }),
      materials.moss,
    ),
    solid(
      sheet(
        5,
        around,
        (across, down, point) => {
          const edge = outline.at(across);
          const angle = Math.atan2(edge.z, edge.x);
          const depth = down * thickness * (1 + 0.7 * Math.max(0, Math.sin(angle * 7 + seed)));
          const pull = 1 - 0.45 * down;
          point.x = edge.x * pull;
          point.y = -depth;
          point.z = edge.z * pull;
          point.s = across * 3;
          point.t = depth / 4;
          point.moss = 0.8 - down;
          point.light = 0.7 - 0.3 * down;
        },
        { closed: true },
      ),
      materials.side,
    ),
  );
  const leaves = new Leaves();
  fringe(leaves, outline.length, (along) => {
    const edge = outline.at(along / outline.length);
    return { x: edge.x, y: 0, z: edge.z, outX: edge.outX, outZ: edge.outZ };
  }, { long: 0.7, seed });
  body.add(new Mesh(leaves.build(), materials.hanging));
  holder.add(body);
  shape.add(holder);
  for (const hand of [-1, 1]) {
    const stick = solid(post(materials, 0.13, 0.34, UNDER, s.bottom - 0.05, s.z + hand, { lean: hand * 0.012 }), materials.bark);
    stick.position.set(s.x + hand * s.halfX * 0.35, 0, s.z - hand * s.halfZ * 0.3);
    shape.add(stick);
  }
  const crumbs: MovingView['crumbs'] = [];
  const bit = boulderShape(9, 0);
  for (let i = 0; i < 12; i += 1) {
    const mesh = new Mesh(bit, materials.side);
    mesh.scale.setScalar(0.05 + (i % 4) * 0.02);
    mesh.visible = false;
    shape.add(mesh);
    crumbs.push({ mesh, speed: 0 });
  }
  const view: MovingView = { solid: s, holder, body, crumbs };
  placeMoving(view, 0);
  return { shape, view };
};

/** A windy bough: a mossy limb with sprays of green, growing from a great trunk that stands still beside the route. */
const windyBough = (s: Solid, materials: StoryMaterials, random: () => number): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const thickness = s.top - s.bottom;
  const body = log({ ...s, x: 0, z: 0, top: 0, bottom: -thickness }, materials, random);
  const armLength = 1.8;
  const arm = solid(post(materials, 0.24, 0.36, -armLength / 2, armLength / 2, s.z, { moss: 0.3 }), materials.bark);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-s.halfX - armLength / 2 + 0.25, -thickness * 0.55, 0);
  body.add(arm);
  const needles: Mesh[] = [];
  const count = Math.max(4, Math.round(s.halfZ * 1.6));
  for (let i = 0; i < count; i += 1) {
    for (const hand of [-1, 1]) {
      const leaves = new Leaves();
      treeBough(leaves, { x: 0, y: 0, z: 0 }, (hand > 0 ? 0 : Math.PI) + (random() - 0.5) * 0.8, 1.2 + random() * 0.5, { wide: 0.62, drop: 0.55, lift: 0.1, picture: random() < 0.5 ? 'cedarA' : 'cedarB', light: 0.95 });
      const spray = new Mesh(leaves.build(), materials.boughs);
      spray.position.set(hand * s.halfX * 0.85, -thickness * 0.4, -s.halfZ + 0.4 + ((s.halfZ * 2 - 0.8) * (i + (hand > 0 ? 0.5 : 0))) / count);
      spray.userData.rest = 0;
      body.add(spray);
      needles.push(spray);
    }
  }
  holder.add(body);
  shape.add(holder);
  const motion = s.motion?.kind === 'sway' ? s.motion : null;
  const great = solid(post(materials, 1, 2.2, UNDER, s.top + (motion?.rise ?? 0) + 14, s.x + s.z), materials.bark);
  great.position.set(s.x - s.halfX - armLength - 0.6, 0, s.z);
  shape.add(great);
  const view: MovingView = { solid: s, holder, body, needles };
  placeMoving(view, 0);
  return { shape, view };
};

/** Draws what the grove's own shapes do not cover: a lake's kinds of solid, and pieces that sink. */
export interface OtherKinds {
  solid(s: Solid, random: () => number): Group | null;
  sink?(s: Solid, random: () => number): { shape: Group; view: MovingView };
}

/** Draws every solid of a level in the storybook look. `others` is asked first, so surroundings can draw a kind their own way. */
export const buildStorySolids = (level: Level, materials: StoryMaterials, first: Materials, plants: Plants, others: OtherKinds): LevelSolids => {
  const group = new Group();
  const mushrooms = new Map<string, MushroomView>();
  const moving: MovingView[] = [];
  const pieces: LevelSolids['pieces'] = [];
  const random = seeded(20261223);
  for (const s of level.solids) {
    const shape = new Group();
    if (s.motion?.kind === 'float') shape.visible = false;
    else if ((s.motion?.kind === 'sink' || s.motion?.kind === 'lower') && others.sink) {
      const made = others.sink(s, random);
      shape.add(made.shape);
      moving.push(made.view);
    } else if (s.motion && s.motion.kind !== 'sink' && s.motion.kind !== 'lower') {
      const made = s.motion.kind === 'tip' ? tippingLog(s, materials, random) : s.motion.kind === 'crumble' ? mossPad(s, materials) : windyBough(s, materials, random);
      shape.add(made.shape);
      moving.push(made.view);
    } else {
      const other = others.solid(s, random);
      if (other) shape.add(other);
      else if (s.kind === 'mushroom') {
        const made = mushroom(s, materials, plants, random);
        shape.add(made.group);
        mushrooms.set(s.id, made.view);
      } else if (s.kind === 'bank') shape.add(bank(s, materials, plants, random));
      else if (s.kind === 'stump') shape.add(stump(s, materials, random, plants));
      else if (s.kind === 'shelf') shape.add(shelf(s, materials, plants, random));
      else if (s.kind === 'bough') shape.add(s.id === level.route[level.route.length - 1] ? greatBough(s, materials, plants, random) : limb(s, materials, random, level));
      else shape.add(lyingLog(s, materials, plants, random, level));
    }
    group.add(shape);
    const fine: Group['children'] = [];
    shape.traverse((part) => {
      if (part.userData.fine) fine.push(part);
    });
    pieces.push({ shape, near: s.z + s.halfZ + 10, far: s.z - s.halfZ - 10, fine });
  }
  const leaf = goldenLeaf(level, first);
  group.add(leaf.group);
  return { group, pieces, mushrooms, moving, leaf };
};
