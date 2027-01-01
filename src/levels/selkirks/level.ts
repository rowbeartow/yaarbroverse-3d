// THE SELKIRKS: what this level brings to the game. Still being built:
// `devOnly`, and its place in TRIALS (src/levels/index.ts), keep it off every
// screen a player sees until the owner has ridden all of it and said yes.

import type { LevelEntry } from '../entry';
import { SELKIRKS_BLURB } from './difficulty';
import { SELKIRKS_NAME, buildSelkirks } from './layout';

export const SELKIRKS_LEVEL: LevelEntry = {
  id: 'selkirks',
  name: SELKIRKS_NAME,
  lead: 'Ride all the way down the mountain.',
  blurbs: SELKIRKS_BLURB,
  heroes: ['Yaarbro', 'Caputo'],
  build: (difficulty) => buildSelkirks(difficulty),
  scenery: 'slope',
  music: 'groveMusic',
  devOnly: true,
};
