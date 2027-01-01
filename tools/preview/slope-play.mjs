// Builds the practice slope's play page: the game itself, opening at the top of
// a snowy hill, with a panel that changes the hill (steep, steeper, steepest),
// how turning feels (quick, wide, as it first was),
// the camera (lower, higher), the hero and the difficulty while riding, and
// shows the frame rate. The owner and the kids judge three things on it before
// the ski level is built: whether riding is fun, whether the hill looks steep,
// and whether it keeps 60 frames a second.
//
//   npm run assets
//   node tools/preview/slope-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click: send it
// zipped, or the owner's browser saves it as a file he cannot open. Its own
// part is tools/preview/slope-play-preview.ts; how the page is put together:
// tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/slope-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({ out, part: 'tools/preview/slope-play-preview.ts', title: 'The practice slope' });
