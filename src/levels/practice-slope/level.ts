// THE PRACTICE SLOPE: what this level brings to the game. A trial, for judging
// the riding, the look of the hill and the frame rate before the ski level is
// built (docs/decisions.md, 2026-12-31). `devOnly` keeps it off every screen a
// player sees.

import type { LevelEntry } from '../entry';
import { SLOPE_BLURB } from './difficulty';
import { SLOPE_NAME, buildSlope } from './layout';

export const PRACTICE_SLOPE: LevelEntry = {
  id: 'practice-slope',
  name: SLOPE_NAME,
  lead: 'A trial run for the ski level.',
  blurbs: SLOPE_BLURB,
  heroes: ['Yaarbro', 'Caputo'],
  build: (difficulty) => buildSlope(difficulty),
  scenery: 'slope',
  music: 'groveMusic',
  devOnly: true,
};
