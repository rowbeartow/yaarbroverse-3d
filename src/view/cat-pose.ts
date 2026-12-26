// How a four-legged hero's body follows the ground and his own turns: level
// with a log that tips, leaning into a corner, and curving through it from his
// nose to his tail. No 3D code, so it is tested without a screen.

import { angleBetween, comeRound } from '../game/cat';
import { MOVE } from '../game/hero';
import { nextGait, type Gait, type GaitBands } from './hero-motion';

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
  /**
   * On a log that tips. He is over it at a run in under a second, before it
   * has tipped more than a few degrees, so its tilt alone cannot be seen: it
   * rocks under him about its length from the moment he is on it, and he rides
   * it, more than it rocks itself. `extra` is how much steeper than the log he
   * is drawn, at most.
   */
  rock: { log: 0.16, cat: 0.28, rate: 1.25, up: 7, down: 4, still: 0.45 },
  extra: 0.12,
  /** Speeding up or slowing down faster than this (shares of top speed a second) is a start or a stop, and he skips the gaits between. */
  hurry: 2.5,
  /** How far he rears into a start and dips into a stop, and how quickly. */
  surge: 0.1,
  surgeEase: 11,
  /** A pounce's landing: seconds it holds him down, and seconds it takes to let him go, running straight on and standing. */
  slam: { running: 0.17, runningOut: 0.13, standing: 0.4, standingOut: 0.15 },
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

/** The tilt he is drawn with on a log that tips this much: a little more than its own, so a small tilt shows. */
export const readableSlope = (slopeZ: number): number => {
  const angle = Math.atan(slopeZ);
  return Math.tan(angle + Math.max(-CAT_POSE.extra, Math.min(CAT_POSE.extra, angle)));
};

/** How far a log has rocked, from -1 to 1, this many seconds after he stepped onto it. It starts level. */
export const rockAt = (seconds: number): number => Math.sin(seconds * CAT_POSE.rock.rate * 2 * Math.PI);

/** A rock of `angle` about the log's length (which runs along z) as a tilt of a body facing `facing`. */
export const rockTilt = (angle: number, facing: number): { nose: number; side: number } => ({
  nose: angle * Math.sin(facing),
  side: angle * Math.cos(facing),
});

/**
 * How far through his pounce he is drawn, 0 to 1, from the seconds since the
 * push and his upward speed. The crouch and the drive are over in an eighth
 * of a second, while the rules already have him moving; he is stretched out as the burst ends;
 * and from there his fall says how far he has tipped over to come down, so he
 * comes down paws first however long the drop.
 */
export const pounceShare = (seconds: number, rise: number): number => {
  const keys: [number, number][] = [[0, 0], [0.06, 0.1], [0.125, 0.24], [MOVE.pounceTime, 0.46]];
  for (let i = 1; i < keys.length; i += 1) {
    const [t0, s0] = keys[i - 1];
    const [t1, s1] = keys[i];
    if (seconds < t1) return s0 + ((s1 - s0) * (seconds - t0)) / (t1 - t0);
  }
  return 0.46 + 0.54 * Math.min(1, Math.max(0, (MOVE.pounceHop - rise) / (MOVE.pounceHop + 7)));
};

/** How much of a pounce's landing shows, this many seconds after it: longer when he stays where he lands than when he runs on. */
export const slamWeight = (seconds: number, running: boolean): number => {
  const { slam } = CAT_POSE;
  const [hold, out] = running ? [slam.running, slam.runningOut] : [slam.standing, slam.standingOut];
  return Math.min(1, Math.max(0, 1 - (seconds - hold) / out));
};

/**
 * The gait to be in. `hurry` is above zero in a start, below it in a stop, and
 * 0 when his pace is steady. A start goes from standing straight into a run
 * and a stop stays in the gait it began in: through every gait in a sixth of a
 * second, his legs only flickered.
 */
export const gaitFor = (gait: Gait, pace: number, hurry: number, bands: GaitBands): Gait => {
  if (hurry < 0) return gait;
  if (hurry > 0 && pace >= bands.trot.up) return 'run';
  return nextGait(gait, pace, bands);
};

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
