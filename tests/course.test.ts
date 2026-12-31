// What there is to do on the way down a hill (src/game/course.ts): gates, logs,
// rocks, ice, ramps and marmots on sleds; that all of it can be got past; and
// how a skilled rider and a careless one get on with it on each difficulty.
import { afterEach, describe, expect, it } from 'vitest';
import { COURSE, type CourseEvent, type Sledder } from '../src/game/course';
import type { Difficulty } from '../src/game/difficulty';
import { Game, IDLE, type GameEvent, type Input } from '../src/game/game';
import { HEROES, STEP, type HeroName } from '../src/game/hero';
import { RIDE } from '../src/game/ride';
import type { SideName } from '../src/game/hill';
import { ON_TRIAL, SLOPE, STEEPNESSES } from '../src/levels/practice-slope/difficulty';
import { EDGES } from '../src/levels/practice-slope/layout';
import { PRACTICE_SLOPE } from '../src/levels/practice-slope/level';
import { ride, type RiderHabits } from './helpers/rider';

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const SIDES: SideName[] = ['green', 'black'];
const newGame = (hero: HeroName = 'Yaarbro', difficulty: Difficulty = 'normal'): Game => new Game(PRACTICE_SLOPE.build(difficulty), difficulty, hero);
const steps = (game: Game, seconds: number, input: Input | ((game: Game) => Input)): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    game.step(typeof input === 'function' ? input(game) : input);
    events.push(...game.events);
  }
  return events;
};
type OfCourse = Extract<GameEvent, { type: 'course' }>;
const of = (events: GameEvent[], what: CourseEvent['what'], did?: string): OfCourse[] =>
  events.filter((event): event is OfCourse => event.type === 'course' && event.what === what && (did === undefined || ('did' in event && event.did === did)));
const run = (hero: HeroName, difficulty: Difficulty, habits: RiderHabits, limit = 150): { game: Game; events: GameEvent[]; back: number } => {
  const game = newGame(hero, difficulty);
  const events: GameEvent[] = [];
  while (!game.complete && game.seconds < limit) {
    game.step(ride(game, habits));
    events.push(...game.events);
  }
  return { game, events, back: events.filter((event) => event.type === 'restored').length };
};

afterEach(() => {
  ON_TRIAL.steepness = 'steeper';
});

describe('what is laid on the hill', () => {
  it('there is something to do all the way down both trails: never more than three seconds of nothing', () => {
    for (const difficulty of DIFFICULTIES) {
      const { hill, course } = PRACTICE_SLOPE.build(difficulty);
      for (const side of hill!.plan.sides) {
        const mine = (s: number, x: number): boolean => hill!.sideAt(s, x) === side;
        const all = [
          ...course!.gates.filter((gate) => mine(gate.s, gate.x)).map((gate) => gate.s),
          ...course!.logs.filter((log) => mine(log.s, (log.from + log.to) / 2)).map((log) => log.s),
          ...course!.ice.filter((ice) => mine(ice.s, (ice.left + ice.right) / 2)).flatMap((ice) => [ice.s, ice.to]),
          ...hill!.plan.trees.filter((tree) => tree.rock && mine(-tree.z, tree.x)).map((tree) => -tree.z),
          ...(hill!.plan.ramps ?? []).filter((ramp) => mine(ramp.s, ramp.x)).map((ramp) => ramp.s),
          // The black trail's edges, and the flags on both.
          ...(side.name === 'black' ? EDGES : []),
          ...hill!.plan.flags,
        ].sort((a, b) => a - b);
        for (let i = 1; i < all.length; i += 1) expect(all[i] - all[i - 1], `${difficulty} ${side.name} after ${all[i - 1].toFixed(0)}`).toBeLessThan(3 * SLOPE[difficulty].ride.top);
      }
    }
  });

  it('every row of rocks has a way through a hero fits, which is never further over than there is time to get', () => {
    for (const difficulty of DIFFICULTIES) {
      const { hill } = PRACTICE_SLOPE.build(difficulty);
      const { gap, apart } = SLOPE[difficulty].rocks;
      for (const side of hill!.plan.sides) {
        const rocks = hill!.plan.trees.filter((tree) => tree.rock && hill!.sideAt(-tree.z, tree.x) === side).sort((a, b) => b.z - a.z);
        expect(rocks.length).toBeGreaterThan(1);
        for (let i = 0; i < rocks.length; ) {
          const row = rocks.filter((rock) => -rock.z >= -rocks[i].z && -rock.z < -rocks[i].z + apart / 2);
          i += row.length;
          const s = -row[0].z;
          const walls = [side.middle(s) - side.half, ...row.flatMap((rock) => [rock.x - rock.radius, rock.x + rock.radius]).sort((a, b) => a - b), side.middle(s) + side.half];
          const widest = Math.max(...walls.filter((_, k) => k % 2 === 0).map((from, k) => walls[k * 2 + 1] - from));
          expect(widest, `${difficulty} ${side.name} at ${s.toFixed(0)}`).toBeGreaterThan(Math.min(gap, 2.6) - 0.4);
          expect(widest).toBeGreaterThan(RIDE.body * 3);
        }
      }
    }
  });

  it('a log leaves a way round on Easy and Normal, and has to be jumped on Hard', () => {
    for (const difficulty of DIFFICULTIES) {
      const { hill, course } = PRACTICE_SLOPE.build(difficulty);
      expect(course!.logs.length).toBeGreaterThan(5);
      for (const log of course!.logs) {
        const side = hill!.sideAt(log.s, (log.from + log.to) / 2);
        const room = Math.max(log.from - (side.middle(log.s) - side.half), side.middle(log.s) + side.half - log.to);
        if (difficulty === 'hard') expect(room, log.id).toBeLessThan(0);
        else expect(room, log.id).toBeGreaterThan(RIDE.body * 4);
      }
    }
  });
});

