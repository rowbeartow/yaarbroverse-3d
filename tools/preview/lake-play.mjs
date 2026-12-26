// Builds the lake's play page: the game itself, opening at the fishing jetty on
// Cocolalla Lake, with a panel to pick a place and a difficulty. The owner and
// the kids play a change to the lake's gameplay on it before it merges.
//
//   npm run assets
//   node tools/preview/lake-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click, for a
// session that cannot publish: send it zipped, or the owner's browser saves it
// as a file he cannot open. Its own part is tools/preview/lake-play-preview.ts;
// how the page is put together and published: tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/lake-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({
  out,
  part: 'tools/preview/lake-play-preview.ts',
  title: 'Cocolalla Lake gameplay',
  head: '\n<meta name="claude:search" content="A playable 3D platform game level round a mountain lake, for trying changes to how it plays: fishing for a monster pike, sinking posts and rock reefs. Pick a place and a difficulty, and read the frame rate.">',
});
