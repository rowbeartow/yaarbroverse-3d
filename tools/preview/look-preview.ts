// What the look preview pages share: it runs before the game (src/main.ts) and
// asks it, through `window.__grovePreview`, to start one level at one place,
// straight into play. "New look" and "Look before" redraw the same spot at the
// same moment, so the two can be judged by eye; the L key does the same.
// Everything else on the page is the game itself.
//
// Used by grove-preview.ts, lake-look-preview.ts, and lake-play-preview.ts, caputo-play-preview.ts, moves-play-preview.ts and sounds-play-preview.ts (which have no looks to compare). What is picked is kept in
// this browser's storage, so it survives the reload a new place, difficulty or
// hero needs.

import type { Difficulty } from '../../src/game/difficulty';
import type { Game, Input } from '../../src/game/game';
import type { HeroName } from '../../src/game/hero';
import { Bot } from '../../tests/helpers/bot';

/** What a place can bring with it. */
export interface PlaceMore {
  /** The solid the hero starts on, when the place's own id is only a name (two places can be the same spot). */
  at?: string;
  hero?: HeroName;
  difficulty?: Difficulty;
  /** What to do there, in place of the page's keys. */
  note?: string;
}

export interface LookPage {
  /** The level it opens, by its id. */
  level: string;
  /** Each place: the solid the hero starts on, its label, its level when that is not the page's own, and what else comes with it. The page opens on the first. */
  places: [string, string, string?, PlaceMore?][];
  heroes: HeroName[];
  /** The name its choices are kept under. */
  kept: string;
  /** What the keys do there. */
  keys: string;
  /** False on a page with nothing to compare: no switch to the look before. */
  looks?: boolean;
  /** True: the hero has the new button (Walblum's kick, Claw Slash) from the start. */
  ability?: boolean;
  /** True: each place brings its own hero and difficulty, so the page only asks which place. */
  onlyPlaces?: boolean;
  /**
   * Called before every step of the game, once sound can play, to set a moment up. Until then the page holds the hero
   * still and asks for a click, because a browser keeps every sound back before one. `fresh` is true on a run's first call.
   */
  stage?: (place: string, game: Game, fresh: boolean) => void;
  /** What it opens on, before anything has been picked. */
  first?: Partial<Record<'place' | 'difficulty' | 'panel', string>>;
}

const DIFFICULTIES: [string, string][] = [
  ['easy', 'Easy'],
  ['normal', 'Normal'],
  ['hard', 'Hard'],
];

export const lookPreview = async ({ level, places: PLACES, heroes, kept: KEPT, keys, looks = true, ability = false, onlyPlaces = false, stage, first = {} }: LookPage): Promise<void> => {
  const HEROES = heroes.map((name): [string, string] => [name, name]);
  const choice = { place: PLACES[0][0], difficulty: 'normal', hero: heroes[0] as string, mode: 'play', look: 'new', panel: 'shut', ...first };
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
  const [, , ownLevel, more = {}] = PLACES.find(([id]) => id === choice.place)!;
  if (more.hero) choice.hero = more.hero;
  if (more.difficulty) choice.difficulty = more.difficulty;
  if (onlyPlaces) choice.mode = 'play';
  const keep = (): void => {
    try {
      window.localStorage.setItem(KEPT, JSON.stringify(choice));
    } catch {
      // No storage here: a reload opens on the first choices again.
    }
  };

  let bot = new Bot();
  let playing: Game | null = null;
  /** True once a sound asked for now would be heard. */
  const audible = (): boolean => {
    const sound = (window as unknown as { __grove?: { sound: { ready: boolean; state: string } } }).__grove?.sound;
    return Boolean(sound?.ready && sound.state === 'running');
  };
  const staged = (game: Game): Input | null => {
    if (!audible()) return { moveX: 0, moveZ: 0, jump: false };
    stage!(choice.place, game, game !== playing);
    playing = game;
    tell(more.note ?? keys);
    // The step itself is the player's.
    return null;
  };
  (window as unknown as { __grovePreview: unknown }).__grovePreview = {
    level: ownLevel ?? level,
    ability,
    at: more.at ?? choice.place,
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
        : stage
          ? staged
          : undefined,
  };

  const panel = document.createElement('div');
  panel.id = 'preview-panel';
  panel.innerHTML = `<style>
#preview-panel { position: fixed; top: 146px; left: 8px; z-index: 50; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; max-width: min(30em, 60vw);
  font: 600 13px/1.25 system-ui, sans-serif; color: #1d2a1f; }
#preview-panel .row { display: flex; gap: 4px; flex-wrap: wrap; }
#preview-panel button { font: inherit; padding: 8px 12px; border-radius: 999px; border: 0; cursor: pointer;
  background: rgba(255,255,255,0.82); color: #1d2a1f; box-shadow: 0 1px 3px rgba(0,0,0,0.25); }
#preview-panel button[aria-pressed="true"] { background: #2f6e4c; color: #fff; }
#preview-panel .look button { font-size: 16px; padding: 10px 16px; }
#preview-panel .note { background: rgba(255,255,255,0.82); padding: 6px 10px; border-radius: 10px; font-weight: 500; margin: 0; }
#preview-panel.shut .more { display: none; }
#preview-panel.shut .note { max-width: 11.5em; }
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
  if (looks) row([['new', 'New look'], ['before', 'Look before']], 'look', 'look', recount);
  row(PLACES.map(([id, label]) => [id, label]), 'place', 'more', reload);
  if (!onlyPlaces) {
    row(DIFFICULTIES, 'difficulty', 'more', reload);
    if (HEROES.length > 1) row(HEROES, 'hero', 'more', reload);
    row([['play', 'Play it yourself'], ['watch', 'Watch']], 'mode', 'more', reload);
  }
  const note = document.createElement('div');
  note.className = 'note more';
  const tell = (words: string): void => {
    if (note.textContent !== words) note.textContent = words;
  };
  tell(stage ? 'Click anywhere on the picture to turn the sound on.' : (more.note ?? keys));
  const rate = document.createElement('div');
  rate.className = 'note';
  const tip = looks ? 'Press L to switch looks. ' : '';
  rate.textContent = tip;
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
    if (!looks || event.code !== 'KeyL' || event.repeat || event.metaKey || event.ctrlKey) return;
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
    rate.textContent = `${tip}Frames a second: ${now60} now, ${Number.isFinite(lowest) ? `${lowest} lowest` : 'lowest still counting'}. Picture quality: ${grove.stats?.tier ?? ''}`;
  };
  requestAnimationFrame(count);

  const show = (): void => {
    document.body.append(panel);
  };
  if (document.body) show();
  else window.addEventListener('DOMContentLoaded', show);

  await import('../../src/main');
};
