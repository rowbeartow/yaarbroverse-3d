// Builds the new sounds' play page: the game itself, with a button for each of
// the owner's seven picks of 2026-12-30 that puts the player a key press or a
// few seconds away from hearing it. He listens on it before they merge.
//
//   npm run assets
//   node tools/preview/sounds-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click, for a
// session that cannot publish: send it zipped, or the owner's browser saves it
// as a file he cannot open. Its own part is tools/preview/sounds-play-preview.ts;
// how the page is put together and published: tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/sounds-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({
  out,
  part: 'tools/preview/sounds-play-preview.ts',
  title: 'Seven new sounds',
  head: '\n<meta name="claude:search" content="A playable 3D platform game, for hearing seven new sounds where they play: a kick, a claw slash, a monster pike hooked, surfacing and snapping its jaws, a fishing line breaking, and a rescue.">',
});