/** A game with nothing on the hill but what a check is about. */
const bare = (hero: HeroName, difficulty: Difficulty, at: number, side: SideName = 'green'): Game => {
  const game = newGame(hero, difficulty);
  const hill = game.level.hill!;
  hill.treesNear = () => [];
  game.startDown(at, hill.plan.sides.find((each) => each.name === side)!.middle(at));
  game.vz = -game.ride!.numbers.top * 0.8;
  game.vy = game.vz * hill.slope(game.x, game.z).z;
  return game;
};

describe('gates', () => {
  it('riding between the poles counts, pushes the hero on, and counts how many in a row; outside them the row is over', () => {
    const game = bare('Yaarbro', 'normal', 200);
    const gates = game.level.course!.gates.filter((gate) => gate.s > 200 && gate.x < 0).slice(0, 3);
    const through = (gate: { s: number; x: number }, off: number): GameEvent[] => {
      Object.assign(game, { x: gate.x + off, z: -(gate.s - 0.5), vx: 0, vz: -10 });
      game.y = game.level.hill!.ground(game.x, game.z);
      return steps(game, 0.12, IDLE);
    };
    expect(of(through(gates[0], 0.4), 'gate')).toMatchObject([{ row: 1 }]);
    expect(Math.hypot(game.vx, game.vz)).toBeGreaterThan(10 + COURSE.push * 0.7);
    expect(of(through(gates[1], -0.4), 'gate')).toMatchObject([{ row: 2 }]);
    const missed = through(gates[2], SLOPE.normal.gates.half + 0.6);
    expect(of(missed, 'gate')).toHaveLength(0);
    expect(of(missed, 'missed')).toMatchObject([{ row: 2 }]);
    expect(game.course).toMatchObject({ row: 0, best: 2, through: 2 });
  });

  it('is no way to go faster and faster for ever', () => {
    for (const difficulty of DIFFICULTIES) expect(run('Yaarbro', difficulty, {}).game.ride!.fastest).toBeLessThan(SLOPE[difficulty].ride.top * 1.65);
  });
});

describe('logs', () => {
  const at = (hero: HeroName, difficulty: Difficulty, jump: boolean): { game: Game; events: GameEvent[] } => {
    const game = newGame(hero, difficulty);
    const log = game.level.course!.logs.find((each) => each.s === 122)!;
    const x = difficulty === 'hard' ? (log.from + log.to) / 2 : log.to - 1.5;
    const top = game.ride!.numbers.top;
    game.level.hill!.treesNear = () => [];
    game.startDown(log.s - top * 0.35, x);
    game.vz = -top;
    // Along the snow, not level: level, a hero leaves the hill.
    game.vy = -top * game.level.hill!.slope(game.x, game.z).z;
    return { game, events: steps(game, 0.8, { ...IDLE, jump }) };
  };

  it('a jump clears one, for both heroes', () => {
    for (const hero of HEROES) {
      for (const difficulty of DIFFICULTIES) {
        const { game, events } = at(hero, difficulty, true);
        expect(of(events, 'log'), `${hero} ${difficulty}`).toHaveLength(0);
        expect(game.heartsLost).toBe(0);
      }
    }
  });

  it('ridden into, it only slows a hero on Easy, and costs a heart on Normal and Hard; and nobody is left stuck on one', () => {
    for (const difficulty of DIFFICULTIES) {
      const { game, events } = at('Caputo', difficulty, false);
      expect(of(events, 'log'), difficulty).toHaveLength(1);
      expect(game.heartsLost).toBe(difficulty === 'easy' ? 0 : 1);
      const z = game.z;
      game.hearts = 9;
      steps(game, 4, IDLE);
      expect(game.z).toBeLessThan(z - 4);
    }
  });
});

