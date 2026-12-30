import { expect, test, type Page } from '@playwright/test';
import { frames, open, play, snapshot, standOn } from './helpers';

// The monster pike of Cocolalla Lake in a real browser: its shadow circling
// its log, hooked from the jetty with the keys on Easy, the drag into the
// lake, its health bar, a hit from the floating log, Walblum's rescue, and the
// golden leaf that only shows once the pike is beaten and Walblum waits under it. The fight's rules are played start to finish
// by the bot in tests/pike.test.ts; here it is the drawing, the page and the
// controls.

interface PikeInfo {
  visible: boolean;
  clip: string;
  shade: boolean;
  flashing: boolean;
  aim: boolean;
  leaping: boolean;
  mouth: { x: number; y: number; z: number };
  open: boolean;
  tiring: boolean;
  shrugging: boolean;
  x: number;
  y: number;
  z: number;
  long: number;
  phase: string;
  health: number;
}
type Grove = { __grove: { pike: PikeInfo; fishing: { lineEnd: { x: number; y: number; z: number } | null }; leafShown: boolean; game: any } };
const pike = (page: Page): Promise<PikeInfo> => page.evaluate(() => (window as unknown as Grove).__grove.pike);
const rescue = (page: Page): Promise<{ visible: boolean; clip: string; phase: string }> => page.evaluate(() => (window as unknown as { __grove: { rescue: { visible: boolean; clip: string; phase: string } } }).__grove.rescue);
const leafShown = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as Grove).__grove.leafShown);
const fishingState = (page: Page): Promise<{ phase: string; out: number; across: number }> =>
  page.evaluate(() => {
    const { fishing } = (window as unknown as Grove).__grove.game;
    return { phase: fishing.phase, out: fishing.out, across: fishing.across };
  });
/** Stands the hero on the jetty's fishing spot, with the dock's scouts out of the way. */
const onJetty = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
  });
  await standOn(page, 'jetty', -0.6);
  await frames(page, 3);
};

test('its shadow circles its log, the leaf is out of sight, and standing where the leaf will hang ends nothing', async ({ page }) => {
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'normal');
  await onJetty(page);
  await expect.poll(async () => (await pike(page)).visible).toBe(true);
  const seen = await pike(page);
  expect(seen.phase).toBe('lurking');
  expect(seen.shade).toBe(true);
  expect(seen.health).toBe(8);
  // Walblum is out there on his log, in the middle of its circle.
  const stranded = await rescue(page);
  expect([stranded.visible, stranded.phase, stranded.clip]).toEqual([true, 'stranded', 'scared']);
  // Much bigger than the lake's other fish, the biggest of which is drawn about three metres long.
  expect(seen.long).toBeGreaterThan(3.3);
  await expect(page.locator('#boss')).toBeHidden();
  expect(await leafShown(page)).toBe(false);
  // Right where the leaf will be.
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    Object.assign(game, { x: game.level.leaf.x, z: game.level.leaf.z, y: game.level.solids.find((s: { id: string }) => s.id === 'dock').top, vx: 0, vy: 0, vz: 0 });
  });
  await page.keyboard.down('Space');
  await frames(page, 12);
  await page.keyboard.up('Space');
  expect((await snapshot(page)).mode).toBe('playing');
  await expect(page.locator('#end')).toBeHidden();
  expect(problems).toEqual([]);
});

