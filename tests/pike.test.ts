// The monster pike of Cocolalla Lake (src/game/pike.ts): hooked from the
// jetty as a tug of war, then fought in the water from a floating log. The
// level cannot end until it is beaten, and the regen rule applies.

import { monsterLineWords, pikeNews } from '../src/ui/pike-words';
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../src/game/difficulty';
import { MONSTER_ID, lineTaken, SPECIES, fishingPoint, monsterOf, newFishing, setMonster, stepFishing, type FishingEvent, type FishingInput, type FishingSpot, type FishingState, type MonsterNumbers, MONSTER_HELP } from '../src/game/fishing';
import { Game, IDLE, type GameEvent, type Input } from '../src/game/game';
import { HEROES, MOVE, STEP, type HeroName } from '../src/game/hero';
import { PIKE, lineNumbers, linePips, newPike, pikeOpen, stepPike, strikePike, type Pike, type PikeHero } from '../src/game/pike';
import { SWIM } from '../src/game/swim';
import { LAKE_DIFFICULTY } from '../src/levels/cocolalla/difficulty';
import { buildLake } from '../src/levels/cocolalla/layout';
import { Bot } from './helpers/bot';

// The bot plays the fight in many of these, so this file is a bot run: its tests have the long time limit in tests/bot-runs.ts.

const EACH = DIFFICULTIES.flatMap((difficulty) => HEROES.map((hero) => [difficulty, hero] as const));

/** A game on the lake with the hero on the pier's landing, and the bot to play it. */
const atPier = (difficulty: Difficulty, hero: HeroName = 'Yaarbro'): { game: Game; bot: Bot } => {
  const game = new Game(buildLake(difficulty), difficulty, hero);
  game.startOn('landing');
  return { game, bot: new Bot() };
};

/** Plays with the bot until an event passes `until`, or the seconds run out. Returns every event on the way. */
const botUntil = (game: Game, bot: Bot, until: (event: GameEvent) => boolean, seconds = 200): GameEvent[] => {
  const all: GameEvent[] = [];
  for (let i = 0; i < seconds / STEP && !game.complete; i += 1) {
    game.step(bot.input(game));
    all.push(...game.events);
    if (game.events.some(until)) break;
  }
  return all;
};
const pikeDid = (what: string) => (event: GameEvent): boolean => event.type === 'pike' && event.what === what;
const pikeBegan = (phase: string) => (event: GameEvent): boolean => event.type === 'pike' && event.what === 'phase' && event.phase === phase;
const play = (game: Game, input: Input, seconds: number): GameEvent[] => {
  const all: GameEvent[] = [];
  for (let i = 0; i < seconds / STEP; i += 1) {
    game.step(input);
    all.push(...game.events);
  }
  return all;
};

describe('the monster pike on the lake', () => {
  it.each(DIFFICULTIES)('on %s it circles inside the water a cast can reach, and the floating log lies clear of every cast', (difficulty) => {
    const level = buildLake(difficulty);
    const spot = level.fishing!;
    const pike = level.pike!;
    const pool = level.water!.find((w) => w.id === pike.water)!;
    // Every point of its circle can be cast at.
    for (let a = 0; a < Math.PI * 2; a += 0.2) {
      const x = pike.home.x + Math.sin(a) * pike.circle;
      const z = pike.home.z + Math.cos(a) * pike.circle;
      const out = (x - spot.x) * spot.ahead.x + (z - spot.z) * spot.ahead.z;
      const across = (x - spot.x) * -spot.ahead.z + (z - spot.z) * spot.ahead.x;
      expect(out).toBeGreaterThan(spot.near);
      expect(out).toBeLessThan(spot.far);
      expect(Math.abs(across)).toBeLessThan(spot.halfWidth);
    }
    const log = level.solids.find((s) => s.id === pike.log)!;
    // In the pike's pool, low enough to climb onto, long enough to step clear of a snap, and outside the cast water.
    expect(log.x - log.halfX).toBeGreaterThan(pool.minX);
    expect(log.z - log.halfZ).toBeGreaterThan(pool.minZ);
    expect(log.top - pool.surface).toBeLessThanOrEqual(SWIM.climbHeight);
    expect(log.top - pool.surface).toBeGreaterThan(SWIM.shoreHeight);
    expect(Math.max(log.halfX, log.halfZ) * 2).toBeGreaterThan(2 * (pike.numbers.snapReach + 1) + 1.6);
    const nearestAcross = Math.min(Math.abs(log.x - log.halfX - spot.x), Math.abs(log.x + log.halfX - spot.x));
    expect(nearestAcross).toBeGreaterThan(spot.halfWidth + 1);
    // It is off the route, and nothing but the pike is in that water.
    expect(level.route).not.toContain(log.id);
    expect((level.enemies ?? []).filter((enemy) => enemy.kind !== 'marmot' && enemy.arena.minX < pool.maxX && enemy.arena.maxX > pool.minX && enemy.arena.minZ < pool.maxZ && enemy.arena.maxZ > pool.minZ)).toEqual([]);
    // The fight's doorstep is a checkpoint on every difficulty.
    expect(level.solids.find((s) => s.id === 'landing')!.safe).toBe(true);
  });

  it('Easy needs no precise timing, and each difficulty is harder than the last', () => {
    const { easy, normal, hard } = LAKE_DIFFICULTY;
    expect(easy.fishing.snap).toBe(Infinity);
    expect(easy.fishing.biteWindow).toBe(Infinity);
    expect(easy.pike.guarded).toBe(false);
    expect(easy.pike.aimLine).toBe(true);
    expect(easy.pike.snapTell).toBeGreaterThanOrEqual(2);
    expect(easy.pike.rest).toBeGreaterThanOrEqual(4);
    // Nothing on the line is lost by holding the button all the way, or by letting it go.
    expect(easy.pike.line).toMatchObject({ run: 0, drain: 0, snap: Infinity, slack: Infinity, biteWindow: Infinity, wary: false });
    for (const [gentle, tough] of [[easy, normal], [normal, hard]] as const) {
      expect(tough.pike.health).toBeGreaterThan(gentle.pike.health);
      expect(tough.pike.snapTell).toBeLessThan(gentle.pike.snapTell);
      expect(tough.pike.rest).toBeLessThan(gentle.pike.rest);
      expect(tough.pike.chargeSpeed).toBeGreaterThan(gentle.pike.chargeSpeed);
      expect(tough.pike.snapReach).toBeGreaterThan(gentle.pike.snapReach);
      // And on the line: quicker to break free, and harder to tempt.
      expect(tough.pike.line.snap).toBeLessThan(gentle.pike.line.snap);
      expect(tough.pike.line.slack).toBeLessThan(gentle.pike.line.slack);
      expect(tough.pike.line.drain).toBeGreaterThan(gentle.pike.line.drain);
      expect(tough.pike.line.biteWindow).toBeLessThan(gentle.pike.line.biteWindow);
      expect(tough.pike.line.sight).toBeLessThanOrEqual(gentle.pike.line.sight);
      expect(tough.pike.line.bumps[1]).toBeGreaterThan(gentle.pike.line.bumps[1]);
      expect(tough.pike.line.wary).toBe(true);
    }
    // On Normal and Hard it always gets its snap in first, and a hit sends it off at once.
    expect([easy.pike.guarded, normal.pike.guarded, hard.pike.guarded]).toEqual([false, true, true]);
    expect([easy.pike.flees, normal.pike.flees, hard.pike.flees]).toEqual([false, true, true]);
    // The opening is short, and still long enough to see it, run and jump (see the slow player below).
    expect(normal.pike.rest).toBeLessThanOrEqual(2);
    expect(hard.pike.rest).toBeGreaterThanOrEqual(1.6);
    // More than half of its pips go on the line where the line is a fight, and 2, 3 and 4 are left for the water.
    for (const [difficulty, wet] of [['easy', 2], ['normal', 3], ['hard', 4]] as const) {
      const { pike } = LAKE_DIFFICULTY[difficulty];
      expect(pike.health - linePips(pike)).toBe(wet);
      expect(pike.line.tell).toBeGreaterThanOrEqual(0.8);
    }
    expect(easy.pike.line.bolt).toBe(0);
    expect(hard.pike.line.boltRun).toBeGreaterThan(normal.pike.line.boltRun);
  });
});