describe('ice and ramps', () => {
  it('ice holds an edge far less than snow, so a turn has to be made before it', () => {
    const over = (icy: boolean): number => {
      const game = bare('Yaarbro', 'normal', 254);
      if (!icy) (game.level.course as unknown as { ice: unknown[] }).ice = [];
      game.level.course!.sleds.forEach((_, i) => (game.course!.sledders[i].phase = 'gone'));
      const x = game.x;
      steps(game, 0.8, { ...IDLE, moveX: 1 });
      return game.x - x;
    };
    expect(over(true)).toBeLessThan(over(false) * 0.7);
    expect(over(true)).toBeGreaterThan(0.1);
  });

  it('a ramp throws a hero up with no button pressed', () => {
    for (const hero of HEROES) {
      const game = bare(hero, 'normal', 340, 'green');
      const ramp = game.level.hill!.plan.ramps!.find((each) => each.x < 0)!;
      Object.assign(game, { x: ramp.x, z: -(ramp.s - 3), vz: -12, vx: 0 });
      game.y = game.level.hill!.ground(game.x, game.z);
      let high = 0;
      for (let t = 0; t < 1.6; t += STEP) {
        game.step(IDLE);
        high = Math.max(high, game.y - game.level.hill!.snow(game.x, game.z));
      }
      expect(high).toBeGreaterThan(2);
    }
  });
});

