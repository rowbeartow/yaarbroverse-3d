// Riding a hill (src/game/ride.ts, src/game/hill.ts) and the practice slope it
// is tried out on: both heroes get down every hill on every difficulty, neither
// is the better one, and each rule about steering, trees, tricks and falls
// does what it says.
import { afterEach, describe, expect, it } from 'vitest';
import { Game, IDLE, type GameEvent, type Input } from '../src/game/game';
import { HEROES, STEP, type HeroName } from '../src/game/hero';
import { RIDE, RIDER, TURN_FEELS, type TurnFeel } from '../src/game/ride';
import type { SideName } from '../src/game/hill';
import type { Difficulty } from '../src/game/difficulty';
import { LEVELS, TRIALS, findLevel, listedLevels, shownLevels } from '../src/levels';
import { HILLS, ON_TRIAL, SLOPE, STEEPNESSES } from '../src/levels/practice-slope/difficulty';
import { EDGES } from '../src/levels/practice-slope/layout';
import { PRACTICE_SLOPE } from '../src/levels/practice-slope/level';
import { ride, type RiderHabits } from './helpers/rider';

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const SIDES: SideName[] = ['green', 'black'];
const newGame = (hero: HeroName = 'Yaarbro', difficulty: Difficulty = 'normal'): Game => new Game(PRACTICE_SLOPE.build(difficulty), difficulty, hero);

interface Run {
  game: Game;
  events: GameEvent[];
  longestAir: number;
}
const run = (hero: HeroName, difficulty: Difficulty, habits: RiderHabits = {}, limit = 120): Run => {
  const game = newGame(hero, difficulty);
  const events: GameEvent[] = [];
  let air = 0;
  let longestAir = 0;
  while (!game.complete && game.seconds < limit) {
    game.step(ride(game, habits));
    events.push(...game.events);
    air = game.grounded ? 0 : air + STEP;
    longestAir = Math.max(longestAir, air);
  }
  return { game, events, longestAir };
};
const steps = (game: Game, seconds: number, input: Input | ((game: Game) => Input)): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    game.step(typeof input === 'function' ? input(game) : input);
    events.push(...game.events);
  }
  return events;
};
const of = (events: GameEvent[], what: string): GameEvent[] => events.filter((event) => event.type === 'ride' && event.what === what);
/** Puts a hero in the air over the snow, going straight down the hill. */
const fly = (game: Game, up: number, speed = 10, rise = 0): void => {
  Object.assign(game, { y: game.level.hill!.ground(game.x, game.z) + up, vz: -speed, vx: 0, vy: rise, grounded: false });
  game.ride!.air = 0.1;
};

afterEach(() => {
  ON_TRIAL.steepness = 'steeper';
  ON_TRIAL.turns = 'quick';
});

