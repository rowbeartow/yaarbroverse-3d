import { expect, test, type Page } from '@playwright/test';
import { frames, open, play, standOn } from './helpers';

// How water looks, in the Sandbox's pool: it is drawn, a hero dropping in
// throws up droplets and rings, and underwater the picture takes on the
// underwater look, which goes again at the surface. How swimming plays is
// checked by swim.spec.ts and tests/swim.test.ts.

interface WaterInfo {
  pools: number;
  drops: number;
  rings: number;
  underwater: number;
}

const water = (page: Page): Promise<WaterInfo | null> =>
  page.evaluate(() => (window as unknown as { __grove: { water: WaterInfo | null } }).__grove.water);

/** Puts the hero `up` metres over the pool's surface, a few metres in, falling. */
const overPool = (page: Page, up: number, fall = 0): Promise<void> =>
  page.evaluate(
    ([height, speed]) => {
      const { game } = (window as unknown as { __grove: { game: any } }).__grove;
      const pool = game.level.water[0];
      Object.assign(game, { x: 0, z: pool.maxZ - 4, y: pool.surface + height, vx: 0, vy: -speed, vz: 0, grounded: false, groundId: null });
    },
    [up, fall] as const,
  );

test('the pool is drawn, a hero dropping in splashes, and underwater the picture changes until the swimmer is back up', async ({ page }) => {
  const problems = await open(page, 'level=sandbox');
  await play(page, 'Yaarbro', 'easy');
  expect((await water(page))?.pools).toBe(1);
  expect((await water(page))?.underwater).toBe(0);
  // Dropped in from a height: droplets and rings.
  await overPool(page, 3, 6);
  await expect.poll(async () => (await water(page))!.drops).toBeGreaterThan(5);
  expect((await water(page))!.rings).toBeGreaterThan(0);
  // The plunge itself is not a dive: the picture stays above the water.
  expect((await water(page))!.underwater).toBe(0);
  // Under: the picture takes on the underwater look.
  await page.evaluate(() => {
    const { game } = (window as unknown as { __grove: { game: any } }).__grove;
    const pool = game.level.water[0];
    // As if the player had dived: the plunge of a jump in keeps the view from above.
    Object.assign(game, { y: pool.floor + 0.3, vy: 0, swimming: true, waterId: pool.id, under: true, dived: true });
  });
  await expect.poll(async () => (await water(page))!.underwater).toBeGreaterThan(0.9);
  // Back up at the surface (the swimmer drifts up on its own), the look goes.
  await expect.poll(async () => (await water(page))!.underwater, { timeout: 60_000 }).toBe(0);
  await frames(page, 2);
  expect(problems).toEqual([]);
});

interface SwimView {
  share: number;
  away: number;
  ahead: number;
  heroDrawn: boolean;
  behind: boolean;
  inWater: boolean;
  inRock: boolean;
}

const swimView = (page: Page): Promise<SwimView> => page.evaluate(() => (window as unknown as { __grove: { swimView: SwimView } }).__grove.swimView);

test('underwater the camera is behind the swimmer, looking where they head with them in the picture, and it pulls back out when they come up', async ({ page }) => {
  const problems = await open(page, 'level=sandbox');
  await play(page, 'Yaarbro', 'easy');
  // From above: the camera is well back from the hero, who is drawn.
  expect(await swimView(page)).toMatchObject({ share: 0, heroDrawn: true });
  expect((await swimView(page)).away).toBeGreaterThan(5);
  // Under, and heading back toward where the camera was: the worst case for the old view, which then showed the swimmer's face.
  await overPool(page, 0.5, 2);
  await page.evaluate(() => {
    const { game } = (window as unknown as { __grove: { game: any } }).__grove;
    const pool = game.level.water[0];
    Object.assign(game, { y: pool.floor + 0.3, vy: 0, facing: 0, swimming: true, waterId: pool.id, under: true, dived: true });
  });
  await expect.poll(async () => (await swimView(page)).share).toBeGreaterThan(0.99);
  // The camera has come round behind them: it looks the way they head, from a few metres back, with them drawn in front of it.
  await expect.poll(async () => (await swimView(page)).ahead).toBeGreaterThan(0.9);
  const under = await swimView(page);
  expect(under.away).toBeGreaterThan(0.4);
  expect(under.away).toBeLessThan(5.5);
  expect(under.behind).toBe(true);
  expect(under.inWater).toBe(true);
  expect(under.inRock).toBe(false);
  // Back up (the swimmer drifts up on its own): the picture is the route's view again, with the hero in it.
  await expect.poll(async () => (await swimView(page)).share, { timeout: 60_000 }).toBe(0);
  await frames(page, 2);
  const up = await swimView(page);
  expect(up.heroDrawn).toBe(true);
  expect(up.away).toBeGreaterThan(5);
  expect(problems).toEqual([]);
});

