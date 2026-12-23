// The grove's look preview page's own part: it runs before the game
// (src/main.ts) and asks it, through `window.__grovePreview`, to start the
// Bouncing Grove at one place, straight into play. "New look" and "Look before"
// redraw the same spot at the same moment, so the two can be judged by eye; the
// L key does the same. Everything else on the page is the game itself.
//
// Built by tools/preview/grove.mjs. What is picked is kept in this browser's
// storage, so it survives the reload a new place, difficulty or hero needs.

import type { Difficulty } from '../../src/game/difficulty';
import type { Game } from '../../src/game/game';
import type { HeroName } from '../../src/game/hero';
import { Bot } from '../../tests/helpers/bot';

/** Each place's label and the solid the hero starts on. */
const PLACES: [string, string][] = [
  ['bank-start', 'The start'],
  ['bank-2', 'The ravine'],
  ['bank-3', 'Mushroom and tipping logs'],
  ['bank-4', 'The high boughs'],
  ['bank-5', 'The windy climb'],
  ['bank-6', 'The marmot chief'],
];
const DIFFICULTIES: [string, string][] = [
  ['easy', 'Easy'],
  ['normal', 'Normal'],
  ['hard', 'Hard'],
];
const HEROES: [string, string][] = [
  ['Yaarbro', 'Yaarbro'],
  ['Caputo', 'Caputo'],
];

const KEPT = 'grove-look-preview-choice';
const choice = { place: 'bank-start', difficulty: 'normal', hero: 'Yaarbro', mode: 'play', look: 'new', panel: 'open' };
type Key = keyof typeof choice;
const allowed: Record<Key, string[]> = {
  place: PLACES.map(([id]) => id),
  difficulty: DIFFICULTIES.map(([id]) => id),
  hero: HEROES.map(([id]) => id),
  mode: ['play', 'watch'],
  look: ['new', 'before'],
  panel: ['open', 'shut'],
};
try {
  const kept = JSON.parse(window.localStorage.getItem(KEPT) ?? '{}') as Partial<Record<Key, string>>;
  for (const key of Object.keys(choice) as Key[]) if (allowed[key].includes(kept[key] ?? '')) choice[key] = kept[key]!;
} catch {
  // Nothing kept here: the page opens on its first choices.
}
const keep = (): void => {
  try {
    window.localStorage.setItem(KEPT, JSON.stringify(choice));
  } catch {
    // No storage here: a reload opens on the first choices again.
  }
};

let bot = new Bot();
let playing: Game | null = null;
(window as unknown as { __grovePreview: unknown }).__grovePreview = {
  level: 'bouncing-grove',
  at: choice.place,
  difficulty: choice.difficulty as Difficulty,
  hero: choice.hero as HeroName,
  firstLook: () => choice.look === 'before',
  pilot:
    choice.mode === 'watch'
      ? (game: Game) => {
          // A fresh run gets a fresh bot.
          if (game !== playing) {
            playing = game;
            bot = new Bot();
          }
          return bot.input(game);
        }
      : undefined,
};

const panel = document.createElement('div');
panel.id = 'preview-panel';
panel.innerHTML = `<style>
#preview-panel { position: fixed; top: 64px; left: 8px; z-index: 50; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; max-width: min(30em, 60vw);
  font: 600 13px/1.25 system-ui, sans-serif; color: #1d2a1f; }
#preview-panel .row { display: flex; gap: 4px; flex-wrap: wrap; }
#preview-panel button { font: inherit; padding: 8px 12px; border-radius: 999px; border: 0; cursor: pointer;
  background: rgba(255,255,255,0.82); color: #1d2a1f; box-shadow: 0 1px 3px rgba(0,0,0,0.25); }
#preview-panel button[aria-pressed="true"] { background: #2f6e4c; color: #fff; }
#preview-panel .look button { font-size: 16px; padding: 10px 16px; }
#preview-panel .note { background: rgba(255,255,255,0.82); padding: 6px 10px; border-radius: 10px; font-weight: 500; }
#preview-panel.shut .more { display: none; }
</style>`;

const row = (options: [string, string][], key: Key, more: string, picked: () => void): void => {
  const holder = document.createElement('div');
  holder.className = `row ${more}`;
  const buttons = options.map(([id, label]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.id = id;
    button.addEventListener('click', () => {
      choice[key] = id;
      keep();
      paint();
      // The keys go to the game, not to the button just pressed.
      button.blur();
      picked();
    });
    holder.append(button);
    return button;
  });
  const paint = (): void => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.id === choice[key]));
  };
  paints.push(paint);
  paint();
  panel.append(holder);
};
const paints: (() => void)[] = [];
const reload = (): void => window.location.reload();
/** Frames counted since the look, the place or the panel last changed: the first seconds after a change are building work, not play. */
let settle = 0;
let lowest = Infinity;
const recount = (): void => {
  settle = performance.now() + 4000;
  lowest = Infinity;
};
row([['new', 'New look'], ['before', 'Look before']], 'look', 'look', recount);
row(PLACES, 'place', 'more', reload);
row(DIFFICULTIES, 'difficulty', 'more', reload);
row(HEROES, 'hero', 'more', reload);
row([['play', 'Play it yourself'], ['watch', 'Watch']], 'mode', 'more', reload);
const note = document.createElement('div');
note.className = 'note more';
note.textContent = 'Press L, or the two big buttons, to switch looks on the spot. Arrow keys or WASD move, Space jumps, X is the move button. On a tablet, thumbs as in the game.';
const rate = document.createElement('div');
rate.className = 'note';
rate.textContent = 'Frames a second: counting';
const fold = document.createElement('button');
const paintFold = (): void => {
  panel.classList.toggle('shut', choice.panel === 'shut');
  fold.textContent = choice.panel === 'shut' ? 'More choices' : 'Fewer choices';
};
fold.addEventListener('click', () => {
  choice.panel = choice.panel === 'shut' ? 'open' : 'shut';
  keep();
  paintFold();
  fold.blur();
});
paintFold();
panel.append(note, rate, fold);

window.addEventListener('keydown', (event) => {
  if (event.code !== 'KeyL' || event.repeat || event.metaKey || event.ctrlKey) return;
  choice.look = choice.look === 'new' ? 'before' : 'new';
  keep();
  for (const paint of paints) paint();
  recount();
});

// The frame rate, a second at a time, with the lowest since the last change.
let frames = 0;
let since = performance.now();
const count = (now: number): void => {
  requestAnimationFrame(count);
  frames += 1;
  if (now - since < 1000) return;
  const grove = (window as unknown as { __grove?: { mode?: string; stats?: { tier: string } | null } }).__grove;
  const now60 = Math.round((frames * 1000) / (now - since));
  frames = 0;
  since = now;
  if (grove?.mode !== 'playing') return;
  if (!settle) recount();
  // A hidden tab draws nothing, which says nothing about the game.
  if (document.hidden) recount();
  else if (now > settle) lowest = Math.min(lowest, now60);
  rate.textContent = `Frames a second: ${now60} now, ${Number.isFinite(lowest) ? `${lowest} lowest` : 'lowest still counting'}. Picture quality: ${grove.stats?.tier ?? ''}`;
};
requestAnimationFrame(count);

const show = (): void => {
  document.body.append(panel);
};
if (document.body) show();
else window.addEventListener('DOMContentLoaded', show);

await import('../../src/main');
