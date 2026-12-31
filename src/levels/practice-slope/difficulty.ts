// THE PRACTICE SLOPE: every Easy, Normal and Hard number for this level.
//
// The practice slope is a trial of the ski level to come, for the owner and the
// kids to judge three things on: whether riding is fun, whether the hill looks
// steep, and whether it keeps its frame rate. Players are never shown it; it
// opens only with `?level=practice-slope`, and on its play page
// (tools/preview/slope-play.mjs).
//
// Sizes and distances are in metres, times in seconds, speeds in metres a second.

import type { Difficulty } from '../../game/difficulty';
import type { Rim } from '../../game/hill';
import type { RideNumbers, TurnFeel } from '../../game/ride';

export interface SlopeNumbers {
  /** The rest of how it rides, how turning feels, is on trial (ON_TRIAL). */
  ride: Omit<RideNumbers, 'turns'>;
  /** How wide each trail is. */
  wide: number;
  /** What is past the right-hand edge: snow banked up, level powder, or a drop. */
  rim: Rim;
  /** How many of the small firs that stand on the trails themselves are there. */
  onTrail: number;
  hearts: number;
  /** Times how long a hero is protected after being hurt. */
  protection: number;
}

export const SLOPE: Record<Difficulty, SlopeNumbers> = {
  easy: { ride: { top: 10, tree: 'bump', landing: 'always' }, wide: 14, rim: 'bank', onTrail: 2, hearts: 5, protection: 1.5 },
  normal: { ride: { top: 13, tree: 'tumble', landing: 'finish' }, wide: 10.5, rim: 'powder', onTrail: 6, hearts: 3, protection: 1 },
  hard: { ride: { top: 17, tree: 'stop', landing: 'line-up' }, wide: 8, rim: 'drop', onTrail: 11, hearts: 2, protection: 0.8 },
};

export const SLOPE_BLURB: Record<Difficulty, string> = {
  easy: 'Wide trails, soft banks and tricks that always land.',
  normal: 'Faster, narrower, and trees that knock you down.',
  hard: 'Very fast and very narrow, with a drop on one side.',
};

export type Steepness = 'steep' | 'steeper' | 'steepest';
export const STEEPNESSES: readonly Steepness[] = ['steep', 'steeper', 'steepest'];

/** How steep the black trail's flat stretches and its headwalls are, in degrees, for each of the three hills on trial. The green trail comes down the same height evenly. */
export const HILLS: Record<Steepness, { flat: number; headwall: number }> = {
  steep: { flat: 8, headwall: 30 },
  steeper: { flat: 10, headwall: 36 },
  steepest: { flat: 12, headwall: 42 },
};

/** Which hill is built, and how turning feels on it. The play page changes them; the game itself never does. */
export const ON_TRIAL: { steepness: Steepness; turns: TurnFeel } = { steepness: 'steeper', turns: 'quick' };
