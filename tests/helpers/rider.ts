// A bot that rides a hill: it follows one of the trails, looks ahead for the way
// through, jumps logs, slows for nothing, and can be asked to jump more, tuck,
// spring and turn flips, or to ride carelessly.

import type { Game, Input } from '../../src/game/game';
import type { SideName } from '../../src/game/hill';
import { RIDE } from '../../src/game/ride';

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
  /** Rides as someone new to it does: late, a little off, blind to snowballs. Any number above 0 is one such rider. */
  careless?: number;
}

/** What a careless rider last made up their mind about, for each game. */
const minds = new WeakMap<Game, { until: number; aim: number; logs: Map<string, boolean>; state: number }>();
const chance = (mind: { state: number }): number => {
  mind.state = (mind.state * 16807) % 2147483647;
  return mind.state / 2147483647;
};

/** Where to be a moment from now: the clearest way through what is ahead, as near as may be to the next gate or the middle of the trail. */
const wayThrough = (game: Game, side: SideName, look: number, sees: { snowballs: boolean; room: number }): number => {
  const hill = game.level.hill!;
  const lane = hill.plan.sides.find((each) => each.name === side)!;
  const s = -game.z;
  const speed = Math.max(4, Math.hypot(game.vx, game.vz));
  const gate = game.level.course?.gates.find((each) => each.s > s + 1.5 && each.s < s + speed * 1.7 && (hill.sideAt(each.s, each.x) === lane || !hill.forked(each.s)));
  const middle = lane.middle(s + look);
  const wanted = gate ? game.x + ((gate.x - game.x) * look) / (gate.s - s) : middle;
  let best = { x: middle, cost: Infinity };
  for (let across = -lane.half + 0.4; across <= lane.half - 0.4; across += 0.2) {
    const x = middle + across;
    let cost = Math.abs(x - wanted) * (gate ? 1 : 0.35) + Math.abs(x - game.x) * 0.12;
    const at = (ahead: number): number => game.x + ((x - game.x) * Math.min(ahead, look * 1.15)) / look;
    for (const tree of hill.plan.trees) {
      const ahead = -tree.z - s;
      if (ahead < -0.3 || ahead > look * 1.9) continue;
      const clear = Math.abs(tree.x - at(ahead)) - tree.radius - RIDE.body;
      if (clear < sees.room) cost += (sees.room - clear) * (ahead < look * 1.2 ? 30 : 9) + (clear < 0 ? 20 : 0);
    }
    for (const log of game.level.course?.logs ?? []) {
      const ahead = log.s - s;
      if (ahead < 0 || ahead > look * 1.5) continue;
      const here = at(ahead);
      if (here > log.from - 0.7 && here < log.to + 0.7) cost += 2;
    }
    if (sees.snowballs) for (const ball of game.course?.balls ?? []) {
      const near = Math.abs(at(-ball.to.z - s) - ball.to.x);
      if (near < 1.8) cost += 12 + (1.8 - near) * 14;
    }
    for (const sled of game.course?.sledders ?? []) {
      const ahead = -sled.z - s;
      if (sled.phase === 'waiting' || sled.phase === 'gone' || ahead < 0 || ahead > 7) continue;
      if (Math.abs(at(ahead) - sled.x) < 1.8) cost += 12;
    }
    if (cost < best.cost) best = { x, cost };
  }
  return best.x;
};

export const ride = (game: Game, { side = 'green', jumps = false, tricks, moves = false, keys = true, careless = 0 }: RiderHabits = {}): Input => {
  const hill = game.level.hill!;
  const lane = hill.plan.sides.find((each) => each.name === side)!;
  const s = -game.z;
  const speed = Math.hypot(game.vx, game.vz);
  const look = Math.max(6, speed * 0.6);
  let aim: number;
  let leaps = false;
  const logAhead = game.level.course?.logs.find((log) => log.s > s && log.s - s < speed * 0.42 + 0.5 && game.x > log.from - 0.6 && game.x < log.to + 0.6);
  if (careless) {
    // Makes their mind up now and then, a little wrong, and jumps some of the logs.
    let mind = minds.get(game);
    if (!mind) minds.set(game, (mind = { until: 0, aim: game.x, logs: new Map(), state: careless * 7919 + 1 }));
    if (game.seconds >= mind.until) {
      mind.until = game.seconds + 0.3 + chance(mind) * 0.35;
      mind.aim = wayThrough(game, side, look, { snowballs: false, room: 0.2 }) - lane.middle(s + look) + (chance(mind) * 2 - 1) * 1.1;
    }
    aim = lane.middle(s + look) + mind.aim;
    if (logAhead && !mind.logs.has(logAhead.id)) mind.logs.set(logAhead.id, chance(mind) < 0.6);
    leaps = logAhead !== undefined && mind.logs.get(logAhead.id) === true;
  } else {
    // Sent back, a player tries it a little differently.
    aim = wayThrough(game, side, look, { snowballs: true, room: 0.5 + ((game.heartsLost * 0.37) % 1) * 0.3 });
    // A rock there is no longer room to get round is jumped.
    const rock = hill.treesNear(game.z - 4).some((tree) => {
      const ahead = -tree.z - s;
      return tree.rock === true && ahead > 1.5 && ahead < speed * 0.3 && Math.abs(game.x + (game.vx * ahead) / Math.max(1, -game.vz) - tree.x) < tree.radius + RIDE.body;
    });
    leaps = logAhead !== undefined || rock;
  }
  const want = (Math.atan2(aim - game.x, look) * 180) / Math.PI;
  // On a keyboard a direction is held or it is not: hold it until the hero points the way they want to go.
  // A turn under way carries on a little after a key is let go, and a player learns to let go before it.
  const off = want - (game.ride?.angle ?? 0) - (game.ride?.turning ?? 0) * 0.05;
  const steer = keys ? (Math.abs(off) < 4 || Math.sign(off) !== Math.sign(want) ? 0 : Math.sign(want)) : Math.max(-1, Math.min(1, want / 50));
  const input: Input = { moveX: steer, moveZ: 0, jump: leaps && game.grounded && Math.floor(game.seconds * 60) % 2 === 0, move: false };
  if (jumps && game.grounded && !input.jump) input.jump = Math.floor(game.seconds * 2) % 3 === 0 && Math.floor(game.seconds * 60) % 2 === 0;
  if (moves && game.grounded) input.move = game.hero === 'Yaarbro' ? Math.abs(want) < 10 : Math.floor(game.seconds * 60) % 90 === 0;
  if (!game.grounded && tricks) {
    input.moveX = tricks === 'spin' ? 1 : 0;
    input.moveZ = tricks === 'spin' ? 0 : tricks === 'flip' ? -1 : 1;
  }
  return input;
};