describe('the practice slope', () => {
  it('is never shown to players, and opens only by its name', () => {
    expect(listedLevels()).not.toContain(PRACTICE_SLOPE);
    expect(shownLevels('')).not.toContain(PRACTICE_SLOPE);
    expect(LEVELS).not.toContain(PRACTICE_SLOPE);
    for (const trial of TRIALS) expect(trial.devOnly, trial.id).toBe(true);
    expect(findLevel('practice-slope')).toBe(PRACTICE_SLOPE);
  });

  it.each(STEEPNESSES)('%s: the black trail goes over four edges, and both trails come down the same height', (steepness) => {
    ON_TRIAL.steepness = steepness;
    const hill = PRACTICE_SLOPE.build('normal').hill!;
    const [green, black] = hill.plan.sides;
    for (const edge of EDGES) {
      const degrees = (s: number): number => (hill.steepness(s, black.middle(s), 1) * 180) / Math.PI;
      expect(degrees(edge - 8)).toBeLessThan(HILLS[steepness].flat + 6);
      expect(degrees(edge + 12)).toBeGreaterThan(HILLS[steepness].headwall - 2);
      // The green trail has no edge there, only a roll.
      expect((hill.steepness(edge + 12, green.middle(edge + 12)) * 180) / Math.PI).toBeLessThan(HILLS[steepness].headwall);
    }
    // Side by side again where the trails run into one, so there is no cliff between them.
    const [{ joins }] = hill.plan.forks;
    for (let s = joins - 40; s <= joins; s += 2) expect(hill.snow(green.middle(s), -s), `at ${s}`).toBeCloseTo(hill.snow(black.middle(s), -s), 1);
  });

  it('gets steeper from one hill to the next', () => {
    const drops = STEEPNESSES.map((steepness) => {
      ON_TRIAL.steepness = steepness;
      const hill = PRACTICE_SLOPE.build('normal').hill!;
      return hill.ground(0, 0) - hill.ground(0, -hill.plan.finish);
    });
    expect(drops[0]).toBeGreaterThan(90);
    expect(drops[1]).toBeGreaterThan(drops[0] + 15);
    expect(drops[2]).toBeGreaterThan(drops[1] + 15);
  });

  it('has snow with no steps in it to trip on, anywhere a trail runs', () => {
    for (const difficulty of DIFFICULTIES) {
      const hill = PRACTICE_SLOPE.build(difficulty).hill!;
      for (const side of hill.plan.sides) {
        for (let s = 0; s < hill.plan.finish; s += 0.25) {
          const x = side.middle(s);
          expect(Math.abs(hill.snow(x, -s) - hill.snow(x, -s - 0.25)), `${side.name} at ${s}`).toBeLessThan(0.32);
        }
      }
    }
  });

  it('leaves room to pass every tree that stands on a trail', () => {
    for (const difficulty of DIFFICULTIES) {
      const hill = PRACTICE_SLOPE.build(difficulty).hill!;
      for (const tree of hill.plan.trees) {
        const s = -tree.z;
        // Rocks can be jumped, and have a rule of their own (course.test.ts).
        if (tree.rock) continue;
        for (const side of hill.plan.sides) {
          const from = side.middle(s) - side.half;
          const to = side.middle(s) + side.half;
          if (s < 0 || tree.x < from || tree.x > to) continue;
          expect(Math.max(tree.x - from, to - tree.x) - tree.radius, `${difficulty} ${side.name} at ${s}`).toBeGreaterThan(4 * RIDE.body);
        }
      }
    }
  });

  it('hangs every huckleberry where a rider can reach it', () => {
    for (const difficulty of DIFFICULTIES) {
      const level = PRACTICE_SLOPE.build(difficulty);
      for (const berry of level.pickups ?? []) {
        const over = berry.y - level.hill!.ground(berry.x, berry.z);
        expect(over, berry.id).toBeGreaterThan(0.5);
        expect(over, berry.id).toBeLessThan(9);
        expect(level.hill!.off(berry.x, berry.z), berry.id).toBe(0);
      }
    }
  });
});

describe('a ride from the top to the finish', () => {
  for (const steepness of STEEPNESSES) {
    for (const difficulty of DIFFICULTIES) {
      it(`${steepness}, ${difficulty}: both heroes, down both trails, with nothing but whole key presses`, () => {
        ON_TRIAL.steepness = steepness;
        for (const side of SIDES) {
          const seconds = HEROES.map((hero) => {
            const { game } = run(hero, difficulty, { side });
            expect(game.complete, `${hero} on ${side}`).toBe(true);
            expect(game.falls, `${hero} on ${side}`).toBe(0);
            // At a rider's pace: neither a crawl nor out of hand.
            expect(game.seconds).toBeGreaterThan(20);
            expect(game.seconds).toBeLessThan(75);
            expect(game.ride!.fastest).toBeLessThan(SLOPE[difficulty].ride.top * 1.65);
            return game.seconds;
          });
          // Two equal heroes: on Easy, where nothing sends anyone back, there is hardly a second in it.
          if (difficulty === 'easy') expect(Math.abs(seconds[0] - seconds[1]), side).toBeLessThan(1.5);
        }
      });
    }
  }

  it('can be done with jumps, tricks and the move button all the way, on Easy without losing a heart', () => {
    for (const hero of HEROES) {
      for (const tricks of ['flip', 'back', 'spin'] as const) {
        const { game, events } = run(hero, 'easy', { side: 'black', jumps: true, moves: true, tricks });
        expect(game.complete).toBe(true);
        expect(game.heartsLost).toBe(0);
        expect(of(events, 'trick').length).toBeGreaterThan(4);
        expect(of(events, 'crash')).toHaveLength(0);
      }
    }
  });

  it('is faster the harder the difficulty', () => {
    const fastest = DIFFICULTIES.map((difficulty) => run('Caputo', difficulty, { side: 'black' }).game.ride!.fastest);
    expect(fastest[1]).toBeGreaterThan(fastest[0] + 2);
    expect(fastest[2]).toBeGreaterThan(fastest[1] + 1.5);
  });

  it('goes over the finish line however far from the leaf', () => {
    const game = newGame();
    game.startDown(545, 3);
    steps(game, 12, IDLE);
    expect(game.complete).toBe(true);
    // And comes to a stop by itself.
    steps(game, 4, IDLE);
    expect(Math.hypot(game.vx, game.vz)).toBeLessThan(0.5);
  });
});