describe('the tug of war', () => {
  const NOTHING: FishingInput = { button: false, out: 0, across: 0 };
  const BUTTON: FishingInput = { ...NOTHING, button: true };
  const numbersOn = (difficulty: Difficulty): MonsterNumbers => {
    return lineNumbers(LAKE_DIFFICULTY[difficulty].pike);
  };
  /** The monster hooked, about 16 m out, on a difficulty. */
  const hooked = (difficulty: Difficulty): { state: FishingState; spot: FishingSpot } => {
    const spot = buildLake(difficulty).fishing!;
    const state = newFishing(spot);
    setMonster(state, numbersOn(difficulty), 17, 0);
    monsterOf(state)!.heading = Math.PI;
    // The lure is put on its nose by hand, and it takes it.
    Object.assign(state, { phase: 'wait', out: 16, across: 0, timer: 0 });
    for (let i = 0; i < 8 / STEP && state.phase !== 'bite'; i += 1) stepFishing(state, spot, NOTHING, true, STEP);
    expect(state.taker).toBe(MONSTER_ID);
    stepFishing(state, spot, BUTTON, true, STEP);
    expect(state.phase).toBe('hooked');
    return { state, spot };
  };
  /** Plays the line with `choose` deciding the button each step, until something in `stop` happens. */
  const pull = (state: FishingState, spot: FishingSpot, choose: () => boolean, stop: Array<FishingEvent['what']>, seconds = 120): FishingEvent[] => {
    const all: FishingEvent[] = [];
    for (let i = 0; i < seconds / STEP; i += 1) {
      const events = stepFishing(state, spot, choose() ? BUTTON : NOTHING, true, STEP);
      all.push(...events);
      if (events.some((event) => stop.includes(event.what))) break;
    }
    return all;
  };

  it('takes the lure before any other fish, and is never landed', () => {
    const { state, spot } = hooked('normal');
    const events = pull(state, spot, () => state.fight !== 'thrash', ['dragged', 'landed', 'snapped']);
    expect(events.some((event) => event.what === 'landed')).toBe(false);
    expect(events[events.length - 1]).toEqual({ what: 'dragged' });
  });

  it('tiring: reeling fills the bar, a full bar is a hit, and on Easy it is always angry at once', () => {
    const { state, spot } = hooked('easy');
    const start = state.line;
    let reeled = 0;
    let most = 0;
    const events = pull(state, spot, () => {
      const reel = state.fight !== 'thrash';
      if (reel) reeled += STEP;
      most = Math.max(most, state.work);
      return reel;
    }, ['pip']);
    expect(most).toBeGreaterThan(0.95);
    expect(reeled).toBeCloseTo(numbersOn('easy').fill, 1);
    expect(events.find((event) => event.what === 'pip')).toEqual({ what: 'pip', left: numbersOn('easy').pips - 1 });
    // The bar starts again, the next thing is a warning, and the pike is that much nearer.
    expect(state.work).toBe(0);
    expect(state.fight).toBe('tell');
    expect(events[events.length - 1].what).toBe('tell');
    expect(start - state.line).toBeGreaterThan(0.8);
  });

  it('on Normal a thrash can come at any moment, not only after a hit, and always with a warning; two hits never go by without one', () => {
    let midway = 0;
    let after = 0;
    let running = 0;
    const counts = new Set<number>();
    for (let k = 0; k < 60; k += 1) {
      const { state, spot } = hooked('normal');
      state.seed = k * 7919;
      let told = 99;
      let hits = 0;
      let sinceHit = 99;
      let thrashes = 0;
      let doubled = false;
      let last = '';
      for (let i = 0; i < 60 / STEP && state.phase === 'hooked'; i += 1) {
        told += STEP;
        sinceHit += STEP;
        for (const { what } of stepFishing(state, spot, state.fight !== 'thrash' ? BUTTON : NOTHING, true, STEP)) {
          if (what === 'pip') {
            hits += 1;
            sinceHit = 0;
            expect(hits).toBeLessThanOrEqual(2);
          }
          // What it has given warning of always comes, even when a hit lands in between.
          if (what === 'tell' || what === 'calm') expect(last).not.toBe('tell');
          if (what === 'tell') {
            doubled ||= last === 'thrash';
            told = 0;
          }
          if (what === 'thrash') {
            expect(told).toBeGreaterThanOrEqual(numbersOn('normal').tell * 0.8 - 0.05);
            if (sinceHit < numbersOn('normal').tell) after += 1;
            else midway += 1;
            thrashes += 1;
            hits = 0;
          }
          if (what !== 'pip') last = what;
        }
      }
      if (doubled) running += 1;
      counts.add(thrashes);
    }
    expect(midway / (midway + after)).toBeGreaterThan(0.35);
    expect(after).toBeGreaterThan(10);
    expect(running).toBeGreaterThan(5);
    expect(counts.size).toBeGreaterThan(2);
  });

  it('nothing is won while it thrashes: the bar never fills, and what is in it is kept by letting go and lost by reeling', () => {
    for (const difficulty of ['normal', 'hard'] as const) {
        for (const reeling of [false, true]) {
          const { state, spot } = hooked(difficulty);
          Object.assign(state, { fight: 'thrash', fightFor: 1.1, fightLasts: 1.1, work: 0.6, strain: 0, walkFor: 0, told: false });
          const all: FishingEvent[] = [];
          for (let i = 0; i < 0.6 / STEP; i += 1) all.push(...stepFishing(state, spot, reeling ? BUTTON : NOTHING, true, STEP));
          expect(state.phase).toBe('hooked');
          if (reeling) expect(state.work).toBeLessThan(0.55);
          else expect(state.work).toBe(0.6);
          // Said once, so the player is told why nothing happens.
          expect(all.filter((event) => event.what === 'wasted')).toHaveLength(reeling ? 1 : 0);
        }
    }
  });

  it('on Normal and Hard a line left slack while it tires lets it shake the hook; on Easy never', () => {
    for (const difficulty of DIFFICULTIES) {
      const { state, spot } = hooked(difficulty);
      Object.assign(state, { fight: 'calm', fightFor: 10, fightLasts: 10 });
      const events = pull(state, spot, () => false, ['thrown'], 8);
      const slack = numbersOn(difficulty).slack;
      if (slack === Infinity) expect(events).toEqual([]);
      else {
        expect(events[events.length - 1]).toEqual({ what: 'thrown' });
        expect(monsterOf(state)?.mood).toBe('idle');
        // Long enough to see that it tires and take the button up again.
        expect(slack).toBeGreaterThanOrEqual(0.35 * 3);
      }
    }
  });

  it('while it is fought every other fish hides, and none takes a lure', () => {
    const { state, spot } = hooked('normal');
    state.scatter = true;
    pull(state, spot, () => false, [], 1.5);
    expect(state.hidden).toBe(1);
    state.scatter = false;
    pull(state, spot, () => false, [], 1.5);
    expect(state.hidden).toBe(0);
  });

  it('thrashing: it warns, then thrashes; a line let run gives line back and holds', () => {
    const { state, spot } = hooked('normal');
    const events = pull(state, spot, () => state.fight !== 'thrash', ['thrash']);
    expect(events.map((event) => event.what)).toContain('tell');
    const before = state.line;
    pull(state, spot, () => false, ['calm']);
    expect(state.line).toBeGreaterThan(before);
    expect(state.strain).toBe(0);
    expect(state.phase).toBe('hooked');
  });

  it.each(['normal', 'hard'] as const)('on %s the line snaps when it is reeled through the thrashes', (difficulty) => {
    const { state, spot } = hooked(difficulty);
    const events = pull(state, spot, () => true, ['snapped', 'dragged']);
    expect(events[events.length - 1]).toEqual({ what: 'snapped' });
    // It is still in the water, to be cast at again.
    expect(monsterOf(state)?.mood).toBe('idle');
  });

  it('on Easy the line cannot snap: holding the button the whole time brings it in', () => {
    const { state, spot } = hooked('easy');
    const events = pull(state, spot, () => true, ['snapped', 'dragged']);
    expect(events[events.length - 1]).toEqual({ what: 'dragged' });
    expect(events.filter((event) => event.what === 'pip')).toHaveLength(numbersOn('easy').pips);
  });

  it.each(DIFFICULTIES)('on %s a player who sees each thrash 0.35 s late still wins the tug of war, with the line whole', (difficulty) => {
    const { state, spot } = hooked(difficulty);
    const late = Math.round(0.35 / STEP);
    const seen: Array<FishingState['fight']> = [];
    const events = pull(state, spot, () => (seen.push(state.fight), seen[Math.max(0, seen.length - 1 - late)] !== 'thrash'), ['dragged', 'snapped', 'away']);
    expect(events[events.length - 1]).toEqual({ what: 'dragged' });
  });

  it.each(DIFFICULTIES)('on %s it lasts a good few seconds, and takes exactly the pips that go on the line', (difficulty) => {
    const { state, spot } = hooked(difficulty);
    let steps = 0;
    const events = pull(state, spot, () => ((steps += 1), state.fight !== 'thrash'), ['dragged']);
    expect(events.filter((event) => event.what === 'pip')).toHaveLength(LAKE_DIFFICULTY[difficulty].pike.hits);
    expect(steps * STEP).toBeGreaterThan(5);
    expect(steps * STEP).toBeLessThan(75);
  });

  it('played well it lasts about half a minute on Normal and longer on Hard, never the ten seconds it was; on Easy it stays short', () => {
    const middle = (difficulty: Difficulty): { middle: number; least: number } => {
      const times: number[] = [];
      for (let k = 0; k < 60; k += 1) {
        const { state, spot } = hooked(difficulty);
        state.seed = k * 7919;
        const seen: Array<FishingState['fight']> = [];
        let steps = 0;
        // Seen a quarter of a second late.
        const events = pull(state, spot, () => ((steps += 1), seen.push(state.fight), seen[Math.max(0, seen.length - 16)] !== 'thrash'), ['dragged', 'snapped', 'thrown'], 200);
        expect(events[events.length - 1].what).toBe('dragged');
        times.push(steps * STEP);
      }
      times.sort((a, b) => a - b);
      return { middle: times[30], least: times[0] };
    };
    const [easy, normal, hard] = DIFFICULTIES.map(middle);
    expect(easy.middle).toBeLessThan(12);
    expect(normal.middle).toBeGreaterThan(24);
    expect(normal.middle).toBeLessThan(36);
    expect(normal.least).toBeGreaterThan(15);
    expect(hard.middle).toBeGreaterThan(normal.middle + 6);
    expect(hard.middle).toBeLessThan(55);
  });

  it('it runs for open water with the line: let go of, it gets away with metres of it, and only once they are reeled back does reeling count again', () => {
    for (const difficulty of ['normal', 'hard'] as const) {
      const { state, spot } = hooked(difficulty);
      Object.assign(state, { fight: 'thrash', bolting: true, fightFor: 1.6, fightLasts: 1.6, work: 0.5, ran: 0 });
      const before = state.line;
      pull(state, spot, () => false, ['calm', 'tell']);
      expect(lineTaken(state)).toBe(true);
      expect(state.ran).toBeGreaterThan(3);
      expect(state.line).toBeGreaterThan(before + 1.5);
      expect(state.work).toBe(0.5);
      // Reeling: first the line, and the bar waits.
      Object.assign(state, { fight: 'calm', fightFor: 20, fightLasts: 20, bolting: false });
      const back = pull(state, spot, () => (expect(state.work).toBe(0.5), true), ['taut'], 6);
      expect(back[back.length - 1]).toEqual({ what: 'taut' });
      expect(lineTaken(state)).toBe(false);
      pull(state, spot, () => true, [], 0.3);
      expect(state.work).toBeGreaterThan(0.55);
      // Reeled through, a run breaks the line as a thrash does.
      Object.assign(state, { fight: 'thrash', bolting: true, fightFor: 5, fightLasts: 5, strain: 0 });
      const held = pull(state, spot, () => true, ['snapped'], 3);
      expect(held[held.length - 1]).toEqual({ what: 'snapped' });
    }
  });

  it('what the words over the line say: let go of a run, and how much line is still to be won back', () => {
    const on = { reeling: true, slack: 0, taken: 0, bolting: false };
    expect(monsterLineWords('tell', true, { ...on, bolting: true })).toMatch(/about to run/);
    expect(monsterLineWords('thrash', true, { ...on, bolting: true })).toMatch(/^Let go!/);
    expect(monsterLineWords('thrash', true, { ...on, bolting: true, reeling: false })).toMatch(/^Good!/);
    expect(monsterLineWords('calm', true, { ...on, taken: 3.2 })).toBe('Reel back the line it took: 4 m');
    expect(monsterLineWords('calm', true, on)).toMatch(/fill the bar/);
  });
});

