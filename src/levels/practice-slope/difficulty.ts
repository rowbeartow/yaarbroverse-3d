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
import type { SledNumbers } from '../../game/course';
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
  /** Gates: metres from one to the next, half the way between the poles, and how far to each side of the trail they swing, as a share of its half. */
  gates: { apart: number; half: number; swing: number };
  /** Rows of rocks: metres from one row to the next, how many rocks in a row, and the least way through, metres. */
  rocks: { apart: number; many: number; gap: number };
  /** How much of the trail a log lies across: 1 is all of it, and has to be jumped. */
  log: number;
  /** How much of the trail's width the ice covers. */
  ice: number;
  /** Where the marmots wait with their sleds, metres down, and what they are like (course.ts). */
  sleds: readonly number[];
  marmots: SledNumbers;
  hearts: number;
  /** Times how long a hero is protected after being hurt. */
  protection: number;
}

export const SLOPE: Record<Difficulty, SlopeNumbers> = {
  easy: { ride: { top: 10, tree: 'bump', landing: 'always' }, wide: 14, rim: 'bank', onTrail: 0, hearts: 5, protection: 1.5,
    gates: { apart: 24, half: 2.6, swing: 0.32 }, rocks: { apart: 18, many: 1, gap: 6 }, log: 0.4, ice: 0.45, sleds: [250],
    marmots: { ahead: 17, most: 1.15, rest: 2.4, winds: 0.9, flies: 1.15, leads: 0, throws: 3, tired: 7, marks: true } },
  normal: { ride: { top: 13, tree: 'tumble', landing: 'finish' }, wide: 10.5, rim: 'powder', onTrail: 4, hearts: 3, protection: 1,
    gates: { apart: 18, half: 1.7, swing: 0.55 }, rocks: { apart: 17, many: 2, gap: 3.2 }, log: 0.68, ice: 1, sleds: [205, 375],
    marmots: { ahead: 15, most: 1.25, rest: 1.9, winds: 0.7, flies: 1, leads: 0.6, throws: 4, tired: 5, marks: false } },
  hard: { ride: { top: 17, tree: 'stop', landing: 'line-up' }, wide: 8, rim: 'drop', onTrail: 8, hearts: 2, protection: 0.7,
    gates: { apart: 16, half: 1.25, swing: 0.68 }, rocks: { apart: 15, many: 3, gap: 2.7 }, log: 1, ice: 1, sleds: [205, 372, 384],
    marmots: { ahead: 13, most: 1.3, rest: 1.5, winds: 0.5, flies: 0.95, leads: 0.8, throws: 5, tired: 3.5, marks: false } },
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
