// Builds the lake preview page: the game itself (its scenery, light, camera,
// heroes, sounds and rules), opening on Cocolalla Lake at the Shore Path's
// huckleberries, the crocodile stepping stones or the rope swings, on the difficulty and hero picked on
// the page, with the test bot playing ("Watch") or you ("Play it yourself").
// The owner looks at a change to the lake's pieces on it before it merges.
//
//   npm run assets
//   node tools/preview/lake.mjs <folder>
//
//   folder   where to put the page. Anything already there is replaced.
//
// The page opens on the first place in `PLACES`, on Normal, as Yaarbro: hands-on for fishing practice, watching elsewhere. Its own
// part is tools/preview/lake-preview.ts; the rest is src/ as it is now.
//
// Like the other preview pages, it is made to be published as a private
// Claude artifact, which takes only the web's own kinds of file: the models,
// textures, the forest light and the picture decoder travel as base64 text
// (<file>.txt), and a few lines at the top of the page fetch those in their
// place. The page is <folder>/index.html, with <folder> as the root, and every
// file listed in <folder>/files.json goes with it at the same path.
//
// To look at it here: `npx vite preview --outDir <folder> --port 4180`, then
// open http://localhost:4180/ (add #difficulty=hard&place=ropes and so on).

import { gamePage } from './game-page.mjs';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/lake.mjs <folder>');
  process.exit(1);
}
await gamePage({ out, part: 'tools/preview/lake-preview.ts', title: 'Lake preview' });