test('in the Rock Tunnel the chase camera stays under the roof and out of the rock, the whole way through', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'easy');
  await standOn(page, 'reed-bar');
  await frames(page, 3);
  // Held at places along the tunnel, heading through it.
  for (const along of [-1.3, -0.6, 0, 0.6, 1.3]) {
    await page.evaluate((share) => {
      const { game } = (window as unknown as { __grove: { game: any } }).__grove;
      const find = (id: string) => game.level.solids.find((s: { id: string }) => s.id === id);
      const rock = find('rock-tunnel');
      const side = Math.sign(find('cove-beach').x - rock.x);
      const x = rock.x + side * rock.halfX * share;
      const hold = (): void => {
        Object.assign(game, { x, z: rock.z, y: rock.bottom - 1.2, vx: 0, vy: 0, vz: 0, facing: Math.atan2(side, 0), grounded: false, groundId: null, breath: 99, under: true, dived: true });
      };
      hold();
      const w = window as unknown as { __held?: number };
      if (w.__held) clearInterval(w.__held);
      w.__held = window.setInterval(hold, 16);
    }, along);
    await expect.poll(async () => (await swimView(page)).share, { timeout: 60_000 }).toBeGreaterThan(0.99);
    await frames(page, 8);
    const view = await swimView(page);
    expect(view.inRock, `in the rock at ${along}`).toBe(false);
    expect(view.inWater, `out of the water at ${along}`).toBe(true);
    expect(view.ahead, `looking ahead at ${along}`).toBeGreaterThan(0.9);
    // Under the roof there is still room behind them: the camera has not been squeezed up against the swimmer, who is in the picture.
    expect(view.away, `room behind at ${along}`).toBeGreaterThan(2);
    expect(view.heroDrawn, `drawn at ${along}`).toBe(true);
  }
  expect(problems).toEqual([]);
});

