// The lake's play page's own part (look-preview.ts has the rest).
// Built by tools/preview/lake-play.mjs.

import { lookPreview } from './look-preview';

await lookPreview({
  level: 'cocolalla',
  places: [
    ['beach', 'From the start'],
    ['gravel-bar', 'The Open Water'],
    ['cove-beach', 'The sinking posts'],
    ['landing', 'The Old Pier'],
    ['jetty', 'Fishing and the pike'],
  ],
  heroes: ['Yaarbro'],
  kept: 'lake-play-preview-choice',
  keys: 'Arrow keys or WASD move and Space jumps. X fishes, reels and dives. On a tablet, thumbs as in the game.',
  looks: false,
  first: { place: 'jetty', difficulty: 'hard', panel: 'open' },
});
