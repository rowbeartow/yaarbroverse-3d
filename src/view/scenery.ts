// Turns the level's solids into smooth, textured shapes: mossy banks, fallen
// logs, stumps with cut-ring tops, mushroom springs, the canopy bough and the
// golden leaf. Looks only; the rules never read any of this.
//
// Every top surface matches the footing in the rules: flat where you stand,
// and as wide as the solid says. The lumps and flares are all below or beside.
// A bank's top has an irregular edge, which never reaches past where a hero
// can stand (bank-outline.ts).

import {
  AdditiveBlending,
  BufferGeometry,
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MOVE } from '../game/hero';
import { boulder, crag, deck } from './lake-solids';
import type { Level, Solid } from '../game/level';
import { loweredBy } from '../game/moving';
import { bankOutline, bankSeed } from './bank-outline';
import type { Materials } from './materials';
import { noise, rough, smooth } from './noise';
import { glowPicture } from './pictures';
import { surface, through } from './surface';

/** Where the mist begins and where it hides everything, and how far down shapes go. */
export const MIST_TOP = -2.5;
export const MIST_BOTTOM = -9;
const UNDER = -15;

const TAU = Math.PI * 2;

/** Small things scattered over the scenery, gathered here and drawn together. */
export interface Decor {
  fern(x: number, y: number, z: number, size: number, turn: number): void;
  grass(x: number, y: number, z: number, size: number, turn: number): void;
  rock(x: number, y: number, z: number, size: number, turn: number): void;
}

const solid = (geometry: BufferGeometry, material: Material): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

// ---------- Mossy banks ----------

/** A lumpy boulder about two units across, for the rock that shows round a bank's sides. */
const boulderGeometry = (): BufferGeometry => {
  const geometry = new IcosahedronGeometry(1, 2);
  const position = geometry.getAttribute('position');
  const moss = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    // Big lumps and small ones, so no two sides of it look alike.
    const lump = 1 + 0.38 * rough(x * 1.1, y * 1.1, z * 1.1) + 0.1 * rough(x * 3.1, y * 3.1, z * 3.1);
    position.setXYZ(i, x * lump, y * lump, z * lump);
    moss[i] = smooth(0.1, 0.7, y) * (0.5 + 0.5 * noise(x * 2, y * 2, z * 2));
  }
  geometry.setAttribute('moss', new Float32BufferAttribute(moss, 1));
  geometry.computeVertexNormals();
  return geometry;
};

