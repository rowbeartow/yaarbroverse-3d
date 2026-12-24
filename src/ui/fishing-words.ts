// What the game says while fishing, and what the round button is called at
// each moment. No browser code, so the tests read it.

import type { FishingEvent, FishingPhase, Species } from '../game/fishing';

export const SPECIES_NAME: Record<Species, string> = { perch: 'Perch', bass: 'Bass', trout: 'Trout', pike: 'Pike' };

/** What else the button's name depends on: a fish at the lure nibbling, and a thrash coming or on that the line must be let run through. */
export interface ButtonMoment {
  nibbling?: boolean;
  letGo?: boolean;
}

/** What the round button does now: its label, or null when it is the hero's own move. */
export const fishingButton = (onSpot: boolean, phase: FishingPhase, moment: ButtonMoment = {}): string | null => {
  if (phase === 'aim') return 'Cast';
  if (phase === 'cast') return 'Wait';
  if (phase === 'wait') return moment.nibbling ? 'Wait' : 'Wind in';
  if (phase === 'bite') return 'Hook!';
  if (phase === 'hooked') return moment.letGo ? 'Let go!' : 'Reel';
  if (phase === 'show' || phase === 'lost') return 'Fish';
  return onSpot ? 'Fish' : null;
};

/** The hint on stepping onto the spot. */
export const fishingHint = (touch: boolean): string => (touch ? 'Press the round button to fish.' : 'Press X to fish.');

/** `easy` is true where a fish hooks itself and the line cannot snap; `biggest`, when a landed fish is the player's biggest of its kind. Returns the words and how long they show, or null. */
export const fishingNews = (event: FishingEvent, touch: boolean, easy: boolean, biggest = false): { text: string; seconds: number } | null => {
  const button = touch ? 'the round button' : 'X';
  const stick = touch ? 'your left thumb' : 'the arrow keys';
  switch (event.what) {
    case 'start':
      return { text: `Move the gold ring with ${stick}. Press ${button} again to cast.`, seconds: 5 };
    case 'plop':
      return { text: `Wait for a bite. Hold ${button} to wind the line in.`, seconds: 3.5 };
    case 'wound':
      return { text: `Move the ring and press ${button} to cast again. Jump to stop fishing.`, seconds: 4 };
    case 'nibble':
      return easy ? null : { text: 'A nibble. Wait for the bobber to go under…', seconds: 1.5 };
    case 'bite':
      return { text: easy ? `A bite! Hold ${button} to reel it in.` : `A bite! Press ${button} now!`, seconds: 2.5 };
    case 'hooked':
      return { text: easy ? `Hooked! Hold ${button} to reel.` : `Hooked! Hold ${button} to reel. Let go when it thrashes.`, seconds: 3.5 };
    case 'tell':
      return easy ? null : { text: `Let go of ${button}! It is about to thrash.`, seconds: 1.5 };
    case 'thrash':
      return easy ? null : { text: 'It is thrashing! Let the line run.', seconds: 1.5 };
    case 'calm':
      return easy ? null : { text: 'It is tiring. Reel!', seconds: 1.5 };
    case 'missed':
      return { text: 'Too slow. It swam off.', seconds: 2.5 };
    case 'scared':
      return { text: 'You scared it off.', seconds: 2.5 };
    case 'snapped':
      return { text: 'Snap! The line broke. Let go while it thrashes.', seconds: 3.5 };
    case 'spooked':
      return {
        text: event.why === 'head' ? 'That landed on its head and frightened it. Cast in front of its nose.' : event.why === 'bump' ? 'Too soon! It only bumped the lure. Wait for the bobber to go under.' : 'Too slow. It let go of the lure.',
        seconds: 3.5,
      };
    case 'unseen':
      return { text: 'It did not see that. Cast in front of its nose.', seconds: 3 };
    case 'bump':
      return { text: 'It bumped the lure. Wait for it…', seconds: 1.5 };
    case 'thrown':
      return { text: 'The line went slack and it shook the hook! Reel whenever it tires.', seconds: 3.5 };
    case 'wasted':
      return easy ? null : { text: 'No damage while it thrashes. Let go!', seconds: 1.5 };
    case 'away':
      return { text: 'It took all the line and got away.', seconds: 3 };
    case 'landed':
      return { text: `${SPECIES_NAME[event.species]}! ${event.size} cm.${biggest ? ' Your biggest yet!' : ''}`, seconds: 3.5 };
    default:
      return null;
  }
};

/** A run's catch in words, most caught first as the kinds are listed: "2 perch, 1 bass". Empty for none. */
export const catchWords = (caught: Partial<Record<Species, number>>): string =>
  (Object.keys(SPECIES_NAME) as Species[])
    .filter((species) => (caught[species] ?? 0) > 0)
    .map((species) => `${caught[species]} ${species}`)
    .join(', ');

/** The end card's note under a run's catch: the biggest fish this run set, or nothing. */
export const biggestWords = (biggest: Partial<Record<Species, number>>): string =>
  (Object.keys(SPECIES_NAME) as Species[])
    .filter((species) => biggest[species] !== undefined)
    .map((species) => `Biggest ${species} yet: ${biggest[species]} cm!`)
    .join(' ');
