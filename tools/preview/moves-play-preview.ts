// The new moves' play page's own part (look-preview.ts has the rest).
// Built by tools/preview/moves-play.mjs.

import { lookPreview } from './look-preview';

const LAKE = 'cocolalla';

await lookPreview({
  level: 'bouncing-grove',
  places: [
    ['bank-2', 'Marmot scout'],
    ['bank-4', 'Mosquito'],
    ['bank-6', 'The marmot chief'],
    ['gravel-bar', 'Lake: mosquitoes and crocodiles', LAKE],
    ['dock', 'Lake: scouts on the dock', LAKE],
    ['jetty', 'Lake: the monster pike', LAKE],
  ],
  heroes: ['Yaarbro', 'Caputo'],
  kept: 'moves-play-preview-choice',
  keys: 'C sends Walblum, or the claws as Caputo. Arrow keys or WASD move, Space jumps, X rolls, pounces, dives and fishes. On a tablet, the orange button.',
  looks: false,
  ability: true,
  first: { place: 'bank-2', panel: 'open' },
});
