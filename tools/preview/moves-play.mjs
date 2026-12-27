// Builds the new moves' play page: the game itself, with the new button
// (Walblum's kick for Yaarbro, Claw Slash for Caputo) there from the start, and
// a panel to pick what to try it on, a difficulty and a hero. The owner and the
// kids play the moves on it before they merge.
//
//   npm run assets
//   node tools/preview/moves-play.mjs <folder or file.html>
//
// A name ending in .html makes one file that opens with a double click, for a
// session that cannot publish: send it zipped, or the owner's browser saves it
// as a file he cannot open. Its own part is tools/preview/moves-play-preview.ts;
// how the page is put together and published: tools/preview/game-page.mjs.

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/moves-play.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({
  out,
  part: 'tools/preview/moves-play-preview.ts',
  title: "Walblum's kick and Claw Slash",
  head: '\n<meta name="claude:search" content="A playable 3D platform game, for trying two new moves on every enemy and both bosses: a kick by the small friend Walblum, and a claw slash by the saber-toothed cat Caputo. Pick a place, a difficulty and a hero, and read the frame rate.">',
});
