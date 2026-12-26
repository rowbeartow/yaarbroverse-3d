// Jumping into the water, played through the rules, the picture and the stick
// together, as main.ts and grove-view.ts join them: the owner found that a
// jump in turned the picture about and sent the hero another way (2026-12-24).

import { describe, expect, it } from 'vitest';
import { Game, type Input } from '../src/game/game';
import { STEP } from '../src/game/hero';
import { buildLake } from '../src/levels/cocolalla/layout';
import { cameraFor, placesCamera, stickToLevel, wrapDegrees } from '../src/view/route-camera';
import { PictureTurn, SWIM_CAMERA, StickFrame, headingToFacing } from '../src/view/swim-camera';

type Press = Partial<Pick<Input, 'moveX' | 'moveZ' | 'jump' | 'move'>>;
const WAYS: [string, Press][] = [
  ['away', { moveZ: -1 }],
  ['right', { moveX: 1 }],
  ['toward', { moveZ: 1 }],
  ['left', { moveX: -1 }],
  ['away and right', { moveX: Math.SQRT1_2, moveZ: -Math.SQRT1_2 }],
  ['toward and left', { moveX: -Math.SQRT1_2, moveZ: Math.SQRT1_2 }],
];

/** The hero on a solid of the lake, with the picture and the stick. */
class Play {
  readonly game: Game;
  readonly turn = new PictureTurn();
  private readonly stick = new StickFrame();
  private last: string;
  private jumped = false;
  constructor(readonly from: string) {
    this.game = new Game(buildLake('hard'), 'hard', 'Yaarbro');
    const s = this.game.level.solids.find((each) => each.id === from)!;
    Object.assign(this.game, { x: s.x, z: s.z, y: s.top, vy: 0, vx: 0, vz: 0 });
    this.last = from;
    this.turn.snap(cameraFor(this.game.level, from).facing);
    for (let i = 0; i < 5; i += 1) this.step({});
    expect(this.game.grounded).toBe(true);
  }
  step(press: Press): void {
    const { game, turn } = this;
    const jump = press.jump ?? false;
    const input = { moveX: 0, moveZ: 0, move: false, movePressed: false, ...press, jump, jumpPressed: jump && !this.jumped } as Input;
    this.jumped = jump;
    game.step(stickToLevel(input, this.stick.facing(input, turn.facing, turn.share > 0 || game.swimming)));
    if (game.groundId && placesCamera(game.level, game.groundId)) this.last = game.groundId;
    turn.step({ diving: game.diving, heading: game.facing, across: Math.hypot(game.vx, game.vz), up: game.vy }, cameraFor(game.level, this.last).facing, STEP);
  }
  /** Runs and jumps this way until in the water. False if land was in the way. */
  jumpIn(press: Press): boolean {
    for (let i = 0; i < 400; i += 1) {
      this.step({ ...press, jump: this.game.grounded ? i % 30 > 15 : false });
      if (this.game.swimming) return true;
    }
    return false;
  }
  heading(): number {
    return headingToFacing(this.game.facing);
  }
}

const apart = (a: number, b: number): number => Math.abs(wrapDegrees(a - b));

describe('jumping into the lake', () => {
  for (const from of ['jetty', 'dock', 'boardwalk', 'pike-log']) {
    it(`off the ${from}: the picture stays as it was and the hero keeps going the same way`, () => {
      let tried = 0;
      for (const [name, press] of WAYS) {
        const play = new Play(from);
        if (!play.jumpIn(press)) continue;
        tried += 1;
        const picture = play.turn.facing;
        const heading = play.heading();
        let plunged = false;
        for (let i = 0; i < 180 && play.game.swimming; i += 1) {
          // The key let go for a moment and pressed again, in the middle of the plunge: it means what it meant.
          play.step(i > 40 && i < 46 ? {} : press);
          plunged ||= play.game.under;
          expect(play.turn.share, `${name}: no dive`).toBe(0);
          expect(apart(play.turn.facing, picture), `${name}: picture`).toBeLessThan(3);
          if (Math.hypot(play.game.vx, play.game.vz) > 1) expect(apart(play.heading(), heading), `${name}: heading`).toBeLessThan(8);
        }
        expect(plunged, `${name}: went under`).toBe(true);
      }
      expect(tried).toBeGreaterThan(2);
    });
  }

  it('a dive that is asked for still brings the view in behind the swimmer, with a held stick meaning what it meant', () => {
    for (const [name, press] of WAYS) {
      const play = new Play('jetty');
      if (!play.jumpIn(press)) continue;
      const heading = play.heading();
      let was = play.turn.facing;
      let fastest = 0;
      for (let i = 0; i < 90; i += 1) {
        play.step({ ...press, move: true });
        fastest = Math.max(fastest, apart(play.turn.facing, was) / STEP);
        was = play.turn.facing;
        if (Math.hypot(play.game.vx, play.game.vz) > 1) expect(apart(play.heading(), heading), name).toBeLessThan(8);
      }
      expect(play.turn.share, name).toBe(1);
      expect(apart(play.turn.facing, play.heading()), name).toBeLessThan(20);
      expect(fastest, `${name}: no whip`).toBeLessThan(260);
      // Up again: the picture comes back round at a steady pace, and the hero swims on the same way.
      fastest = 0;
      for (let i = 0; i < 400; i += 1) {
        play.step(press);
        fastest = Math.max(fastest, apart(play.turn.facing, was) / STEP);
        was = play.turn.facing;
      }
      expect(play.turn.share, name).toBe(0);
      expect(fastest, `${name}: no whip coming up`).toBeLessThan(SWIM_CAMERA.turnMost + 5);
      expect(apart(play.turn.facing, cameraFor(play.game.level, 'jetty').facing), name).toBeLessThan(2);
    }
  });

  it('climbing out does not turn the picture or a held direction', () => {
    const play = new Play('pike-log');
    expect(play.jumpIn({ moveX: 1 })).toBe(true);
    for (let i = 0; i < 90; i += 1) play.step({});
    const picture = play.turn.facing;
    let out = false;
    let hold = 0;
    for (let i = 0; i < 400 && hold < 20; i += 1) {
      play.step({ moveX: -1, jump: !out && i % 20 > 10 });
      out ||= play.game.grounded;
      if (out) hold += 1;
      expect(apart(play.turn.facing, picture)).toBeLessThan(3);
      if (Math.hypot(play.game.vx, play.game.vz) > 1) expect(apart(play.heading(), wrapDegrees(picture - 90))).toBeLessThan(15);
    }
    expect(out).toBe(true);
  });
});
