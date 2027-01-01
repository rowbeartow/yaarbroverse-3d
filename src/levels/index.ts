// THE LEVEL LIST: every level in the game, in the order players see them.
//
// To add a level, make its folder, export its entry from `level.ts` there and
// add it to `LEVELS` below. `docs/adding-a-level.md` has every step. The rule
// tests (`tests/levels.test.ts`) and the bot then run over it automatically.

import { HEROES, type HeroName } from '../game/hero';
import type { LevelEntry } from './entry';
import { BOUNCING_GROVE } from './bouncing-grove/level';
import { COCOLALLA } from './cocolalla/level';
import { PRACTICE_SLOPE } from './practice-slope/level';
import { SANDBOX } from './sandbox/level';
import { SELKIRKS_LEVEL } from './selkirks/level';

export type { LevelEntry, SceneryName } from './entry';

export const LEVELS: readonly LevelEntry[] = [BOUNCING_GROVE, COCOLALLA, SANDBOX];

/**
 * Trials: a level built to judge one thing on, which is not made of footing, so
 * the bot and the rules about footing do not run over it. Each has tests of its
 * own (the practice slope: `tests/ride.test.ts`; the Selkirks, which is being
 * built: `tests/selkirks.test.ts`). Never shown to players, and
 * opened only by its name on the address or by its play page.
 */
export const TRIALS: readonly LevelEntry[] = [PRACTICE_SLOPE, SELKIRKS_LEVEL];

/** The levels players are shown. Development levels are left out. */
export const listedLevels = (): LevelEntry[] => LEVELS.filter((level) => !level.devOnly);

export const findLevel = (id: unknown): LevelEntry | null => [...LEVELS, ...TRIALS].find((level) => level.id === id) ?? null;

/**
 * The level asked for on the address (`?level=sandbox`), or null when the
 * address names none or one that does not exist. This is the only way into a
 * development level.
 */
export const levelFromAddress = (search: string): LevelEntry | null =>
  findLevel(new URLSearchParams(search).get('level'));

/**
 * The cards on the level picker for this address: the levels players are
 * shown, plus a development level when the address names one.
 */
export const shownLevels = (search: string): LevelEntry[] => {
  const asked = levelFromAddress(search);
  return asked?.devOnly ? [...listedLevels(), asked] : listedLevels();
};

/**
 * The heroes a level can be played as: its own list, or all of them when the
 * address asks (`?heroes=all`). That switch is for the browser checks and for
 * looking at a hero on a level that has left them out; no screen offers it.
 */
export const heroesOn = (level: LevelEntry, search = ''): readonly HeroName[] =>
  new URLSearchParams(search).get('heroes') === 'all' ? HEROES : level.heroes;

/** Who plays when a player's own hero is `wanted`: that hero if the level has them (`heroes`), else the level's first. */
export const heroFor = (heroes: readonly HeroName[], wanted: HeroName): HeroName => (heroes.includes(wanted) ? wanted : heroes[0]);