describe('steering', () => {
  it('goes the way that is pressed, and can never turn a hero round to face uphill', () => {
    for (const hero of HEROES) {
      for (const way of [-1, 1]) {
        const game = newGame(hero, 'easy');
        game.startDown(112, 17);
        steps(game, 1, IDLE);
        const x = game.x;
        steps(game, 0.8, { ...IDLE, moveX: way });
        expect((game.x - x) * way).toBeGreaterThan(1.5);
        for (let i = 0; i < 600; i += 1) {
          game.step({ ...IDLE, moveX: way });
          expect(Math.abs(game.ride!.angle)).toBeLessThan(RIDER[hero].most + 12);
        }
      }
    }
  });

  it('let go, a hero comes back to the way the trail runs', () => {
    const game = newGame('Yaarbro', 'easy');
    steps(game, 2, IDLE);
    steps(game, 0.7, { ...IDLE, moveX: 1 });
    expect(game.ride!.angle).toBeGreaterThan(25);
    steps(game, 1.6, IDLE);
    expect(Math.abs(game.ride!.angle)).toBeLessThan(6);
  });

  it("Caputo's turns are the quicker, and Yaarbro is the sooner going again from a stop", () => {
    const turned = (hero: HeroName): number => {
      const game = newGame(hero);
      steps(game, 2, IDLE);
      steps(game, 0.15, { ...IDLE, moveX: 1 });
      return game.ride!.angle;
    };
    expect(turned('Caputo')).toBeGreaterThan(turned('Yaarbro') * 1.25);
    const going = (hero: HeroName): number => {
      const game = newGame(hero);
      steps(game, 0.4, IDLE);
      return Math.hypot(game.vx, game.vz);
    };
    expect(going('Yaarbro')).toBeGreaterThan(going('Caputo') * 1.2);
  });

  /** How a turn goes at a rider's pace on open snow: metres moved over by a press this long, by the time it is let go and in all, and seconds from then until the hero runs straight. */
  const turnOf = (feel: TurnFeel, hero: HeroName, hold: number): { held: number; all: number; straight: number } => {
    ON_TRIAL.turns = feel;
    const game = newGame(hero);
    const { hill } = game.level;
    hill!.treesNear = () => [];
    game.startDown(40, hill!.plan.sides[0].middle(40));
    steps(game, 2.2, IDLE);
    let all = 0;
    let held = 0;
    let straight = 0;
    for (let t = 0; t < 2.5; t += STEP) {
      game.step({ ...IDLE, moveX: t < hold ? 1 : 0 });
      const way = hill!.way(game.x, game.z);
      const right = game.vx * -way.z + game.vz * way.x;
      all += right * STEP;
      if (t < hold) held = all;
      else if (straight === 0 && right < 0.8) straight = t - hold;
    }
    return { held, all, straight };
  };

  it('a hero goes where the key says and stops when it is let go, where the first version slid on', () => {
    for (const hero of HEROES) {
      const first = turnOf('first', hero, 0.6);
      const now = turnOf('quick', hero, 0.6);
      // Most of the way over is made while the key is down, and little of it after.
      expect(now.held / now.all, hero).toBeGreaterThan(0.55);
      expect(first.held / first.all, hero).toBeLessThan(0.45);
      expect(now.straight, hero).toBeLessThan(0.45);
      expect(now.straight, hero).toBeLessThan(first.straight * 0.6);
    }
  });

  it('a tap moves a hero over a little, and a hold a lot', () => {
    for (const hero of HEROES) {
      const tap = turnOf('quick', hero, 0.1).all;
      expect(tap, hero).toBeGreaterThan(0.3);
      expect(tap, hero).toBeLessThan(1);
      expect(turnOf('quick', hero, 0.6).all, hero).toBeGreaterThan(tap * 5);
    }
  });

  it.each(TURN_FEELS)('%s turning gets both heroes down both trails on Easy and Normal without a fall', (feel) => {
    for (const difficulty of ['easy', 'normal'] as const) {
      for (const hero of HEROES) {
        for (const side of SIDES) {
          ON_TRIAL.turns = feel;
          const { game } = run(hero, difficulty, { side });
          expect(game.complete, `${hero} ${difficulty} ${side}`).toBe(true);
          expect(game.falls, `${hero} ${difficulty} ${side}`).toBe(0);
        }
      }
    }
  });

  it('Down slows a hero to a stop, even on the steepest headwall, and Up gets along a flat stretch faster', () => {
    ON_TRIAL.steepness = 'steepest';
    for (const hero of HEROES) {
      const game = newGame(hero, 'easy');
      game.startDown(EDGES[0] + 14, 17);
      steps(game, 1, IDLE);
      steps(game, 2.5, { ...IDLE, moveZ: 1 });
      expect(Math.hypot(game.vx, game.vz)).toBeLessThan(0.6);
      const flat = (moveZ: number): number => {
        const other = newGame(hero, 'easy');
        steps(other, 2.5, { ...IDLE, moveZ });
        return -other.z;
      };
      expect(flat(-1)).toBeGreaterThan(flat(0) + 0.5);
    }
  });

  it('nobody is ever left standing on a flat stretch', () => {
    for (const hero of HEROES) {
      const game = newGame(hero, 'easy');
      steps(game, 6, IDLE);
      expect(-game.z).toBeGreaterThan(20);
    }
  });
});