describe('tempting it', () => {
  const NOTHING: FishingInput = { button: false, out: 0, across: 0 };
  /** The monster 16 m out, heading to the right, and a lure that lands `ahead` metres in front of it and `aside` further out. */
  const cast = (difficulty: Difficulty, ahead: number, aside = 0): { state: FishingState; spot: FishingSpot; events: FishingEvent[] } => {
    const spot = { ...buildLake(difficulty).fishing!, keepOff: undefined };
    const state = newFishing(spot);
    setMonster(state, lineNumbers(LAKE_DIFFICULTY[difficulty].pike), 16, 0);
    monsterOf(state)!.heading = Math.PI / 2;
    Object.assign(state, { phase: 'cast', out: 16 + aside, across: ahead, timer: 1 });
    return { state, spot, events: stepFishing(state, spot, NOTHING, true, STEP) };
  };
  const wait = (state: FishingState, spot: FishingSpot, seconds: number, until: FishingEvent['what'][], press: (event: FishingEvent | undefined) => boolean = () => false): FishingEvent[] => {
    const all: FishingEvent[] = [];
    for (let i = 0; i < seconds / STEP; i += 1) {
      const events = stepFishing(state, spot, { ...NOTHING, button: press(all[all.length - 1]) }, true, STEP);
      all.push(...events);
      if (events.some((event) => until.includes(event.what))) break;
    }
    return all;
  };

  it.each(['normal', 'hard'] as const)('on %s it takes a lure in front of its nose, and not one behind it or on its head', (difficulty) => {
    const front = cast(difficulty, 2);
    expect(wait(front.state, front.spot, 6, ['bite']).some((event) => event.what === 'bite')).toBe(true);
    expect(front.state.taker).toBe(MONSTER_ID);
    const behind = cast(difficulty, -2);
    expect(behind.events).toContainEqual({ what: 'unseen' });
    expect(behind.state.taker).not.toBe(MONSTER_ID);
    const head = cast(difficulty, 0.5);
    expect(head.events).toContainEqual({ what: 'spooked', why: 'head' });
    expect(head.state.taker).not.toBe(MONSTER_ID);
  });

  it('on Easy it takes any lure near it, wherever it faces', () => {
    for (const ahead of [2, 0.5, -2]) {
      const { state, spot } = cast('easy', ahead);
      expect(wait(state, spot, 6, ['bite']).map((event) => event.what)).toEqual(['bite']);
    }
  });

  it('on Hard it bumps the lure before it takes it: a press on a bump frightens it, and so does a bite let go by', () => {
    const early = cast('hard', 2);
    const told = wait(early.state, early.spot, 8, ['spooked', 'bite'], (event) => event?.what === 'bump');
    expect(told.slice(-2)).toEqual([{ what: 'bump' }, { what: 'spooked', why: 'bump' }]);
    const late = cast('hard', 2);
    expect(wait(late.state, late.spot, 10, ['spooked']).slice(-1)).toEqual([{ what: 'spooked', why: 'late' }]);
  });

  it('nothing in the water goes through Walblum\'s log: not the ring, not a fish, not the pike on the line or in a charge', () => {
    for (const difficulty of DIFFICULTIES) {
      const { game, bot } = atPier(difficulty);
      const spot = game.level.fishing!;
      const home = game.level.pike!.home;
      const off = spot.keepOff!;
      const middle = fishingPoint(spot, off.out, off.across);
      expect(Math.hypot(middle.x - home.x, middle.z - home.z)).toBeLessThan(0.01);
      for (let i = 0; i < 150 / STEP && game.pike!.phase !== 'beaten'; i += 1) {
        game.step(bot.input(game));
        expect(Math.hypot(game.pike!.x - home.x, game.pike!.z - home.z)).toBeGreaterThan(off.radius - 0.15);
        for (const fish of game.fishing!.fish) if (!fish.monster && fish.mood !== 'landed') expect(Math.hypot(fish.out - off.out, fish.across - off.across)).toBeGreaterThan(off.radius - 0.15);
      }
      // And the small fish keep out of the pike's round.
      for (const species of SPECIES) expect(spot.numbers.species[species].zone[1] + 1.2).toBeLessThan(off.out - game.level.pike!.circle);
    }
  });
});

