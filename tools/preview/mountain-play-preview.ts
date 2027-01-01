// The mountain's play page's own part: what it shares with the practice slope's
// is hill-play.ts. Built by tools/preview/mountain-play.mjs.

import { PICKED } from '../../src/levels/selkirks/difficulty';
import { STRETCHES } from '../../src/levels/selkirks/layout';
import { playHill } from './hill-play';

await playHill({
  level: 'selkirks',
  kept: 'mountain-play-preview-choice',
  settle: (hill, turns) => Object.assign(PICKED, { mountain: hill, turns }),
  places: STRETCHES,
  keys: 'Left and right steer, Down slows. Space jumps. X tucks (Yaarbro) or pounces (Caputo), and either knocks a marmot off his sled. C kicks or slashes one close ahead. Hold a direction in the air for a trick. Where the camera swings round, steer the way you see it: up and down on the ramps, left and right again in front of the avalanche. Green poles are the easier way, black and orange the steeper one.',
});
