// The practice slope's play page's own part: it runs before the game
// (src/main.ts) and asks it, through `window.__grovePreview`, for the practice
// slope, straight into play. Its panel changes the hill, the camera, the hero
// and the difficulty while riding, starting again from the same place, and
// shows the frame rate. Built by tools/preview/slope-play.mjs.

import type { Difficulty } from '../../src/game/difficulty';
import type { Game, Input } from '../../src/game/game';
import type { HeroName } from '../../src/game/hero';
import type { TurnFeel } from '../../src/game/ride';
import { ON_TRIAL, type Steepness } from '../../src/levels/practice-slope/difficulty';
import { SKI_CAMERA_AT } from '../../src/view/ski-camera';
import { ride } from '../../tests/helpers/rider';

const KEPT = 'slope-play-preview-choice-2';
const ROWS = {
  difficulty: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']],
  hill: [['steep', 'Steep'], ['steeper', 'Steeper'], ['steepest', 'Steepest']],
  turns: [['quick', 'Turning: quick'], ['carving', 'Turning: wide']],
  camera: [['low', 'Lower camera'], ['high', 'Higher camera']],
  hero: [['Yaarbro', 'Yaarbro'], ['Caputo', 'Caputo']],
  mode: [['play', 'Play it yourself'], ['watch', 'Watch']],
} as const;
type Key = keyof typeof ROWS;
/** The hill each difficulty opens on. Any hill can still be picked after it. */
const OPENS_ON: Record<string, string> = { easy: 'steep', normal: 'steeper', hard: 'steepest' };
const choice: Record<Key, string> = { hill: 'steeper', turns: 'quick', camera: 'low', hero: 'Yaarbro', difficulty: 'normal', mode: 'play' };
try {
  const kept = JSON.parse(window.localStorage.getItem(KEPT) ?? '{}') as Partial<Record<Key, string>>;
  for (const key of Object.keys(ROWS) as Key[]) if (ROWS[key].some(([id]) => id === kept[key])) choice[key] = kept[key]!;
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
const settle = (): void => {
  ON_TRIAL.steepness = choice.hill as Steepness;
  ON_TRIAL.turns = choice.turns as TurnFeel;
  SKI_CAMERA_AT.height = choice.camera as 'low' | 'high';
};
settle();

/** Asked to start over: from where the hero is now, or from the top (null). */
let asked: { s: number; x: number } | null | undefined;
let from: { s: number; x: number } | null = null;
let now: Game | null = null;
let finished = 0;
/** Frames counted since the last change: the first seconds after one are building work, not riding. */
let settled = 0;
let lowest = Infinity;
const recount = (): void => {
  settled = performance.now() + 4000;
  lowest = Infinity;
};

const pilot = (game: Game): Input | null => {
  now = game;
  // Watching: down one trail and then the other, with a jump and a trick off the edges.
  if (choice.mode !== 'watch') return null;
  const side = Math.floor(performance.now() / 60000) % 2 ? 'green' : 'black';
  const input = ride(game, { side });
  if (game.level.hill && game.grounded && game.level.hill.steepness(-game.z + 5, game.x) > 0.4 && game.level.hill.steepness(-game.z, game.x) < 0.2) input.jump = true;
  if (!game.grounded && game.vy > -4) input.moveZ = 1;
  return input;
};

(window as unknown as { __grovePreview: unknown }).__grovePreview = {
  level: 'practice-slope',
  hero: choice.hero as HeroName,
  difficulty: choice.difficulty as Difficulty,
  picks: () => ({ hero: choice.hero as HeroName, difficulty: choice.difficulty as Difficulty }),
  begin: (game: Game) => {
    if (from) game.startDown(from.s, from.x);
    from = null;
    finished = 0;
  },
  pilot,
  again: (game: Game): boolean => {
    if (game.complete && !finished) {
      finished = performance.now();
      const metres = game.ride?.fastest ?? 0;
      const tricks = game.ride?.tricks ?? 0;
      const through = game.course?.through ?? 0;
      last.textContent = `Last run: ${game.seconds.toFixed(1)} seconds, ${Math.round(metres * 2.237)} miles an hour at the fastest, ${through} gate${through === 1 ? '' : 's'} threaded, ${tricks} trick${tricks === 1 ? '' : 's'}, ${game.heartsLost} heart${game.heartsLost === 1 ? '' : 's'} lost.`;
    }
    // From the top again a moment after the finish, before the game's own end card.
    if (finished && performance.now() - finished > 1500) asked = null;
    if (asked === undefined) return false;
    from = asked;
    asked = undefined;
    return true;
  },
};

const panel = document.createElement('div');
panel.id = 'preview-panel';
panel.innerHTML = `<style>
#preview-panel { position: fixed; top: 118px; left: 8px; z-index: 50; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; max-width: min(27em, 46vw);
  font: 600 13px/1.25 system-ui, sans-serif; color: #1a2536; }
#preview-panel .row { display: flex; gap: 4px; flex-wrap: wrap; }
#preview-panel button { font: inherit; padding: 8px 12px; border-radius: 999px; border: 0; cursor: pointer; background: rgba(255,255,255,0.88); color: #1a2536; box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
#preview-panel button[aria-pressed="true"] { background: #1f5f9e; color: #fff; }
#preview-panel .big button { font-size: 16px; padding: 10px 16px; }
#preview-panel .note { background: rgba(255,255,255,0.88); padding: 6px 10px; border-radius: 10px; font-weight: 500; margin: 0; }
#preview-panel .rate { font-weight: 700; }
#preview-panel.shut .more { display: none; }
</style>`;
const rows: Partial<Record<Key, HTMLButtonElement[]>> = {};
/** Shows every choice as it stands. */
const press = (): void => {
  for (const key of Object.keys(ROWS) as Key[]) for (const each of rows[key] ?? []) each.setAttribute('aria-pressed', String(each.dataset.pick === choice[key]));
};
for (const key of Object.keys(ROWS) as Key[]) {
  const row = document.createElement('div');
  row.className = `row ${key === 'hill' || key === 'difficulty' ? 'big' : 'more'}`;
  rows[key] = ROWS[key].map(([id, label]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.pick = id;
    button.addEventListener('click', () => {
      choice[key] = id;
      if (key === 'difficulty') choice.hill = OPENS_ON[id];
      keep();
      settle();
      press();
      // The keys go to the game, not to the button just pressed.
      button.blur();
      recount();
      // The camera moves where it is; anything else starts again from the same place on the hill.
      if (key !== 'camera') asked = now && !now.complete ? { s: -now.z, x: now.x } : null;
    });
    button.setAttribute('aria-pressed', String(id === choice[key]));
    row.append(button);
    return button;
  });
  panel.append(row);
}
const top = document.createElement('button');
top.textContent = 'Back to the top';
top.className = 'more';
top.addEventListener('click', () => {
  asked = null;
  top.blur();
});
const keys = document.createElement('div');
keys.className = 'note more';
keys.textContent = 'Left and right steer, Down slows, Up pushes along. A tap is a small turn, a hold a big one. Space jumps logs and rocks. X tucks (Yaarbro) or pounces low and fast (Caputo; in the air, he dives), and either knocks a marmot off his sled. On Easy, red rings show where his snowballs land. Ride between the red or blue flags for a push. In the air, hold a direction: up or down flips, left or right spins. Green poles are the easier way, black and orange the steeper one.';
const last = document.createElement('div');
last.className = 'note more';
last.textContent = 'Last run: none yet.';
const rate = document.createElement('div');
rate.className = 'note rate';
rate.textContent = 'Frames a second: counting';
const fold = document.createElement('button');
fold.textContent = 'Fewer choices';
fold.addEventListener('click', () => {
  fold.textContent = panel.classList.toggle('shut') ? 'More choices' : 'Fewer choices';
  fold.blur();
});
panel.append(top, keys, last, rate, fold);

// The frame rate, a second at a time, with the lowest since the last change.
let frames = 0;
let since = performance.now();
const count = (at: number): void => {
  requestAnimationFrame(count);
  frames += 1;
  if (at - since < 1000) return;
  const grove = (window as unknown as { __grove?: { mode?: string; stats?: { tier: string } | null } }).__grove;
  const each = Math.round((frames * 1000) / (at - since));
  frames = 0;
  since = at;
  if (grove?.mode !== 'playing') return;
  if (!settled || document.hidden) recount();
  else if (at > settled) lowest = Math.min(lowest, each);
  rate.textContent = `Frames a second: ${each} now, ${Number.isFinite(lowest) ? `${lowest} lowest` : 'lowest still counting'}. Picture quality: ${grove.stats?.tier ?? ''}`;
};
requestAnimationFrame(count);

const show = (): void => {
  document.body.append(panel);
};
if (document.body) show();
else window.addEventListener('DOMContentLoaded', show);

await import('../../src/main');