describe('hooked from the jetty', () => {
  it('the ring first shows clear of the pike: a first cast, made without moving it, is never a cast at the monster, even with help', () => {
    for (const difficulty of DIFFICULTIES) {
      const level = buildLake(difficulty);
      const spot = level.fishing!;
      const state = newFishing(spot);
      const home = level.pike!.home;
      const out = (home.x - spot.x) * spot.ahead.x + (home.z - spot.z) * spot.ahead.z;
      const across = (home.x - spot.x) * -spot.ahead.z + (home.z - spot.z) * spot.ahead.x;
      const nearest = Math.hypot(out - state.aimOut, across - state.aimAcross) - level.pike!.circle;
      expect(nearest).toBeGreaterThan(MONSTER_HELP);
      expect(nearest).toBeGreaterThan(spot.numbers.notice);
    }
  });

  it('a cast at its shadow hooks it, and the dock\'s scouts run off', () => {
    const { game, bot } = atPier('hard');
    expect(game.enemies.filter((enemy) => enemy.spot.id.startsWith('scout-dock')).length).toBe(2);
    botUntil(game, bot, pikeDid('hooked'));
    expect(game.pike!.phase).toBe('hooked');
    expect(game.fishing!.taker).toBe(MONSTER_ID);
    for (const enemy of game.enemies) if (enemy.spot.id.startsWith('scout-dock')) expect(enemy.phase).toBe('defeated');
  });

  it('a snapped line lets it go at full health, and it can be hooked again', () => {
    const { game, bot } = atPier('normal');
    botUntil(game, bot, pikeDid('hit'));
    expect(game.pike!.health).toBe(LAKE_DIFFICULTY.normal.pike.health - 1);
    // Reel through everything until the line goes.
    const events = play(game, { ...IDLE, move: true }, 30);
    expect(events.some((event) => event.type === 'fishing' && event.what === 'snapped')).toBe(true);
    expect(events).toContainEqual({ type: 'pike', id: 'monster-pike', what: 'away', told: true });
    expect(events).toContainEqual({ type: 'pike', id: 'monster-pike', what: 'reset', healed: true });
    expect(game.pike!.phase).toBe('lurking');
    expect(game.pike!.health).toBe(LAKE_DIFFICULTY.normal.pike.health);
    botUntil(game, bot, pikeDid('hooked'));
    expect(game.pike!.phase).toBe('hooked');
  });

  it.each(EACH)('on %s as %s, its pips on the line gone, it drags the hero off the jetty into the lake', (difficulty, hero) => {
    const { game, bot } = atPier(difficulty, hero);
    botUntil(game, bot, pikeDid('dragged'));
    expect(game.pike!.phase).toBe('dragging');
    expect(game.pike!.health).toBe(LAKE_DIFFICULTY[difficulty].pike.health - LAKE_DIFFICULTY[difficulty].pike.hits);
    expect(game.fishing!.phase).toBe('off');
    // Whatever the stick says, the hero goes in, clear of the jetty and short of the pike's log.
    const events = play(game, { moveX: 0, moveZ: 1, jump: true }, 1.5);
    expect(events.some((event) => event.type === 'splash')).toBe(true);
    expect(game.swimming).toBe(true);
    expect(game.waterId).toBe(game.level.pike!.water);
    expect(game.heartsLost).toBe(0);
    const spot = game.level.fishing!;
    expect(spot.z - game.z).toBeGreaterThan(4);
  });
});

