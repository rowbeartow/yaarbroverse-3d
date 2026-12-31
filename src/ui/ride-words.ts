// What the game says about riding a hill, and what the round button is called
// on one. No browser code.

import type { Difficulty } from '../game/difficulty';
import type { GameEvent } from '../game/game';
import type { HeroName } from '../game/hero';

/** What each hero's move button does on a hill. */
export const rideMove = (hero: HeroName): string => (hero === 'Yaarbro' ? 'Tuck' : 'Pounce');

/** The controls, said as a ride begins. */
export const rideHint = (hero: HeroName, touch: boolean): string => {
  const move = hero === 'Yaarbro' ? 'to tuck and go faster' : 'to pounce: long, low and fast';
  return touch
    ? `Left thumb steers, and pulls down to slow. Right thumb jumps. ${rideMove(hero)} is above Jump${hero === 'Caputo' ? ', and dives out of a jump' : ''}. Hold a direction in the air for a trick.`
    : `Left and right steer. Down slows. Space jumps. X ${move}${hero === 'Caputo' ? ', or a dive out of a jump' : ''}. In the air, hold a direction for a trick.`;
};

const TIMES = ['', '', 'Double ', 'Triple ', 'Quadruple '];

/** A line for a trick, a missed one or a tree, or null when there is nothing to say. */
export const rideNews = (event: Extract<GameEvent, { type: 'ride' }>, difficulty: Difficulty): string | null => {
  if (event.what === 'trick') return event.times < 2 ? `${event.name}!` : `${TIMES[event.times] ?? `${event.times} times `}${event.name.toLowerCase()}!`;
  if (event.what === 'crash') return 'Not quite round! Let go before you land.';
  // Where a tree costs a heart, the line about hearts says it.
  return difficulty === 'easy' ? 'Bump!' : null;
};
