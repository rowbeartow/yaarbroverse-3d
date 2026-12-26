// How a four-legged hero's body follows the ground and his own turns: level
// with a log that tips, leaning into a corner, and curving through it from his
// nose to his tail. No 3D code, so it is tested without a screen.

import { angleBetween, comeRound } from '../game/cat';

/** Angles in radians, rates in radians a second. */
export const CAT_POSE = {
  /** How closely the drawing follows the way the rules say he faces, and the fastest it swings round (a pounce behind him). */
  follow: 30,
  fastest: 16,
  /** At this rate of turn he is bent and leaning all the way. */
  fullTurn: 9,
  /** How far he leans into a turn at a run, and how far he curves from nose to tail. */
  lean: 0.2,
  curve: 0.75,
  /** How quickly he takes up a lean or a curve, and lets it go. */
  ease: 12,
  /** How quickly he takes up the tilt of what he stands on, and comes level again in the air. */
  settle: 22,
  level: 9,
} as const;

/** The way he is drawn facing, a frame on. */
export const drawnFacing = (drawn: number, facing: number, dt: number): number => {
  const turn = angleBetween(drawn, facing);
  const step = Math.abs(turn) * (1 - Math.exp(-CAT_POSE.follow * dt));
  return comeRound(drawn, facing, Math.min(step, CAT_POSE.fastest * dt));
};

/**
 * The tilt of a top that rises `slopeZ` metres for each metre toward the
 * camera, for a body facing `facing` on it: how far his nose points up, and
 * how far his left side is raised.
 */
export const tiltOn = (slopeZ: number, facing: number): { nose: number; side: number } => ({
  nose: Math.atan(slopeZ * Math.cos(facing)),
  side: Math.atan(-slopeZ * Math.sin(facing)),
});

/** How bent he is by a turn, from -1 (hard to his right) to 1 (hard to his left). */
export const bendOf = (rate: number): number => Math.max(-1, Math.min(1, rate / CAT_POSE.fullTurn));

/**
 * How the curve is shared along him, nose to tail: his head looks into the
 * turn, his back follows, and his tail swings out behind. The front shares add
 * up to one.
 */
export const CURVE_BONES: readonly { bone: string; share: number }[] = [
  { bone: 'spine2', share: 0.14 },
  { bone: 'chest', share: 0.16 },
  { bone: 'neck', share: 0.35 },
  { bone: 'head', share: 0.35 },
  { bone: 'tail1', share: -0.3 },
  { bone: 'tail2', share: -0.25 },
  { bone: 'tail3', share: -0.25 },
];
