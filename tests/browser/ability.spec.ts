import { expect, test, type Page } from '@playwright/test';
import { frames, open, pickPlayer, play, ready, standOn } from './helpers';

// The new button (Walblum's kick for Yaarbro, Claw Slash for Caputo), won by
// rescuing Walblum. Its rules are checked by tests/ability.test.ts; these check
// that a player who has won it gets it, that the key and the touch button reach
// it, and that it is drawn.

interface AbilityState {
  phase: string;
  used: number;
  showing: string;
}

const ability = (page: Page): Promise<AbilityState | null> =>
  page.evaluate(() => (window as unknown as { __grove: { ability: AbilityState | null } }).__grove.ability);

/** Opens the game with a player (Pip) who has rescued Walblum, and one (Moss) who has not. */
const openWithRescue = async (page: Page): Promise<string[]> => {
  const problems = await open(page);
  await page.locator('#switch-player').click();
  await pickPlayer(page, 'Moss');
  await page.evaluate(() => {
    const key = 'yaarbroverse-3d:players';
    const saved = JSON.parse(localStorage.getItem(key)!) as { players: { name: string; rescued?: boolean }[] };
    saved.players.find((each) => each.name === 'Pip')!.rescued = true;
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await pickPlayer(page, 'Pip');
  await ready(page);
  return problems;
};

/** Presses the new button: the C key, or the orange button on touch. */
const press = async (page: Page, touch: boolean): Promise<void> => {
  if (!touch) {
    await page.keyboard.press('KeyC');
    return;
  }
  await page.evaluate(() => {
    const button = document.querySelector('#attack-button')!;
    const box = button.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
    // Nothing may cover it.
    if (document.elementFromPoint(at.clientX, at.clientY) !== button) throw new Error('The new button is covered');
    for (const kind of ['pointerdown', 'pointerup']) button.dispatchEvent(new PointerEvent(kind, { pointerId: 78, pointerType: 'touch', bubbles: true, cancelable: true, ...at }));
  });
};

for (const [hero, name, shown] of [['Yaarbro', 'Kick', /kick|spin/], ['Caputo', 'Slash', /marks/]] as const) {
  test(`${name}: a player who has rescued Walblum sends it as ${hero}, and it strikes the first scout`, async ({ page, hasTouch }) => {
    const touch = Boolean(hasTouch);
    const problems = await openWithRescue(page);
    await page.locator(`[data-hero="${hero}"]`).click();
    await expect(page.locator('.area.picked .area-controls')).toContainText(name);
    await play(page, hero, 'easy');
    if (touch) await expect(page.locator('#attack-button')).toHaveText(name);
    expect(await ability(page)).toMatchObject({ phase: 'ready', used: 0, showing: 'none' });
    await standOn(page, 'bank-2');
    await page.waitForFunction(() => {
      const { game } = (window as unknown as { __grove: { game: { enemies: { phase: string; spot: { id: string } }[] } } }).__grove;
      return game.enemies.find((each) => each.spot.id === 'scout-clearing')!.phase !== 'concealed';
    });
    // What is drawn of it is noted as it flies, because a slow machine draws only a few frames of it.
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { __shown: seen });
      const look = (): void => {
        seen.add((window as unknown as { __grove: { ability: { showing: string } } }).__grove.ability.showing);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await press(page, touch);
    await expect.poll(async () => (await ability(page))!.used).toBe(1);
    await page.waitForFunction(() => {
      const { game } = (window as unknown as { __grove: { game: { enemies: { phase: string; spot: { id: string } }[] } } }).__grove;
      return game.enemies.find((each) => each.spot.id === 'scout-clearing')!.phase === 'defeated';
    });
    await expect.poll(async () => (await ability(page))!.phase).toBe('ready');
    await frames(page, 4);
    const drawn = await page.evaluate(() => [...(window as unknown as { __shown: Set<string> }).__shown]);
    expect(drawn.some((each) => shown.test(each)), drawn.join()).toBe(true);
    expect(problems).toEqual([]);
  });
}

test('only the player who has won it has it: changing player with the same hero and difficulty takes it away, and gives it back', async ({ page }) => {
  await openWithRescue(page);
  await expect.poll(async () => (await ability(page)) !== null).toBe(true);
  await page.locator('#switch-player').click();
  await pickPlayer(page, 'Moss');
  await expect.poll(async () => await ability(page)).toBeNull();
  await expect(page.locator('.area.picked .area-controls')).not.toContainText('Kick');
  await page.locator('#switch-player').click();
  await pickPlayer(page, 'Pip');
  await expect.poll(async () => (await ability(page)) !== null).toBe(true);
});