describe('the water half', () => {
  /** The pike and a hero for its own rules, with nothing else about. */
  const alone = (difficulty: Difficulty): { pike: Pike; log: { x: number; z: number; halfX: number; halfZ: number }; hero: PikeHero; top: number } => {
    const level = buildLake(difficulty);
    const pike = newPike(level.pike!);
    pike.phase = 'circling';
    const log = level.solids.find((s) => s.id === level.pike!.log)!;
    return { pike, log, top: log.top, hero: { x: log.x, y: log.top, z: log.z, vx: 0, vy: 0, vz: 0, bodyHeight: MOVE.bodyHeight, striking: false, pouncing: 0 } };
  };
  const stepUntil = (pike: Pike, step: () => ReturnType<typeof stepPike>, phase: string, seconds = 30): ReturnType<typeof stepPike>[] => {
    const all = [];
    for (let i = 0; i < seconds / STEP; i += 1) {
      const outcome = step();
      all.push(outcome);
      if (outcome.entered.includes(phase as Pike['phase'])) break;
    }
    expect(pike.phase).toBe(phase);
    return all;
  };

  it.each(DIFFICULTIES)('on %s it circles its log, then charges a swimmer along a fixed line, after a warning', (difficulty) => {
    const { pike, log, hero } = alone(difficulty);
    const n = pike.spot.numbers;
    // A swimmer in the open, who does not move.
    Object.assign(hero, { x: pike.spot.home.x, z: pike.spot.home.z + pike.spot.circle + 6, y: pike.spot.surface - SWIM.float });
    const step = () => stepPike(pike, hero, 'water', log, MOVE.bodyRadius, hero.y, true, STEP);
    let waited = 0;
    stepUntil(pike, () => ((waited += STEP), step()), 'charge-tell');
    expect(waited).toBeGreaterThan(n.wait[0] - 0.1);
    // While it circles it keeps to its circle.
    expect(Math.hypot(pike.x - pike.spot.home.x, pike.z - pike.spot.home.z)).toBeLessThan(pike.spot.circle + 1);
    const aimed = { ...pike.target };
    let told = 0;
    stepUntil(pike, () => ((told += STEP), step()), 'charge');
    expect(told).toBeCloseTo(n.chargeTell, 1);
    expect(pike.target).toEqual(aimed);
    // It comes straight through where the swimmer is, and that hurts.
    const charge = stepUntil(pike, step, 'circling');
    expect(charge.some((outcome) => outcome.hurt)).toBe(true);
  });

  it('a swimmer who gets out of the line of a charge is not touched', () => {
    const { pike, log, hero } = alone('hard');
    Object.assign(hero, { x: pike.spot.home.x, z: pike.spot.home.z + pike.spot.circle + 6, y: pike.spot.surface - SWIM.float });
    const step = () => stepPike(pike, hero, 'water', log, MOVE.bodyRadius, hero.y, true, STEP);
    stepUntil(pike, step, 'charge-tell');
    // Sideways off the line, as fast as a hero swims, for as long as the warning lasts.
    const lx = pike.target.x - pike.from.x;
    const lz = pike.target.z - pike.from.z;
    const length = Math.hypot(lx, lz);
    const charge = stepUntil(pike, () => {
      hero.x += (lz / length) * SWIM.surfaceSpeed * STEP;
      hero.z += (-lx / length) * SWIM.surfaceSpeed * STEP;
      return step();
    }, 'circling');
    expect(charge.some((outcome) => outcome.hurt)).toBe(false);
  });

  it.each(DIFFICULTIES)('on %s it comes up beside the log with its jaws open, snaps at where the hero stood, and then lies spent', (difficulty) => {
    const { pike, log, hero } = alone(difficulty);
    const n = pike.spot.numbers;
    const step = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, true, STEP);
    stepUntil(pike, step, 'gape');
    // Right beside the log, level with the hero: on the side its own log lies, or on Normal on either.
    expect(Math.abs(pike.z - hero.z)).toBeLessThan(0.1);
    expect(Math.abs(pike.x - log.x) - log.halfX).toBeCloseTo(PIKE.beside, 1);
    if (!n.sides) expect(Math.sign(pike.x - log.x)).toBe(Math.sign(pike.spot.home.x - log.x));
    expect(pike.target).toMatchObject({ x: hero.x, z: hero.z });
    let told = 0;
    const tell = stepUntil(pike, () => ((told += STEP), step()), 'snap');
    expect(told).toBeCloseTo(n.snapTell, 1);
    // A hero who stood still is bitten.
    expect(tell[tell.length - 1].hurt).toBeDefined();
    stepUntil(pike, step, 'rest');
    let spent = 0;
    stepUntil(pike, () => ((spent += STEP), step()), 'circling');
    expect(spent).toBeCloseTo(n.rest, 1);
  });

  it.each(DIFFICULTIES)('on %s a hero who steps along the log, clear of where the jaws are aimed, is not bitten', (difficulty) => {
    const { pike, log, hero } = alone(difficulty);
    const n = pike.spot.numbers;
    const step = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, true, STEP);
    stepUntil(pike, step, 'gape');
    // At a walk, along the log, for no longer than the warning lasts.
    const clear = n.snapReach + 0.3;
    expect(clear / MOVE.walkSpeed).toBeLessThan(n.snapTell * 0.75);
    const tell = stepUntil(pike, () => {
      if (Math.abs(hero.z - pike.target.z) < clear) hero.z += MOVE.walkSpeed * STEP;
      return step();
    }, 'snap');
    expect(tell.some((outcome) => outcome.hurt)).toBe(false);
    expect(hero.z).toBeLessThan(log.z + log.halfZ);
  });

  it('on Normal nobody can count it out: the waits differ, it comes up on both sides, and now and then it snaps twice, each time with its full warning', () => {
    const { pike, log, hero } = alone('normal');
    const n = pike.spot.numbers;
    const waits: number[] = [];
    const sides = new Set<number>();
    const snaps: number[] = [];
    let since = 0;
    let gaped = 0;
    let up = 0;
    for (let i = 0; i < 400 / STEP; i += 1) {
      since += STEP;
      gaped += STEP;
      for (const phase of stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP).entered) {
        if (phase === 'circling') since = 0;
        if (phase === 'rising' && !pike.snapped) waits.push(since);
        if (phase === 'gape') {
          gaped = 0;
          sides.add(Math.sign(pike.x - log.x));
        }
        if (phase === 'snap') {
          up += 1;
          expect(gaped).toBeCloseTo(n.snapTell, 1);
        }
        if (phase === 'rest') {
          snaps.push(up);
          up = 0;
        }
      }
    }
    expect(waits.length).toBeGreaterThan(20);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(n.wait[0] - 0.1);
    expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(2);
    expect([...sides].sort()).toEqual([-1, 1]);
    expect(new Set(snaps)).toEqual(new Set([1, 2]));
  });

  it('a hit counts while it lies spent; on Easy from the moment its jaws open; on Normal and Hard not before', () => {
    for (const difficulty of DIFFICULTIES) {
      const { pike, log, hero } = alone(difficulty);
      const step = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP);
      stepUntil(pike, step, 'gape');
      expect(pikeOpen(pike), difficulty).toBe(difficulty === 'easy');
      stepUntil(pike, step, 'rest');
      expect(pikeOpen(pike), difficulty).toBe(true);
      stepUntil(pike, step, 'circling');
      expect(pikeOpen(pike), difficulty).toBe(false);
      expect(strikePike(pike, 1, 0)).toBeNull();
    }
  });

  it.each(['stomp', 'roll', 'pounce'] as const)('a %s on it while it lies spent takes a pip and staggers it', (how) => {
    const { pike, log, hero } = alone('hard');
    const idle = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP);
    stepUntil(pike, idle, 'rest');
    const before = pike.health;
    // Onto it: from above, or into its side with the hero's own move.
    Object.assign(hero, { x: pike.x - (how === 'stomp' ? 0 : PIKE.radius), z: pike.z, vx: how === 'stomp' ? 0 : 9 });
    if (how === 'stomp') Object.assign(hero, { y: pike.y + PIKE.halfHeight - 0.02, vy: -6 });
    else Object.assign(hero, { y: pike.y, striking: true, pouncing: how === 'pounce' ? 0.1 : 0 });
    const outcome = stepPike(pike, hero, 'away', log, MOVE.bodyRadius, how === 'stomp' ? pike.y + PIKE.halfHeight + 0.2 : hero.y, false, STEP);
    expect(outcome.struck).toBe(how);
    expect(pike.health).toBe(before - 1);
    expect(pike.phase).toBe('stagger');
    // And it cannot be hit again until it has been round and come up once more.
    expect(strikePike(pike, 1, 0)).toBeNull();
  });

  it.each(['normal', 'hard'] as const)('on %s a hit sends it straight down and away: it never hangs about for a second one', (difficulty) => {
    const { pike, log, hero } = alone(difficulty);
    const idle = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP);
    stepUntil(pike, idle, 'rest');
    const from = { x: pike.x, z: pike.z };
    expect(strikePike(pike, 0, 1)).toBe('stagger');
    // The gold is over with the hit, and it is under the water within a third of a second.
    expect(pikeOpen(pike)).toBe(false);
    for (let i = 0; i < 0.3 / STEP; i += 1) idle();
    expect(pike.y + PIKE.halfHeight).toBeLessThan(pike.spot.surface - 0.3);
    // A second later it is metres off, and nowhere on the way does a hit count.
    for (let i = 0; i < 0.8 / STEP; i += 1) {
      idle();
      expect(pikeOpen(pike)).toBe(false);
    }
    expect(Math.hypot(pike.x - from.x, pike.z - from.z)).toBeGreaterThan(3);
  });

  it.each(DIFFICULTIES)('on %s a player who takes 0.8 of a second to see the gold still gets a hit in every opening, and only ever one', (difficulty) => {
    const level = buildLake(difficulty);
    const game = new Game(level, difficulty, 'Yaarbro');
    game.startOn('landing');
    const pike = game.pike!;
    const n = pike.spot.numbers;
    const log = level.solids.find((s) => s.id === pike.spot.log)!;
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
    Object.assign(game, { x: log.x, z: log.z, y: log.top, vx: 0, vy: 0, vz: 0 });
    Object.assign(pike, { phase: 'dragging', timer: 0, health: n.health - linePips(n) });
    const bot = new Bot();
    Object.assign(bot.pike_, { engaged: true, late: 0.8 });
    let openings = 0;
    let hits = 0;
    let was = false;
    for (let i = 0; i < 90 / STEP && pike.phase !== 'beaten'; i += 1) {
      const { health } = pike;
      game.step(bot.input(game));
      const open = pikeOpen(pike);
      if (open && !was) openings += 1;
      if (pike.health < health) hits += 1;
      was = open;
    }
    expect(pike.phase).toBe('beaten');
    expect(hits).toBe(n.health - linePips(n));
    expect(openings).toBe(hits);
    expect(game.heartsLost).toBe(0);
  });

  it('on Normal and Hard a landing on it while its jaws are open bounces off', () => {
    for (const difficulty of ['normal', 'hard'] as const) {
    const { pike, log, hero } = alone(difficulty);
    stepUntil(pike, () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP), 'gape');
    const before = pike.health;
    Object.assign(hero, { x: pike.x, z: pike.z, y: pike.y + PIKE.halfHeight - 0.02, vy: -6 });
    const outcome = stepPike(pike, hero, 'away', log, MOVE.bodyRadius, pike.y + PIKE.halfHeight + 0.2, false, STEP);
    expect(outcome.blocked).toBe(true);
    expect(pike.health).toBe(before);
    }
  });

  it('a roll or a pounce into it while no hit counts does nothing, and says so once a touch', () => {
    const { pike, log, hero } = alone('hard');
    const idle = () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP);
    // Its jaws are open: on Hard no hit counts yet.
    stepUntil(pike, idle, 'gape');
    const before = { health: pike.health, phase: pike.phase, x: pike.x, z: pike.z };
    Object.assign(hero, { x: pike.x - PIKE.radius, z: pike.z, y: pike.y, vx: 9, striking: true });
    const into = () => stepPike(pike, hero, 'away', log, MOVE.bodyRadius, hero.y, false, STEP);
    const first = into();
    expect(first.glanced).toBe(true);
    expect(first.struck).toBeUndefined();
    expect(first.blocked).toBeUndefined();
    // Nothing happened to it, and the same touch is not reported again.
    expect(pike).toMatchObject(before);
    expect(into().glanced).toBeUndefined();
    expect(into().glanced).toBeUndefined();
    // Off it and into it again: a new touch.
    hero.x = pike.x - 20;
    expect(into().glanced).toBeUndefined();
    hero.x = pike.x - PIKE.radius;
    expect(into().glanced).toBe(true);
  });

  it('the same roll counts once it lies spent: the report never stands in for a hit', () => {
    const { pike, log, hero } = alone('hard');
    stepUntil(pike, () => stepPike(pike, hero, 'log', log, MOVE.bodyRadius, hero.y, false, STEP), 'rest');
    Object.assign(hero, { x: pike.x - PIKE.radius, z: pike.z, y: pike.y, vx: 9, striking: true });
    const outcome = stepPike(pike, hero, 'away', log, MOVE.bodyRadius, hero.y, false, STEP);
    expect(outcome.struck).toBe('roll');
    expect(outcome.glanced).toBeUndefined();
  });

  it('what the game says: when to hit it, and that a hit did not count', () => {
    const id = 'monster';
    for (const guarded of [false, true]) {
      expect(pikeNews({ type: 'pike', id, what: 'phase', phase: 'rest' }, 'The Monster Pike', guarded)).toMatch(/Now!.*hit it/i);
      const blocked = pikeNews({ type: 'pike', id, what: 'blocked' }, 'The Monster Pike', guarded);
      expect(blocked).toMatch(/shrugs that off/);
      expect(pikeNews({ type: 'pike', id, what: 'glanced' }, 'The Monster Pike', guarded)).toBe(blocked);
    }
  });

  it('it leaves alone a hero who has climbed out somewhere else, or is far from its log', () => {
    const { pike, log, hero } = alone('hard');
    const far = [];
    for (let i = 0; i < 20 / STEP; i += 1) far.push(...stepPike(pike, hero, 'away', log, MOVE.bodyRadius, hero.y, true, STEP).entered);
    expect(far).toEqual([]);
    Object.assign(hero, { x: pike.spot.home.x + PIKE.range + 3, z: pike.spot.home.z });
    for (let i = 0; i < 20 / STEP; i += 1) far.push(...stepPike(pike, hero, 'water', log, MOVE.bodyRadius, hero.y, true, STEP).entered);
    expect(far).toEqual([]);
  });
});

