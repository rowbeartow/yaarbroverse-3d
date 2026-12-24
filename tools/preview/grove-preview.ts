// The grove's look preview page's own part (look-preview.ts has the rest).
// Built by tools/preview/grove.mjs.

import { lookPreview } from './look-preview';

await lookPreview({
  level: 'bouncing-grove',
  places: [
    ['bank-start', 'The start'],
    ['bank-2', 'The ravine'],
    ['bank-3', 'Mushroom and tipping logs'],
    ['bank-4', 'The high boughs'],
    ['bank-5', 'The windy climb'],
    ['bank-6', 'The marmot chief'],
  ],
  heroes: ['Yaarbro', 'Caputo'],
  kept: 'grove-look-preview-choice',
  keys: 'Arrow keys or WASD move, Space jumps, X is the move button. On a tablet, thumbs as in the game.',
});
