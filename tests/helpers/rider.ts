// A bot that rides a hill: it follows one of the trails, looks ahead for trees,
// slows for nothing, and can be asked to jump, tuck, spring and turn flips.

import type { Game, Input } from '../../src/game/game';
import type { SideName } from '../../src/game/hill';

export interface RiderHabits {
  side?: SideName;
  /** Jumps now and then, and off the edges. */
  jumps?: boolean;
  /** Holds a direction in the air: a flip or a spin. */
  tricks?: 'flip' | 'back' | 'spin';
  /** Uses the hero's own move. */
  moves?: boolean;
  /** Steers with whole key presses only, as a keyboard does. */
  keys?: boolean;
}

export const ride = (game: Game, { side = 'green', jumps = false, tricks, moves = false, keys = true }: RiderHabits = {}): Input => {
  const hill = game.level.hill!;
  const lane = hill.plan.sides.find((each) => each.name === side)!;
  const s = -game.z;
  const speed = Math.hypot(game.vx, game.vz);
  const look = Math.max(5, speed * 0.55);
  let aim = lane.middle(s + look);
  // A tree in the way ahead: go round it on the roomier side.
  for (const tree of hill.plan.trees) {
    const ahead = -tree.z - s;
    if (ahead < -0.5 || ahead > Math.max(9, speed * 1.3)) continue;
    const here = game.x + ((aim - game.x) * ahead) / look;
    const room = tree.radius + 1.5;
    if (Math.abs(tree.x - here) > room) continue;
    const middle = lane.middle(-tree.z);
    aim = tree.x + (tree.x > middle ? -1 : 1) * (room + 0.7);
  }
  const want = (Math.atan2(aim - game.x, look) * 180) / Math.PI;
  // On a keyboard a direction is held or it is not: hold it until the hero points the way they want to go.
  // A turn under way carries on a little after a key is let go, and a player learns to let go before it.
  const off = want - (game.ride?.angle ?? 0) - (game.ride?.turning ?? 0) * 0.05;
  const steer = keys ? (Math.abs(off) < 4 || Math.sign(off) !== Math.sign(want) ? 0 : Math.sign(want)) : Math.max(-1, Math.min(1, want / 50));
  const input: Input = { moveX: steer, moveZ: 0, jump: false, move: false };
  if (jumps && game.grounded) input.jump = Math.floor(game.seconds * 2) % 3 === 0 && Math.floor(game.seconds * 60) % 2 === 0;
  if (moves && game.grounded) input.move = game.hero === 'Yaarbro' ? Math.abs(want) < 10 : Math.floor(game.seconds * 60) % 90 === 0;
  if (!game.grounded && tricks) {
    input.moveX = tricks === 'spin' ? 1 : 0;
    input.moveZ = tricks === 'spin' ? 0 : tricks === 'flip' ? -1 : 1;
  }
  return input;
};
