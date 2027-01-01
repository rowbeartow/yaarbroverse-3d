import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { frames, open, play, snapshot, watch } from './helpers';

// The Selkirks, which is on no screen yet: that each of its stretches draws and
// rides in every browser, from behind, from the side and from in front, and
// that its play page (tools/preview/mountain-play.mjs) opens as the owner opens
// it. How it rides and looks is his to judge.

interface Ride {
  from: number[];
  look: number[];
  heroUp: number;
}
interface Inside {
  view: { rideInfo(): Ride };
  game: {
    startDown(s: number, x: number): void;
    slide: { phase: string };
    course: { sledders: { phase: string }[] };
  };
}
const rideInfo = (page: Page): Promise<Ride> => page.evaluate(() => (window as unknown as { __grove: Inside }).__grove.view.rideInfo());
const startAt = (page: Page, s: number): Promise<void> => page.evaluate((at) => (window as unknown as { __grove: Inside }).__grove.game.startDown(at, 0), s);
const past = async (page: Page, s: number): Promise<void> => {
  await expect.poll(async () => -(await snapshot(page)).z, { timeout: 120_000 }).toBeGreaterThan(s);
};

test.describe('the Selkirks', () => {
  test('rides across the screen on the ramps and toward the camera in front of the avalanche', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await open(page, 'level=selkirks');
    await play(page, 'Caputo', 'easy');
    await past(page, 8);
    const behind = await rideInfo(page);
    await startAt(page, 530);
    await past(page, 536);
    await frames(page, 4);
    const side = await rideInfo(page);
    expect(side.heroUp).toBeGreaterThan(0.02);
    expect(side.heroUp).toBeLessThan(0.98);
    // The camera has come well round from looking down the trail as it ran at the top.
    expect(side.look[0] * behind.look[0] + side.look[2] * behind.look[2]).toBeLessThan(0.995);
    await startAt(page, 756);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __grove: Inside }).__grove.game.slide.phase), { timeout: 60_000 }).toBe('running');
    await past(page, 772);
    await frames(page, 4);
    const front = await rideInfo(page);
    expect(front.heroUp).toBeGreaterThan(0.02);
    expect(front.heroUp).toBeLessThan(0.98);
    // Nobody is caught on Easy.
    await past(page, 800);
    expect(problems).toEqual([]);
  });

  test('with the full lighting: the ramps, the avalanche and a marmot all draw', async ({ page }) => {
    test.skip(test.info().project.name === 'ipad', 'The Mac-sized run is the same engine.');
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 480, height: 300 });
    const problems = await open(page, 'level=selkirks&quality=high');
    await play(page, 'Yaarbro', 'normal');
    for (const s of [500, 760, 935]) {
      await startAt(page, s);
      await past(page, s + 3);
      await frames(page, 2);
    }
    expect(problems).toEqual([]);
  });

  test('its play page opens from a file, and starts at any stretch', async ({ page }) => {
    test.skip(test.info().project.name === 'ipad', 'The owner opens it on a Mac.');
    test.setTimeout(240_000);
    const lent = !existsSync('public/media') && existsSync('dist/media');
    if (lent) cpSync('dist/media', 'public/media', { recursive: true });
    const file = join(tmpdir(), `mountain-${test.info().project.name}-${process.pid}.html`);
    try {
      execFileSync('node', ['tools/preview/mountain-play.mjs', file], { stdio: 'pipe' });
      const problems = watch(page);
      await page.goto(`${pathToFileURL(file).href}?quality=minimal`);
      await expect.poll(async () => page.evaluate(() => (window as unknown as { __grove?: { mode: string } }).__grove?.mode), { timeout: 90_000 }).toBe('playing');
      await past(page, 6);
      await page.getByRole('button', { name: 'The avalanche' }).click();
      await past(page, 700);
      await page.getByRole('button', { name: 'Caputo' }).click();
      await expect.poll(async () => (await snapshot(page)).hero).toBe('Caputo');
      await page.getByRole('button', { name: 'Hard', exact: true }).click();
      await expect.poll(async () => (await snapshot(page)).difficulty).toBe('hard');
      await page.getByRole('button', { name: 'Back to the top' }).click();
      await expect.poll(async () => -(await snapshot(page)).z, { timeout: 30_000 }).toBeLessThan(40);
      expect(problems).toEqual([]);
    } finally {
      rmSync(file, { force: true });
      if (lent) rmSync('public/media', { recursive: true, force: true });
    }
  });
});
