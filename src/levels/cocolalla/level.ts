// COCOLALLA LAKE: what this level brings to the game. Players reach it from
// the level picker, after the Bouncing Grove.

import type { LevelEntry } from '../entry';
import { LAKE_BLURB } from './difficulty';
import { LAKE_NAME, buildLake } from './layout';

export const COCOLALLA: LevelEntry = {
  id: 'cocolalla',
  name: LAKE_NAME,
  lead: 'Swim, dive and hop across the lake to the fishing dock.',
  card: 'cards/cocolalla.jpg',
  blurbs: LAKE_BLURB,
  // Rope swings, a rod and long swims are for someone with hands, not a big cat (docs/decisions.md, 2026-12-23). Caputo's
  // clips and rules for all three are kept and checked: to let him back in, add 'Caputo' here.
  heroes: ['Yaarbro'],
  build: (difficulty) => buildLake(difficulty),
  scenery: 'lake',
  // Times from before the monster pike stood before the leaf (the second course), and from when the posts could be swum
  // past (before the third, 2026-12-24), are not ones to beat.
  course: 3,
  music: 'lakeMusic',
};
