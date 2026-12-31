import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { snapshot, watch } from './helpers';

// The practice slope's play page, as the owner opens it: one file, with a
// double click (tools/preview/slope-play.mjs). The panel has to change the hill,
// the hero and the difficulty while riding, or there is nothing to choose between.

const groundAt = (page: Page, s: number): Promise<number> =>
  page.evaluate((at) => (window as unknown as { __grove: { game: { level: { hill: { ground(x: number, z: number): number } } } } }).__grove.game.level.hill.ground(0, -at), s);

test('the play page opens from a file, rides, and changes the hill, the hero and the difficulty on the way', async ({ page }) => {
  test.skip(test.info().project.name === 'ipad', 'The owner opens it on a Mac.');
  test.setTimeout(180_000);
  // The built game holds the compressed files where they have not been prepared here.
  const lent = !existsSync('public/media') && existsSync('dist/media');
  if (lent) cpSync('dist/media', 'public/media', { recursive: true });
  const file = join(tmpdir(), `practice-slope-${test.info().project.name}-${process.pid}.html`);
  try {
    execFileSync('node', ['tools/preview/slope-play.mjs', file], { stdio: 'pipe' });
    const problems = watch(page);
    await page.goto(`${pathToFileURL(file).href}?quality=minimal`);
    await expect.poll(async () => page.evaluate(() => (window as unknown as { __grove?: { mode: string } }).__grove?.mode), { timeout: 90_000 }).toBe('playing');
    const top = await snapshot(page);
    await expect.poll(async () => (await snapshot(page)).z, { timeout: 60_000 }).toBeLessThan(top.z - 12);

    const steeper = await groundAt(page, 300);
    await page.getByRole('button', { name: 'Steepest' }).click();
    await expect.poll(() => groundAt(page, 300)).toBeLessThan(steeper - 10);
    // From the same place on the hill, not from the top.
    expect((await snapshot(page)).z).toBeLessThan(top.z - 8);

    await page.getByRole('button', { name: 'Turning: wide' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __grove: { game: { ride: { numbers: { turns: string } } } } }).__grove.game.ride.numbers.turns)).toBe('carving');
    await page.getByRole('button', { name: 'Caputo' }).click();
    await expect.poll(async () => (await snapshot(page)).hero).toBe('Caputo');
    await page.getByRole('button', { name: 'Hard' }).click();
    await expect.poll(async () => (await snapshot(page)).difficulty).toBe('hard');
    await page.getByRole('button', { name: 'Back to the top' }).click();
    await expect.poll(async () => (await snapshot(page)).z).toBeGreaterThan(top.z - 8);
    await expect(page.locator('#preview-panel .rate')).toContainText('now', { timeout: 60_000 });
    expect(problems).toEqual([]);
  } finally {
    rmSync(file, { force: true });
    if (lent) rmSync('public/media', { recursive: true, force: true });
  }
});
