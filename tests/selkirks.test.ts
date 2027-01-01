// The Selkirks (src/levels/selkirks/): a whole mountain to ride down, by either
// trail, as either hero, on every difficulty.
import { afterEach, describe, expect, it } from 'vitest';
import { slideGap } from '../src/game/avalanche';
import { DIFFICULTIES, type Difficulty } from '../src/game/difficulty';
import { Game, type Input } from '../src/game/game';
import { HEROES, STEP, type HeroName } from '../src/game/hero';
import type { Level, Solid } from '../src/game/level';
import { ROUTE_RULE, routeShape } from '../src/game/route-shape';
import { LEVELS, TRIALS } from '../src/levels';
import { MOUNTAINS, PICKED, SELKIRKS } from '../src/levels/selkirks/difficulty';
import { AVALANCHE, EDGES, STRETCHES } from '../src/levels/selkirks/layout';
import { SELKIRKS_LEVEL } from '../src/levels/selkirks/level';
import { SkiCamera, type Rider } from '../src/view/ski-camera';
import { laid } from '../src/view/story/bent';
import { ride, type RiderHabits } from './helpers/rider';

const SIDES = ['green', 'black'] as const;
const still: Input = { moveX: 0, moveZ: 0, jump: false, move: false };

afterEach(() => {
  PICKED.mountain = null;
});

interface Run {
  game: Game;
  back: number;
  falls: number;
  near: number;
  caught: number;
}
const down = (difficulty: Difficulty, hero: HeroName, habits: RiderHabits, longest = 300): Run => {
  const game = new Game(SELKIRKS_LEVEL.build(difficulty), difficulty, hero);
  const run: Run = { game, back: 0, falls: 0, near: 0, caught: 0 };
  while (!game.complete && game.seconds < longest) {
    game.step(ride(game, habits));
    for (const event of game.events) {
      if (event.type === 'restored') run.back += 1;
      if (event.type === 'fall') run.falls += 1;
      if (event.type === 'slide' && event.what === 'near') run.near += 1;
      if (event.type === 'slide' && event.what === 'caught') run.caught += 1;
    }
  }
  return run;
};

describe('the whole run', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const hero of HEROES) {
      for (const side of SIDES) {
        it(`${difficulty}: ${hero} rides it from the top to the finish by the ${side} trail`, () => {
          const { game, back, caught } = down(difficulty, hero, { side });
          expect(game.complete).toBe(true);
          expect(game.seconds).toBeGreaterThan(65);
          expect(game.seconds).toBeLessThan(190);
          expect(back).toBeLessThan(difficulty === 'easy' ? 1 : 5);
          // A rider who knows the way always outruns the snow.
          expect(caught).toBe(0);
        });
      }
    }
  }

  for (const mountain of MOUNTAINS) {
    it(`can be ridden on any difficulty with the ${mountain} mountain`, () => {
      PICKED.mountain = mountain;
      for (const difficulty of DIFFICULTIES) for (const [i, side] of SIDES.entries()) expect(down(difficulty, HEROES[i], { side }).game.complete, `${difficulty} ${side}`).toBe(true);
    });
  }

  it('is kind to a careless rider on Easy, costs them on Normal and is hard on them on Hard', () => {
    const back = { easy: 0, normal: 0, hard: 0 };
    for (const difficulty of DIFFICULTIES) {
      for (const careless of [1, 2, 3]) {
        const run = down(difficulty, HEROES[careless % 2], { side: SIDES[careless % 2], careless });
        back[difficulty] += run.back + run.caught;
        if (difficulty !== 'hard') expect(run.game.complete, `${difficulty} ${careless}`).toBe(true);
      }
    }
    expect(back.easy).toBe(0);
    expect(back.normal).toBeGreaterThan(5);
    expect(back.hard).toBeGreaterThan(back.normal * 1.5);
  });
});

