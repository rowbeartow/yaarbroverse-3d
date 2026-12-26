// The monster pike's leap on the line. Looks only: the rules (fishing.ts) run
// the thrash exactly as before and never see a leap. When a thrash is long
// enough the pike is drawn bursting out of the water as the thrash begins,
// arcing over nose first, and crashing back in before the thrash ends; what is
// left of the thrash it churns at the surface as it always did.
//
// No 3D code, so the tests can hold it to its timing: the leap begins with
// the thrash, never before (the "Let go!" warning is the tell, and stays
// as it was), and is always over by the time the thrash is.

import type { FishingState } from '../game/fishing';
import type { Pike } from '../game/pike';

export const LEAP = {
  /** A thrash shorter than this many seconds has no leap in it. */
  shortest: 1,
  /** Seconds from leaving the water to crashing back in. */
  lasts: 1.1,
  /** How high its middle rises over where it lay, in metres: with its middle 0.4 m down, it clears the water by two. */
  height: 2.8,
  /** How steeply it points up as it leaves and down as it comes back, in radians. */
  pitch: 1.05,
  /** How far it rolls onto its side at the top, in radians. */
  roll: 0.6,
} as const;

/** Where a leap has the pike. */
export interface Leap {
  /** 0 as it leaves the water, 1 as it lands. */
  share: number;
  /** Metres its middle is lifted. */
  height: number;
  /** Nose up (positive) or down, in radians. */
  pitch: number;
  /** Rolled onto its side by this much, in radians. */
  roll: number;
}

/** True when a thrash of `lasts` seconds has a leap in it. */
export const leaps = (lasts: number): boolean => lasts >= LEAP.shortest;

/** The leap `into` seconds into a thrash that lasts `lasts` seconds, or null when the pike is in the water. */
export function pikeLeap(into: number, lasts: number): Leap | null {
  if (!leaps(lasts) || into < 0) return null;
  const share = into / Math.min(LEAP.lasts, lasts);
  if (share >= 1) return null;
  return {
    share,
    height: LEAP.height * 4 * share * (1 - share),
    pitch: LEAP.pitch * Math.cos(Math.PI * share),
    roll: LEAP.roll * Math.sin(Math.PI * share),
  };
}

/** The thrash the hooked pike is in: seconds into it and how long it lasts. Null when it is not thrashing on the line. */
export function pikeThrash(pike: Pike | null, fishing: FishingState | null): { into: number; lasts: number } | null {
  if (!pike || !fishing || pike.phase !== 'hooked' || fishing.phase !== 'hooked' || fishing.fight !== 'thrash' || fishing.bolting || !fishing.monster) return null;
  const lasts = fishing.fightLasts;
  return { into: lasts - fishing.fightFor, lasts };
}

/** The hooked pike's leap as the rules stand now, or null. */
export function leapOf(pike: Pike | null, fishing: FishingState | null): Leap | null {
  const thrash = pikeThrash(pike, fishing);
  return thrash ? pikeLeap(thrash.into, thrash.lasts) : null;
}