describe('the regen rule, and the end of the level', () => {
  it.each(DIFFICULTIES)('on %s a hero sent back to the checkpoint finds it circling its log at full health, to be hooked again', (difficulty) => {
    const { game, bot } = atPier(difficulty);
    botUntil(game, bot, pikeBegan('stagger'));
    expect(game.pike!.health).toBeLessThan(LAKE_DIFFICULTY[difficulty].pike.health / 2);
    // Every heart goes.
    const events: GameEvent[] = [];
    for (let i = 0; i < 60 / STEP && !events.some((event) => event.type === 'restored'); i += 1) {
      game.protectedFor = 0;
      game.hurt(game.x + 1, game.z);
      game.step(IDLE);
      events.push(...game.events);
    }
    expect(events).toContainEqual({ type: 'pike', id: 'monster-pike', what: 'reset', healed: true });
    expect(game.safe.id).toBe('landing');
    expect(game.pike!.phase).toBe('lurking');
    expect(game.pike!.health).toBe(LAKE_DIFFICULTY[difficulty].pike.health);
    // And the whole fight is there to be won again, from the cast.
    const again = botUntil(game, bot, pikeDid('beaten'));
    expect(again.some(pikeDid('hooked'))).toBe(true);
    expect(again.some(pikeDid('dragged'))).toBe(true);
    expect(game.pike!.phase).toBe('beaten');
  });

  it.each(EACH)('on %s as %s the bot beats it in its first fight with no heart lost, and only then can the leaf be taken', (difficulty, hero) => {
    const { game, bot } = atPier(difficulty, hero);
    const events: GameEvent[] = [];
    let openBefore = false;
    for (let i = 0; i < 300 / STEP && !game.complete; i += 1) {
      if (game.pike!.phase !== 'beaten' && game.goalOpen) openBefore = true;
      game.step(bot.input(game));
      events.push(...game.events);
    }
    expect(game.complete).toBe(true);
    expect(openBefore).toBe(false);
    expect(game.heartsLost).toBe(0);
    expect(game.pike!.fights).toBe(1);
    expect(game.summary().beaten).toBeGreaterThanOrEqual(1);
    const order = events.filter((event) => event.type === 'pike' || event.type === 'goal').map((event) => (event.type === 'goal' ? 'goal' : event.what));
    expect(order.indexOf('hooked')).toBeLessThan(order.indexOf('dragged'));
    expect(order.indexOf('dragged')).toBeLessThan(order.indexOf('beaten'));
    expect(order.indexOf('beaten')).toBeLessThan(order.indexOf('goal'));
    // Its pips went where they should: on the line, and to hits in the water.
    const hits = events.filter((event): event is Extract<GameEvent, { type: 'pike'; what: 'hit' }> => event.type === 'pike' && event.what === 'hit');
    const { health, hits: onLine } = LAKE_DIFFICULTY[difficulty].pike;
    expect(hits.filter((event) => event.how === 'line')).toHaveLength(onLine);
    expect(hits.filter((event) => event.how !== 'line')).toHaveLength(health - onLine);
  });

  it('nothing a hero does before it is beaten ends the level: not the dock, not the leaf\'s place, not the water', () => {
    for (const difficulty of DIFFICULTIES) {
      const level = buildLake(difficulty);
      const game = new Game(level, difficulty, 'Caputo');
      game.startOn('dock');
      // Jumping about where the leaf will hang.
      let nearest = Infinity;
      for (let i = 0; i < 12 / STEP; i += 1) {
        const dx = level.leaf.x - game.x;
        const dz = level.leaf.z - game.z;
        const far = Math.hypot(dx, dz) || 1;
        game.step({ moveX: far > 0.3 ? dx / far : 0, moveZ: far > 0.3 ? dz / far : 0, jump: i % 50 < 25 });
        nearest = Math.min(nearest, Math.hypot(level.leaf.x - game.x, level.leaf.z - game.z));
      }
      expect(nearest).toBeLessThan(0.5);
      expect(game.complete).toBe(false);
      // Off the dock into the pike's water with the pike unhooked: it takes no notice, and nothing ends.
      const before = game.pike!.phase;
      play(game, { moveX: 0, moveZ: -1, jump: false }, 6);
      expect(game.swimming).toBe(true);
      play(game, IDLE, 10);
      expect(game.pike!.phase).toBe(before);
      expect(game.complete).toBe(false);
    }
  });
});