describe('marmots on sleds', () => {
  /** A hero with a marmot out in front, on open snow. */
  const met = (difficulty: Difficulty, hero: HeroName = 'Yaarbro'): { game: Game; sled: Sledder } => {
    const game = bare(hero, difficulty, SLOPE[difficulty].sleds[0] - 24);
    const course = game.level.course as unknown as Record<string, unknown[]>;
    Object.assign(course, { ice: [], logs: [] });
    steps(game, 0.5, IDLE);
    return { game, sled: game.course!.sledders[0] };
  };

  it('one sets off as a hero comes near, stays out in front, throws, and runs out of breath', () => {
    for (const difficulty of DIFFICULTIES) {
      const { game, sled } = met(difficulty);
      expect(sled.phase, difficulty).not.toBe('waiting');
      const events: GameEvent[] = [];
      for (let t = 0; t < 25 && !of(events, 'sled', 'tires').length; t += STEP) {
        game.hearts = 9;
        events.push(...steps(game, STEP / 2, (now) => ride(now)));
      }
      const threw = of(events, 'sled', 'throws').filter((event) => 'id' in event && event.id === sled.spot.id);
      expect(threw, difficulty).toHaveLength(SLOPE[difficulty].marmots.throws);
      expect(of(events, 'sled', 'winds-up').length).toBeGreaterThanOrEqual(threw.length);
    }
  });

  it('a snowball comes down where the rules say it will, and only on Easy does a ring show where', () => {
    expect(DIFFICULTIES.map((difficulty) => SLOPE[difficulty].marmots.marks)).toEqual([true, false, false]);
    const { game } = met('normal');
    let checked = 0;
    const spots = new Map<number, { x: number; z: number }>();
    for (let t = 0; t < 12; t += STEP) {
      game.hearts = 9;
      game.step(ride(game));
      for (const ball of game.course!.balls) spots.set(ball.id, { ...ball.to });
      for (const event of game.events) {
        if (event.type !== 'course' || event.what !== 'snowball' || event.did !== 'lands') continue;
        expect(Math.min(...[...spots.values()].map((spot) => Math.hypot(spot.x - event.x, spot.z - event.z)))).toBeLessThan(0.7);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1);
  });

  it('none is ever thrown at a hero who is down, in the air or hardly moving', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const careless of [1, 2]) {
        const game = newGame('Caputo', difficulty);
        while (!game.complete && game.seconds < 60) {
          const fair = game.grounded && game.ride!.tumble <= 0;
          game.step(ride(game, { side: 'black', careless }));
          if (of(game.events, 'sled', 'throws').length) expect(fair || game.grounded).toBe(true);
        }
      }
    }
  });

  it('a snowball only slows on Easy, costs a heart on Normal, and knocks a hero down as well on Hard', () => {
    for (const difficulty of DIFFICULTIES) {
      const game = bare('Yaarbro', difficulty, 200);
      game.course!.balls.push({ id: 1, x: game.x, y: game.y + 0.6, z: game.z, vx: 0, vy: 0, vz: game.vz, to: { x: game.x, z: game.z }, left: 0.5 });
      const before = -game.vz;
      expect(of(steps(game, STEP / 2, IDLE), 'snowball', 'hit')).toHaveLength(1);
      expect(-game.vz).toBeLessThan(before);
      expect(game.heartsLost).toBe(difficulty === 'easy' ? 0 : 1);
      expect(game.ride!.tumble > 0).toBe(difficulty === 'hard');
    }
  });

  it("Yaarbro's tuck and Caputo's pounce knock one off his sled for a push; without them it is a bump", () => {
    for (const hero of HEROES) {
      for (const rams of [true, false]) {
        const { game, sled } = met('normal', hero);
        Object.assign(sled, { phase: 'tired', timer: 5, x: game.x, z: game.z - 2.4, speed: 2, vx: 0 });
        const events = steps(game, 0.7, { ...IDLE, move: rams });
        expect(of(events, 'sled', rams ? 'beaten' : 'bumped'), `${hero} ${rams}`).toHaveLength(1);
        expect(game.heartsLost).toBe(rams ? 0 : 1);
      }
    }
  });

  it('a hero sent back to the flags meets the ones below them again', () => {
    const { game, sled } = met('hard');
    sled.phase = 'beaten';
    sled.timer = 0.01;
    steps(game, 0.1, IDLE);
    expect(game.course!.sledders[0].phase).toBe('gone');
    game.hearts = 1;
    game.protectedFor = 0;
    game.hurt(game.x, game.z - 1);
    steps(game, 1.5, IDLE);
    // Out again as soon as the hero is near, with all his snowballs.
    expect(game.course!.sledders[0]).toMatchObject({ left: SLOPE.hard.marmots.throws });
    expect(['waiting', 'riding', 'winding']).toContain(game.course!.sledders[0].phase);
    expect(game.course!.balls).toHaveLength(0);
  });
});

describe('how hard it is', () => {
  /** What becomes of riders who react late, aim a little off, do not see snowballs coming and miss four logs in ten: a run each, by hero and trail. */
  const careless = (difficulty: Difficulty): { back: number; hearts: number; done: number; runs: number } => {
    const sum = { back: 0, hearts: 0, done: 0, runs: 0 };
    for (const hero of HEROES) {
      for (const side of SIDES) {
        for (const seed of [1, 2, 3]) {
          const { game, back } = run(hero, difficulty, { side, careless: seed });
          sum.back += back;
          sum.hearts += game.heartsLost;
          sum.done += game.complete ? 1 : 0;
          sum.runs += 1;
        }
      }
    }
    return sum;
  };

  it.each(STEEPNESSES)('%s: Easy never sends a careless rider back, Normal does now and then, and on Hard most need many tries', (steepness) => {
    ON_TRIAL.steepness = steepness;
    const easy = careless('easy');
    expect(easy).toMatchObject({ back: 0, hearts: 0, done: easy.runs });
    const normal = careless('normal');
    expect(normal.back / normal.runs).toBeGreaterThan(0.8);
    expect(normal.back / normal.runs).toBeLessThan(6);
    expect(normal.done).toBeGreaterThan(normal.runs * 0.65);
    const hard = careless('hard');
    expect(hard.back / hard.runs).toBeGreaterThan(5);
    expect(hard.done).toBeLessThan(hard.runs);
  });

  it.each(STEEPNESSES)('%s: a skilled rider gets down Hard, on both trails, sent back three times at the most', (steepness) => {
    ON_TRIAL.steepness = steepness;
    for (const hero of HEROES) {
      for (const side of SIDES) {
        const { game, back } = run(hero, 'hard', { side });
        expect(game.complete, `${hero} ${side}`).toBe(true);
        expect(back, `${hero} ${side}`).toBeLessThanOrEqual(3);
      }
    }
  });
});
