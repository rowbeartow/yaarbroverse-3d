// How Caputo's long body moves (src/game/cat.ts): he turns in an arc, his head
// and rump stop at walls, and he is drawn along what he stands on
// (src/view/cat-pose.ts). Where he can stand and how far he jumps stay as they
// are for Yaarbro.

import { describe, expect, it } from 'vitest';
import { CAT, angleBetween, comeRound, paceThroughTurn } from '../src/game/cat';
import { Game, IDLE } from '../src/game/game';
import { MOVE, STEP, type HeroName } from '../src/game/hero';
import type { Level } from '../src/game/level';
import { CAT_POSE, CURVE_BONES, bendOf, drawnFacing, gaitFor, pounceShare, readableSlope, rockAt, rockTilt, slamWeight, tiltOn } from '../src/view/cat-pose';
import { HERO_MODELS } from '../src/view/hero-model';
import { JUMP, LEFT, RIGHT, hold, solid, untilLanded, yard } from './helpers/yard';

const as = (hero: HeroName, level: Level = yard()): Game => new Game(level, 'normal', hero);
const head = (game: Game, reach = CAT.headAhead + CAT.headRadius): { x: number; z: number } => ({
  x: game.x + Math.sin(game.facing) * reach,
  z: game.z + Math.cos(game.facing) * reach,
});