describe('the fight\'s water has a way out', () => {
  it.each(EACH)('on %s as %s a hero in the water half swims under the dock to its steps and climbs out, within 26 m', (difficulty, hero) => {
    const { game, bot } = atPier(difficulty, hero);
    botUntil(game, bot, pikeDid('dragged'));
    play(game, IDLE, 1.5);
    expect(game.swimming).toBe(true);
    const level = game.level;
    const step = level.solids.find((s) => s.id === 'dock-step-1')!;
    expect(Math.hypot(step.x - game.x, step.z - game.z)).toBeLessThan(26);
    // A plain swimmer who knows nothing of the fight: straight for the lowest step, Jump when beside it.
    let pressed = false;
    for (let i = 0; i < 40 / STEP && !(game.grounded && !game.swimming); i += 1) {
      const dx = step.x - game.x;
      const dz = step.z - game.z;
      const far = Math.hypot(dx, dz) || 1;
      pressed = far < step.halfX + 1.2 ? !pressed : false;
      game.step({ moveX: dx / far, moveZ: dz / far, jump: pressed });
    }
    expect(game.grounded).toBe(true);
    // Out onto the steps; or, bitten down to no hearts on the way, back on the checkpoint. Never left in the water.
    expect(['dock-step-1', 'landing']).toContain(game.groundId);
    // From the steps it is ordinary jumps up to the dock.
    const steps = level.solids.filter((s) => s.id.startsWith('dock-step-')).sort((a, b) => a.top - b.top);
    const dock = level.solids.find((s) => s.id === 'dock')!;
    expect(steps[0].top - level.pike!.surface).toBeLessThanOrEqual(SWIM.climbHeight);
    [...steps.slice(1), dock].forEach((next, i) => expect(next.top - steps[i].top).toBeLessThan(1.4));
  });
});

