// What the game says during the monster pike fight (src/game/pike.ts). No
// browser code, so the tests can read it.

import type { GameEvent } from '../game/game';

type PikeEvent = Extract<GameEvent, { type: 'pike' }>;

/** The line for something the pike did, or null when it needs none. `guarded`: only a hit while it lies spent counts (Hard). */
export const pikeNews = (event: PikeEvent, name: string, guarded: boolean): string | null => {
  switch (event.what) {
    case 'hooked':
      return `${name} is on the line! Reel to fill the gold bar. A full bar is a hit.`;
    case 'away':
      // A line that snapped, or a hook shaken, has just been said, and why.
      return event.told ? null : `${name} got away. Cast in front of its nose again!`;
    case 'dragged':
      return 'It is dragging you in! Swim to the floating log.';
    case 'hit':
      if (event.left <= 0) return null;
      return event.how === 'line' ? `Hit! ${event.left} to go.` : `${name} hit! ${event.left} more to go.`;
    case 'blocked':
    case 'glanced':
      return guarded ? 'It shrugs that off. Hit it when it lies still!' : 'It shrugs that off. Hit it when its jaws are open!';
    case 'phase':
      if (event.phase === 'charge-tell') return 'Its fin is up: it is coming for you. Out of its way, or onto the log!';
      if (event.phase === 'gape') return guarded ? 'Jaws! Step away along the log, then jump on it.' : 'Jaws! Step away, or jump on its head!';
      if (event.phase === 'rest') return 'Now! It lies still: hit it!';
      return null;
    case 'beaten':
      return `${name} is beaten!`;
    case 'reset':
      return `${name} is back to full strength.`;
  }
};

/** The tug of war with a monster, for the bar that fills toward the next hit. */
export interface LineMonster {
  /** How full the bar is, 0 to 1, and how many hits are still to be won on the line. */
  work: number;
  pips: number;
  /** Metres of line it ran off with that are still to be won back (0 for none): until then reeling wins line and no hit. And whether it is running, or about to, in place of thrashing. */
  taken: number;
  bolting: boolean;
  /** Whether the hero is reeling, and how near the line is to going slack (0 to 1). */
  reeling: boolean;
  slack: number;
}

/** What to do right now, over the line's bars. `warn` is false where a line cannot snap (Easy): there, nothing is urgent. */
export const monsterLineWords = (fight: 'calm' | 'tell' | 'thrash', warn: boolean, monster: Pick<LineMonster, 'reeling' | 'slack' | 'taken' | 'bolting'>): string => {
  if (fight === 'thrash' && monster.bolting) return monster.reeling ? 'Let go! It is running' : 'Good! Let it run…';
  if (fight === 'thrash') return !warn ? 'It is thrashing. Wait…' : monster.reeling ? 'Let go! No damage while it thrashes' : 'Good! Let it thrash…';
  if (fight === 'tell' && warn) return monster.bolting ? 'It is about to run! Get ready…' : 'Get ready to let go!';
  if (monster.taken > 0) {
    if (!monster.reeling && monster.slack > 0.35) return 'Reel! It is shaking the hook';
    return `Reel back the line it took: ${Math.ceil(monster.taken)} m`;
  }
  if (monster.reeling) return 'Reeling it in: fill the bar!';
  return monster.slack > 0.35 ? 'Reel! It is shaking the hook' : 'Reel! It is tired';
};

type RescueEvent = Extract<GameEvent, { type: 'rescue' }>;

/** The line for something in a level's rescue (src/game/rescue.ts), or null. */
export const rescueNews = (event: RescueEvent, name: string): string | null => {
  if (event.what === 'rescued') return null;
  if (event.phase === 'paddling') return `${name} is swimming for the dock! Meet him at the end of it.`;
  if (event.phase === 'waiting') return `${name} is waiting under the golden leaf.`;
  return null;
};
