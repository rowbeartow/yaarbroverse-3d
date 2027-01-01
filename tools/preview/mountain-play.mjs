// Builds the mountain's play page: the game itself, opening at the top of the
// Selkirks run, with a panel that picks the difficulty (each opens on its own
// hill), the hill, how turning feels, the camera, the hero, and the stretch of
// the run to start from, and shows the frame rate. For the owner and the kids
// to ride before the level is put in the game.
//
//   npm run assets
//   node tools/preview/mountain-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click: send it
// zipped, or the owner's browser saves it as a file he cannot open. Its own
// part is tools/preview/mountain-play-preview.ts; how the page is put together:
// tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/mountain-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({ out, part: 'tools/preview/mountain-play-preview.ts', title: 'The Selkirks' });
