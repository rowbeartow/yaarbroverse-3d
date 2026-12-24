// The lake's look preview page's own part (look-preview.ts has the rest).
// Built by tools/preview/lake-look.mjs.

import { lookPreview } from './look-preview';

await lookPreview({
  level: 'cocolalla',
  places: [
    ['beach', 'The Shore Path'],
    ['point', 'The Crocodile Crossing'],
    ['island', 'The Swinging Pines'],
    ['headland', 'The Sunken Logs'],
    ['gravel-bar', 'The Open Water'],
    ['reed-bar', 'The Rock Tunnel'],
    ['cove-beach', 'Cattail Cove'],
    ['landing', 'The Old Pier'],
    ['jetty', 'Fishing'],
  ],
  heroes: ['Yaarbro'],
  kept: 'lake-look-preview-choice',
  keys: 'Arrow keys or WASD move and Space jumps. In the water, hold X to dive and Space to come up. On a tablet, thumbs as in the game.',
});