test.describe('on the keyboard', () => {
  test.skip(({ hasTouch }) => Boolean(hasTouch), 'Keyboard checks run on the Mac-sized screen');

  test('on Easy a cast at its shadow hooks it, holding the button wins the tug of war, and it drags the hero into the lake', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'easy');
    await onJetty(page);
    // Press X: the ring shows. Move it a little left and out with the arrows, over the middle of the pike's circle, and press X again there.
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishingState(page)).phase).toBe('aim');
    await page.keyboard.up('KeyX');
    await page.keyboard.down('ArrowLeft');
    await expect.poll(async () => (await fishingState(page)).across, { timeout: 30_000 }).toBeLessThan(-1.2);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await fishingState(page)).out, { timeout: 30_000 }).toBeGreaterThan(15.5);
    await page.keyboard.up('ArrowUp');
    // Wait for its shadow to come round to the ring, as a player would: on Easy a cast within 5 m of it is a cast at it (it circles 4.5 m from the middle).
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const { fishing } = (window as unknown as Grove).__grove.game;
            const monster = fishing.fish.find((fish: { monster?: boolean }) => fish.monster);
            return monster ? Math.hypot(monster.out - fishing.out, monster.across - fishing.across) : 99;
          }),
        { timeout: 60_000, intervals: [50] },
      )
      .toBeLessThan(4.7);
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishingState(page)).phase).not.toBe('aim');
    await page.keyboard.up('KeyX');
    await expect.poll(async () => (await fishingState(page)).phase, { timeout: 60_000 }).toBe('bite');
    // On Easy it has hooked itself: hold the button and it comes, pip by pip.
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await pike(page)).phase, { timeout: 30_000 }).toBe('hooked');
    await expect(page.locator('#boss')).toBeVisible();
    await expect(page.locator('#boss-name')).toHaveText('The Monster Pike');
    await expect(page.locator('#message')).toContainText('on the line');
    // The fight's bars and words stack at the top of the screen, clear of each other, the buttons and the corner, and what
    // the game says is at the foot of it. Between them the middle is free: the pike leaps from about a quarter of the way
    // down, and the hero stands from about 0.6 to 0.8 (the owner's note: they used to reach his feet).
    await expect(page.locator('#line-warn')).toBeVisible();
    const was = page.viewportSize()!;
    for (const size of [was, { width: 803, height: 552 }]) {
      await page.setViewportSize(size);
      const box = async (id: string): Promise<{ left: number; top: number; right: number; bottom: number }> => {
        const b = (await page.locator(id).boundingBox())!;
        return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
      };
      const stack = [await box('#boss'), await box('#line-work'), await box('#line')];
      const warn = await box('#line-warn');
      for (let i = 1; i < stack.length; i += 1) expect(stack[i].top).toBeGreaterThanOrEqual(stack[i - 1].bottom);
      expect(warn.top).toBeGreaterThanOrEqual(stack[2].bottom);
      expect(warn.bottom).toBeLessThan(size.height * 0.3);
      expect((await box('#message')).top).toBeGreaterThan(size.height * 0.8);
      for (const each of [...stack, warn]) {
        for (const other of [await box('#place'), await box('#hearts'), await box('#mute'), await box('#pause')]) {
          expect(each.left < other.right && other.left < each.right && each.top < other.bottom && other.top < each.bottom).toBe(false);
        }
      }
    }
    await page.setViewportSize(was);
    // While it tires it glows gold and the bar for the next hit fills; the words over it say what to do.
    await expect(page.locator('#line-work')).toBeVisible();
    await expect(page.locator('#line-warn')).toBeVisible();
    await expect.poll(async () => (await pike(page)).tiring, { timeout: 30_000 }).toBe(true);
    // Through a thrash it leaps: drawn in the air, well over the water, while the rules still have it thrashing on the line.
    const leap = await page.waitForFunction(
      () => {
        const grove = (window as unknown as Grove).__grove;
        if (!(grove.pike.leaping && grove.pike.y > 1)) return null;
        // The line runs to its mouth: the far end of the line is at the front of its lips, which are up in the air with it, out at the nose end.
        const { mouth, x, z } = grove.pike;
        const end = grove.fishing.lineEnd;
        return {
          fight: grove.game.fishing.fight,
          phase: grove.game.pike.phase,
          lineAtMouth: end !== null && Math.hypot(end.x - mouth.x, end.y - mouth.y, end.z - mouth.z) < 0.05,
          mouthFromMiddle: Math.hypot(mouth.x - x, mouth.z - z) > 0.8 || Math.abs(mouth.y - grove.pike.y) > 0.8,
        };
      },
      null,
      { polling: 'raf', timeout: 120_000 },
    );
    expect(await leap.jsonValue()).toEqual({ fight: 'thrash', phase: 'hooked', lineAtMouth: true, mouthFromMiddle: true });
    await expect.poll(async () => (await pike(page)).health, { timeout: 120_000 }).toBe(2);
    // Half its pips gone: off the jetty and into the water.
    await expect(page.locator('#message')).toContainText('floating log');
    await page.keyboard.up('KeyX');
    await expect.poll(() => page.evaluate(() => (window as unknown as Grove).__grove.game.swimming), { timeout: 60_000 }).toBe(true);
    expect(await leafShown(page)).toBe(false);
    expect(problems).toEqual([]);
  });
});

