// How Caputo's body moves: a long animal on four legs, not an upright one.
// He turns in an arc at a cat's rate, his head and his rump stop at a wall as
// well as his middle, and his pounce loses its speed bit by bit. Yaarbro has
// none of this: game.ts asks for it only when the hero is Caputo.
//
// Where he can stand, how high and how far he jumps, and what can hurt him are
// the same as for Yaarbro. No browser or drawing code.

import { pushOutside, topAt, touchesFromAbove, type Solid } from './level';

/** Distances are metres, times are seconds, angles are radians. */
export const CAT = {
  /** How fast he comes round: standing or walking slowly, at full speed, and in the air. */
  turnSlow: 11,
  turnFast: 8.5,
  turnAir: 10,
  /** Asked to go somewhere behind him, he steps round at this speed rather than spinning on the spot. */
  roundSpeed: 2.4,
  /** His head: a circle this far ahead of his middle. It stops at anything that stands higher above his feet than `chestHeight`; over a lower step it reaches. */
  headAhead: 0.68,
  headRadius: 0.35,
  chestHeight: 0.9,
  /** His rump, which swings round behind him as he turns. His tail bends out of the way. */
  rumpBehind: 0.4,
  rumpRadius: 0.3,
  /** How far ahead of his middle a pounce strikes: with his head and his front paws, not with his ribs. */
  strikeAhead: 0.7,
} as const;

/** The angle from one way of facing to another, the short way round. */
export const angleBetween = (from: number, to: number): number => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

/** Comes round from one way of facing toward another, by at most `most`. */
export const comeRound = (from: number, to: number, most: number): number => {
  const turn = angleBetween(from, to);
  return angleBetween(0, from + Math.max(-most, Math.min(most, turn)));
};

/** How fast he comes round on the ground at this speed, given his top speed. */
export const turnRate = (speed: number, topSpeed: number): number =>
  CAT.turnSlow + (CAT.turnFast - CAT.turnSlow) * Math.min(1, speed / topSpeed);

/**
 * How fast he should be going, the way he faces, when he is asked to go at
 * `wanted` metres a second in a direction `turn` away from it: all of it
 * straight on, less the further round he still has to come, and a slow step
 * when it is behind him. That is what makes the turn an arc.
 */
export const paceThroughTurn = (wanted: number, turn: number): number =>
  Math.max(wanted * Math.cos(turn), Math.min(wanted, CAT.roundSpeed));

/** What of a level his body can meet, and how he is standing in it. */
export interface CatStance {
  /** Height of his feet, and of the top of him. */
  y: number;
  bodyHeight: number;
  facing: number;
  grounded: boolean;
  /** A step no higher than this is walked onto (the level's `ledgeHelp`). */
  ledgeHelp: number;
  /** How far past an edge his feet can be and still stand. */
  footRadius: number;
}

const EPSILON = 1e-4;

/**
 * Where his middle has to be for his head and his rump to be clear of
 * everything solid, when it would be at (x, z). In the air only his head
 * counts, and only against what is well above his feet, so a jump up onto a
 * ledge carries exactly as it does for Yaarbro. A wall never pushes him off
 * what he is standing on: then he is left where he was.
 */
export const keepBodyClear = (solids: Solid[], stance: CatStance, x: number, z: number): { x: number; z: number } => {
  const { y, facing, grounded, ledgeHelp } = stance;
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  let atX = x;
  let atZ = z;
  const part = (along: number, radius: number, above: number): void => {
    for (const s of solids) {
      if (s.gone) continue;
      const px = atX + sin * along;
      const pz = atZ + cos * along;
      const top = s.slopeZ ? topAt(s, px, pz) : s.top;
      if (top <= y + above + EPSILON || s.bottom + (top - s.top) >= y + stance.bodyHeight - EPSILON) continue;
      const out = pushOutside(s, px, pz, radius);
      if (!out) continue;
      atX += out.x - px;
      atZ += out.z - pz;
    }
  };
  if (grounded) part(-CAT.rumpBehind, CAT.rumpRadius, ledgeHelp);
  part(CAT.headAhead, CAT.headRadius, CAT.chestHeight);
  if (grounded && (atX !== x || atZ !== z)) {
    const stands = (px: number, pz: number): boolean =>
      solids.some((s) => !s.gone && Math.abs(topAt(s, px, pz) - y) <= ledgeHelp + EPSILON && touchesFromAbove(s, px, pz, stance.footRadius));
    if (stands(x, z) && !stands(atX, atZ)) return { x, z };
  }
  return { x: atX, z: atZ };
};