describe('the mountain', () => {
  it('is a trial: on no screen until the owner has ridden it', () => {
    expect(TRIALS).toContain(SELKIRKS_LEVEL);
    expect(LEVELS).not.toContain(SELKIRKS_LEVEL);
    expect(SELKIRKS_LEVEL.devOnly).toBe(true);
  });

  it('drops a long way, and further the harder it is', () => {
    const drops = DIFFICULTIES.map((difficulty) => -SELKIRKS_LEVEL.build(difficulty).hill!.trail(1250, 0));
    expect(drops[0]).toBeGreaterThan(350);
    expect(drops[1]).toBeGreaterThan(drops[0] + 50);
    expect(drops[2]).toBeGreaterThan(drops[1] + 50);
  });

  it('has something to do every few seconds, all the way down both trails', () => {
    for (const difficulty of DIFFICULTIES) {
      const { hill, course, slide } = SELKIRKS_LEVEL.build(difficulty);
      for (const side of hill!.plan.sides) {
        const here = (s: number, x: number): boolean => !hill!.forked(s) || Math.abs(x - side.middle(s)) < side.half + 1;
        const things = [
          0,
          ...course!.gates.filter((each) => here(each.s, each.x)).map((each) => each.s),
          ...course!.logs.filter((each) => here(each.s, (each.from + each.to) / 2)).map((each) => each.s),
          ...course!.ice.filter((each) => here(each.s, (each.left + each.right) / 2)).map((each) => each.s),
          ...hill!.plan.trees.filter((each) => each.rock && here(-each.z, each.x)).map((each) => -each.z),
          ...(hill!.plan.ramps ?? []).filter((each) => here(each.s, each.x)).map((each) => each.s),
          ...(side.name === 'black' ? EDGES.black : []),
          ...EDGES.shared,
          slide!.spot.from,
          hill!.plan.finish,
        ].sort((a, b) => a - b);
        const gaps = things.slice(1).map((s, i) => ({ s, long: s - things[i] }));
        // Under two and a half seconds at full speed.
        // But for a moment to find your feet at the top, and the glide to the finish.
        for (const { s, long } of gaps.slice(1, -1)) expect(long, `${difficulty} ${side.name} before ${s.toFixed(0)}`).toBeLessThan(SELKIRKS[difficulty].ride.top * 2.5 + (difficulty === 'easy' ? 17 : 4));
      }
    }
  });

  it('never folds over itself where it turns, and its two trails join with no step between them', () => {
    for (const difficulty of DIFFICULTIES) {
      const hill = SELKIRKS_LEVEL.build(difficulty).hill!;
      const { bend, sides } = hill.plan;
      for (let s = 0; s < 1270; s += 2) {
        for (const side of sides) for (const hand of [-1, 1]) expect(Math.abs(bend!.curve(s) * (side.middle(s) + hand * (side.half + 4))), `at ${s}`).toBeLessThan(0.75);
        if (!hill.forked(s)) expect(sides[0].middle(s)).toBeCloseTo(sides[1].middle(s), 3);
        for (const side of sides) {
          const x = side.middle(s);
          const ramp = (hill.plan.ramps ?? []).some((each) => s > each.s - 2 && s < each.s + each.long + 3);
          if (!ramp) expect(Math.abs(hill.ground(x, -s - 1) - hill.ground(x, -s)), `${side.name} at ${s}`).toBeLessThan(1.6);
        }
      }
    }
  });

  it('leaves a way through every row of rocks, and none stand where a hero is set down', () => {
    for (const difficulty of DIFFICULTIES) {
      const { hill } = SELKIRKS_LEVEL.build(difficulty);
      for (const flag of hill!.plan.flags) {
        for (const side of hill!.plan.sides) {
          for (const tree of hill!.plan.trees) {
            const ahead = -tree.z - flag;
            if (ahead > -1 && ahead < 6) expect(Math.abs(tree.x - side.middle(flag)), `${difficulty} flag ${flag}`).toBeGreaterThan(tree.radius + 0.7);
          }
        }
      }
    }
  });

  it('turns: across the screen and toward the camera as well as away from it, and the camera comes round for it', () => {
    const level = SELKIRKS_LEVEL.build('normal');
    const hill = level.hill!;
    const camera = new SkiCamera();
    const every = Array.from({ length: 125 }, (_, i) => 5 + i * 10);
    const solids = every.map((s) => ({ id: `s${s}`, shape: 'round', ...laid(hill.plan.bend, hill.plan.sides[0].middle(s), -s) }) as unknown as Solid);
    const sections = every.map((s) => {
      camera.snap({ x: hill.plan.sides[0].middle(s), y: 0, z: -s, vx: 0, vz: -1, grounded: true, top: 13 } as Rider, hill);
      return { solids: [`s${s}`], facing: hill.plan.bend!.headingAt(s) + camera.round };
    });
    const end = laid(hill.plan.bend, 0, -1250);
    const shape = routeShape({ ...level, solids, sections, route: solids.map((each) => each.id), leaf: { ...level.leaf, ...end } } as unknown as Level);
    expect(shape.away).toBeLessThan(0.7);
    // A camera that rides with the hero sees them cross it one way only, so the two ways across count together.
    expect(shape.left + shape.right).toBeGreaterThan(ROUTE_RULE.leastEachSide * 2);
    expect(shape.toward).toBeGreaterThan(ROUTE_RULE.leastToward);
    expect(shape.turns).toBeGreaterThanOrEqual(5);
    expect(shape.cameraTurns).toBeGreaterThanOrEqual(ROUTE_RULE.leastCameraTurns);
  });
});

