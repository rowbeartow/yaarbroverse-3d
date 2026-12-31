// The camera behind a rider (src/view/ski-camera.ts): what makes the hill look
// steep, held to numbers.
import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { HEROES, STEP } from '../src/game/hero';
import { ON_TRIAL, STEEPNESSES } from '../src/levels/practice-slope/difficulty';
import { PRACTICE_SLOPE } from '../src/levels/practice-slope/level';
import { SKI_CAMERA, SKI_CAMERA_AT, SkiCamera, type Rider } from '../src/view/ski-camera';
import { ride } from './helpers/rider';

afterEach(() => {
  ON_TRIAL.steepness = 'steeper';
  SKI_CAMERA_AT.height = 'low';
});

const riderOf = (game: Game): Rider => ({ x: game.x, y: game.y, z: game.z, vx: game.vx, vz: game.vz, grounded: game.grounded, top: game.ride!.numbers.top });

/** Rides a whole run, handing every frame to `look`. */
const film = (look: (game: Game, camera: SkiCamera) => void, side: 'green' | 'black' = 'black', hero = HEROES[0], jumps = false): void => {
  const game = new Game(PRACTICE_SLOPE.build('hard'), 'hard', hero);
  const camera = new SkiCamera();
  while (!game.complete && game.seconds < 60) {
    const { z } = game;
    game.step(ride(game, { side, jumps }));
    // Sent back to the flags: the camera is there at once, as in the game.
    if (game.z > z + 1) camera.snap(riderOf(game), game.level.hill!);
    camera.step(riderOf(game), game.level.hill!, STEP);
    look(game, camera);
  }
};

/** How far up the picture a place is, from -1 (bottom) to 1 (top), and whether it is in front. */
const upOf = (view: ReturnType<SkiCamera['view']>, at: { x: number; y: number; z: number }): number => {
  const to = { x: at.x - view.from.x, y: at.y - view.from.y, z: at.z - view.from.z };
  const flat = Math.hypot(view.look.x, view.look.z);
  const ahead = to.x * view.look.x + to.y * view.look.y + to.z * view.look.z;
  const up = -to.x * (view.look.x / flat) * view.look.y + to.y * flat - to.z * (view.look.z / flat) * view.look.y;
  return up / ahead / Math.tan((view.sees * Math.PI) / 360);
};

describe('the ski camera', () => {
  for (const steepness of STEEPNESSES) {
    for (const height of ['low', 'high'] as const) {
      it(`${steepness}, ${height}: the hero is always in the picture, and the camera is never in the snow`, () => {
        ON_TRIAL.steepness = steepness;
        SKI_CAMERA_AT.height = height;
        for (const side of ['green', 'black'] as const) {
          film(
            (game, camera) => {
              const hill = game.level.hill!;
              const view = camera.view(hill);
              expect(view.from.y).toBeGreaterThan(hill.ground(view.from.x, view.from.z) + SKI_CAMERA.clear - 0.01);
              // Sliding off the side of the mountain is a fall already.
              if (hill.off(game.x, game.z) > 1) return;
              // Feet over the bottom edge, head under the top one.
              expect(upOf(view, game)).toBeGreaterThan(-0.97);
              expect(upOf(view, { x: game.x, y: game.y + 2.2, z: game.z })).toBeLessThan(0.97);
            },
            side,
            HEROES[side === 'green' ? 0 : 1],
            true,
          );
        }
      });
    }
  }

  it('tips down with the hill: gently on a flat stretch, a long way on a headwall', () => {
    let least = 90;
    let most = 0;
    film((game, camera) => {
      if (-game.z > 80 && -game.z < 130) {
        least = Math.min(least, camera.tilt);
        most = Math.max(most, camera.tilt);
      }
    });
    expect(least).toBeLessThan(20);
    expect(most).toBeGreaterThan(33);
  });

  it('never swings: over the sharpest edge it tips no faster than a head does, and there is no roll in it at all', () => {
    ON_TRIAL.steepness = 'steepest';
    let before: number | null = null;
    let fastest = 0;
    let z = 0;
    film((game, camera) => {
      // Sent back to the flags is a cut, not a swing.
      if (game.z > z + 1) before = null;
      z = game.z;
      if (before !== null) fastest = Math.max(fastest, Math.abs(camera.tilt - before) / STEP);
      before = camera.tilt;
    });
    expect(fastest).toBeLessThan(75);
  });

  it('stands close enough to the snow that the trail beyond an edge is out of sight', () => {
    // Just before the edge, the snow 25 m on is behind the lip: the line from the camera to it passes under the snow.
    let hidden = false;
    film((game, camera) => {
      const s = -game.z;
      if (s < 90 || s > 94) return;
      const hill = game.level.hill!;
      const { from } = camera.view(hill);
      const to = { x: 17, y: hill.ground(17, -(s + 25)), z: -(s + 25) };
      for (let t = 0.1; t < 0.95; t += 0.02) {
        const x = from.x + (to.x - from.x) * t;
        const z = from.z + (to.z - from.z) * t;
        if (from.y + (to.y - from.y) * t < hill.ground(x, z) - 0.05) hidden = true;
      }
    });
    expect(hidden).toBe(true);
  });

  it('sees wider at speed, by a little', () => {
    let widest = 0;
    film((game, camera) => {
      widest = Math.max(widest, camera.view(game.level.hill!).sees);
    });
    expect(widest).toBeGreaterThan(SKI_CAMERA.sees + 3);
    expect(widest).toBeLessThanOrEqual(SKI_CAMERA.seesFast);
  });
});
