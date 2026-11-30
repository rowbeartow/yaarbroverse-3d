// A short film of the hooked monster pike's thrash on the lake preview page
// (tools/preview/lake.mjs), from the game's own camera: the warning, the leap
// and the crash back in. A cloud session cannot watch the game move, so this
// steps the page's clock by hand, one picture every thirtieth of a second of
// game time, and the pictures are joined into a film that plays at the game's
// real speed. The test bot plays.
//
//   npx vite preview --outDir <page folder> --port 4180   (in another shell)
//   node tools/preview/pike-film.mjs <out folder> [difficulty] [hero] [quality] [thrash]
//
// `thrash` is which thrash of the fight to film (1 unless given). The pictures
// are <out folder>/<difficulty>-<hero>-0000.png and on; join them with
//   ffmpeg -framerate 30 -i <out folder>/<difficulty>-<hero>-%04d.png -pix_fmt yuv420p <film>.mp4
// It prints what the rules and the drawing had at each picture.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [out, difficulty = 'normal', hero = 'Yaarbro', quality = 'medium', which = '1'] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node tools/preview/pike-film.mjs <out folder> [difficulty] [hero] [quality] [thrash]');
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
page.on('pageerror', (error) => console.log(`error: ${error.message}`));
await page.goto(`http://localhost:4180/?quality=${quality}#place=pike&difficulty=${difficulty}&hero=${hero}&mode=watch`);
await page.waitForFunction(() => window.__grove?.ready && window.__grove.mode === 'playing', null, { timeout: 600_000 });
await page.addStyleTag({ content: '#preview-panel{display:none !important}' });

// Play on to the warning before the thrash that was asked for, and hold the game there.
await page.evaluate((count) => {
  window.__film = { tells: 0, was: 'calm', count };
}, Number(which));
await page.waitForFunction(
  () => {
    const { fishing, pike } = window.__grove.game;
    const film = window.__film;
    const fight = pike.phase === 'hooked' && fishing.phase === 'hooked' ? fishing.fight : 'calm';
    if (fight === 'tell' && film.was !== 'tell') film.tells += 1;
    film.was = fight;
    if (film.tells < film.count) return false;
    window.__previewHold = true;
    return true;
  },
  null,
  { timeout: 900_000, polling: 'raf' },
);

// From here the page's clock is stepped by hand: a thirtieth of a second a picture.
await page.clock.install();
await page.clock.pauseAt(Date.now() + 60_000);
await page.evaluate(() => (window.__previewHold = false));
await page.clock.runFor(100);
let after = null;
for (let frame = 0; frame < 400; frame += 1) {
  await page.clock.runFor(1000 / 30);
  const doing = await page.evaluate(() => {
    const { game, pike } = window.__grove;
    return { seconds: game.seconds, phase: game.pike.phase, fight: game.fishing.fight, fightFor: game.fishing.fightFor, leaping: pike.leaping, y: pike.y };
  });
  await page.screenshot({ path: join(out, `${difficulty}-${hero}-${String(frame).padStart(4, '0')}.png`) });
  console.log(`${frame}: ${doing.seconds.toFixed(2)} s, ${doing.phase}, ${doing.fight} for ${doing.fightFor.toFixed(2)} s more, ${doing.leaping ? 'in the air' : 'in the water'}, drawn at height ${doing.y.toFixed(2)}`);
  // A second of calm after the thrash, and the film is done.
  if (doing.phase !== 'hooked') break;
  if (after === null && doing.fight === 'calm') after = frame;
  if (after !== null && frame - after >= 30) break;
}
await browser.close();
