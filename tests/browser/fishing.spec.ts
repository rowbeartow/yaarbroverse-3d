import { expect, test, type Page } from '@playwright/test';
import { frames, open, pickPlayer, play, skipBoss, standOn, snapshot } from './helpers';

// Fishing in a real browser: the spot on the lake's jetty, the button that
// says what it does, and a whole catch on Easy, where nothing needs timing.
// The rules themselves (casting, bites, reeling, the line snapping) are played
// by tests/fishing.test.ts; here it is the drawing, the page and the controls.

interface Fishing {
  fish: number;
  ring: boolean;
  bobber: boolean;
  biteMark: boolean;
  line: boolean;
  mark: boolean;
  thrashing: boolean;
  /** The rod is drawn where the hero holds it (Yaarbro's palm, Caputo's jaws), and a landed fish lies across Yaarbro's palms, or on the boards where Caputo flung it. */
  rodInPalm: boolean;
  fishOnPalms: boolean;
  fishOnBoards: boolean;
  phase: string;
  catches: number;
}
const fishing = (page: Page): Promise<Fishing> => page.evaluate(() => (window as unknown as { __grove: { fishing: Fishing } }).__grove.fishing);

/** Stands the hero on the jetty, with the dock's enemies out of the way: they are not what this checks. */
const onJetty = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const { game } = (window as unknown as { __grove: { game: { enemies: Array<{ phase: string; timer: number }> } } }).__grove;
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
  });
  await standOn(page, 'jetty', -0.6);
  await frames(page, 3);
};

/** Holds or lets go of the round touch button, the way a finger does (see touch.spec.ts for why it is done by hand). */
const finger = (page: Page, name: 'pointerdown' | 'pointerup'): Promise<void> =>
  page.evaluate((kind) => {
    const button = document.querySelector('#move-button')!;
    const box = button.getBoundingClientRect();
    button.dispatchEvent(
      new PointerEvent(kind, { pointerId: 81, pointerType: 'touch', isPrimary: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pressure: kind === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }),
    );
  }, name);

/** One press of X for the ring, and a second to cast where it is. Each press is held until the game has seen it. */
const castWithX = async (page: Page): Promise<void> => {
  await page.keyboard.down('KeyX');
  await expect.poll(async () => (await fishing(page)).phase).toBe('aim');
  await page.keyboard.up('KeyX');
  await frames(page, 2);
  await page.keyboard.down('KeyX');
  await expect.poll(async () => (await fishing(page)).phase).not.toBe('aim');
  await page.keyboard.up('KeyX');
};

/** The ring, the lure and the fish, as the rules have them. */
const rules = (page: Page): Promise<{ phase: string; out: number; across: number; reeling: boolean }> =>
  page.evaluate(() => {
    const { fishing } = (window as unknown as { __grove: { game: { fishing: { phase: string; out: number; across: number; reeling: boolean } } } }).__grove.game;
    return { phase: fishing.phase, out: fishing.out, across: fishing.across, reeling: fishing.reeling };
  });

/** Parks every fish at the far corner of the water, so a lure near the jetty brings none. */
const parkFish = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { fishing } = (window as unknown as { __grove: { game: { fishing: { fish: Array<{ out: number; across: number; home: { out: number; across: number } }> } } } }).__grove.game;
    for (const fish of fishing.fish) Object.assign(fish, { out: 23, across: 6, home: { out: 23, across: 6 } });
  });

test('the jetty has a marked spot, with every fish in the water in front of it', async ({ page }) => {
  const problems = await open(page, 'level=cocolalla');
  await play(page, 'Yaarbro', 'normal');
  await onJetty(page);
  await expect.poll(async () => (await fishing(page)).mark).toBe(true);
  const state = await fishing(page);
  expect(state.fish).toBe(8);
  expect([state.phase, state.ring, state.bobber, state.line]).toEqual(['off', false, false, false]);
  await expect(page.locator('#message')).toContainText('to fish');
  expect(problems).toEqual([]);
});

