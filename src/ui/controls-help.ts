// The controls, as the level card and the pause screen show them: one list
// for a keyboard and one for touch, with the hero's own move by name.
// `controlsFor` has no browser code, so the tests check it; `showControls`
// puts a list on the page.

import { MOVE_NAME, type HeroName } from '../game/hero';

export interface ControlRow {
  /** What the player does: the keys, or where to touch. */
  how: string;
  /** What it does in the game. */
  does: string;
}

/** What the fishing button does, in order: the same on a keyboard and on touch. */
export const FISHING_DOES = 'Fish: press to aim, press again to cast, press on a bite, hold to reel or to wind in';

/** The controls for a keyboard or for touch, for this hero. `fishing`: the level has somewhere to fish. */
export const controlsFor = (touch: boolean, hero: HeroName, fishing = false): ControlRow[] => {
  const move = MOVE_NAME[hero];
  const rows: ControlRow[] = touch
    ? [
        { how: 'Drag on the left', does: 'Move' },
        { how: 'Tap the right', does: 'Jump (hold for higher)' },
        { how: 'Round button', does: move },
        { how: 'Round button in water', does: 'Dive' },
        ...(fishing ? [{ how: 'Round button on a fishing spot', does: FISHING_DOES }, { how: 'Drag on the left while aiming', does: 'Move the gold ring' }] : []),
      ]
    : [
        { how: 'Arrows or W A S D', does: 'Move' },
        { how: 'Space', does: 'Jump (hold for higher)' },
        { how: 'X or Shift', does: move },
        { how: 'X or Shift in water', does: 'Dive' },
        ...(fishing ? [{ how: 'X or Shift on a fishing spot', does: FISHING_DOES }, { how: 'Arrows while aiming', does: 'Move the gold ring' }] : []),
        { how: 'Esc', does: 'Pause' },
        { how: 'M', does: 'Sound off and on' },
      ];
  return rows;
};

/** Fills `holder` with the controls, as a list of what to press and what it does. */
export const showControls = (holder: HTMLElement, touch: boolean, hero: HeroName, fishing = false): void => {
  const key = `${touch}/${hero}/${fishing}`;
  if (holder.dataset.shown === key) return;
  holder.dataset.shown = key;
  holder.dataset.input = touch ? 'touch' : 'keyboard';
  const list = document.createElement('dl');
  for (const row of controlsFor(touch, hero, fishing)) {
    const how = document.createElement('dt');
    how.textContent = row.how;
    const does = document.createElement('dd');
    does.textContent = row.does;
    list.append(how, does);
  }
  holder.replaceChildren(list);
};
