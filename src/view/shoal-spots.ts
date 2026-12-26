// Where the shoals swim: small fish to see wherever a hero can swim
// underwater. Scenery only: the rules never see them, so they are in nobody's
// way, hurt nothing and are never caught. No 3D code here, so it is tested.
//
// They are laid out from the level itself. Each pool gets a shoal, a long one
// two, on the clearest water beside the way through: near enough to be seen
// from it, never on it, and clear of everything that stands, floats or is
// picked up there. The fishing water has fish of its own, more of them and
// bigger (src/view/fishing.ts), and these keep well away from it, so a small
// fish is never one to cast at and nothing is mistaken for the monster pike.

import type { Level } from '../game/level';
import type { Water } from '../game/swim';
import { seeded } from './noise';

/** The kinds a shoal is made of: never pike. */
export type ShoalKind = 'perch' | 'bass' | 'trout';

export const SHOAL = {
  /** Fish in a shoal, at least and at most: always fewer than swim at the jetty. */
  least: 5,
  most: 6,
  /** How far from its middle a fish swims, at least and at most. */
  near: 0.9,
  far: 2.1,
  /** How far a fish gives way to a swimmer, and how near they have to be. */
  shy: 1.1,
  shyWithin: 3,
  /** Clear water round the whole shoal, past the furthest any of its fish is ever pushed. */
  spare: 0.7,
  /** How far under the surface they keep, at least, and how far over the floor. */
  under: 1.3,
  over: 1.1,
  /** How far off the way through its middle keeps, at least, and how far off it is best. */
  aside: 4.2,
  asideBest: 5.5,
  /** How far apart two shoals are: out of sight of each other in the murk. */
  apart: 27,
  /** How far they keep from the water a cast can reach, and from the log a monster circles. */
  fromFishing: 6,
  fromMonster: 16,
  /** How long each kind is drawn, in metres, at least and at most: smaller than its like at the jetty. */
  long: { perch: [0.38, 0.52], bass: [0.5, 0.66], trout: [0.56, 0.74] } as Record<ShoalKind, readonly [number, number]>,
  /** How fast they go round, in metres a second, and how much faster when they give way. */
  speed: [0.55, 0.85] as readonly [number, number],
  hurry: 2.2,
} as const;

/** One fish: it goes round its shoal's middle at `out` metres, `y` high, starting `start` of the way round (radians). */
export interface ShoalFish {
  kind: ShoalKind;
  long: number;
  out: number;
  y: number;
  start: number;
}

export interface Shoal {
  /** The pool it lives in. */
  pool: string;
  x: number;
  z: number;
  /** Which way round it goes, and how fast (metres a second). */
  way: 1 | -1;
  speed: number;
  fish: ShoalFish[];
}

type Point = { x: number; z: number };

/** The clear water a shoal's middle needs all round it. */
export const SHOAL_ROOM = SHOAL.far + SHOAL.shy + SHOAL.spare;

const toSegment = (at: Point, a: Point, b: Point): number => {
  const [lx, lz] = [b.x - a.x, b.z - a.z];
  const t = Math.max(0, Math.min(1, ((at.x - a.x) * lx + (at.z - a.z) * lz) / (lx * lx + lz * lz || 1)));
  return Math.hypot(at.x - a.x - lx * t, at.z - a.z - lz * t);
};

/** The way through a level seen from above: straight from each solid of the route to the next, over any water between. */
const wayThrough = (level: Level): [Point, Point][] => {
  const stops = level.route.map((id) => level.solids.find((s) => s.id === id)).filter((s) => s !== undefined);
  return stops.slice(1).map((to, i) => [stops[i], to]);
};

/** How much clear water there is round a spot: to the nearest thing standing or floating in it, or its edge where no other pool goes on. */
export const clearRound = (level: Level, at: Point): number => {
  let clear = Infinity;
  const pools = level.water ?? [];
  const deepest = Math.max(...pools.map((pool) => pool.surface));
  for (const s of level.solids) {
    // What hangs over the water leaves the fish alone. What sinks, tips or comes up through it does not.
    if (!s.motion && s.bottom > deepest) continue;
    const gap = s.shape === 'round' ? Math.hypot(at.x - s.x, at.z - s.z) - s.halfX : Math.hypot(Math.max(Math.abs(at.x - s.x) - s.halfX, 0), Math.max(Math.abs(at.z - s.z) - s.halfZ, 0));
    clear = Math.min(clear, gap);
  }
  for (const p of level.pillars ?? []) clear = Math.min(clear, Math.hypot(at.x - p.x, at.z - p.z) - p.radius);
  // The edges: a step past the ring that is in no pool is the shore.
  const wet = (x: number, z: number): boolean => pools.some((p) => x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ);
  if (!wet(at.x, at.z)) return 0;
  for (let out = 0.5; out < Math.min(clear, SHOAL_ROOM + 3); out += 0.5) {
    for (let i = 0; i < 24; i += 1) if (!wet(at.x + Math.sin((i / 24) * Math.PI * 2) * out, at.z + Math.cos((i / 24) * Math.PI * 2) * out)) return Math.min(clear, out - 0.5);
  }
  return clear;
};

