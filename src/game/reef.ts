// What stands in the water besides a level's solids, and stops a swimmer: the
// rocks of a reef, and the legs of a pier. Game rules only: nothing here draws
// anything, but the drawing (src/view/story/) puts every rock and leg exactly
// where this says, so what a swimmer bumps into is always something they see.
//
// The rule for water (the owner's word, 2026-12-24): nobody is ever held back
// by nothing. Where the swimming stops there is land, a rock face or a reef:
// rocks that stand from the bed to well over a swimmer's head, close enough
// together that no gap lets one through. Anything made of logs can be got
// past: climbed onto, swum round or dived under.
//
// A reef rock is a wall and never footing: too steep to climb onto from the
// water, and a hero in the air is turned back by it. Legs only stop a swimmer.

import type { Solid } from './level';
import { SWIM } from './swim';

/** Something round that stands from the bed up through the water, seen from above. */
export interface Pillar {
  kind: 'rock' | 'leg';
  x: number;
  z: number;
  radius: number;
  /** How high it stands. */
  top: number;
}

export const REEF = {
  /** The smallest and biggest a reef's rocks are, from the middle to the edge at the waterline. */
  small: 0.95,
  big: 1.75,
  /** How far each reaches into the next one, so there is no gap between them at any depth. */
  overlap: 0.35,
  /** How far off its line a rock may stand, either side. */
  wander: 0.3,
  /** How high over the water they stand, at least and at most. */
  low: 1.45,
  high: 2.5,
  /** A hero in the air is turned back up to this far over a rock's top: nobody lands on one. */
  over: 4,
} as const;

/** The legs under a pier's deck. */
export const LEG = {
  /** About how far apart the pairs are along the deck, how far in from its ends and its sides they stand, and how thick each is. */
  apart: 2.6,
  inEnd: 0.24,
  inSide: 0.28,
  radius: 0.2,
  /** How far the legs of one deck keep from the legs of the next. */
  clear: 1.75,
} as const;

/** Repeatable numbers from 0 up to 1, so a reef is the same on every visit. */
const numbers = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * A reef along a straight line, seen from above, its rocks close enough that no
 * swimmer passes. `keep` is the side the rocks stand on (a step of length 1 at
 * right angles to the line): their near faces then lie on the line, give or
 * take a little, and the rocks are behind it. Left out, they stand on the line.
 * `bend` is how far the reef swings out from the line and back, toward the
 * swimmers' side: up to that many metres to the side `keep` points away from.
 */
export const reefAlong = (from: { x: number; z: number }, to: { x: number; z: number }, surface: number, seed: number, keep?: { x: number; z: number }, bend = 0): Pillar[] => {
  const random = numbers(seed);
  const long = Math.hypot(to.x - from.x, to.z - from.z);
  const along = { x: (to.x - from.x) / long, z: (to.z - from.z) / long };
  const side = keep ?? { x: along.z, z: -along.x };
  const rocks: Pillar[] = [];
  let last: { at: number; off: number; radius: number } | null = null;
  while (!last || last.at + last.radius < long) {
    // Mostly middling, now and then a big one: a reef, not a fence.
    const radius = REEF.small + (REEF.big - REEF.small) * random() ** 1.6;
    const wander = (random() * 2 - 1) * REEF.wander;
    let at = radius * 0.8;
    // Two slow swings of different lengths, so no stretch runs straight. None at the ends, where it meets the land.
    const near: number = last ? last.at + last.radius : at;
    const swing: number = (0.5 + 0.3 * Math.sin(near * 0.31 + seed) + 0.2 * Math.sin(near * 0.73 + seed * 2.3)) * Math.min(1, near / 5, Math.max(0, long - near) / 5);
    const off: number = (keep ? radius * 0.85 + Math.max(0, wander) : wander) - bend * swing;
    if (last) {
      // As far on as the two still reach into each other.
      const reach = last.radius + radius - REEF.overlap;
      const aside = off - last.off;
      at = last.at + Math.sqrt(Math.max(0.3, reach * reach - aside * aside));
    }
    rocks.push({ kind: 'rock', x: from.x + along.x * at + side.x * off, z: from.z + along.z * at + side.z * off, radius, top: surface + REEF.low + (REEF.high - REEF.low) * random() * (radius / REEF.big) });
    last = { at, off, radius };
  }
  return rocks;
};

/** The legs of a deck standing in water: a pair at each beam, near its edges. */
export const legsOf = (deck: Solid): Pillar[] => {
  const alongX = deck.halfX > deck.halfZ;
  const half = alongX ? deck.halfZ : deck.halfX;
  const long = (alongX ? deck.halfX : deck.halfZ) * 2;
  const count = Math.max(2, Math.round(long / LEG.apart) + 1);
  const legs: Pillar[] = [];
  for (let i = 0; i < count; i += 1) {
    const on = -long / 2 + LEG.inEnd + (i / (count - 1)) * (long - LEG.inEnd * 2);
    for (const side of [-1, 1]) {
      const off = side * (half - LEG.inSide);
      legs.push({ kind: 'leg', x: deck.x + (alongX ? on : off), z: deck.z + (alongX ? -off : on), radius: LEG.radius, top: deck.top });
    }
  }
  return legs;
};

/**
 * The legs of a whole pier. Where two of its decks meet, one deck's legs hold
 * the other up too: no leg stands so near another deck's that a swimmer would
 * be caught between them.
 */
export const pierLegs = (decks: readonly Solid[]): Pillar[] => {
  const legs: Pillar[] = [];
  for (const deck of decks) legs.push(...legsOf(deck).filter((leg) => !legs.some((other) => Math.hypot(other.x - leg.x, other.z - leg.z) < LEG.clear)));
  return legs;
};

/** True when a round body of this radius at (x, z) overlaps the pillar, seen from above. */
export const touchesPillar = (p: Pillar, x: number, z: number, radius: number): boolean => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.radius + radius) ** 2;

/**
 * Where a body of this radius that wants to go from (fromX, fromZ) to (x, z)
 * comes to rest: slid round whatever it bumps into, or, wedged between two
 * rocks, where it was.
 */
export const slideRound = (pillars: readonly Pillar[], fromX: number, fromZ: number, x: number, z: number, radius: number): { x: number; z: number; bumped: Pillar | null } => {
  let bumped: Pillar | null = null;
  for (let pass = 0; pass < 3; pass += 1) {
    let clear = true;
    for (const p of pillars) {
      const reach = p.radius + radius;
      const dx = x - p.x;
      const dz = z - p.z;
      if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
      const far = Math.hypot(dx, dz);
      if (far >= reach) continue;
      clear = false;
      bumped = p;
      const push = reach + 1e-4;
      if (far < 1e-6) x = p.x + push;
      else {
        x = p.x + (dx / far) * push;
        z = p.z + (dz / far) * push;
      }
    }
    if (clear) return { x, z, bumped };
  }
  // Pushed from one into another and back: it stays where it was.
  return pillars.some((p) => touchesPillar(p, x, z, radius)) ? { x: fromX, z: fromZ, bumped } : { x, z, bumped };
};

/** The rocks of a reef as walls to a hero in the air whose feet are at `y`. */
export const wallsAt = (pillars: readonly Pillar[], y: number): Pillar[] => pillars.filter((p) => p.kind === 'rock' && y < p.top + REEF.over);

/** How close two rocks must stand for no swimmer to pass between them. */
export const NO_WAY_THROUGH = SWIM.radius * 2;
