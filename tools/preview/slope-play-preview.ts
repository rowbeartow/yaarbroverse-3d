// The practice slope's play page's own part: what it shares with the mountain's
// is hill-play.ts. Built by tools/preview/slope-play.mjs.

import { ON_TRIAL } from '../../src/levels/practice-slope/difficulty';
import { playHill } from './hill-play';

await playHill({
  level: 'practice-slope',
  kept: 'slope-play-preview-choice-2',
  settle: (hill, turns) => Object.assign(ON_TRIAL, { steepness: hill, turns }),
  keys: 'Left and right steer, Down slows, Up pushes along. A tap is a small turn, a hold a big one. Space jumps logs and rocks. X tucks (Yaarbro) or pounces low and fast (Caputo; in the air, he dives), and either knocks a marmot off his sled. On Easy, red rings show where his snowballs land. Ride between the red or blue flags for a push. In the air, hold a direction: up or down flips, left or right spins. Green poles are the easier way, black and orange the steeper one.',
});