describe('the moves', () => {
  it("Yaarbro's tuck is faster, and turns less", () => {
    const after = (move: boolean, moveX: number): Game => {
      const game = newGame('Yaarbro');
      game.startDown(112, -17);
      steps(game, 2.2, { ...IDLE, move, moveX });
      return game;
    };
    expect(after(true, 0).ride!.fastest).toBeGreaterThan(after(false, 0).ride!.fastest * 1.05);
    const turned = (move: boolean): number => {
      const game = newGame('Yaarbro');
      steps(game, 2, { ...IDLE, move });
      steps(game, 0.35, { ...IDLE, move, moveX: 1 });
      return game.ride!.angle;
    };
    expect(turned(true)).toBeLessThan(turned(false) * 0.7);
  });

  it("Caputo's pounce is one spring forward for each press", () => {
    const game = newGame('Caputo');
    steps(game, 2, IDLE);
    const before = Math.hypot(game.vx, game.vz);
    const events = steps(game, 0.6, { ...IDLE, move: true });
    expect(events.filter((event) => event.type === 'pounce')).toHaveLength(1);
    expect(game.ride!.fastest).toBeGreaterThan(before + 3);
    // Held down it does not go off again.
    expect(steps(game, 3, { ...IDLE, move: true }).filter((event) => event.type === 'pounce')).toHaveLength(0);
  });

  it("Caputo's pounce goes long and low where his jump goes up", () => {
    const leap = (press: Partial<Input>): { high: number; quick: number; pounces: number } => {
      const game = newGame('Caputo');
      game.level.hill!.treesNear = () => [];
      game.startDown(40, 0);
      steps(game, 2, IDLE);
      let high = 0;
      const before = Math.hypot(game.vx, game.vz);
      let quick = 0;
      let pounces = 0;
      for (let i = 0; i < 70; i += 1) {
        game.step({ ...IDLE, ...press });
        high = Math.max(high, game.y - game.level.hill!.ground(game.x, game.z));
        quick = Math.max(quick, Math.hypot(game.vx, game.vz) - before);
        pounces += game.events.filter((event) => event.type === 'pounce').length;
      }
      return { high, quick, pounces };
    };
    const jump = leap({ jump: true });
    const pounce = leap({ move: true });
    expect(jump.pounces).toBe(0);
    expect(pounce.pounces).toBe(1);
    expect(pounce.high).toBeLessThan(jump.high * 0.4);
    expect(jump.quick).toBeLessThan(1.5);
    expect(pounce.quick).toBeGreaterThan(8);
  });

  it('pressed in the air it is a dive back to the snow, but never out of a trick', () => {
    const down = (move: boolean, trick = false): { seconds: number; dived: boolean } => {
      const game = newGame('Caputo');
      game.level.hill!.treesNear = () => [];
      game.startDown(40, 0);
      fly(game, 3, 9, 6);
      if (trick) game.ride!.trick = { name: 'Backflip', sign: -1, done: 20, to: 360 };
      let seconds = 0;
      let dived = false;
      while (!game.grounded && seconds < 3) {
        game.step({ ...IDLE, move });
        dived ||= game.ride!.springing;
        seconds += STEP;
      }
      return { seconds, dived };
    };
    const fall = down(false);
    const dive = down(true);
    expect(dive.dived).toBe(true);
    expect(dive.seconds).toBeLessThan(fall.seconds * 0.4);
    expect(down(true, true).dived).toBe(false);
  });

  it('a jump is the same for both, and a press just before landing still counts', () => {
    const heights = HEROES.map((hero) => {
      const game = newGame(hero);
      game.step({ ...IDLE, jump: true });
      let high = 0;
      for (let i = 0; i < 80; i += 1) {
        game.step({ ...IDLE, jump: true });
        high = Math.max(high, game.y - game.level.hill!.ground(game.x, game.z));
      }
      return high;
    });
    expect(heights[0]).toBeGreaterThan(1.4);
    expect(heights[0]).toBeCloseTo(heights[1], 1);
    const game = newGame();
    fly(game, 0.25, 4, -3);
    game.step({ ...IDLE, jump: true });
    expect(steps(game, 0.15, { ...IDLE, jump: true }).some((event) => event.type === 'jump')).toBe(true);
  });

  it('an edge taken fast throws a hero into the air with no button pressed', () => {
    expect(run('Yaarbro', 'hard', { side: 'black' }).longestAir).toBeGreaterThan(0.6);
  });
});

