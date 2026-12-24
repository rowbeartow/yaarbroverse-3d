// Builds the lake's look preview page: the game itself, opening on Cocolalla
// Lake in the storybook look, with a switch that draws the same spot in the
// look the lake had before, there and then. The owner and the kids
// judge the new look on it before it merges.
//
//   npm run assets
//   node tools/preview/lake-look.mjs <folder or file.html>
//
//   folder      where to put the page. Anything already there is replaced.
//   file.html   the whole page as one file that opens with a double click, for
//               a session that cannot publish.
//
// Its own part is tools/preview/lake-look-preview.ts; the rest is src/ as it is
// now. How the page is put together and published: tools/preview/game-page.mjs.
//
// To look at it here: `npx vite preview --outDir <folder> --port 4180`, then
// open http://localhost:4180/ .

import { gameFile, gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/lake-look.mjs <folder or file.html>');
  process.exit(1);
}
await (out.endsWith('.html') ? gameFile : gamePage)({
  out,
  part: 'tools/preview/lake-look-preview.ts',
  title: 'Cocolalla Lake new look',
  head: '\n<meta name="claude:search" content="A playable 3D platform game level round a mountain lake, shown in a new storybook look with a switch back to the earlier look at the same spot. Pick a place and a difficulty, play with the keyboard or touch, and read the frame rate.">',
});