test('underwater a beacon stands at the next place to make for, and an arrow points to it only while it is off the screen', async ({ page }) => {
  test.setTimeout(180_000);
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'easy');
  type Guide = { target: { x: number; y: number; z: number; kind: string; to: string }; arrow: { x: number; y: number; angle: number } | null; beacon: boolean } | null;
  const guide = (): Promise<Guide> => page.evaluate(() => (window as unknown as { __grove: { swimGuide: Guide } }).__grove.swimGuide);
  // Nothing while the hero is on land.
  expect(await guide()).toBeNull();
  await expect(page.locator('#swim-arrow')).toBeHidden();
  // Off the reed bar and under, held there, facing the rock tunnel or away from it as asked.
  const under = (toward: boolean): Promise<void> =>
    page.evaluate((ahead) => {
      const grove = (window as unknown as { __grove: { game: any; swimGuide: Guide } }).__grove;
      const { game } = grove;
      const find = (id: string) => game.level.solids.find((s: { id: string }) => s.id === id);
      const bar = find('reed-bar');
      const rock = find('rock-tunnel');
      const pool = game.level.water.find((w: { id: string }) => w.id === 'tunnel-water');
      const side = Math.sign(rock.x - bar.x);
      const x = bar.x + side * (bar.halfX + 1.5);
      const heading = Math.atan2(side, 0) + (ahead ? 0 : Math.PI);
      const hold = (): void => {
        Object.assign(game, { x, z: bar.z + 2, y: pool.floor + 1, vx: 0, vy: 0, vz: 0, facing: heading, grounded: false, groundId: null, breath: 99, under: true, dived: true });
      };
      hold();
      (window as unknown as { __held?: number }).__held && clearInterval((window as unknown as { __held?: number }).__held);
      (window as unknown as { __held?: number }).__held = window.setInterval(hold, 16);
    }, toward);
  await standOn(page, 'reed-bar');
  await frames(page, 3);
  await under(true);
  // Facing the tunnel: the beacon is at its mouth, in view, and there is no arrow.
  await expect.poll(async () => (await guide())?.beacon, { timeout: 60_000 }).toBe(true);
  expect((await guide())!.target).toMatchObject({ kind: 'through', to: 'cove-beach' });
  await expect.poll(async () => (await guide())?.arrow ?? null, { timeout: 60_000 }).toBeNull();
  await expect(page.locator('#swim-arrow')).toBeHidden();
  // Facing away from it: the arrow shows, at the side of the screen.
  await under(false);
  await expect.poll(async () => ((await guide())?.arrow ? 'arrow' : 'none'), { timeout: 60_000 }).toBe('arrow');
  await expect(page.locator('#swim-arrow')).toBeVisible();
  expect(Math.abs((await guide())!.arrow!.x)).toBeGreaterThan(0.5);
  expect(problems).toEqual([]);
});

test('a level with no water draws none', async ({ page }) => {
  const problems = await open(page);
  await play(page, 'Caputo', 'easy');
  expect(await water(page)).toBeNull();
  expect(problems).toEqual([]);
});

test('the way under the arch shows from above: a dark opening at the waterline on each face, daylight low in it, and light on the water', async ({ page }) => {
  const problems = await open(page, 'level=sandbox');
  await play(page, 'Caputo', 'normal');
  const parts = await page.evaluate(() => {
    const view = (window as unknown as { __grove: { view: { scene: { traverse(visit: (node: { name: string }) => void): void } } } }).__grove.view;
    const names: string[] = [];
    view.scene.traverse((node) => {
      if (node.name.startsWith('arch-')) names.push(node.name);
    });
    return names.sort();
  });
  expect(parts).toEqual(['arch-daylight', 'arch-daylight', 'arch-light', 'arch-light', 'arch-opening', 'arch-opening']);
  expect(problems).toEqual([]);
});

test('on the lake a shoal is there to see on a dive, and from above there is never a fish of it', async ({ page }) => {
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'normal');
  const shoals = (): Promise<{ shoals: number; fish: number; shown: number }> => page.evaluate(() => (window as unknown as { __grove: { shoals: { shoals: number; fish: number; shown: number } } }).__grove.shoals);
  await frames(page, 3);
  const above = await shoals();
  expect(above.shoals).toBeGreaterThanOrEqual(7);
  expect(above.fish).toBeGreaterThanOrEqual(35);
  expect(above.shown).toBe(0);
  // Into the water off the beach, and under.
  await page.evaluate(() => {
    const { game } = (window as unknown as { __grove: { game: any } }).__grove;
    const pool = game.level.water.find((w: { id: string }) => w.id === 'shore-water');
    Object.assign(game, { x: 10, z: -5.5, y: pool.floor + 1, vx: 0, vy: 0, vz: 0, swimming: true, waterId: pool.id, under: true, dived: true, grounded: false, groundId: null, breath: 99 });
  });
  await expect.poll(async () => (await shoals()).shown, { timeout: 30_000 }).toBeGreaterThan(0);
  // Never more at once than swim at the jetty.
  expect((await shoals()).shown).toBeLessThan(8);
  expect(problems).toEqual([]);
});
