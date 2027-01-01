// What the game says about riding a hill, and what the round button is called
// on one, and about what there is to do on the way down. No browser code.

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

/** A line for something on the way down (course.ts), and how long to show it, or null when there is nothing to say. `first`: the first marmot of the run. */
export const courseNews = (event: Extract<GameEvent, { type: 'course' }>, hero: HeroName, difficulty: Difficulty, first: boolean): { text: string; seconds: number } | null => {
  // Where a hit costs a heart, the line about hearts says it.
  const bump = (text: string): { text: string; seconds: number } | null => (difficulty === 'easy' ? { text, seconds: 1.8 } : null);
  if (event.what === 'gate') return event.row >= 2 ? { text: `${event.row} gates in a row!`, seconds: 1.4 } : null;
  if (event.what === 'missed') return event.row >= 3 ? { text: `Missed one! ${event.row} in a row.`, seconds: 1.6 } : null;
  if (event.what === 'log') return bump('Bump! Jump the logs.');
  if (event.what === 'snowball') return event.did === 'hit' ? bump('Splat!') : null;
  if (event.did === 'sets-off') return first ? { text: difficulty === 'easy' ? 'Marmot on a sled! His snowballs land in the red rings.' : 'Marmot on a sled! Dodge his snowballs.', seconds: 3 } : null;
  if (event.did === 'tires') return { text: `He's out of breath! ${rideMove(hero)} into him!`, seconds: 2 };
  if (event.did === 'beaten') return { text: 'Marmot sent tumbling!', seconds: 2 };
  if (event.did === 'bumped') return bump('Bump!');
  return null;
};

/** A line for the avalanche (avalanche.ts), or null when there is nothing to say. */
export const slideNews = (event: Extract<GameEvent, { type: 'slide' }>, difficulty: Difficulty): { text: string; seconds: number } | null => {
  if (event.what === 'breaks') return { text: difficulty === 'easy' ? 'Avalanche! It’s all right, just keep going!' : 'Avalanche! Don’t stop!', seconds: 2.6 };
  if (event.what === 'near') return difficulty === 'easy' ? null : { text: 'It’s right behind you!', seconds: 1.6 };
  if (event.what === 'spent') return { text: 'You outran it!', seconds: 2.4 };
  return null;
};

/** What a hero sent back to the flags is told. */
export const rideFall = (buried: boolean): string => (buried ? 'The avalanche got you! Back to the flags…' : 'Over the side! Back to the flags…');

/** Said the first time the camera comes round to one side, where steering goes up and down the picture. */
export const viewNews = (kind: 'side' | 'front'): string | null => (kind === 'side' ? 'Steer up and down now. Hit the ramps!' : null);