describe('tricks', () => {
  const high = (hero: HeroName, difficulty: Difficulty, up: number): Game => {
    const game = newGame(hero, difficulty);
    game.startDown(40, 0);
    fly(game, up, 9, 6);
    return game;
  };

  it('up and down flip, left and right spin, and a landed one pushes the hero on', () => {
    const cases: [Partial<Input>, string][] = [[{ moveZ: -1 }, 'Frontflip'], [{ moveZ: 1 }, 'Backflip'], [{ moveX: 1 }, 'Spin'], [{ moveX: -1 }, 'Spin']];
    for (const [held, name] of cases) {
      const game = high('Yaarbro', 'normal', 3);
      const events = steps(game, 2, (now) => (now.grounded || (now.ride!.trick && now.ride!.trick.done > 200) ? IDLE : { ...IDLE, ...held }));
      expect(of(events, 'trick'), name).toMatchObject([{ name, times: 1 }]);
      expect(game.ride!.tricks).toBe(1);
      expect(game.hearts).toBe(3);
    }
  });

  it('one there is no room for is never begun, so steering through a hop costs nothing', () => {
    for (const difficulty of DIFFICULTIES) {
      const game = newGame('Yaarbro', difficulty);
      fly(game, 0.6, 4, 1);
      const events = steps(game, 1.2, (now) => (now.grounded ? IDLE : { ...IDLE, moveX: 1 }));
      expect(of(events, 'crash')).toHaveLength(0);
      expect(of(events, 'trick')).toHaveLength(0);
    }
  });

  it('a flip caught halfway lands on Easy, tumbles the hero on Normal and costs a heart on Hard', () => {
    const cost: Record<Difficulty, { crashes: number; hearts: number }> = { easy: { crashes: 0, hearts: 0 }, normal: { crashes: 1, hearts: 0 }, hard: { crashes: 1, hearts: 1 } };
    for (const difficulty of DIFFICULTIES) {
      const game = newGame('Caputo', difficulty);
      game.startDown(40, 0);
      fly(game, 0.05, 6, -2);
      game.ride!.trick = { name: 'Backflip', sign: -1, done: 180, to: 360 };
      const events = steps(game, 0.3, IDLE);
      expect(of(events, 'crash')).toHaveLength(cost[difficulty].crashes);
      expect(game.heartsLost).toBe(cost[difficulty].hearts);
      expect(game.ride!.tumble > 0).toBe(cost[difficulty].crashes > 0);
    }
  });
});