test('beside the log its jaws open, a landing on it while it lies spent takes a pip, and beaten it lets the golden leaf show', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'easy');
  // Straight to the water half, by hand: the hero on the floating log, the pike circling with two pips left.
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
    Object.assign(game.pike, { phase: 'circling', timer: 0, waited: 0, health: 2 });
  });
  await standOn(page, 'pike-log');
  // It comes up beside the log with its jaws open; on Easy a ring shows where they are aimed.
  await expect.poll(async () => (await pike(page)).phase, { timeout: 120_000 }).toBe('gape');
  await expect.poll(async () => (await pike(page)).aim).toBe(true);
  await expect(page.locator('#boss')).toBeVisible();
  // Onto its head from above (put there by hand: the jump itself is the rule tests' business).
  const drop = (): Promise<void> =>
    page.evaluate(() => {
      const { game } = (window as unknown as Grove).__grove;
      // Lying spent at the surface, wherever it had got to since the last hit.
      Object.assign(game.pike, { phase: 'rest', timer: 0, y: game.pike.spot.surface + 0.05 });
      Object.assign(game, { x: game.pike.x, z: game.pike.z, y: game.pike.y + 1.6, vx: 0, vy: -3, vz: 0, grounded: false, groundId: null, swimming: false });
    });
  await drop();
  await expect.poll(async () => (await pike(page)).health, { timeout: 30_000 }).toBe(1);
  await expect(page.locator('#message')).toContainText('1 more to go');
  // What the game says is clear of the pike's health bar, which is at the top.
  const said = (await page.locator('#message').boundingBox())!;
  const bar = (await page.locator('#boss').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThan(said.y);
  expect(await leafShown(page)).toBe(false);
  await drop();
  await expect.poll(async () => (await pike(page)).phase, { timeout: 30_000 }).toBe('beaten');
  await expect(page.locator('#message')).toContainText('is beaten');
  // Walblum, stranded on his log till now, paddles for the dock; the leaf shows only once he waits under it.
  expect(await leafShown(page)).toBe(false);
  await expect.poll(async () => (await rescue(page)).phase, { timeout: 120_000 }).toBe('waiting');
  await expect.poll(() => leafShown(page)).toBe(true);
  const waiting = await rescue(page);
  expect(waiting.visible).toBe(true);
  expect(waiting.clip).toBe('cheer');
  // Reaching him and the leaf ends the level, and the end card says who was rescued.
  await standOn(page, 'dock', 0);
  await page.keyboard.down('ArrowRight');
  await expect(page.locator('#end')).toBeVisible({ timeout: 60_000 });
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('#end-rescue-box')).toBeVisible();
  await expect(page.locator('#end-rescue')).toHaveText('Walblum');
  expect(problems).toEqual([]);
});

test('it shows and sounds when a hit would count, and a hit at any other moment visibly bounces off', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await open(page, 'level=cocolalla');
  // A key press first, so sound may play.
  await page.keyboard.press('ArrowLeft');
  await play(page, 'Yaarbro', 'hard');
  const played = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __grove: { sound: { played: string[] } } }).__grove.sound.played);
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
    Object.assign(game.pike, { phase: 'circling', timer: 0, waited: 0, health: 3 });
  });
  await standOn(page, 'pike-log');
  // Jaws open, and held open: on a slow machine the moment is over between two looks, and the bite that follows would end the fight.
  await page.waitForFunction(
    () => {
      const { game } = (window as unknown as Grove).__grove;
      game.protectedFor = 99;
      if (game.pike.phase !== 'gape') return false;
      game.pike.timer = -60;
      return true;
    },
    null,
    { polling: 'raf', timeout: 120_000 },
  );
  // On Hard no hit counts yet, and nothing says one would.
  await expect.poll(async () => (await pike(page)).phase).toBe('gape');
  // It came up with its own splash.
  await expect.poll(played).toContain('pikeSurface');
  expect((await pike(page)).open).toBe(false);
  await expect(page.locator('#boss-name')).toHaveText('The Monster Pike');
  await expect(page.locator('#boss')).not.toHaveClass(/calling/);
  // A landing on it now bounces off: it is shown, said and heard, and takes nothing.
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    Object.assign(game.pike, { phase: 'gape', timer: -60 });
    Object.assign(game, { x: game.pike.x, z: game.pike.z, y: game.pike.y + 1.6, vx: 0, vy: -3, vz: 0, grounded: false, groundId: null, swimming: false, protectedFor: 99 });
  });
  await expect.poll(async () => (await pike(page)).shrugging, { timeout: 30_000 }).toBe(true);
  await expect(page.locator('#message')).toContainText('shrugs that off');
  expect((await pike(page)).health).toBe(3);
  await expect.poll(played).toContain('pikeShrug');
  expect(await played()).not.toContain('pikeOpen');
  // Back on the log, out of its way.
  await standOn(page, 'pike-log');
  // It lies spent: the opening. It glows with an arrow over it, its bar says so, and the chime plays.
  await page.evaluate(() => {
    const { game } = (window as unknown as Grove).__grove;
    Object.assign(game.pike, { phase: 'snap', timer: 0 });
  });
  await expect.poll(async () => (await pike(page)).phase, { timeout: 30_000 }).toBe('rest');
  await expect.poll(async () => (await pike(page)).open).toBe(true);
  await expect(page.locator('#boss-name')).toHaveText('The Monster Pike: Hit it now!');
  await expect(page.locator('#boss')).toHaveClass(/calling/);
  await expect.poll(played).toContain('pikeOpen');
  // The opening over, the signs go.
  await expect.poll(async () => (await pike(page)).phase, { timeout: 60_000 }).not.toBe('rest');
  await expect.poll(async () => (await pike(page)).open).toBe(false);
  await expect(page.locator('#boss-name')).toHaveText('The Monster Pike');
  expect(problems).toEqual([]);
});
