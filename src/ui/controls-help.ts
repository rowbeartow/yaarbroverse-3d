// The controls, as the level card and the pause screen show them: one list
// for a keyboard and one for touch, with the hero's own move by name.
// `controlsFor` has no browser code, so the tests check it; `showControls`
// puts a list on the page.

import { ABILITY_NAME } from '../game/ability';
import { MOVE_NAME, type HeroName } from '../game/hero';

export interface ControlRow {
  /** What the player does: the keys, or where to touch. Short: it stands in a badge on one line. */
  how: string;
  /** What it does in the game. Short enough for two lines on the narrowest card. */
  does: string;
  /** Where this row applies ("At a fishing spot"), when it is not everywhere. Rows that share one stand under it as a heading. */
  at?: string;
}

/** The longest a row's two halves may be, in letters, so every row fits on one or two lines (`tests/controls-help.test.ts`). */
export const ROW_LIMITS = { how: 18, does: 44 } as const;

/** The heading over the rows that say how to fish. */
export const AT_A_FISHING_SPOT = 'At a fishing spot';

/** What the new button does, on the list: its name on the button, and what that is. */
const ABILITY_DOES: Record<HeroName, string> = { Yaarbro: `${ABILITY_NAME.Yaarbro} (Walblum does it)`, Caputo: `Claw ${ABILITY_NAME.Caputo}` };

/** The controls for a keyboard or for touch, for this hero. `fishing`: the level has somewhere to fish. `ability`: the hero has the new button. */
export const controlsFor = (touch: boolean, hero: HeroName, fishing = false, ability = false): ControlRow[] => {
  const move = MOVE_NAME[hero];
  const button = touch ? 'Round button' : 'X or Shift';
  const stick = touch ? 'Drag on the left' : 'Arrows';
  return [
    { how: touch ? 'Drag on the left' : 'Arrows or W A S D', does: 'Move' },
    { how: touch ? 'Tap the right' : 'Space', does: 'Jump (hold for higher)' },
    { how: button, does: move },
    { how: button, does: 'Dive, when in water' },
    // Only for a player who has won it: nobody is told about a button they do not have.
    ...(ability ? [{ how: touch ? 'Orange button' : 'C or E', does: ABILITY_DOES[hero] }] : []),
    ...(touch ? [] : [{ how: 'Esc', does: 'Pause' }, { how: 'M', does: 'Sound off and on' }]),
    // One button aims, casts, hooks, reels and winds in. Jump is no part of it.
    ...(fishing
      ? [
          { how: button, does: 'Press to aim, press again to cast', at: AT_A_FISHING_SPOT },
          { how: stick, does: 'Move the gold ring', at: AT_A_FISHING_SPOT },
          { how: button, does: 'Press on a bite, hold to reel or wind in', at: AT_A_FISHING_SPOT },
        ]
      : []),
  ];
};

/** Fills `holder` with the controls: a list of what to press and what it does, with a heading over each group that applies in one place. */
export const showControls = (holder: HTMLElement, touch: boolean, hero: HeroName, fishing = false, ability = false): void => {
  const key = `${touch}/${hero}/${fishing}/${ability}`;
  if (holder.dataset.shown === key) return;
  holder.dataset.shown = key;
  holder.dataset.input = touch ? 'touch' : 'keyboard';
  const parts: HTMLElement[] = [];
  let list: HTMLElement | null = null;
  let at: string | undefined;
  for (const row of controlsFor(touch, hero, fishing, ability)) {
    if (!list || row.at !== at) {
      at = row.at;
      if (at) {
        const heading = document.createElement('h3');
        heading.className = 'controls-at';
        heading.textContent = at;
        parts.push(heading);
      }
      list = document.createElement('dl');
      parts.push(list);
    }
    const how = document.createElement('dt');
    how.textContent = row.how;
    const does = document.createElement('dd');
    does.textContent = row.does;
    list.append(how, does);
  }
  holder.replaceChildren(...parts);
};