const bank = (s: Solid, materials: Materials, decor: Decor, random: () => number): Group => {
  const group = new Group();
  const seed = bankSeed(s.x, s.z);
  // The top's edge: irregular and round-cornered, but never past where a hero
  // can stand (see bank-outline.ts).
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(48, Math.round(outline.length / 0.32));
  const ring = outline.length / TAU;

  // The top you stand on: flat, with the texture laid in world metres.
  const top = surface(5, around, (across, down, point) => {
    const edge = outline.at(across);
    const share = Math.sqrt(down);
    point.x = edge.x * share;
    point.y = s.top;
    point.z = edge.z * share;
    point.s = (point.x + s.x) / 3;
    point.t = (point.z + s.z) / 3;
  });
  group.add(solid(top, s.safe ? materials.mossTop : materials.stoneTop));

  /**
   * Where the rock face is, `depth` metres below the top and `across` of the
   * way round. At the top it is the top's own edge. Just below it tucks in
   * under the turf. Lower down it swells into lobes and lumps, and the whole
   * stack eases from the top's outline toward a rough oval, so the bank
   * stands on a rounded mass of rock and not a box. None of the swelling
   * starts until well below the top, so nothing beside the top looks like
   * more ground to stand on.
   */
  const rockAt = (across: number, depth: number): { x: number; z: number; outX: number; outZ: number } => {
    const edge = outline.at(across);
    const round = 0.8 * smooth(0.6, 7, depth);
    const angle = Math.atan2(edge.z / s.halfZ, edge.x / s.halfX);
    const x = edge.x + (Math.cos(angle) * s.halfX * 1.08 - edge.x) * round;
    const z = edge.z + (Math.sin(angle) * s.halfZ * 1.08 - edge.z) * round;
    const y = s.top - depth;
    const tuck = -0.16 * smooth(0, 0.35, depth) * (1 - smooth(0.7, 2, depth));
    const flare = 0.05 * depth + 0.009 * depth * depth;
    const lobes = 0.9 * rough(x * 0.21 + seed, y * 0.17, z * 0.21) * smooth(0.6, 2.8, depth);
    const lumps =
      (0.3 * rough(x * 0.45 + seed, y * 0.45, z * 0.45) + 0.12 * rough(x * 1.3, y * 1.3 + seed, z * 1.3)) * smooth(0.25, 1.4, depth);
    const out = tuck + flare + lobes + lumps;
    return { x: x + edge.outX * out, z: z + edge.outZ * out, outX: edge.outX, outZ: edge.outZ };
  };

  /**
   * How far the moss spills down the side at each place round the bank, in
   * metres: broad curtains with narrow tongues between, never a ruled hem.
   * A bare stone bank has only a thin worn edge.
   */
  const spill = (across: number): number => {
    if (!s.safe) return 0.22;
    const angle = across * TAU;
    const u = Math.cos(angle) * ring;
    const v = Math.sin(angle) * ring;
    const curtains = Math.max(0, rough(u * 0.55 + seed, v * 0.55, 9.1));
    const tongues = smooth(0.5, 0.8, noise(u * 1.8 + seed, v * 1.8, 4.4));
    return 0.38 + 1.2 * curtains + 0.8 * tongues;
  };

  // The rock, from the top's edge down into the mist.
  const tiles = Math.max(1, Math.round(outline.length / 3));
  const wall = surface(
    16,
    around,
    (across, down, point) => {
      const depth = down ** 1.6 * (s.top - UNDER);
      const rock = rockAt(across, depth);
      point.x = rock.x;
      point.y = s.top - depth;
      point.z = rock.z;
      point.s = across * tiles;
      point.t = depth / 3;
      // Moss creeps on below the cushion, thinning, then only grows in patches.
      const hem = spill(across);
      const hang = (s.safe ? 1 : 0.25) * (1 - smooth(hem * 0.8, hem * 1.5 + 0.7, depth));
      const patches = smooth(0.5, 0.75, noise(rock.x * 0.5 + seed, point.y * 0.35, rock.z * 0.5)) * (s.safe ? 0.9 : 0.45);
      point.moss = Math.min(1, Math.max(hang, patches));
    },
    { closed: true },
  );
  group.add(solid(wall, materials.rock));

  // The cushion of moss spilling over the side (or a worn stone edge). It drops
  // straight from the top's edge, is fattest a little way down and thins to
  // nothing at its hem.
  const lip = surface(
    6,
    around,
    (across, down, point) => {
      const depth = down * spill(across);
      const rock = rockAt(across, depth);
      const fat = (s.safe ? 0.2 : 0.05) * Math.sin(Math.PI * Math.min(down * 1.1, 1) ** 0.85) + 0.03 * smooth(0, 0.15, down);
      point.x = rock.x + rock.outX * fat;
      point.y = s.top - depth;
      point.z = rock.z + rock.outZ * fat;
      point.s = (point.x + s.x) / 3;
      point.t = (point.z + s.z) / 3 + depth / 3;
    },
    { closed: true },
  );
  group.add(solid(lip, s.safe ? materials.mossTop : materials.stoneTop));

  // Boulders bedded in the rock round the sides. Each sits well below the top
  // and half inside the face, so it reads as crag, not as a ledge to land on.
  const place = new Object3D();
  const rockCount = Math.round(outline.length / 2.6);
  const rocks = new InstancedMesh(boulderGeometry(), materials.rock, rockCount);
  for (let i = 0; i < rockCount; i += 1) {
    const across = (i + random() * 0.8) / rockCount;
    const size = 0.28 + random() * random() * 0.42;
    const depth = 0.6 + size * 1.3 + random() * 1.6;
    const rock = rockAt(across, depth);
    place.position.set(rock.x - rock.outX * size * 0.15, s.top - depth, rock.z - rock.outZ * size * 0.15);
    place.rotation.set(random() * TAU, random() * TAU, random() * 0.5);
    place.scale.set(size * (0.9 + random() * 0.7), size * (0.6 + random() * 0.3), size * (0.9 + random() * 0.7));
    place.updateMatrix();
    rocks.setMatrixAt(i, place.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.userData.fine = true;
  group.add(rocks);

  // Roots: they come out from under the turf and grip their way down the rock.
  const rootCount = Math.round(outline.length / 3);
  const roots: BufferGeometry[] = [];
  for (let i = 0; i < rootCount; i += 1) {
    const start = (i + random() * 0.8) / rootCount;
    const long = 1.5 + random() * 2.8;
    const thick = 0.07 + random() * 0.08;
    const drift = ((random() - 0.5) * 1.6) / outline.length;
    const wiggle = random() * TAU;
    const root = surface(
      Math.max(6, Math.round(long / 0.3)),
      5,
      (round, down, point) => {
        const depth = 0.04 + down * long;
        const across = start + drift * down + (0.12 / outline.length) * Math.sin(down * 5 + wiggle);
        const rock = rockAt(across, depth);
        const radius = thick * (1 - 0.7 * down);
        // Stand off the rock by a little less than its own thickness.
        const centreX = rock.x + rock.outX * (radius * 0.7 + 0.02);
        const centreZ = rock.z + rock.outZ * (radius * 0.7 + 0.02);
        const turn = round * TAU;
        point.x = centreX + (rock.outX * Math.cos(turn) - rock.outZ * Math.sin(turn)) * radius;
        point.y = s.top - depth;
        point.z = centreZ + (rock.outZ * Math.cos(turn) + rock.outX * Math.sin(turn)) * radius;
        point.s = round;
        point.t = depth / 1.5;
        point.moss = 0.5 * (1 - smooth(0.3, 1.5, depth));
      },
      { closed: true },
    );
    roots.push(root);
  }
  // All of a bank's roots are drawn as one shape.
  if (roots.length > 0) {
    const rootMesh = solid(mergeGeometries(roots), materials.bark);
    rootMesh.userData.fine = true;
    group.add(rootMesh);
    for (const root of roots) root.dispose();
  }

  // Ferns and grass along the side edges of safe banks, out of the walking line.
  if (s.safe) {
    const count = Math.round(s.halfZ * 2 * 1.1);
    for (let i = 0; i < count; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = s.x + side * (s.halfX - 0.15 - random() * 0.45);
      const z = s.z + (random() * 2 - 1) * (s.halfZ - 0.9);
      if (i % 3 === 0) decor.fern(x, s.top, z, 0.55 + random() * 0.35, random() * TAU);
      else decor.grass(x, s.top, z, 0.75 + random() * 0.6, random() * TAU);
    }
    // Low tufts over the rest of the top, thin enough to see the ground through.
    for (let i = 0; i < Math.round(s.halfX * s.halfZ * 1.2); i += 1) {
      // Mostly toward the sides: the middle is where feet go.
      const x = s.x + Math.sign(random() - 0.5) * (0.9 + random() * (s.halfX - 1.4));
      const z = s.z + (random() * 2 - 1) * (s.halfZ - 0.9);
      decor.grass(x, s.top, z, 0.35 + random() * 0.3, random() * TAU);
    }
  } else {
    for (let i = 0; i < 5; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      decor.rock(
        s.x + side * (s.halfX - 0.5 - random() * 0.5),
        s.top + 0.05,
        s.z + (random() * 2 - 1) * (s.halfZ - 0.9),
        0.16 + random() * 0.2,
        random() * TAU,
      );
    }
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Fallen logs and the canopy bough ----------

/**
 * A log seen end-on, `across` of the way round: flat on top as wide as the
 * footing, round below. Returns x, y (0 at the top) and how mossy that side is.
 */
const logSection = (across: number, halfX: number, thickness: number): { x: number; y: number; up: number } => {
  const angle = across * TAU;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = halfX * 1.05 * Math.sign(s) * Math.abs(s) ** 0.8;
  const y = c >= 0 ? -thickness * 0.5 * (1 - c ** 0.14) : -thickness * 0.5 * (1 + (-c) ** 0.85);
  return { x, y, up: c };
};

interface LogOptions {
  /** Extra length past the far end (the bough runs on into the cedar). */
  extend?: number;
  thickness?: number;
  /** How much of the top is moss, 0 to 1. */
  mossiness?: number;
}

const log = (s: Solid, materials: Materials, options: LogOptions = {}): Group => {
  const group = new Group();
  const thickness = options.thickness ?? s.top - s.bottom;
  const length = s.halfZ * 2 + (options.extend ?? 0);
  const middleZ = -(options.extend ?? 0) / 2;
  const rows = Math.max(6, Math.round(length / 0.7));
  const around = 22;
  const seed = s.z * 0.37 + s.x;
  const tilesAround = Math.max(1, Math.round((s.halfX * 4 + thickness * 2) / 2));
  const mossiness = options.mossiness ?? 0.75;

  /** Broken ends: splintered rather than sawn. */
  const endJag = (down: number, across: number): number => {
    const fromEnd = Math.min(down, 1 - down) * length;
    return fromEnd < 0.01 ? 0.22 * rough(across * 9 + seed, down * 3, 1.7) : 0;
  };

  const body = surface(
    rows,
    around,
    (across, down, point) => {
      const section = logSection(across, s.halfX, thickness);
      const z = middleZ - length / 2 + down * length;
      // A little unevenness in girth below the walking surface only.
      const swell = 1 + 0.05 * rough(z * 0.35 + seed, across * 3) * smooth(0.25, -0.5, section.up);
      point.x = section.x * (section.up > 0.2 ? 1 : swell);
      point.y = s.top + section.y * (section.up > 0.2 ? 1 : swell);
      point.z = z + (down < 0.5 ? -1 : 1) * endJag(down, across);
      point.s = across * tilesAround;
      point.t = z / 2;
      // Moss on the shoulders and in patches along the top; the middle is worn by feet.
      const shoulder = smooth(0.35, 0.95, Math.abs(section.x) / s.halfX);
      const patch = smooth(0.35, 0.7, noise(z * 0.45 + seed, across * 2.5));
      point.moss = mossiness * smooth(-0.15, 0.25, section.up) * Math.min(1, shoulder * 0.9 + patch * 0.8);
    },
    { closed: true, flip: true },
  );
  group.add(solid(body, materials.bark));

  // The two ends: pale wood with growth rings.
  for (const end of [-1, 1]) {
    const cap = surface(
      3,
      around,
      (across, down, point) => {
        const section = logSection(across, s.halfX, thickness);
        const share = 1 - down;
        point.x = section.x * share;
        point.y = s.top + (section.y + thickness * 0.5) * share - thickness * 0.5;
        point.z = middleZ + end * (length / 2 + endJag(end < 0 ? 0 : 1, across) * share * share - (1 - share) * 0.12);
        point.s = 0.5 + (section.x / (s.halfX * 2.1)) * share * 0.92;
        point.t = 0.5 + ((section.y + thickness * 0.5) / thickness) * share * 0.92;
      },
      { closed: true, flip: end > 0 },
    );
    group.add(solid(cap, materials.rings));
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

/** An upright trunk from `bottom` to `top`, a little wider and lumpier lower down. */
const trunk = (
  materials: Materials,
  radiusTop: number,
  radiusBottom: number,
  bottom: number,
  top: number,
  seed: number,
  options: { mossAtTop?: number; lean?: number } = {},
): Mesh => {
  const height = top - bottom;
  const tiles = Math.max(1, Math.round((TAU * (radiusTop + radiusBottom) * 0.5) / 2));
  const geometry = surface(
    Math.max(4, Math.round(height / 1.8)),
    Math.max(10, Math.min(24, Math.round(radiusTop * 14))),
    (across, down, point) => {
      const angle = across * TAU;
      const depth = down * height;
      const lumpy = 1 + 0.045 * Math.sin(angle * 3 + seed) + 0.03 * Math.sin(angle * 5 + seed * 2.3 + depth * 0.25);
      const radius = (radiusTop + (radiusBottom - radiusTop) * down) * lumpy;
      const lean = (options.lean ?? 0) * depth;
      point.x = Math.cos(angle) * radius + lean;
      point.y = top - depth;
      point.z = Math.sin(angle) * radius;
      point.s = across * tiles;
      point.t = depth / 2;
      const collar = (options.mossAtTop ?? 0) * (1 - smooth(0, 1.4, depth));
      const side = smooth(0.45, 0.8, noise(Math.cos(angle) * 1.3 + seed, depth * 0.3, Math.sin(angle) * 1.3)) * 0.85;
      point.moss = Math.min(1, Math.max(collar, side));
    },
    { closed: true },
  );
  return solid(geometry, materials.bark);
};

/**
 * True when the end of a log (`end` is -1 for the far end, 1 for the near one)
 * rests on a bank or a root shelf at its own height.
 */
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

/** Snags that hold a log up, under each end that rests on nothing else (`rests` says which do). */
const logPosts = (s: Solid, materials: Materials, rests: (end: number) => boolean): Group => {
  const group = new Group();
  for (const end of [-1, 1]) {
    if (rests(end)) continue;
    const post = trunk(materials, 0.4, 0.62, UNDER, s.bottom + 0.25, s.z + end, { mossAtTop: 0.8, lean: end * 0.012 });
    post.position.z = end * (s.halfZ - 0.8);
    group.add(post);
  }
  group.position.set(s.x, 0, s.z);
  return group;
};

/**
 * A high bough that is walked along: a thick limb, mossy all over, on snags.
 * One that lies across the route is the same shape turned a quarter turn.
 */
const limb = (s: Solid, materials: Materials, level: Level): Group => {
  const group = new Group();
  const across = s.halfX > s.halfZ;
  // Built running away from the camera, then turned if it lies across.
  const along: Solid = across ? { ...s, halfX: s.halfZ, halfZ: s.halfX } : s;
  const turned = new Group();
  const wood = log(along, materials, { mossiness: 1 });
  const posts = logPosts(along, materials, (end) => !across && endRests(s, end, level));
  for (const part of [wood, posts]) {
    part.position.set(0, 0, 0);
    turned.add(part);
  }
  if (across) turned.rotation.y = Math.PI / 2;
  turned.position.set(s.x, 0, s.z);
  group.add(turned);
  return group;
};

const bough = (s: Solid, materials: Materials): Group => {
  // The bough runs on past its far end into the trunk of the great cedar.
  const group = log(s, materials, { extend: 4, thickness: (s.top - s.bottom) * 1.5, mossiness: 1 });
  const trunkZ = -s.halfZ - 3.6;
  const cedar = trunk(materials, 2.3, 3.4, UNDER, s.top + 26, 5.5, { mossAtTop: 0 });
  cedar.position.z = trunkZ;
  group.add(cedar);
  return group;
};

// ---------- Root shelves ----------

/**
 * A root shelf: the flat top of a great root or burl, standing on a trunk that
 * rises out of the mist. The top is as wide as the footing in the rules and no
 * wider (its edge is drawn the way a bank's is); below it the wood tucks in
 * quickly to a round trunk, so nothing beside the top looks like more footing.
 */
const shelf = (s: Solid, materials: Materials): Group => {
  const group = new Group();
  const seed = bankSeed(s.x, s.z);
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(32, Math.round(outline.length / 0.3));
  const top = surface(4, around, (across, down, point) => {
    const edge = outline.at(across);
    const share = Math.sqrt(down);
    point.x = edge.x * share;
    point.y = s.top;
    point.z = edge.z * share;
    point.s = (point.x + s.x) / 2;
    point.t = (point.z + s.z) / 2;
    // Moss toward the rim and in patches; the middle is worn by feet.
    const patch = smooth(0.4, 0.7, noise(point.x * 0.9 + seed, point.z * 0.9, 2.2));
    point.moss = Math.min(1, 0.25 + 0.5 * smooth(0.5, 1, share) + 0.5 * patch);
  });
  group.add(solid(top, materials.bark));

  const height = s.top - UNDER;
  const waist = Math.min(s.halfX, s.halfZ) * 0.55;
  const tiles = Math.max(1, Math.round(outline.length / 2));
  const sides = surface(
    14,
    around,
    (across, down, point) => {
      const depth = down ** 1.6 * height;
      const edge = outline.at(across);
      const angle = Math.atan2(edge.z, edge.x);
      // Ridges of root that deepen on the way down, as on a stump.
      const ridges = 1 + 0.14 * Math.max(0, Math.sin(angle * 5 + seed)) * smooth(0.3, 2, depth) + 0.012 * depth;
      const trunkX = Math.cos(angle) * waist * ridges;
      const trunkZ = Math.sin(angle) * waist * ridges;
      const round = smooth(0.1, 1.7, depth);
      point.x = edge.x + (trunkX - edge.x) * round;
      point.y = s.top - depth;
      point.z = edge.z + (trunkZ - edge.z) * round;
      point.s = across * tiles;
      point.t = depth / 2;
      const side = smooth(0.4, 0.75, noise(Math.cos(angle) * 1.2 + seed, depth * 0.4, Math.sin(angle) * 1.2));
      point.moss = Math.min(1, side * 0.9 + 0.7 * (1 - smooth(0, 0.6, depth)));
    },
    { closed: true },
  );
  group.add(solid(sides, materials.bark));
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Stumps ----------

/**
 * A rock arch across a pool: a slab of rock from its top down to its
 * underside, with deep water under it, mossy on top. It rests on the pool's
 * sides (drawn by water.ts). So a player can see there is a way through,
 * each face has a dark opening at the waterline, a cave mouth with the gap
 * going on below it, and light shows through the water underneath: a pale
 * glow under the surface, under the arch and a little way either side.
 */
const arch = (s: Solid, materials: Materials, level: Level): Group => {
  const group = new Group();
  const height = s.top - s.bottom;
  const body = new Mesh(new BoxGeometry(s.halfX * 2 + 1.2, height, s.halfZ * 2), materials.rock);
  body.position.set(s.x, s.bottom + height / 2, s.z);
  body.castShadow = true;
  body.receiveShadow = true;
  const top = new Mesh(new BoxGeometry(s.halfX * 2 + 1.25, 0.12, s.halfZ * 2 + 0.05), materials.mossTop);
  top.position.set(s.x, s.top - 0.05, s.z);
  top.receiveShadow = true;
  group.add(body, top);
  const pool = level.water?.find((w) => s.x >= w.minX && s.x <= w.maxX && s.z >= w.minZ && s.z <= w.maxZ);
  if (pool && s.bottom < pool.surface) {
    // The opening: the top half of an oval, from the waterline up, on both faces,
    // with daylight from the far end showing low in it, just over the water.
    const across = s.halfX * 0.82;
    const rise = Math.min(0.6, s.top - pool.surface - 0.15);
    const mouth = new CircleGeometry(1, 40, 0, Math.PI);
    const dark = new MeshBasicMaterial({ color: 0x07110e, fog: true });
    const daylight = new MeshBasicMaterial({ color: 0xbff5e8, transparent: true, opacity: 0.85, fog: true });
    for (const side of [1, -1]) {
      const opening = new Mesh(mouth, dark);
      opening.name = 'arch-opening';
      opening.scale.set(across, rise, 1);
      opening.position.set(s.x, pool.surface - 0.02, s.z + side * (s.halfZ + 0.012));
      const through = new Mesh(mouth, daylight);
      through.name = 'arch-daylight';
      through.scale.set(across * 0.62, rise * 0.28, 1);
      through.position.set(s.x, pool.surface - 0.02, s.z + side * (s.halfZ + 0.02));
      if (side < 0) {
        opening.rotation.y = Math.PI;
        through.rotation.y = Math.PI;
      }
      group.add(opening, through);
    }
    // The light coming through: a pale lane on the water, spilling out of each opening.
    const glow = glowPicture('arch-light', 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    for (const side of [1, -1]) {
      const light = new Mesh(
        new PlaneGeometry(across * 1.7, 3),
        new MeshBasicMaterial({ map: glow, color: 0xd6fff4, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, fog: false }),
      );
      light.name = 'arch-light';
      light.rotation.x = -Math.PI / 2;
      light.position.set(s.x, pool.surface + 0.03, s.z + side * (s.halfZ + 0.6));
      light.renderOrder = 3;
      group.add(light);
    }
  }
  return group;
};

const stump = (s: Solid, materials: Materials): Group => {
  const group = new Group();
  const seed = s.x * 1.7 + s.z * 0.31;
  /** The outline of the cut top: nearly round, as wide as the footing. */
  const outline = (angle: number): number =>
    s.halfX * (1.02 + 0.03 * Math.sin(angle * 3 + seed) + 0.018 * Math.sin(angle * 7 + seed * 1.9));
  const height = s.top - UNDER;
  const around = Math.max(18, Math.min(28, Math.round(s.halfX * 20)));
  const tiles = Math.max(1, Math.round((TAU * s.halfX) / 2));
  const sides = surface(
    10,
    around,
    (across, down, point) => {
      const angle = across * TAU;
      const depth = down ** 1.4 * height;
      // Roots of old bark: ridges that deepen on the way down.
      const ridges = 1 + 0.02 * depth * Math.max(0, Math.sin(angle * 5 + seed)) + 0.012 * depth;
      const radius = outline(angle) * ridges;
      point.x = Math.cos(angle) * radius;
      point.y = s.top - depth;
      point.z = Math.sin(angle) * radius;
      point.s = across * tiles;
      point.t = depth / 2;
      const side = smooth(0.4, 0.75, noise(Math.cos(angle) * 1.2 + seed, depth * 0.4, Math.sin(angle) * 1.2));
      point.moss = Math.min(1, side * 0.9 + 0.5 * (1 - smooth(0, 0.5, depth)) * side);
    },
    { closed: true },
  );
  group.add(solid(sides, materials.bark));

  const top = surface(
    3,
    around,
    (across, down, point) => {
      const angle = across * TAU;
      const radius = outline(angle) * down;
      point.x = Math.cos(angle) * radius;
      point.y = s.top;
      point.z = Math.sin(angle) * radius;
      point.s = 0.5 + Math.cos(angle) * down * 0.49;
      point.t = 0.5 + Math.sin(angle) * down * 0.49;
    },
  );
  group.add(solid(top, materials.rings));
  group.position.set(s.x, 0, s.z);
  return group;
};

// ---------- Mushroom springs ----------

export interface MushroomView {
  /** The part that squashes when bounced on. */
  cap: Group;
  /** Seconds since the last bounce. */
  sinceBounce: number;
}

const mushroom = (s: Solid, materials: Materials): { group: Group; view: MushroomView } => {
  const group = new Group();
  const radius = s.halfX;
  const stemHeight = 1;
  // Free-standing mushrooms grow from the top of a broken snag.
  if (s.bottom < s.top - stemHeight - 0.5) {
    group.add(trunk(materials, radius * 0.66, radius * 0.95, UNDER, s.top - stemHeight + 0.04, s.z * 0.9, { mossAtTop: 1 }));
  }
  const cap = new Group();
  cap.position.y = s.top - stemHeight;

  const stem = surface(
    4,
    14,
    (across, down, point) => {
      const angle = across * TAU;
      // Slim under the cap, swelling toward the foot.
      const r = radius * (0.27 + 0.2 * down ** 2);
      point.x = Math.cos(angle) * r;
      point.y = (stemHeight - 0.3) * (1 - down);
      point.z = Math.sin(angle) * r;
      point.s = across;
      point.t = down;
    },
    { closed: true },
  );
  cap.add(solid(stem, materials.stem));

  // The cap, from the stem outward along its underside, round the rim and over
  // the top. Nearly flat on top, so the footing matches what you see.
  const profile: Array<[number, number]> = [
    [radius * 0.26, stemHeight - 0.34],
    [radius * 0.6, stemHeight - 0.4],
    [radius * 0.9, stemHeight - 0.4],
    [radius * 1.04, stemHeight - 0.28],
    [radius * 1.02, stemHeight - 0.12],
    [radius * 0.9, stemHeight - 0.01],
    [radius * 0.6, stemHeight + 0.07],
    [radius * 0.3, stemHeight + 0.1],
    [0, stemHeight + 0.105],
  ];
  const underShare = 0.3;
  const under = surface(
    3,
    28,
    (across, down, point) => {
      const angle = across * TAU;
      const [r, y] = through(profile, down * underShare);
      point.x = Math.cos(angle) * r;
      point.y = y;
      point.z = Math.sin(angle) * r;
      point.s = 0.5 + (Math.cos(angle) * r) / (radius * 2.1);
      point.t = 0.5 + (Math.sin(angle) * r) / (radius * 2.1);
    },
    { closed: true, flip: true },
  );
  cap.add(solid(under, materials.gills));
  const over = surface(
    12,
    28,
    (across, down, point) => {
      const angle = across * TAU;
      const [r, y] = through(profile, underShare + down * (1 - underShare));
      point.x = Math.cos(angle) * Math.max(r, 0);
      point.y = y;
      point.z = Math.sin(angle) * Math.max(r, 0);
      point.s = 0.5 + (Math.cos(angle) * r) / (radius * 2.1);
      point.t = 0.5 + (Math.sin(angle) * r) / (radius * 2.1);
    },
    { closed: true, flip: true },
  );
  cap.add(solid(over, materials.cap));
  group.add(cap);
  group.position.set(s.x, 0, s.z);
  return { group, view: { cap, sinceBounce: 10 } };
};

/** Squashes a mushroom cap right after a bounce and lets it spring back. */
export const animateMushroom = (view: MushroomView, dt: number): void => {
  view.sinceBounce += dt;
  const t = view.sinceBounce;
  const squash = t < 0.6 ? 0.42 * Math.exp(-t * 7) * Math.cos(t * 22) : 0;
  view.cap.scale.set(1 + squash * 0.35, 1 - squash, 1 + squash * 0.35);
};

// ---------- The golden leaf ----------

export interface LeafView {
  group: Group;
  blade: Group;
  halo: Sprite;
  sparkles: Points;
  baseY: number;
}

export const goldenLeaf = (level: Level, materials: Materials): LeafView => {
  const group = new Group();
  // A leaf with a gentle curl, so it catches the light as it turns.
  const shape = new PlaneGeometry(1.15, 1.3, 6, 8);
  const position = shape.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    position.setZ(i, 0.22 * x * x - 0.1 * y * y);
  }
  shape.computeVertexNormals();
  const blade = new Group();
  blade.add(new Mesh(shape, materials.goldLeaf));
  blade.rotation.z = 0.25;
  blade.scale.setScalar(1.25);
  group.add(blade);

  const halo = new Sprite(
    new SpriteMaterial({
      map: glowPicture('gold', 'rgba(255, 220, 110, 0.75)', 'rgba(255, 214, 90, 0)'),
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  halo.scale.set(3.6, 3.6, 1);
  group.add(halo);

  // A faint shaft of light, so the leaf can be found from far off.
  const shaft = new Mesh(
    new CylinderGeometry(0.45, 1.2, 16, 16, 1, true),
    new MeshBasicMaterial({
      color: 0xffd97a,
      transparent: true,
      opacity: 0.1,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    }),
  );
  shaft.position.y = 7.5;
  group.add(shaft);

  // Slow sparkles drifting round the leaf.
  const count = 26;
  const places = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const turn = (i / count) * TAU * 3;
    const out = 0.7 + ((i * 37) % 10) / 14;
    places[i * 3] = Math.cos(turn) * out;
    places[i * 3 + 1] = ((i * 53) % 20) / 10 - 1;
    places[i * 3 + 2] = Math.sin(turn) * out;
  }
  const dots = new BufferGeometry();
  dots.setAttribute('position', new Float32BufferAttribute(places, 3));
  const sparkles = new Points(
    dots,
    new PointsMaterial({
      map: glowPicture('spark', 'rgba(255, 244, 190, 1)', 'rgba(255, 230, 150, 0)'),
      size: 0.22,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  group.add(sparkles);

  group.position.set(level.leaf.x, level.leaf.y, level.leaf.z);
  return { group, blade, halo, sparkles, baseY: level.leaf.y };
};

// ---------- Putting the level together ----------

// ---------- Pieces that move ----------

/**
 * A piece that moves (src/game/moving.ts), drawn from the rules' own solid
 * every frame, so the drawn top is where a hero can stand while it moves.
 */
export interface MovingView {
  solid: Solid;
  /** Sits at the piece's middle, at the height of its top, and tilts with it. */
  holder: Group;
  /** The shape itself, its top at 0 in the holder. */
  body: Group;
  /** Crumbling moss: bits that drop from under it during its tell. */
  crumbs?: Array<{ mesh: Mesh; speed: number }>;
  /** Windy bough: tufts of needles that shiver during its tell. */
  needles?: Mesh[];
  /** Steps that swing down from a deck: how high the deck's top is, and the ropes from its edge to the step's front corners. */
  hung?: { from: number; ropes: Mesh[] };
  /** The phase it was in last frame, to notice when something begins. */
  lastPhase?: string;
}

/**
 * A pad of crumbling moss: a thick mat with a ragged edge that never reaches
 * past where a hero can stand, lying on two thin rotten sticks that stay put
 * when it falls.
 */
const mossPad = (s: Solid, materials: Materials): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const body = new Group();
  const thickness = s.top - s.bottom;
  const seed = bankSeed(s.x, s.z);
  const outline = bankOutline(s.halfX, s.halfZ, MOVE.footRadius, seed);
  const around = Math.max(28, Math.round(outline.length / 0.3));
  const top = surface(4, around, (across, down, point) => {
    const edge = outline.at(across);
    const share = Math.sqrt(down);
    point.x = edge.x * share;
    // A little lumpy, never above the rules' top.
    point.y = -0.04 * (1 - share) * Math.abs(noise(edge.x * 2 + seed, edge.z * 2));
    point.z = edge.z * share;
    point.s = (point.x + s.x) / 2;
    point.t = (point.z + s.z) / 2;
    point.moss = 1;
  });
  body.add(solid(top, materials.bark));
  // The underside: moss and rotten wood hanging in tufts, narrowing as it goes down.
  const sides = surface(4, around, (across, down, point) => {
    const edge = outline.at(across);
    const angle = Math.atan2(edge.z, edge.x);
    const hang = 1 + 0.6 * Math.max(0, Math.sin(angle * 7 + seed));
    const depth = down * thickness * hang;
    const pull = 1 - 0.45 * down;
    point.x = edge.x * pull;
    point.y = -depth;
    point.z = edge.z * pull;
    point.s = across * 4;
    point.t = depth;
    point.moss = 1 - 0.6 * down;
  }, { closed: true });
  body.add(solid(sides, materials.bark));
  holder.add(body);
  shape.add(holder);
  // Two thin rotten sticks under it, standing still.
  for (const side of [-1, 1]) {
    const stick = trunk(materials, 0.12, 0.2, UNDER, s.bottom - 0.05, s.z + side, { lean: side * 0.01 });
    stick.position.set(s.x + side * s.halfX * 0.35, 0, s.z - side * s.halfZ * 0.3);
    shape.add(stick);
  }
  // Crumbs, hidden until the tell.
  const crumbs: MovingView['crumbs'] = [];
  const bit = new BoxGeometry(0.09, 0.07, 0.09);
  for (let i = 0; i < 10; i += 1) {
    const mesh = new Mesh(bit, materials.bark);
    mesh.visible = false;
    shape.add(mesh);
    crumbs.push({ mesh, speed: 0 });
  }
  const view: MovingView = { solid: s, holder, body, crumbs };
  placeMoving(view, 0);
  return { shape, view };
};

/**
 * A windy bough: a mossy limb with tufts of needles, growing from a great
 * trunk beside the route. Only the limb moves; the trunk stands still.
 */
const windyBough = (s: Solid, materials: Materials): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const thickness = s.top - s.bottom;
  const body = log({ ...s, x: 0, z: 0, top: 0, bottom: -thickness }, materials, { mossiness: 1 });
  // A short arm back to the trunk on the left, below the walking surface so it never looks like footing.
  const armLength = 1.6;
  const arm = trunk(materials, 0.22, 0.32, -armLength / 2, armLength / 2, s.z, { mossAtTop: 0.3 });
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-s.halfX - armLength / 2 + 0.2, -thickness * 0.55, 0);
  body.add(arm);
  // Tufts of needles hanging off both sides, below the top.
  const needles: Mesh[] = [];
  const tuft = new ConeGeometry(0.32, 1.1, 7);
  const count = Math.max(4, Math.round(s.halfZ * 1.6));
  for (let i = 0; i < count; i += 1) {
    for (const side of [-1, 1]) {
      const mesh = new Mesh(tuft, materials.foliage);
      const along = -s.halfZ + 0.4 + ((s.halfZ * 2 - 0.8) * (i + (side > 0 ? 0.5 : 0))) / count;
      mesh.position.set(side * (s.halfX + 0.15), -thickness * 0.45, along);
      mesh.rotation.z = side * 2.4;
      mesh.userData.rest = mesh.rotation.z;
      body.add(mesh);
      needles.push(mesh);
    }
  }
  holder.add(body);
  shape.add(holder);
  // The great trunk it grows from.
  const motion = s.motion?.kind === 'sway' ? s.motion : null;
  const reach = (motion?.rise ?? 0) + 9;
  const great = trunk(materials, 0.9, 1.3, UNDER, s.top + reach, s.x + s.z, { mossAtTop: 0 });
  great.position.set(s.x - s.halfX - armLength - 0.5, 0, s.z);
  shape.add(great);
  const view: MovingView = { solid: s, holder, body, needles };
  placeMoving(view, 0);
  return { shape, view };
};

/**
 * A tipping log: a log balanced on a snag at its middle. It is drawn with its
 * top at the holder's origin, so turning the holder turns it about the middle
 * of its top, which is where the rules tilt it.
 */
const tippingLog = (s: Solid, materials: Materials): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const thickness = s.top - s.bottom;
  const holder = new Group();
  const body = log({ ...s, x: 0, z: 0, top: 0, bottom: -thickness }, materials);
  holder.add(body);
  shape.add(holder);
  // The snag it rests on, standing still under its middle.
  const post = trunk(materials, 0.42, 0.66, UNDER, s.bottom + 0.2, s.z * 0.37 + s.x, { mossAtTop: 0.6 });
  post.position.set(s.x, 0, s.z);
  shape.add(post);
  const view = { solid: s, holder, body };
  placeMoving(view, 0);
  return { shape, view };
};

/** Puts a moving piece where the rules say it is now. `time` drives the shake of a tell; `dt` is the seconds since the last frame. */
/**
 * A log or post that sinks: the piece as it would be drawn standing still,
 * moved whole. A log lies on the water with nothing under it; a post is a
 * tall stump whose foot stays out of sight below the lake bed as it goes down.
 */
const sinkingPiece = (s: Solid, materials: Materials): { shape: Group; view: MovingView } => {
  const shape = new Group();
  const holder = new Group();
  const thickness = s.top - s.bottom;
  const body = s.kind === 'stump' ? stump({ ...s, x: 0, z: 0, top: 0 }, materials) : log({ ...s, x: 0, z: 0, top: 0, bottom: -thickness }, materials);
  holder.add(body);
  shape.add(holder);
  const view = { solid: s, holder, body };
  placeMoving(view, 0);
  return { shape, view };
};

export const placeMoving = (view: MovingView, time: number, dt = 0): void => {
  const { solid: s, holder, body } = view;
  holder.position.set(s.x, s.top, s.z);
  if (s.motion?.kind === 'lower') {
    // Hinged at the back: from hanging flat under the deck's edge, out and down to where a hero stands on it.
    const down = loweredBy(s);
    const deck = view.hung?.from ?? s.top;
    const folded = (1 - down) * (Math.PI / 2);
    const hinge = deck - 0.12 + (s.top - deck + 0.12) * down;
    holder.position.set(s.x, hinge, s.z - s.halfZ + 0.07);
    holder.rotation.x = folded;
    const corner = { y: hinge - Math.sin(folded) * (s.halfZ * 2 - 0.12), z: s.z - s.halfZ + 0.07 + Math.cos(folded) * (s.halfZ * 2 - 0.12) };
    const [dy, dz] = [deck - 0.05 - corner.y, s.z - s.halfZ + 0.04 - corner.z];
    view.hung?.ropes.forEach((rope, i) => {
      const side = i === 0 ? -1 : 1;
      rope.position.set(s.x + side * (s.halfX - 0.12), corner.y, corner.z);
      rope.rotation.set(Math.atan2(dz, dy), 0, 0);
      rope.scale.set(1, Math.max(0.01, Math.hypot(dy, dz)), 1);
    });
    return;
  }
  if (s.motion?.kind === 'sink') {
    // The tell: it rocks about its length, a little, and keeps rocking as it goes under.
    const phase = s.piece?.phase ?? 'rest';
    const rocking = phase === 'tell' || phase === 'sink' ? 1 : phase === 'sag' ? 0.35 : 0;
    holder.rotation.z = Math.sin(time * 9 + s.x) * 0.045 * rocking;
    holder.rotation.x = Math.sin(time * 7 + s.z) * 0.02 * rocking;
    return;
  }
  if (s.motion?.kind === 'tip') {
    // The rules' top rises `slopeZ` for each metre toward the camera. Turning
    // the log by this angle puts its top on that line; stretching it by
    // 1 / cos keeps its ends exactly where the rules' ends are.
    const angle = Math.atan(s.slopeZ ?? 0);
    holder.rotation.x = -angle;
    body.scale.z = 1 / Math.cos(angle);
    // The tell: it rocks from side to side about its length.
    holder.rotation.z = s.piece?.phase === 'tell' ? Math.sin(time * 38) * 0.03 : 0;
  } else if (s.motion?.kind === 'crumble') {
    const phase = s.piece?.phase ?? 'rest';
    holder.visible = phase !== 'gone';
    // The tell: it shivers, and crumbs drop from under it.
    const telling = phase === 'tell';
    holder.position.x = s.x + (telling ? Math.sin(time * 70) * 0.025 : 0);
    if (view.crumbs) {
      if ((telling || phase === 'fall') && view.lastPhase !== phase) {
        view.crumbs.forEach((crumb, i) => {
          const a = i * 2.39996;
          const r = 0.25 + ((i * 0.37) % 1) * 0.7;
          crumb.mesh.position.set(s.x + Math.cos(a) * s.halfX * r, s.bottom - 0.05, s.z + Math.sin(a) * s.halfZ * r);
          crumb.speed = -0.4 * (i % 3);
          crumb.mesh.visible = true;
        });
      }
      for (const crumb of view.crumbs) {
        if (!crumb.mesh.visible) continue;
        crumb.speed += 9 * dt;
        crumb.mesh.position.y -= crumb.speed * dt;
        crumb.mesh.rotation.x += 12 * dt;
        if (crumb.mesh.position.y < MIST_BOTTOM) crumb.mesh.visible = false;
      }
    }
    view.lastPhase = phase;
  } else if (s.motion?.kind === 'sway') {
    // The tell: the needles shiver and the bough trembles.
    const telling = s.piece?.telling ?? false;
    holder.position.x = s.x + (telling ? Math.sin(time * 55) * 0.02 : 0);
    view.needles?.forEach((tuft, i) => {
      tuft.rotation.z = tuft.userData.rest + (telling ? Math.sin(time * 45 + i) * 0.25 : Math.sin(time * 1.3 + i) * 0.04);
    });
  }
};

export interface LevelSolids {
  group: Group;
  /**
   * Each solid's shapes with where they lie along the route (z, `far` the
   * smaller), for drawing only the near ones, and the parts of it that are
   * fine detail, drawn only close by.
   */
  pieces: Array<{ shape: Object3D; near: number; far: number; fine: Object3D[] }>;
  mushrooms: Map<string, MushroomView>;
  /** Pieces that move, to be put where the rules say each frame. */
  moving: MovingView[];
  leaf: LeafView;
}

/** The kinds only a lake (or the sandbox's pool) has, for a level whose other solids are drawn in the storybook look. */
export const lakeKind = (s: Solid, materials: Materials, level: Level): Group | null =>
  s.kind === 'arch' ? arch(s, materials, level) : s.kind === 'boulder' ? boulder(s, materials, level) : s.kind === 'crag' ? crag(s, materials, level) : s.kind === 'deck' ? deck(s, materials, level) : null;

export const buildSolids = (level: Level, materials: Materials, decor: Decor, random: () => number): LevelSolids => {
  const group = new Group();
  const mushrooms = new Map<string, MushroomView>();
  const moving: MovingView[] = [];
  const pieces: LevelSolids['pieces'] = [];
  for (const s of level.solids) {
    const shape = new Group();
    // A crocodile stepping stone is drawn from the crocodile's model: `croc-stones.ts`.
    if (s.motion?.kind === 'float') shape.visible = false;
    else if (s.motion) {
      const made = s.motion.kind === 'tip' ? tippingLog(s, materials) : s.motion.kind === 'crumble' ? mossPad(s, materials) : s.motion.kind === 'sink' || s.motion.kind === 'lower' ? sinkingPiece(s, materials) : windyBough(s, materials);
      shape.add(made.shape);
      moving.push(made.view);
    } else if (s.kind === 'mushroom') {
      const made = mushroom(s, materials);
      shape.add(made.group);
      mushrooms.set(s.id, made.view);
    } else if (s.kind === 'bank') shape.add(bank(s, materials, decor, random));
    else if (s.kind === 'stump') shape.add(stump(s, materials));
    else if (s.kind === 'shelf') shape.add(shelf(s, materials));
    else if (s.kind === 'arch') shape.add(arch(s, materials, level));
    else if (s.kind === 'boulder') shape.add(boulder(s, materials, level));
    else if (s.kind === 'crag') shape.add(crag(s, materials, level));
    else if (s.kind === 'deck') shape.add(deck(s, materials, level));
    // A wooded island is part of the lake's surroundings: `lake.ts` draws it.
    else if (s.kind === 'island') shape.visible = false;
    else if (s.kind === 'bough') {
      // The last bough is the great cedar's, with the leaf. The others are limbs to walk along.
      shape.add(s.id === level.route[level.route.length - 1] ? bough(s, materials) : limb(s, materials, level));
    }
    else {
      shape.add(log(s, materials));
      // A snag holds up each end that does not rest on a bank or a root shelf.
      shape.add(logPosts(s, materials, (end) => endRests(s, end, level)));
    }
    group.add(shape);
    // A few metres to spare each way: rock swells out below a bank, and the last bough runs on into the cedar.
    // Fine detail (the boulders and roots on a bank's sides) is only drawn close by.
    const fine: Object3D[] = [];
    shape.traverse((part) => {
      if (part.userData.fine) fine.push(part);
    });
    pieces.push({ shape, near: s.z + s.halfZ + 8, far: s.z - s.halfZ - 8, fine });
  }
  const leaf = goldenLeaf(level, materials);
  group.add(leaf.group);
  return { group, pieces, mushrooms, moving, leaf };
};

/** The soft dark spot under the hero that shows where a jump will land. */
export const blobShadow = (): Mesh => {
  const shadow = new Mesh(
    new CircleGeometry(0.62, 24),
    new MeshBasicMaterial({
      map: glowPicture('shade', 'rgba(8, 20, 14, 0.9)', 'rgba(8, 20, 14, 0)'),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 5;
  return shadow;
};
