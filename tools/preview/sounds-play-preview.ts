// The new sounds' play page's own part (look-preview.ts has the rest).
// Built by tools/preview/sounds-play.mjs.
//
// Six places for seven sounds, each set up so its sound is a key press or a
// few seconds away: the game's own rules then do the rest, so what is heard is
// what the game plays, at the loudness it plays it.

import { MONSTER_ID, monsterOf } from '../../src/game/fishing';
import type { Game } from '../../src/game/game';
import { lookPreview } from './look-preview';

const LAKE = 'cocolalla';

/** The dock's scouts and the lake's crocodiles are kept out of it. */
const clearEnemies = (game: Game): void => {
  for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
};

/** The monster pike has the lure in its mouth and waits for the press, for as long as it takes; and again once it is free. */
const pikeBites = (game: Game): void => {
  const { fishing, pike } = game;
  if (!fishing || !pike) return;
  // Easy to hear as often as wanted: it never sulks, and never tires out into the water half.
  pike.sulk = 0;
  if (pike.phase === 'hooked') {
    fishing.work = Math.min(fishing.work, 0.9);
    return;
  }
  const monster = monsterOf(fishing);
  if (pike.phase !== 'lurking' || !monster || fishing.phase === 'lost' || fishing.phase === 'show') return;
  if (fishing.phase !== 'bite') {
    const lure = { out: 15, across: 0 };
    Object.assign(monster, lure, { mood: 'biting' });
    Object.assign(fishing, lure, { phase: 'bite', taker: MONSTER_ID });
  }
  fishing.timer = -1;
};

/** The monster pike is past the line and goes for whoever stands on the floating log, over and over, and never hurts them. */
const pikeCircles = (game: Game, fresh: boolean): void => {
  const { pike } = game;
  if (!pike) return;
  if (fresh) Object.assign(pike, { phase: 'circling', timer: 0 });
  // Only for the moment of a bite: a protected hero flickers.
  if (pike.phase === 'snap' || pike.phase === 'charge' || (pike.phase === 'gape' && pike.timer > 0.5)) game.protectedFor = Math.max(game.protectedFor, 0.1);
  if (pike.phase === 'beaten') return;
  pike.health = Math.max(pike.health, 3);
  // Two seconds between one attack and the next.
  pike.due = Math.min(pike.due, 2);
};

/** The monster pike is beaten and Walblum waits under the golden leaf. */
const walblumWaits = (game: Game): void => {
  Object.assign(game.pike!, { phase: 'beaten', health: 0, timer: 99 });
  Object.assign(game.rescue!, { phase: 'waiting', timer: 0 });
};

await lookPreview({
  level: LAKE,
  places: [
    ['kick', "1. Walblum's kick", 'bouncing-grove', { at: 'bank-2', hero: 'Yaarbro', difficulty: 'normal', note: "Press C to send Walblum. The sound plays as he goes, not as he lands." }],
    ['claw', '2. Claw Slash', 'bouncing-grove', { at: 'bank-2', hero: 'Caputo', difficulty: 'normal', note: 'Press C to send the claw marks.' }],
    ['bite', '3. Pike hooked', LAKE, { at: 'jetty', hero: 'Yaarbro', difficulty: 'hard', note: 'The pike has your lure. Press X to hook it.' }],
    ['snap', '4. Line snaps', LAKE, { at: 'jetty', hero: 'Yaarbro', difficulty: 'hard', note: 'Hold X and keep holding, even when it thrashes. The line snaps within about five seconds. Let go, then hold X again to hear it again.' }],
    ['log', '5. Pike surfacing, then its jaws', LAKE, { at: 'pike-log', hero: 'Yaarbro', difficulty: 'normal', note: 'Stay on the log and listen. The pike comes up beside it, then snaps, every few seconds. It cannot hurt you here.' }],
    ['rescue', '6. The rescue', LAKE, { at: 'dock', hero: 'Yaarbro', difficulty: 'normal', note: 'Hold the right arrow key and walk to Walblum. The chime plays first, then the golden leaf tune.' }],
  ],
  heroes: ['Yaarbro', 'Caputo'],
  kept: 'sounds-play-preview-choice',
  keys: '',
  looks: false,
  ability: true,
  onlyPlaces: true,
  stage: (place, game, fresh) => {
    if (fresh && game.level.fishing) clearEnemies(game);
    if (place === 'bite' || place === 'snap') pikeBites(game);
    else if (place === 'log') pikeCircles(game, fresh);
    else if (place === 'rescue' && fresh) walblumWaits(game);
  },
  first: { place: 'kick', panel: 'open' },
});
