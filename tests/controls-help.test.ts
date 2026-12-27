// The controls the level card and the pause screen show (src/ui/controls-help.ts).

import { describe, expect, it } from 'vitest';
import { AT_A_FISHING_SPOT, ROW_LIMITS, controlsFor } from '../src/ui/controls-help';

describe('the controls shown before a run and on the pause screen', () => {
  it.each([false, true])('cover moving, jumping, the hero’s own move and diving, on %s touch', (touch) => {
    for (const hero of ['Yaarbro', 'Caputo'] as const) {
      const does = controlsFor(touch, hero).map((row) => row.does);
      expect(does).toContain('Move');
      expect(does.some((thing) => thing.startsWith('Jump'))).toBe(true);
      expect(does).toContain(hero === 'Yaarbro' ? 'Roll' : 'Pounce');
      expect(does.some((thing) => thing.startsWith('Dive'))).toBe(true);
    }
  });

  it('name the keys on a keyboard, with X or Shift for both the move and the dive', () => {
    const rows = controlsFor(false, 'Caputo');
    expect(rows.find((row) => row.does === 'Pounce')?.how).toBe('X or Shift');
    expect(rows.find((row) => row.does === 'Dive, when in water')?.how).toBe('X or Shift');
    expect(rows.find((row) => row.does === 'Move')?.how).toMatch(/Arrows/);
    expect(rows.find((row) => row.does === 'Pause')?.how).toBe('Esc');
  });

  it('a level with somewhere to fish says how, under a heading of its own, and no other level does', () => {
    for (const touch of [false, true]) {
      expect(controlsFor(touch, 'Yaarbro').some((row) => row.at || /fish|cast|reel/i.test(row.how + row.does))).toBe(false);
      const fish = controlsFor(touch, 'Yaarbro', true).filter((row) => row.at === AT_A_FISHING_SPOT);
      const button = touch ? 'Round button' : 'X or Shift';
      // The same button aims, casts, hooks, reels and winds in. Jump is not among them.
      expect(fish).toEqual([
        { how: button, does: 'Press to aim, press again to cast', at: AT_A_FISHING_SPOT },
        { how: touch ? 'Drag on the left' : 'Arrows', does: 'Move the gold ring', at: AT_A_FISHING_SPOT },
        { how: button, does: 'Press on a bite, hold to reel or wind in', at: AT_A_FISHING_SPOT },
      ]);
      expect(fish.some((row) => /jump|space|tap the right/i.test(row.how + row.does))).toBe(false);
    }
  });

  it('name the new button for a player who has it, and never mention it to one who does not', () => {
    for (const hero of ['Yaarbro', 'Caputo'] as const) {
      const word = hero === 'Yaarbro' ? /^Kick/ : /Slash$/;
      for (const touch of [false, true]) {
        const row = controlsFor(touch, hero, false, true).find((each) => word.test(each.does));
        expect(row?.how).toBe(touch ? 'Orange button' : 'C or E');
        expect(controlsFor(touch, hero).some((each) => /kick|slash|orange/i.test(each.how + each.does))).toBe(false);
      }
    }
  });

  it('keep every row short: a badge of a few words, and words that fit on two lines of a narrow card', () => {
    for (const touch of [false, true]) {
      for (const hero of ['Yaarbro', 'Caputo'] as const) {
        for (const row of controlsFor(touch, hero, true, true)) {
          expect(row.how.length, row.how).toBeLessThanOrEqual(ROW_LIMITS.how);
          expect(row.does.length, row.does).toBeLessThanOrEqual(ROW_LIMITS.does);
        }
      }
    }
  });

  it('name where to touch on touch: the round button for the move and the dive, and no keys', () => {
    const rows = controlsFor(true, 'Yaarbro');
    expect(rows.find((row) => row.does === 'Roll')?.how).toBe('Round button');
    expect(rows.find((row) => row.does === 'Dive, when in water')?.how).toBe('Round button');
    expect(rows.some((row) => /Space|Shift|Esc|Arrows/.test(row.how))).toBe(false);
  });
});