test.describe('on the keyboard', () => {
  test.skip(({ hasTouch }) => Boolean(hasTouch), 'Keyboard checks run on the Mac-sized screen');

  test('X shows the ring, X again casts, and on Easy holding it lands a fish', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'easy');
    await onJetty(page);
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase).toBe('aim');
    expect((await fishing(page)).ring).toBe(true);
    // Yaarbro has fishing clips: the rod is in his right palm from the moment he starts.
    expect((await fishing(page)).rodInPalm).toBe(true);
    await page.keyboard.up('KeyX');
    // The ring stays where it is, and nothing is cast, until X is pressed again.
    const ring = await rules(page);
    await frames(page, 6);
    expect(await rules(page)).toEqual(ring);
    await expect(page.locator('#message')).toContainText('Press X again to cast');
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase).not.toBe('aim');
    await page.keyboard.up('KeyX');
    await expect.poll(async () => (await fishing(page)).bobber, { timeout: 30_000 }).toBe(true);
    expect((await fishing(page)).line).toBe(true);
    // On Easy the fish hooks itself and the line cannot snap: hold X until it is landed.
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 60_000 }).toBe('bite');
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('hooked');
    await expect(page.locator('#line')).toBeVisible();
    await expect.poll(async () => (await fishing(page)).catches, { timeout: 120_000 }).toBe(1);
    await page.keyboard.up('KeyX');
    await expect(page.locator('#message')).toContainText(' cm.');
    // The landed fish comes up out of the water and onto his upturned palms.
    await expect.poll(async () => (await fishing(page)).fishOnPalms, { timeout: 60_000 }).toBe(true);
    await expect(page.locator('#line')).toBeHidden();
    expect(problems).toEqual([]);
  });

  // The lake is Yaarbro's alone for players (`heroes` in its entry). Caputo's fishing is kept working for a level that wants it.
  test('Caputo fishes with the rod in his jaws, and flings his catch onto the boards', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla&heroes=all');
    await play(page, 'Caputo', 'easy');
    await onJetty(page);
    await castWithX(page);
    // He has fishing clips too: the rod is drawn from his jaws, not in front of him.
    expect((await fishing(page)).rodInPalm).toBe(true);
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 60_000 }).toBe('bite');
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).catches, { timeout: 120_000 }).toBe(1);
    await page.keyboard.up('KeyX');
    // The landed fish is flung up out of the water and comes down on the boards, never onto palms he does not have.
    await expect.poll(async () => (await fishing(page)).fishOnBoards, { timeout: 60_000 }).toBe(true);
    expect((await fishing(page)).fishOnPalms).toBe(false);
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('off');
    expect(problems).toEqual([]);
  });

  test('a landed fish goes in the player’s fish book: on the end card, then on the lake’s card', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    // Before any fish: four grey shapes on the lake's card.
    await expect(page.locator('.area[data-level="cocolalla"] .fish-entry')).toHaveCount(4);
    await expect(page.locator('.area[data-level="cocolalla"] .fish-entry[data-caught="0"]')).toHaveCount(4);
    await play(page, 'Yaarbro', 'easy');
    await onJetty(page);
    await castWithX(page);
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 60_000 }).toBe('bite');
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).catches, { timeout: 120_000 }).toBe(1);
    await page.keyboard.up('KeyX');
    // The first of its kind is the biggest yet.
    await expect(page.locator('#message')).toContainText('Your biggest yet!');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('off');
    // On to the golden leaf (with the monster pike counted as beaten): the end card says what was caught.
    await skipBoss(page);
    await standOn(page, 'dock', 0);
    await page.keyboard.down('ArrowRight');
    await expect(page.locator('#end')).toBeVisible({ timeout: 30_000 });
    await page.keyboard.up('ArrowRight');
    await expect(page.locator('#end-fish-box')).toBeVisible();
    await expect(page.locator('#end-fish')).toHaveText(/^1 (perch|bass|trout|pike)$/);
    await expect(page.locator('#end-fish-best')).toHaveText(/^Biggest (perch|bass|trout|pike) yet: \d+ cm!$/);
    // Saved for the player: it is still there after the page is opened again.
    await page.reload();
    await pickPlayer(page);
    const caught = page.locator('.area[data-level="cocolalla"] .fish-entry:not([data-caught="0"])');
    await expect(caught).toHaveCount(1);
    await expect(caught.locator('small')).toHaveText(/^1 · \d+ cm$/);
    // The grove has nowhere to fish, so its card has no fish book.
    await expect(page.locator('.area[data-level="bouncing-grove"] .fish-book')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('the arrows move the ring, X casts where it is, and holding X winds the line back in ready to cast again', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'normal');
    await onJetty(page);
    await parkFish(page);
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase).toBe('aim');
    await page.keyboard.up('KeyX');
    const from = await rules(page);
    // Up is away from the jetty, right is to the right: the ring goes where the arrows say, and the hero stays put.
    const stood = await snapshot(page);
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await rules(page)).out).toBeGreaterThan(from.out + 2);
    await page.keyboard.up('ArrowUp');
    await page.keyboard.down('ArrowRight');
    await expect.poll(async () => (await rules(page)).across).toBeGreaterThan(from.across + 1);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowDown');
    await expect.poll(async () => (await rules(page)).out).toBeLessThan(from.out);
    await page.keyboard.up('ArrowDown');
    await frames(page, 2);
    const ring = await rules(page);
    expect([(await snapshot(page)).x, (await snapshot(page)).z]).toEqual([stood.x, stood.z]);
    // A second press casts there.
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase).not.toBe('aim');
    await page.keyboard.up('KeyX');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('wait');
    const lure = await rules(page);
    expect([lure.out, lure.across]).toEqual([ring.out, ring.across]);
    await expect(page.locator('#message')).toContainText('Hold X to wind the line in');
    // Holding X winds it in; all the way in, the ring is out again where it was.
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('aim');
    await page.keyboard.up('KeyX');
    const again = await rules(page);
    expect([again.out, again.across]).toEqual([ring.out, ring.across]);
    expect((await fishing(page)).ring).toBe(true);
    expect(problems).toEqual([]);
  });

  test('Jump stops fishing, and the hero is free to walk off the jetty', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'normal');
    await onJetty(page);
    await page.keyboard.down('KeyX');
    await expect.poll(async () => (await fishing(page)).phase).toBe('aim');
    await page.keyboard.up('KeyX');
    await page.keyboard.down('Space');
    await expect.poll(async () => (await fishing(page)).phase).toBe('off');
    await page.keyboard.up('Space');
    await expect.poll(async () => (await fishing(page)).mark).toBe(true);
    expect(problems).toEqual([]);
  });
});

