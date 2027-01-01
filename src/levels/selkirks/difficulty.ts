// THE SELKIRKS: every Easy, Normal and Hard number for this level. The layout
// (layout.ts) is one mountain for all three, built from these.
//
// Sizes and distances are in metres, times in seconds, speeds in metres a second.

import type { SlideNumbers } from '../../game/avalanche';
import type { SledNumbers } from '../../game/course';
import type { Difficulty } from '../../game/difficulty';
import type { Rim } from '../../game/hill';
import type { RideNumbers, TurnFeel } from '../../game/ride';
import type { TrailNumbers } from '../ski/lay';

/** How steep the black trail's flat stretches and its headwalls are, in degrees. The green trail comes down the same height evenly. */
export type Mountain = 'steep' | 'steeper' | 'steepest';
export const MOUNTAINS: readonly Mountain[] = ['steep', 'steeper', 'steepest'];
export const STEEP: Record<Mountain, { flat: number; headwall: number }> = {
  steep: { flat: 8, headwall: 30 },
  steeper: { flat: 10, headwall: 36 },
  steepest: { flat: 12, headwall: 42 },
};

export interface SelkirkNumbers extends TrailNumbers {
  /** Which of the three mountains it is ridden on. The owner has not picked one yet (2026-12-31): change it here, or for all three with PICKED. */
  mountain: Mountain;
  ride: Omit<RideNumbers, 'turns'>;
  /** How high the three big ramps are, against the highest they can be. */
  ramps: number;
  /** What is past the edge on the valley's side: snow banked up, level powder, or a drop. */
  rim: Rim;
  /** Where the marmots wait with their sleds, metres down, and what they are like (course.ts). */
  sleds: readonly number[];
  marmots: SledNumbers;
  avalanche: SlideNumbers;
  /** Where the two leaves in the air hang, on the way a jump goes at this speed: metres past the lip, and over the snow there. */
  leaves: { edge: readonly [number, number]; ramp: readonly [number, number] };
  hearts: number;
  /** Times how long a hero is protected after being hurt. */
  protection: number;
}

export const SELKIRKS: Record<Difficulty, SelkirkNumbers> = {
  easy: {
    mountain: 'steep', ride: { top: 10, tree: 'bump', landing: 'always' }, wide: 14, ramps: 0.62, rim: 'bank', hearts: 5, protection: 1.5,
    gates: { apart: 24, half: 2.6, swing: 0.32 }, rocks: { apart: 18, many: 1, gap: 6 }, log: 0.4, ice: 0.45, sleds: [232, 955],
    marmots: { ahead: 17, most: 1.15, rest: 2.4, winds: 0.9, flies: 1.15, leads: 0, throws: 3, tired: 7, marks: true },
    leaves: { edge: [8, 3.2], ramp: [5, 3.7] },
    // Roars up close behind and never catches anyone.
    avalanche: { behind: 30, speed: 0.95, ends: 1, keeps: 18, spares: 7.5 },
  },
  normal: {
    mountain: 'steeper', ride: { top: 13, tree: 'tumble', landing: 'finish' }, wide: 10.5, ramps: 0.9, rim: 'powder', hearts: 3, protection: 1,
    gates: { apart: 18, half: 1.7, swing: 0.55 }, rocks: { apart: 17, many: 2, gap: 3.2 }, log: 0.68, ice: 1, sleds: [232, 958, 1088],
    marmots: { ahead: 15, most: 1.25, rest: 1.9, winds: 0.7, flies: 1, leads: 0.6, throws: 4, tired: 5, marks: false },
    leaves: { edge: [9, 4.4], ramp: [7.3, 6] },
    // Catches a hero who stops, or falls twice.
    avalanche: { behind: 30, speed: 0.74, ends: 0.84, keeps: 19, spares: 0 },
  },
  hard: {
    mountain: 'steepest', ride: { top: 17, tree: 'stop', landing: 'line-up' }, wide: 8, ramps: 1, rim: 'drop', hearts: 2, protection: 0.7,
    gates: { apart: 16, half: 1.25, swing: 0.68 }, rocks: { apart: 15, many: 3, gap: 2.7 }, log: 1, ice: 1, sleds: [228, 524, 952, 1086],
    marmots: { ahead: 13, most: 1.3, rest: 1.5, winds: 0.5, flies: 0.95, leads: 0.8, throws: 5, tired: 3.5, marks: false },
    leaves: { edge: [10.7, 9.6], ramp: [7.5, 9] },
    // On a good rider's heels all the way: one tumble and it has them.
    avalanche: { behind: 28, speed: 0.78, ends: 0.92, keeps: 17, spares: 0 },
  },
};

/** For a play page: one mountain for every difficulty, and how turning feels. The game itself never changes them. */
export const PICKED: { mountain: Mountain | null; turns: TurnFeel } = { mountain: null, turns: 'quick' };

export const SELKIRKS_BLURB: Record<Difficulty, string> = {
  easy: 'Wide trails, soft banks and tricks that always land.',
  normal: 'Faster and narrower, and the avalanche means it.',
  hard: 'Very fast and very narrow, with a drop on one side.',
};