describe('trees', () => {
  /** Rides a hero straight at a rock on the green trail, which is what a tree is to them. */
  const at = (hero: HeroName, difficulty: Difficulty): { game: Game; events: GameEvent[]; before: number } => {
    const game = newGame(hero, difficulty);
    const tree = game.level.hill!.plan.trees.find((each) => each.rock && each.x < 0)!;
    game.startDown(-tree.z - 5, tree.x);
    game.vz = -9;
    const before = 9;
    const events: GameEvent[] = [];
    while (!of(events, 'tree').length && game.seconds < 3) {
      game.step(IDLE);
      events.push(...game.events);
    }
    return { game, events, before };
  };

  it('bumps on Easy, and knocks a hero down for a heart on Normal and Hard', () => {
    for (const hero of HEROES) {
      for (const difficulty of DIFFICULTIES) {
        const { game, events } = at(hero, difficulty);
        expect(of(events, 'tree').length).toBeGreaterThan(0);
        expect(game.heartsLost, difficulty).toBe(difficulty === 'easy' ? 0 : 1);
        expect(game.ride!.tumble > 0).toBe(difficulty !== 'easy');
        if (difficulty === 'hard') expect(Math.hypot(game.vx, game.vz)).toBeLessThan(3);
        // And is past it soon after, never stuck on it.
        game.hearts = 9;
        const z = game.z;
        steps(game, 5, (now) => ride(now));
        expect(game.z).toBeLessThan(z - 6);
      }
    }
  });

  it('Yaarbro is up and away sooner after a tumble', () => {
    const away = HEROES.map((hero) => {
      const { game } = at(hero, 'normal');
      const z = game.z;
      steps(game, 2.5, (now) => ride(now));
      return z - game.z;
    });
    expect(away[0]).toBeGreaterThan(away[1]);
  });

  it('out of hearts, the hero is back at the last flags with all of them', () => {
    const { game } = at('Yaarbro', 'hard');
    const back = -game.safe.z;
    game.protectedFor = 0;
    game.hurt(game.x, game.z - 1);
    const events = steps(game, 1.5, IDLE);
    expect(events.some((event) => event.type === 'restored')).toBe(true);
    expect(game.hearts).toBe(SLOPE.hard.hearts);
    expect(-game.z).toBeGreaterThanOrEqual(back - 0.01);
    expect(-game.z).toBeLessThan(back + 4);
  });
});

describe('falls and flags', () => {
  it('riding past a line of flags makes it the place a fall goes back to, on the trail the hero is on', () => {
    for (const side of SIDES) {
      const { game, events } = run('Yaarbro', 'normal', { side });
      expect(events.filter((event) => event.type === 'safe')).toHaveLength(game.level.hill!.plan.flags.length);
      const hill = game.level.hill!;
      const lane = hill.plan.sides.find((each) => each.name === side)!;
      expect(game.safe.x).toBeCloseTo(lane.middle(-game.safe.z), 1);
    }
  });

  it('over the side on Hard is a fall, measured from the trail and not from sea level', () => {
    const game = newGame('Caputo', 'hard');
    game.startDown(165, 17);
    const events = steps(game, 6, { ...IDLE, moveX: 1 });
    expect(game.falls).toBeGreaterThan(0);
    expect(events.some((event) => event.type === 'fall')).toBe(true);
    // A hero deep down the hill, on the trail, has not fallen.
    const other = newGame('Caputo', 'hard');
    other.startDown(550, 0);
    steps(other, 0.5, IDLE);
    expect(other.falls).toBe(0);
  });

  it('on Easy the banks keep a hero who only holds one way on the hill', () => {
    for (const hero of HEROES) {
      const game = newGame(hero, 'easy');
      game.startDown(120, 17);
      steps(game, 5, { ...IDLE, moveX: 1 });
      expect(game.falls).toBe(0);
    }
  });
});