describe("Walblum's rescue", () => {
  it.each(EACH)('on %s as %s he is stranded until the pike is beaten, then paddles to the dock, and reaching him and the leaf ends the level', (difficulty, hero) => {
    const { game, bot } = atPier(difficulty, hero);
    const rescue = game.rescue!;
    const order: string[] = [];
    let strandedUntilBeaten = true;
    let leafBeforeHeWaits = false;
    for (let i = 0; i < 300 / STEP && !game.complete; i += 1) {
      if (game.pike!.phase !== 'beaten' && rescue.phase !== 'stranded') strandedUntilBeaten = false;
      if (game.goalOpen && rescue.phase !== 'waiting') leafBeforeHeWaits = true;
      game.step(bot.input(game));
      for (const event of game.events) {
        if (event.type === 'pike' && event.what === 'beaten') order.push('beaten');
        if (event.type === 'rescue') order.push(event.what === 'phase' ? event.phase : 'rescued');
        if (event.type === 'goal') order.push('goal');
      }
    }
    expect(game.complete).toBe(true);
    expect(strandedUntilBeaten).toBe(true);
    expect(leafBeforeHeWaits).toBe(false);
    expect(order).toEqual(['beaten', 'cheering', 'paddling', 'climbing', 'walking', 'waiting', 'rescued', 'goal']);
    expect(game.summary().rescued).toBe(true);
    // He waits on the dock, beside the leaf.
    const { leaf } = game.level;
    expect(Math.hypot(rescue.x - leaf.x, rescue.z - leaf.z)).toBeLessThan(1.5);
    expect(rescue.y).toBe(game.level.solids.find((s) => s.id === 'dock')!.top);
  });

  it('stranded, he is on the log the pike circles, inside its circle', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    for (let i = 0; i < 20 / STEP; i += 1) {
      game.step(IDLE);
      const pike = game.pike!;
      expect(Math.hypot(game.rescue!.x - pike.spot.home.x, game.rescue!.z - pike.spot.home.z)).toBeLessThan(1);
      expect(Math.hypot(pike.x - game.rescue!.x, pike.z - game.rescue!.z)).toBeGreaterThan(pike.spot.circle - 1.5);
    }
    expect(game.rescue!.phase).toBe('stranded');
    expect(game.summary().rescued).toBe(false);
  });

  it('a hero who gets to the end of the dock before him cannot take the leaf until he is there', () => {
    const { game, bot } = atPier('easy');
    botUntil(game, bot, pikeDid('beaten'));
    const { leaf } = game.level;
    const dock = game.level.solids.find((s) => s.id === 'dock')!;
    // Put right under the leaf, jumping, the moment the pike is beaten.
    Object.assign(game, { x: leaf.x, z: leaf.z, y: dock.top, vx: 0, vy: 0, vz: 0, grounded: true, groundId: 'dock', swimming: false, waterId: null });
    let waitedFor = 0;
    for (let i = 0; i < 30 / STEP && !game.complete; i += 1) {
      game.step({ ...IDLE, jump: i % 40 < 20 });
      if (!game.complete) {
        waitedFor = i * STEP;
      }
    }
    expect(game.complete).toBe(true);
    expect(game.rescue!.phase).toBe('rescued');
    // It took him a few seconds to get there.
    expect(waitedFor).toBeGreaterThan(3);
    expect(waitedFor).toBeLessThan(15);
  });

  it('there is no case where he is sent back: a hero who then loses every heart finds him still on his way, and the pike still beaten', () => {
    const { game, bot } = atPier('hard');
    botUntil(game, bot, pikeDid('beaten'));
    const events: GameEvent[] = [];
    for (let i = 0; i < 60 / STEP && !events.some((event) => event.type === 'restored'); i += 1) {
      game.protectedFor = 0;
      game.hurt(game.x + 1, game.z);
      game.step(IDLE);
      events.push(...game.events);
    }
    expect(game.pike!.phase).toBe('beaten');
    expect(game.rescue!.phase).not.toBe('stranded');
    play(game, IDLE, 12);
    expect(game.rescue!.phase).toBe('waiting');
    // And the bot walks back along the pier and finishes.
    for (let i = 0; i < 60 / STEP && !game.complete; i += 1) game.step(bot.input(game));
    expect(game.complete).toBe(true);
  });
});
