// Builds Caputo's play page: the game itself, opening in the Bouncing Grove as
// Caputo, with a panel to pick a place, a difficulty and a hero. The owner and
// the kids play a change to how he moves on it before it merges.
//
//   npm run assets
//   node tools/preview/caputo-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click, for a
// session that cannot publish: send it zipped, or the owner's browser saves it
// as a file he cannot open. Its own part is tools/preview/caputo-play-preview.ts;
// how the page is put together and published: tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/caputo-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({
  out,
  part: 'tools/preview/caputo-play-preview.ts',
  title: 'Caputo in the Bouncing Grove',
  head: '\n<meta name="claude:search" content="A playable 3D platform game level in a misty forest, for trying changes to how the saber-toothed cat Caputo moves: his turns, his body at walls, tipping logs and his pounce. Pick a place, a difficulty and a hero, and read the frame rate.">',
});