/** Whether a shoal may live round a spot. */
const suits = (level: Level, ways: [Point, Point][], at: Point): boolean => {
  const { fishing, pike } = level;
  if (fishing) {
    const out = (at.x - fishing.x) * fishing.ahead.x + (at.z - fishing.z) * fishing.ahead.z;
    const across = (at.x - fishing.x) * fishing.ahead.z - (at.z - fishing.z) * fishing.ahead.x;
    const gap = Math.hypot(Math.max(Math.abs(across) - fishing.halfWidth, 0), Math.max(-out, out - fishing.far, 0));
    if (gap < SHOAL.fromFishing + SHOAL.far) return false;
  }
  if (pike && Math.hypot(at.x - pike.home.x, at.z - pike.home.z) < SHOAL.fromMonster) return false;
  if ((level.pickups ?? []).some((each) => Math.hypot(at.x - each.x, at.z - each.z) < SHOAL.far + 1)) return false;
  if (ways.some(([a, b]) => toSegment(at, a, b) < SHOAL.aside)) return false;
  return clearRound(level, at) >= SHOAL_ROOM;
};

const KINDS: ShoalKind[] = ['perch', 'trout', 'bass'];

/** The shoals of a level: none in one with no water. The same every time. */
export const shoalsOf = (level: Level): Shoal[] => {
  const pools = level.water ?? [];
  const ways = wayThrough(level);
  const random = seeded(20261226);
  const between = ([low, high]: readonly [number, number]): number => low + (high - low) * random();
  const shoals: Shoal[] = [];
  const settle = (pool: Water): boolean => {
    let best: Point | null = null;
    let worth = Infinity;
    for (let x = pool.minX + 0.5; x < pool.maxX; x += 1) {
      for (let z = pool.minZ + 0.5; z < pool.maxZ; z += 1) {
        if (shoals.some((other) => Math.hypot(other.x - x, other.z - z) < SHOAL.apart)) continue;
        const off = Math.min(...ways.map(([a, b]) => toSegment({ x, z }, a, b)));
        const score = Math.abs(off - SHOAL.asideBest);
        if (score < worth && suits(level, ways, { x, z })) [best, worth] = [{ x, z }, score];
      }
    }
    if (!best) return false;
    const kind = KINDS[shoals.length % KINDS.length];
    const count = SHOAL.least + (shoals.length % (SHOAL.most - SHOAL.least + 1));
    const top = pool.surface - SHOAL.under;
    const foot = pool.floor + SHOAL.over;
    shoals.push({
      pool: pool.id, ...best, way: random() < 0.5 ? 1 : -1, speed: between(SHOAL.speed),
      // Strung out along the ring, not spaced round it: a shoal, not a wheel.
      fish: Array.from({ length: count }, (_, i) => ({
        kind, long: between(SHOAL.long[kind]), out: SHOAL.near + (SHOAL.far - SHOAL.near) * ((i * 0.618) % 1), y: foot + (top - foot) * ((i * 0.382 + 0.3 * random()) % 1), start: i * 0.62 + random() * 0.3,
      })),
    });
    return true;
  };
  // One for each pool first, then more wherever there is room out of sight of the first, but never in the fishing water.
  for (const pool of pools) settle(pool);
  const fished = level.fishing ? pools.find((p) => level.fishing!.x > p.minX && level.fishing!.x < p.maxX && level.fishing!.z > p.minZ && level.fishing!.z < p.maxZ) : undefined;
  for (const pool of pools) if (pool !== fished) while (settle(pool));
  return shoals;
};

/** Where one fish is and which way it faces, `round` metres into its shoal's swim, before it gives way to anyone. Facing 0 looks toward +z. */
export const fishAt = (shoal: Shoal, fish: ShoalFish, round: number): { x: number; y: number; z: number; facing: number } => {
  const angle = shoal.way * (fish.start + round / ((SHOAL.near + SHOAL.far) / 2));
  // Never quite a circle: the ring breathes in and out as it goes round, and never reaches past `far`.
  const out = fish.out * (0.86 + 0.14 * Math.sin(angle * 2 + fish.start * 5));
  return {
    x: shoal.x + Math.sin(angle) * out,
    y: fish.y + 0.14 * Math.sin(round * 0.7 + fish.start * 3),
    z: shoal.z + Math.cos(angle) * out,
    facing: angle + (shoal.way * Math.PI) / 2,
  };
};

/** How far, and which way, a fish at a spot gives way to a swimmer. */
export const giveWay = (at: Point, swimmer: Point): Point => {
  const [dx, dz] = [at.x - swimmer.x, at.z - swimmer.z];
  const gap = Math.hypot(dx, dz);
  if (gap >= SHOAL.shyWithin) return { x: 0, z: 0 };
  const push = (SHOAL.shy * (1 - gap / SHOAL.shyWithin)) / Math.max(gap, 1e-3);
  return { x: dx * push, z: dz * push };
};