describe('the camera on the way down', () => {
  /** Where a place on the mountain is on the straightened trail, looked for from a place near it. */
  const unlaid = (game: Game, x: number, z: number): { x: number; z: number } => {
    const at = { x: game.x, z: game.z };
    for (let i = 0; i < 40; i += 1) {
      const on = laid(game.level.hill!.plan.bend, at.x, at.z);
      const [ex, ez] = [x - on.x, z - on.z];
      at.x += (ex * Math.cos(on.turn) - ez * Math.sin(on.turn)) * 0.8;
      at.z += (ez * Math.cos(on.turn) + ex * Math.sin(on.turn)) * 0.8;
    }
    return at;
  };

  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: keeps the hero in the picture and stays out of the snow, from behind, from the side and from in front`, () => {
      for (const [i, side] of SIDES.entries()) {
        const game = new Game(SELKIRKS_LEVEL.build(difficulty), difficulty, HEROES[i]);
        const hill = game.level.hill!;
        const camera = new SkiCamera();
        const rider = (): Rider => ({ x: game.x, y: game.y, z: game.z, vx: game.vx, vz: game.vz, grounded: game.grounded, top: game.ride!.numbers.top });
        let frame = 0;
        const seen = { side: 0, front: 0 };
        while (!game.complete && game.seconds < 250) {
          const { z } = game;
          game.step(ride(game, { side, jumps: i === 1 }));
          if (game.z > z + 1) camera.snap(rider(), hill);
          camera.step(rider(), hill, STEP);
          if (Math.abs(Math.abs(camera.round) - 90) < 2) seen.side += 1;
          if (Math.abs(Math.abs(camera.round) - 180) < 2) seen.front += 1;
          frame += 1;
          if (frame % 6 || hill.off(game.x, game.z) > 1) continue;
          const view = camera.view(hill);
          const on = laid(hill.plan.bend, game.x, game.z);
          const under = unlaid(game, view.from.x, view.from.z);
          expect(view.from.y, `snow at ${-game.z}`).toBeGreaterThan(hill.ground(under.x, under.z) + 0.8);
          const flat = Math.hypot(view.look.x, view.look.z);
          for (const high of [0, 2.2]) {
            const to = { x: on.x - view.from.x, y: game.y + high - view.from.y, z: on.z - view.from.z };
            const ahead = to.x * view.look.x + to.y * view.look.y + to.z * view.look.z;
            const up = -to.x * (view.look.x / flat) * view.look.y + to.y * flat - to.z * (view.look.z / flat) * view.look.y;
            const aside = (-to.x * view.look.z + to.z * view.look.x) / flat;
            const tall = Math.tan((view.sees * Math.PI) / 360);
            expect(ahead, `in front at ${-game.z}`).toBeGreaterThan(1);
            expect(Math.abs(up / ahead / tall), `up at ${-game.z}`).toBeLessThan(0.98);
            // An iPad held sideways, the narrower of the two screens.
            expect(Math.abs(aside / ahead / tall), `aside at ${-game.z}`).toBeLessThan(1.25);
          }
        }
        expect(game.complete).toBe(true);
        expect(seen.side).toBeGreaterThan(200);
        expect(seen.front).toBeGreaterThan(150);
      }
    });
  }
});

describe('the avalanche on the way down', () => {
  const into = (difficulty: Difficulty, input: (game: Game) => Input, seconds: number): { game: Game; closest: number; caught: number } => {
    const game = new Game(SELKIRKS_LEVEL.build(difficulty), difficulty, 'Yaarbro');
    game.startDown(AVALANCHE.from - 30, game.level.hill!.plan.sides[0].middle(AVALANCHE.from - 30));
    let closest = Infinity;
    let caught = 0;
    for (let i = 0; i < seconds * 60 && -game.z < AVALANCHE.to; i += 1) {
      game.step(input(game));
      closest = Math.min(closest, slideGap(game.slide!, -game.z) ?? Infinity);
      if (game.events.some((event) => event.type === 'slide' && event.what === 'caught')) caught += 1;
    }
    return { game, closest, caught };
  };
  const stops = (game: Game): Input => (-game.z > 770 ? { ...still, moveZ: 1 } : ride(game));

  it('never catches anyone on Easy, even one who stops dead, but comes up close behind', () => {
    const { closest, caught } = into('easy', stops, 30);
    expect(caught).toBe(0);
    expect(closest).toBeLessThan(10);
    expect(closest).toBeGreaterThan(3);
  });

  for (const difficulty of ['normal', 'hard'] as const) {
    it(`catches a hero who stops on ${difficulty}, and sends them back to the flags above it`, () => {
      const { game, caught } = into(difficulty, stops, 12);
      expect(caught).toBeGreaterThan(0);
      for (let i = 0; i < 180; i += 1) game.step(still);
      expect(-game.z).toBeLessThan(AVALANCHE.from + 45);
      expect(game.slide!.phase).not.toBe('spent');
    });

    it(`is always on the heels of a good rider on ${difficulty}, and never catches them`, () => {
      const { game, closest, caught } = into(difficulty, (each) => ride(each), 30);
      expect(caught).toBe(0);
      expect(closest).toBeLessThan(25);
      expect(-game.z).toBeGreaterThanOrEqual(AVALANCHE.to);
    });
  }
});

describe('the things to find', () => {
  /** Rides from above a leaf as told, and says whether it was picked up. */
  const finds = (difficulty: Difficulty, leaf: string, from: number, side: 0 | 1, input: (game: Game) => Input): boolean =>
    HEROES.some((hero) => {
      const game = new Game(SELKIRKS_LEVEL.build(difficulty), difficulty, hero);
      const goal = game.level.pickups!.find((each) => each.id === leaf)!;
      game.startDown(from, game.level.hill!.plan.sides[side].middle(from));
      for (let i = 0; i < 1800 && -game.z < -goal.z + 6; i += 1) game.step(input(game));
      return game.collected.has(leaf);
    });
  const toward = (game: Game, x: number, ahead = 8): number => {
    const want = (Math.atan2(x - game.x, ahead) * 180) / Math.PI;
    const off = want - game.ride!.angle - game.ride!.turning * 0.05;
    return Math.abs(off) < 4 ? 0 : Math.sign(off);
  };

  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: each of the three leaves can be reached`, () => {
      const { hill, pickups } = SELKIRKS_LEVEL.build(difficulty);
      expect(pickups!.filter((each) => each.kind === 'leaf')).toHaveLength(3);
      // Two in the air, for a jump at the speed of the run: off the lip of the black trail's second edge, and off the end of the last big ramp.
      const ramp = hill!.plan.ramps!.filter((each) => each.s > 450 && each.s < 750).at(-1)!;
      for (const [leaf, from, side, turns, lip] of [['leaf-edge', 220, 1, 272, EDGES.black[1]], ['leaf-ramp', 574, 0, 630, ramp.s + ramp.long]] as const) {
        const { x } = pickups!.find((each) => each.id === leaf)!;
        const found = [0, 1, 2, 3, 4, 5].some((early) =>
          finds(difficulty, leaf, from, side, (game) => {
            const rides = ride(game, { side: SIDES[side] });
            return { ...rides, ...(-game.z > turns ? { moveX: toward(game, x, 6) } : {}), jump: rides.jump || (game.grounded && -game.z > lip - 0.5 - early * 0.6) };
          }),
        );
        expect(found, leaf).toBe(true);
      }
      // Against the bank at the edge of the green trail.
      const wood = pickups!.find((each) => each.id === 'leaf-wood')!;
      expect(finds(difficulty, 'leaf-wood', -wood.z - 60, 0, (game) => ({ ...still, moveX: toward(game, wood.x, Math.max(3, -wood.z + game.z)) }))).toBe(true);
    });
  }

  it('lets a play page start at any of its stretches', () => {
    for (const { s } of STRETCHES) {
      const game = new Game(SELKIRKS_LEVEL.build('hard'), 'hard', 'Caputo');
      game.startDown(s, game.level.hill!.plan.sides[0].middle(s));
      for (let i = 0; i < 120; i += 1) game.step(ride(game));
      expect(-game.z).toBeGreaterThan(s + 3);
    }
  });
});

describe('the new button on the way down', () => {
  for (const hero of HEROES) {
    it(`${hero} sends a marmot tumbling with it`, () => {
      const game = new Game(SELKIRKS_LEVEL.build('normal'), 'normal', hero, { ability: true });
      game.startDown(918, game.level.hill!.plan.sides[0].middle(918));
      let sent = false;
      for (let i = 0; i < 1500 && !sent; i += 1) {
        const near = game.course!.sledders.some((sled) => (sled.phase === 'riding' || sled.phase === 'winding' || sled.phase === 'tired') && Math.hypot(sled.x - game.x, sled.z - game.z) < 10);
        game.step({ ...ride(game), attack: near && i % 2 === 0 });
        sent = game.events.some((event) => event.type === 'course' && event.what === 'sled' && event.did === 'beaten');
      }
      expect(sent).toBe(true);
      expect(game.ability!.used).toBeGreaterThan(0);
    });
  }
});
