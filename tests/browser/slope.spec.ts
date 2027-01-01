import { expect, test, type Page } from '@playwright/test';
import { frames, open, play, snapshot } from './helpers';

// The practice slope: a trial of riding downhill. These check that it draws and
// rides in every browser; how it feels and whether it looks steep is the
// owner's to judge on its play page (tools/preview/slope-play.mjs).

interface Ride {
  from: number[];
  look: number[];
  tilt: number;
  heroUp: number;
  powder: number;
  valley: boolean;
}

const rideInfo = (page: Page): Promise<Ride> => page.evaluate(() => (window as unknown as { __grove: { view: { rideInfo(): Ride } } }).__grove.view.rideInfo());

/** The picture on the screen as average colours, in a grid of `wide` by `high`, each 0 to 255. */
const colours = async (page: Page, wide: number, high: number): Promise<number[][]> => {
  const picture = (await page.locator('#view').screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(
    async ([data, w, h]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const pen = canvas.getContext('2d')!;
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(image, 0, 0, w, h);
      const bytes = pen.getImageData(0, 0, w, h).data;
      return Array.from({ length: w * h }, (_, i) => [bytes[i * 4], bytes[i * 4 + 1], bytes[i * 4 + 2]]);
    },
    [picture, wide, high] as [string, number, number],
  );
};

test.describe('the practice slope', () => {
  for (const hero of ['Yaarbro', 'Caputo'] as const) {
    test(`${hero} rides it: down the hill, steered by the keys, in the picture all the way`, async ({ page }) => {
      test.setTimeout(180_000);
      const problems = await open(page, 'level=practice-slope');
      await play(page, hero, 'easy');
      const start = await snapshot(page);
      const before = await rideInfo(page);
      expect(before.valley).toBe(true);
      await expect.poll(async () => -(await snapshot(page)).z, { timeout: 90_000 }).toBeGreaterThan(-start.z + 40);
      const down = await snapshot(page);
      expect(down.y).toBeLessThan(start.y - 3);
      // The camera has come down the hill with the hero and tipped with it.
      const after = await rideInfo(page);
      expect(after.from[1]).toBeLessThan(before.from[1] - 2);
      expect(after.tilt).toBeGreaterThan(before.tilt);
      expect(after.heroUp).toBeGreaterThan(0.02);
      expect(after.heroUp).toBeLessThan(0.6);
      if (test.info().project.name !== 'ipad-webkit') {
        await page.keyboard.down('ArrowLeft');
        await expect.poll(async () => (await snapshot(page)).x, { timeout: 60_000 }).toBeLessThan(down.x - 1.5);
        await page.keyboard.up('ArrowLeft');
        await page.keyboard.press('Space', { delay: 200 });
        // X is not a second jump: Yaarbro tucks while it is held, and Caputo pounces.
        const move = (): Promise<boolean> =>
          page.evaluate(() => {
            const { ride, movesUsed } = (window as unknown as { __grove: { game: { ride: { tucked: boolean }; movesUsed: number } } }).__grove.game;
            return ride.tucked || movesUsed > 0;
          });
        await expect.poll(async () => page.evaluate(() => (window as unknown as { __grove: { game: { grounded: boolean } } }).__grove.game.grounded), { timeout: 60_000 }).toBe(true);
        await page.keyboard.down('KeyX');
        await expect.poll(move, { timeout: 60_000 }).toBe(true);
        await page.keyboard.up('KeyX');
      }
      await frames(page, 5);
      expect(problems).toEqual([]);
    });
  }

  test('no screen offers it', async ({ page }) => {
    await open(page);
    await expect(page.locator('.area-pick', { hasText: 'Practice' })).toHaveCount(0);
  });

  test('with the full lighting: snow that is bright but not blown out, in light and in shade', async ({ page }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: 480, height: 300 });
    const problems = await open(page, 'level=practice-slope&quality=high');
    await play(page, 'Yaarbro', 'normal');
    // Out in the sun, past the trees the run begins between.
    await page.evaluate(() => (window as unknown as { __grove: { game: { startDown(s: number, x: number): void } } }).__grove.game.startDown(56, 0));
    await expect.poll(async () => -(await snapshot(page)).z, { timeout: 200_000 }).toBeGreaterThan(60);
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('body > *:not(#view):not(script)').forEach((each) => (each.style.visibility = 'hidden')));
    await frames(page, 2);
    const wide = 32;
    const high = 20;
    const grid = await colours(page, wide, high);
    const hex = grid.map((c) => c.map((v) => Math.round(v / 17).toString(16)).join(''));
    // The lower half of the picture is snow.
    const snow = grid.slice((wide * high) / 2);
    const light = snow.map((c) => (c[0] + c[1] + c[2]) / 3);
    const average = light.reduce((sum, v) => sum + v, 0) / light.length;
    const blown = snow.filter((c) => Math.min(...c) > 250).length / snow.length;
    const report = `average ${average.toFixed(0)}, blown ${(blown * 100).toFixed(0)}%, ${Array.from({ length: high }, (_, r) => hex.slice(r * wide, (r + 1) * wide).join(' ')).join(' / ')}`;
    if (process.env.CI) console.log(`\n::notice title=Snow (${test.info().project.name})::${report}`);
    expect(average, report).toBeGreaterThan(130);
    expect(average, report).toBeLessThan(242);
    expect(blown, report).toBeLessThan(0.25);
    // On to a marmot on his sled, who throws: he and his snowballs draw with the full lighting too.
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('body > *:not(#view):not(script)').forEach((each) => (each.style.visibility = '')));
    await page.keyboard.press('Escape');
    await page.evaluate(() => (window as unknown as { __grove: { game: { startDown(s: number, x: number): void } } }).__grove.game.startDown(192, 17));
    const out = (): Promise<string> => page.evaluate(() => (window as unknown as { __grove: { game: { course: { sledders: { phase: string }[] } } } }).__grove.game.course.sledders[0].phase);
    await expect.poll(out, { timeout: 120_000 }).not.toBe('waiting');
    await frames(page, 6);
    expect(problems).toEqual([]);
  });
});
