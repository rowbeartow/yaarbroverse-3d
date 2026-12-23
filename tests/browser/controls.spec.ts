import { expect, test, type Locator } from '@playwright/test';
import { open, play } from './helpers';

// The controls, shown before a run on the picked level card and on the pause
// screen: the keys at Mac size, where to touch on a touch screen, with the
// hero's own move by name and diving. What each row says is checked by
// tests/controls-help.test.ts.

/**
 * The list reads: every row's words have room (one or two lines, never a
 * column a word wide), every badge is on one line, and nothing reaches past
 * the box. It once broke on the lake's card, where long badges took the whole
 * width and the words beside them were squeezed to nothing.
 */
const expectReadable = async (box: Locator): Promise<void> => {
  const found = await box.evaluate((holder) => {
    const edge = holder.getBoundingClientRect();
    const lines = (el: Element): number => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    const rows = [...holder.querySelectorAll('dd')].map((does) => {
      const how = does.previousElementSibling!;
      const [a, b] = [how.getBoundingClientRect(), does.getBoundingClientRect()];
      return {
        row: `${how.textContent}: ${does.textContent}`,
        wordsWide: Math.round(b.width),
        wordLines: lines(does),
        badgeLines: how.getClientRects().length,
        inside: a.left >= edge.left - 1 && b.left >= edge.left - 1 && a.right <= edge.right + 1 && b.right <= edge.right + 1 && b.bottom <= edge.bottom + 1,
      };
    });
    return { rows, spills: holder.scrollWidth > holder.clientWidth + 1 };
  });
  expect(found.rows.length).toBeGreaterThan(3);
  expect(found.spills, 'the list is wider than its box').toBe(false);
  for (const row of found.rows) {
    expect(row.wordsWide, `room for the words of "${row.row}"`).toBeGreaterThanOrEqual(110);
    expect(row.wordLines, `lines taken by "${row.row}"`).toBeLessThanOrEqual(2);
    expect(row.badgeLines, `lines taken by the badge of "${row.row}"`).toBe(1);
    expect(row.inside, `"${row.row}" stays inside the box`).toBe(true);
  }
};

test('the controls read on one or two lines a row, on every level card and the pause screen, for each hero the level has', async ({ page }) => {
  const problems = await open(page);
  const cards = page.locator('.area');
  const count = await cards.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i += 1) {
    await cards.nth(i).locator('.area-pick').click();
    for (const hero of ['Yaarbro', 'Caputo']) {
      const button = page.locator(`[data-hero="${hero}"]`);
      if (await button.isDisabled()) continue;
      await button.click();
      await expectReadable(page.locator('.area.picked .area-controls'));
    }
  }
  // The lake is picked last: it has the longest list, with the fishing rows.
  await expect(page.locator('.area.picked .area-controls')).toContainText('At a fishing spot');
  await play(page, 'Yaarbro', 'normal');
  await page.locator('#pause').click();
  const panel = page.locator('#paused-controls');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('At a fishing spot');
  await expectReadable(panel);
  expect(problems).toEqual([]);
});

test('the controls still read on a narrow screen, where a level card is at its narrowest', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  const problems = await open(page);
  const cards = page.locator('.area');
  for (let i = 0; i < (await cards.count()); i += 1) {
    await cards.nth(i).locator('.area-pick').click();
    await expectReadable(page.locator('.area.picked .area-controls'));
  }
  expect(problems).toEqual([]);
});

test('the picked level card shows the controls before a run, and follows the hero picked', async ({ page, hasTouch }) => {
  const problems = await open(page);
  const card = page.locator('.area.picked .area-controls');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-input', hasTouch ? 'touch' : 'keyboard');
  await page.locator('[data-hero="Yaarbro"]').click();
  await expect(card).toContainText(hasTouch ? 'Round button' : 'X or Shift');
  await expect(card).toContainText('Roll');
  await expect(card).toContainText('Dive');
  await expect(card).toContainText('Move');
  await expect(card).toContainText('Jump');
  await page.locator('[data-hero="Caputo"]').click();
  await expect(card).toContainText('Pounce');
  await expect(card).not.toContainText('Roll');
  expect(problems).toEqual([]);
});

test('the pause screen shows the same controls', async ({ page, hasTouch }) => {
  const problems = await open(page);
  await play(page, 'Caputo', 'normal');
  await page.locator('#pause').click();
  const panel = page.locator('#paused-controls');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(hasTouch ? 'Drag on the left' : 'Arrows or W A S D');
  await expect(panel).toContainText('Pounce');
  await expect(panel).toContainText('Dive');
  expect(problems).toEqual([]);
});