test.describe('by touch', () => {
  test.skip(({ hasTouch }) => !hasTouch, 'Touch checks run on the iPad-sized screen');

  test('the round button says Fish on the spot, Cast while the ring is out, Wind in with the lure out, and is the hero’s own move off it', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'normal');
    const button = page.locator('#move-button');
    await expect(button).toHaveText('Roll');
    await onJetty(page);
    await expect(button).toHaveText('Fish');
    await finger(page, 'pointerdown');
    await expect(button).toHaveText('Cast');
    expect((await fishing(page)).ring).toBe(true);
    await finger(page, 'pointerup');
    // Letting go casts nothing: the ring waits for a second press.
    await frames(page, 4);
    await expect(button).toHaveText('Cast');
    await parkFish(page);
    await finger(page, 'pointerdown');
    await expect(button).toHaveText('Wait');
    await finger(page, 'pointerup');
    await expect.poll(async () => (await fishing(page)).bobber, { timeout: 30_000 }).toBe(true);
    // With the lure out and nothing at it, the same button winds in: held, it brings the ring back.
    await expect(button).toHaveText('Wind in', { timeout: 30_000 });
    await finger(page, 'pointerdown');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('aim');
    await finger(page, 'pointerup');
    await expect(button).toHaveText('Cast');
    // And a press casts again.
    await frames(page, 2);
    await finger(page, 'pointerdown');
    await expect.poll(async () => (await fishing(page)).phase).not.toBe('aim');
    await finger(page, 'pointerup');
    await expect.poll(async () => (await fishing(page)).bobber, { timeout: 30_000 }).toBe(true);
    // Back on the dock it is Caputo's pounce again.
    await standOn(page, 'dock');
    await expect(button).toHaveText('Roll');
    expect((await fishing(page)).phase).toBe('off');
    expect(problems).toEqual([]);
  });

  test('the round button alone lands a fish on Easy: press, press, and hold on the bite', async ({ page }) => {
    const problems = await open(page, 'level=cocolalla');
    await play(page, 'Yaarbro', 'easy');
    await onJetty(page);
    const button = page.locator('#move-button');
    await finger(page, 'pointerdown');
    await expect.poll(async () => (await fishing(page)).phase).toBe('aim');
    await finger(page, 'pointerup');
    await frames(page, 2);
    await finger(page, 'pointerdown');
    await expect.poll(async () => (await fishing(page)).phase).not.toBe('aim');
    await finger(page, 'pointerup');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 60_000 }).toBe('bite');
    // The bite is marked over the bobber, and the button says what to do.
    expect((await fishing(page)).biteMark).toBe(true);
    await expect(button).toHaveText('Hook!');
    await finger(page, 'pointerdown');
    await expect.poll(async () => (await fishing(page)).phase, { timeout: 30_000 }).toBe('hooked');
    await expect(button).toHaveText('Reel');
    await expect.poll(async () => (await fishing(page)).catches, { timeout: 120_000 }).toBe(1);
    await finger(page, 'pointerup');
    expect(problems).toEqual([]);
  });
});