describe('turning', () => {
  it('takes the short way round, and never more than asked', () => {
    expect(angleBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
    expect(comeRound(3, -3, 0.1)).toBeCloseTo(3.1, 9);
    expect(comeRound(0, 0.05, 0.1)).toBeCloseTo(0.05, 9);
  });

  it('comes round at a cat’s rate, not in one go, and is back at a run in under half a second', () => {
    const game = as('Caputo');
    hold(game, RIGHT, 0.5);
    let was = game.facing;
    let taken = 0;
    for (let i = 0; i < 60; i += 1) {
      game.step({ ...IDLE, ...LEFT });
      expect(Math.abs(angleBetween(was, game.facing))).toBeLessThanOrEqual(CAT.turnSlow * STEP + 1e-6);
      was = game.facing;
      if (game.vx < -MOVE.walkSpeed + 0.01 && !taken) taken = i * STEP;
    }
    expect(game.facing).toBeCloseTo(-Math.PI / 2, 5);
    expect(taken).toBeGreaterThan(0.25);
    expect(taken).toBeLessThan(0.45);
  });

  it('is an arc: he moves off to one side as he comes round, by less than a metre', () => {
    const game = as('Caputo');
    hold(game, RIGHT, 0.5);
    hold(game, LEFT, 0.6);
    expect(Math.abs(game.z)).toBeGreaterThan(0.15);
    expect(Math.abs(game.z)).toBeLessThan(1);
  });

  it('from standing he steps round toward what is behind him, not spinning on the spot', () => {
    const game = as('Caputo');
    game.facing = Math.PI / 2;
    hold(game, LEFT, 0.12);
    expect(Math.abs(angleBetween(game.facing, Math.PI / 2))).toBeGreaterThan(0.8);
    expect(Math.hypot(game.x, game.z)).toBeGreaterThan(0.05);
  });

  it('never carries him further past an edge he turns back from than it does Yaarbro', () => {
    const furthest = (hero: HeroName): number => {
      const game = as(hero);
      hold(game, RIGHT, 0.5);
      let most = game.x;
      hold(game, LEFT, 0.5, () => (most = Math.max(most, game.x)));
      return most;
    };
    expect(furthest('Caputo')).toBeLessThanOrEqual(furthest('Yaarbro') + 0.02);
  });

  it('goes at full speed straight on, slower the further round he has to come, and steps when it is behind him', () => {
    expect(paceThroughTurn(6, 0)).toBe(6);
    expect(paceThroughTurn(6, 1)).toBeCloseTo(6 * Math.cos(1), 9);
    expect(paceThroughTurn(6, Math.PI)).toBe(CAT.roundSpeed);
    expect(paceThroughTurn(0.5, Math.PI)).toBe(0.5);
  });

  it('knocked back by a hit, he still faces what hit him', () => {
    const game = as('Caputo');
    hold(game, RIGHT, 0.5);
    game.hurt(game.x + 1, game.z);
    hold(game, {}, 0.2);
    expect(game.vx).toBeLessThan(0);
    expect(game.facing).toBeCloseTo(Math.PI / 2, 5);
  });

  it('Yaarbro still turns in one step', () => {
    const game = as('Yaarbro');
    hold(game, RIGHT, 0.5);
    hold(game, LEFT, 0.3);
    expect(game.facing).toBeCloseTo(-Math.PI / 2, 5);
  });
});

describe('his body at a wall', () => {
  const wall = solid('wall', 6, 0, 1, 3, 3);

  it('his nose stops at it, where Yaarbro walks up to it with his chest', () => {
    const caputo = hold(as('Caputo', yard([wall])), RIGHT, 2);
    expect(head(caputo).x).toBeCloseTo(5, 2);
    const yaarbro = hold(as('Yaarbro', yard([wall])), RIGHT, 2);
    expect(yaarbro.x).toBeCloseTo(5 - MOVE.bodyRadius, 5);
  });

  it('turning beside it, his head pushes him off it and never goes in', () => {
    const game = as('Caputo', yard([wall]));
    game.x = 4.5;
    game.facing = 0;
    hold(game, { moveX: 1, moveZ: -0.3 }, 1, () => expect(head(game).x).toBeLessThanOrEqual(5.02));
  });

  it('it never pushes him off what he is standing on', () => {
    // A narrow ledge along the foot of a cliff, with a drop on the other side.
    const level = yard([solid('ledge', 30, 0, 0.5, 6, 0), solid('cliff', 31.5, 0, 1, 6, 4)], { spawn: { x: 30, y: 0, z: 0 } });
    for (const turn of [RIGHT, { moveX: 1, moveZ: 1 }, { moveX: 1, moveZ: -1 }]) {
      const game = as('Caputo', level);
      hold(game, turn, 1);
      expect(game.groundId).toBe('ledge');
      expect(game.falls).toBe(0);
    }
  });

  it('his head reaches over a low step, so he can jump up it from its foot', () => {
    const game = hold(as('Caputo', yard([solid('step', 10, 0, 5, 3, 0.8)])), RIGHT, 2);
    expect(game.x).toBeCloseTo(5 - MOVE.bodyRadius, 5);
    untilLanded(hold(game, { ...RIGHT, ...JUMP }, 0.4), RIGHT);
    expect(game.groundId).toBe('step');
  });

  it('jumps up onto a high ledge from its foot', () => {
    const game = hold(as('Caputo', yard([solid('ledge', 6, 0, 1, 3, 1.6)])), RIGHT, 2);
    for (let i = 0; i < 60 && game.groundId !== 'ledge'; i += 1) game.step({ ...IDLE, ...RIGHT, jump: true });
    expect(game.groundId).toBe('ledge');
  });
});

describe('what stays the same', () => {
  it('a running jump carries him exactly as far and as high as Yaarbro', () => {
    const jump = (hero: HeroName): [number, number] => {
      const game = as(hero, yard([solid('long', 40, 0, 40, 5, 0)]));
      hold(game, RIGHT, 0.5);
      const from = game.x;
      const highest = untilLanded(game, { ...RIGHT, jump: true });
      hold(game, { ...RIGHT, jump: true }, STEP);
      const top = untilLanded(game, { ...RIGHT, jump: true });
      return [game.x - from, Math.max(highest, top)];
    };
    const [far, high] = jump('Caputo');
    const [farY, highY] = jump('Yaarbro');
    expect(far).toBeCloseTo(farY, 6);
    expect(high).toBeCloseTo(highY, 6);
  });

  it('a pounce strikes from his head, and nothing else of his does', () => {
    const game = as('Caputo');
    expect(game.strikesAt).toBeNull();
    hold(game, { ...RIGHT, move: true }, STEP);
    expect(game.strikesAt!.x).toBeCloseTo(game.x + CAT.strikeAhead, 5);
    const yaarbro = as('Yaarbro');
    hold(yaarbro, { ...RIGHT, move: true }, 0.5);
    expect(yaarbro.strikesAt).toBeNull();
  });
});

describe('how he is drawn', () => {
  it('nose up when he faces up a tilted log, down when he faces down it, and level but tipped sideways across it', () => {
    // It rises toward +z.
    expect(tiltOn(0.4, 0).nose).toBeCloseTo(Math.atan(0.4), 9);
    expect(tiltOn(0.4, Math.PI).nose).toBeCloseTo(-Math.atan(0.4), 9);
    const across = tiltOn(0.4, Math.PI / 2);
    expect(across.nose).toBeCloseTo(0, 9);
    // Facing +x his left is -z, the low side.
    expect(across.side).toBeCloseTo(-Math.atan(0.4), 9);
    expect(tiltOn(0, 1)).toEqual({ nose: 0, side: -0 });
  });

  it('on a log that tips he is drawn a little steeper than it, and never by much', () => {
    expect(readableSlope(0)).toBe(0);
    // Four degrees, as much as it tips under a run on Normal: he shows eight.
    expect(Math.atan(readableSlope(Math.tan(0.07)))).toBeCloseTo(0.14, 6);
    expect(Math.atan(readableSlope(-Math.tan(0.45)))).toBeCloseTo(-0.45 - CAT_POSE.extra, 6);
  });

  it('it rocks under him from level, far enough to see before a run has carried him over it', () => {
    expect(rockAt(0)).toBe(0);
    // Easy's log, 5 m long, is crossed in 0.8 of a second.
    const most = Math.max(...Array.from({ length: 48 }, (_, i) => Math.abs(rockAt(i / 60)))) * CAT_POSE.rock.cat;
    expect((most * 180) / Math.PI).toBeGreaterThan(12);
    // Along the log he rolls with it; across it his nose goes up and down.
    expect(rockTilt(0.2, Math.PI)).toMatchObject({ side: -0.2 });
    expect(Math.abs(rockTilt(0.2, Math.PI).nose)).toBeLessThan(1e-9);
    expect(rockTilt(0.2, Math.PI / 2).nose).toBeCloseTo(0.2, 9);
  });

  it('goes through a pounce from the crouch to coming down, never back, and is off his feet at once', () => {
    let was = -1;
    let rise: number = MOVE.pounceHop;
    for (let t = 0; t < 0.6; t += STEP) {
      if (t > MOVE.pounceTime) rise -= MOVE.gravity * STEP;
      const now = pounceShare(t, rise);
      expect(now).toBeGreaterThanOrEqual(was);
      was = now;
    }
    expect(was).toBeGreaterThan(0.95);
    // The crouch is over within an eighth of a second.
    expect(pounceShare(0.126, MOVE.pounceHop)).toBeGreaterThan(0.24);
  });

  it('a heavy landing holds him longer when he stays than when he runs on', () => {
    expect(slamWeight(0, true)).toBe(1);
    expect(slamWeight(0.31, true)).toBe(0);
    expect(slamWeight(0.31, false)).toBe(1);
    expect(slamWeight(0.6, false)).toBe(0);
  });

  it('starts straight into the run and stops out of it, with no trot between', () => {
    const bands = HERO_MODELS.Caputo.gaits!;
    expect(gaitFor('walk', 0.2, 1, bands)).toBe('walk');
    expect(gaitFor('walk', 0.4, 1, bands)).toBe('run');
    expect(gaitFor('run', 0.4, -1, bands)).toBe('run');
    // At a steady pace the bands decide, as before.
    expect(gaitFor('walk', 0.4, 0, bands)).toBe('trot');
    expect(gaitFor('run', 0.2, 0, bands)).toBe('walk');
  });

  it('bends with the turn, up to all the way', () => {
    expect(bendOf(0)).toBe(0);
    expect(bendOf(CAT_POSE.fullTurn * 3)).toBe(1);
    expect(bendOf(-CAT_POSE.fullTurn / 2)).toBeCloseTo(-0.5, 9);
    // His front follows the turn, his tail swings the other way.
    const front = CURVE_BONES.filter(({ share }) => share > 0).reduce((sum, { share }) => sum + share, 0);
    expect(front).toBeCloseTo(1, 9);
    expect(CURVE_BONES.filter(({ bone }) => bone.startsWith('tail')).every(({ share }) => share < 0)).toBe(true);
  });

  it('follows the rules closely, but never whips round', () => {
    expect(drawnFacing(0, 0.1, 1 / 60)).toBeGreaterThan(0.03);
    expect(drawnFacing(0, 3, 1 / 60)).toBeCloseTo(CAT_POSE.fastest / 60, 6);
  });
});
