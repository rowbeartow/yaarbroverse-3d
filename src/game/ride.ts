// Riding a hill (hill.ts): Yaarbro on skis, Caputo on a snowboard with a paw
// at each corner. The hill pulls; the hero steers, slows, jumps and turns
// flips. `game.ts` steps this in place of walking on a level with a hill.
//
// Steering: left and right point the hero that way across the trail, a little
// at once and further the longer they are held, and letting go brings them back
// to the way the trail runs. So a tap moves over, a hold carves, a held key can
// never turn a hero round to face uphill, and eight directions on a keyboard
// are all it takes. Up pushes along, down slows.
//
// The two are equals (the owner, 2026-12-31: "I would want Yaarbro to be
// playable as well"): the same top speed, the same jump, the same trees. What
// differs is how it feels. Yaarbro's turns are wide and steady and he is soon
// going again after a tumble; the move button tucks him down, faster but slower
// to turn. Caputo's are sharp and quick and he takes longer to get going; the
// move button is a pounce, board and all: long and low down the hill, where a
// jump goes up, and out of a jump it is a dive back down to the snow.

import type { HeroName } from './hero';
import type { Hill, HillTree } from './hill';

/** What a difficulty changes about a ride. A level keeps these in its `difficulty.ts`. */
export interface RideNumbers {
  /** The speed the hill settles at on a stretch of ordinary steepness, metres a second. */
  top: number;
  /** What a tree does: a bump that only slows, a tumble and a heart, or a tumble, a heart and all the speed. */
  tree: 'bump' | 'tumble' | 'stop';
  /** Tricks: always land, have to be finished, or have to be finished and nearly straight. */
  landing: 'always' | 'finish' | 'line-up';
  /** How turning feels (see TURNS). */
  turns: TurnFeel;
}

/** The three ways of turning on trial on the play page. The owner, 2026-12-31: "Turning could use a little work". */
export type TurnFeel = 'quick' | 'carving' | 'first';
export const TURN_FEELS: readonly TurnFeel[] = ['quick', 'carving', 'first'];
export const TURNS: Record<TurnFeel, TurnNumbers> = {
  /** Goes where it is pointed: turns begin at once, bite hard, and stop when the key is let go. */
  quick: { tap: 0.55, builds: 0.45, turn: 1.9, begins: 2.4, back: 1.8, grip: 2.7, pushes: 0 },
  /** Wider and smoother, like skis on edge: builds up as it is held, and a finished turn gives a little push. */
  carving: { tap: 0.4, builds: 0.9, turn: 1.3, begins: 1.7, back: 1.2, grip: 2.2, pushes: 2.2 },
  /** As the practice slope was first ridden. */
  first: { tap: 1, builds: 0, turn: 1, begins: 1, back: 0.7, grip: 1, pushes: 0 },
};
export interface TurnNumbers {
  /** How far round a tap points the hero, as a share of the furthest, and how many seconds of holding it take to get there. */
  tap: number;
  builds: number;
  /** Each hero's own turning numbers (RIDER), times these: how fast they come round, how soon that begins, how fast they come back when let go, and how well the edges bite. */
  turn: number;
  begins: number;
  back: number;
  grip: number;
  /** Speed given back out of a turn held long enough, metres a second. */
  pushes: number;
}

export const RIDE = {
  /** The hill's pull along the snow, and the pull down in the air: lighter than on foot, so there is time to turn over. */
  pull: 16,
  gravity: 22,
  /** The steepness (metres down for each metre along) at which the pull and the air balance at `top`. */
  ordinary: 0.36,
  /** What the snow holds back: always, and off the trail for each metre a second. */
  drag: 0.5,
  deepDrag: 1.1,
  /** Nobody is left standing on a flat stretch: below this share of `top` a hero pushes along. Up on the stick pushes further. */
  pushTo: 0.34,
  pushUpTo: 0.62,
  /** Slowing down, metres a second each second. */
  brake: 17,
  /** Upward speed of a jump, and how much of the way down the hill it keeps. */
  jump: 8.6,
  jumpKeeps: 0.35,
  /** The snow lets go of a hero when it falls away faster than this, metres a second each second, on top of the pull. */
  sticks: 7,
  /** Steering in the air, metres a second each second, and how much of it is left through a trick: the stick is turning the hero over then, not moving them. */
  airSteer: 5,
  trickSteer: 0.2,
  /** Seconds a jump press is remembered before a landing, and the time after riding off an edge in which it still counts. */
  buffer: 0.14,
  coyote: 0.1,
  /** A landed trick's push, metres a second, and the most speed it can push to, as a share of `top`. */
  trickPush: 2.6,
  trickMost: 1.6,
  /** How far from whole a turn may be when it lands, degrees, on each kind of landing. */
  lands: { always: 360, finish: 95, 'line-up': 55 },
  /** The least air a trick is begun with, as a share of the time it takes: one there is no room for is never begun, so a hop with the stick held to steer costs nothing. */
  room: { always: 1, finish: 0.82, 'line-up': 0.9 },
  /** The body a tree bumps into, and how high over the tree's foot it still does. */
  body: 0.45,
  /** Riding into a tree slower than this, metres a second, is not a hit. And how long one that has been hit lets the hero by, seconds. */
  knock: 2.5,
  letsBy: 2.5,
  /** How fast a hit turns the hero aside, metres a second. */
  aside: 2.6,
  /** Dropping this far below the trail is a fall. */
  lost: 6.5,
  /** How much of a slide sideways becomes going forward as the edges bite: the rest is what a turn costs. */
  carve: 0.9,
  /** How hard the hill's sideways tilt pulls a hero off the line they ride. */
  slip: 0.35,
  /** How much a turn of the trail itself (bend.ts) swings a hero toward its outside, as a share of how far it turns under them: lean into it, or drift wide. */
  swings: 1.6,
} as const;

/** What differs between the two. Angles in degrees. */
export const RIDER = {
  Yaarbro: {
    /** The furthest from the trail's own way they point, how fast they turn, and how quickly a turn begins. */
    most: 50, turn: 105, begins: 9,
    /** How quickly sliding sideways turns into going forward (shares a second). */
    grip: 4.6,
    /** Getting going from slow, metres a second each second, and seconds down after a tumble. */
    push: 7.5, tumble: 0.95,
    /** Seconds for one flip or spin. */
    trick: 0.8,
  },
  Caputo: { most: 60, turn: 190, begins: 18, grip: 7.5, push: 4.6, tumble: 1.35, trick: 0.7 },
} as const;

/** Yaarbro's tuck: how much of the air's hold is left, and how much of his turning. */
export const TUCK = { air: 0.5, turn: 0.45 } as const;
/**
 * Caputo's pounce on the board. From the snow it is a long low leap: `up` is well under a jump's, `forward` well over
 * anything else on the hill, up to `most` as a share of `top`. In the air it is a dive: straight down at `dive`, forward
 * as well. `gather` seconds of crouching come first on the snow, `rest` is the time between two, and the speed over the
 * hill's own fades away at `fades` (shares a second) once he is down.
 */
export const SPRING = { up: 5.2, forward: 9, most: 1.75, dive: 12, gather: 0.09, rest: 1.1, fades: 0.9 } as const;

export type TrickName = 'Frontflip' | 'Backflip' | 'Spin';

export type RideEvent =
  | { what: 'jump' }
  /** Caputo pounces: off the snow, or down out of the air. */
  | { what: 'spring'; dive: boolean }
  /** Came down, this hard (metres a second into the snow). */
  | { what: 'land'; hard: number }
  /** A trick landed: which, and how many times round. */
  | { what: 'trick'; name: TrickName; times: number }
  /** A trick that did not come round in time: the rules decide what it costs. */
  | { what: 'crash' }
  | { what: 'tree'; tree: HillTree };

export interface RideState {
  numbers: RideNumbers;
  /** Degrees right of the way the trail runs that the hero points, and how fast that is changing. */
  angle: number;
  turning: number;
  /** Seconds left or right has been held (below 0 to the left). */
  held: number;
  /** Caputo's pounce: seconds until he goes, once he has crouched for it (null when he is not about to), and whether he is in one. */
  gathering: number | null;
  springing: boolean;
  /** Braking, 0 to 1, and tucked, for drawing and sound. */
  braking: number;
  tucked: boolean;
  /** Pushing along, slower than the hill or the stick asks for. */
  pushing: boolean;
  /** Seconds left of a tumble. */
  tumble: number;
  /** The tree hit last, which lets the hero by, and for how much longer. */
  past: HillTree | null;
  pastFor: number;
  /** Seconds in the air, and left in which a jump still counts. */
  air: number;
  coyote: number;
  buffer: number;
  rest: number;
  /** The trick under way: which way it turns over, how far round it is, how far it is going (degrees). */
  trick: { name: TrickName; sign: number; done: number; to: number } | null;
  /** Speed into the snow at the last landing, for the crouch that takes it up. */
  landed: number;
  /** Metres off the groomed trail, and how well the snow under the hero holds an edge: 1, or far less on ice (course.ts). */
  off: number;
  holds: number;
  /** Tricks landed this run. */
  tricks: number;
  /** Which line of flags was passed last. */
  flag: number;
  /** The fastest this run, metres a second. */
  fastest: number;
}

export interface RideInput {
  /** Left (-1) to right (+1). */
  steer: number;
  /** Up (-1, along) to down (+1, slow). */
  lean: number;
  jumpPressed: boolean;
  move: boolean;
  movePressed: boolean;
}

/** The parts of a game a ride moves. */
export interface Riding {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  grounded: boolean;
  readonly hero: HeroName;
}

export const newRide = (numbers: RideNumbers): RideState => ({
  numbers,
  angle: 0,
  turning: 0,
  held: 0,
  gathering: null,
  springing: false,
  braking: 0,
  tucked: false,
  pushing: false,
  tumble: 0,
  past: null,
  pastFor: 0,
  air: 0,
  coyote: 0,
  buffer: 0,
  rest: 0,
  trick: null,
  landed: 0,
  off: 0,
  holds: 1,
  tricks: 0,
  flag: -1,
  fastest: 0,
});

const RAD = Math.PI / 180;

/** Seconds until a hero in the air comes down on the snow, if nothing changes. */
export const airLeft = (on: Riding, hill: Hill): number => {
  let { y, vy } = on;
  const step = 0.05;
  for (let t = step; t < 4; t += step) {
    vy -= RIDE.gravity * step;
    y += vy * step;
    if (y <= hill.ground(on.x + on.vx * t, on.z + on.vz * t)) return t;
  }
  return 4;
};

/** The air's hold on a hero: chosen so the pull on ordinary snow balances it at `top`. */
const airHold = (top: number): number => (RIDE.pull * Math.sin(Math.atan(RIDE.ordinary)) - RIDE.drag) / (top * top);

/** Which trick the stick asks for, or null. */
const trickFor = (input: RideInput): { name: TrickName; sign: number } | null => {
  if (Math.abs(input.lean) > 0.5 && Math.abs(input.lean) >= Math.abs(input.steer)) return input.lean < 0 ? { name: 'Frontflip', sign: 1 } : { name: 'Backflip', sign: -1 };
  if (Math.abs(input.steer) > 0.5) return { name: 'Spin', sign: Math.sign(input.steer) };
  return null;
};

/** Moves the trick on in the air: begins one the stick asks for, and carries it round. */
const turnOver = (ride: RideState, on: Riding, hill: Hill, input: RideInput, dt: number): void => {
  const { landing } = ride.numbers;
  const time = RIDER[on.hero].trick;
  const wanted = trickFor(input);
  if (!ride.trick) {
    // A moment into the air, so a hop with the stick held is not a trick begun by mistake.
    if (!wanted || ride.air < 0.08 || airLeft(on, hill) < time * RIDE.room[landing]) return;
    ride.trick = { ...wanted, done: 0, to: 360 };
  }
  const { trick } = ride;
  trick.done += (360 / time) * dt;
  if (trick.done < trick.to) return;
  // Once round. Held on, it goes round again when there is room; on Hard a flip goes round again whether there is or not.
  const greedy = landing === 'line-up' && trick.name !== 'Spin';
  const again = wanted?.name === trick.name && wanted.sign === trick.sign && (greedy || airLeft(on, hill) >= time * RIDE.room[landing]);
  if (again) trick.to += 360;
  else trick.done = trick.to;
};

/** Settles the trick at a landing: landed, or a crash. */
const settle = (ride: RideState, on: Riding, events: RideEvent[]): void => {
  const { trick } = ride;
  ride.trick = null;
  if (!trick) return;
  const short = trick.to - trick.done;
  if (Math.min(short, trick.done % 360) > RIDE.lands[ride.numbers.landing]) {
    events.push({ what: 'crash' });
    return;
  }
  const times = Math.round(ride.numbers.landing === 'always' ? trick.to / 360 : trick.done / 360);
  if (times < 1) return;
  ride.tricks += times;
  const speed = Math.hypot(on.vx, on.vz);
  const pushed = Math.max(speed, Math.min(speed + RIDE.trickPush * times, ride.numbers.top * RIDE.trickMost));
  if (speed > 0.5) {
    on.vx *= pushed / speed;
    on.vz *= pushed / speed;
  }
  events.push({ what: 'trick', name: trick.name, times });
};

/**
 * Bumps the hero off any tree it has ridden into, and reports the first one hit
 * at any speed. A tree that has been hit lets the hero by for a while after:
 * nobody is left sitting behind one to ride into it again. Creeping up against
 * one only slides them round it.
 */
const bumpTrees = (ride: RideState, on: Riding, hill: Hill): HillTree | null => {
  let hit: HillTree | null = null;
  for (const tree of hill.treesNear(on.z)) {
    const reach = tree.radius + RIDE.body;
    const dx = on.x - tree.x;
    const dz = on.z - tree.z;
    const far = Math.hypot(dx, dz);
    if (tree === ride.past || far >= reach || on.y > hill.ground(tree.x, tree.z) + tree.tall * 0.8) continue;
    const away = far > 1e-4 ? { x: dx / far, z: dz / far } : { x: 1, z: 0 };
    on.x = tree.x + away.x * reach;
    on.z = tree.z + away.z * reach;
    const into = -(on.vx * away.x + on.vz * away.z);
    if (into >= RIDE.knock) hit ??= tree;
    else if (into > 0) {
      // Round it, on the side they are already on.
      const side = { x: -away.z, z: away.x };
      const round = Math.sign(on.vx * side.x + on.vz * side.z || 1) * Math.max(1.5, Math.abs(on.vx * side.x + on.vz * side.z));
      on.vx = side.x * round;
      on.vz = side.z * round;
    }
  }
  return hit;
};

/** One step of a ride. `frozen`: the run is over, or the hero is standing still after a fall. */
export const stepRide = (ride: RideState, on: Riding, hill: Hill, input: RideInput, frozen: boolean, finished: boolean, dt: number): RideEvent[] => {
  const events: RideEvent[] = [];
  const own = RIDER[on.hero];
  const { top } = ride.numbers;
  const turns = TURNS[ride.numbers.turns];
  ride.tumble = Math.max(0, ride.tumble - dt);
  ride.rest = Math.max(0, ride.rest - dt);
  ride.buffer = input.jumpPressed ? RIDE.buffer : Math.max(0, ride.buffer - dt);
  ride.landed *= Math.exp(-5 * dt);
  const down = ride.tumble > 0;
  const steer = down || finished ? 0 : input.steer;
  const lean = down || finished ? 0 : input.lean;
  ride.pushing = false;
  ride.tucked = on.hero === 'Yaarbro' && input.move && !down && !finished;
  if (frozen && !finished) {
    on.vx = 0;
    on.vy = 0;
    on.vz = 0;
    ride.turning = 0;
    ride.angle = 0;
    ride.held = 0;
    ride.buffer = 0;
    ride.trick = null;
    ride.gathering = null;
    ride.springing = false;
    const way = hill.way(on.x, on.z);
    on.facing = Math.atan2(way.x, way.z);
    return events;
  }

  const way = hill.way(on.x, on.z);
  const trailAngle = Math.atan2(way.x, way.z);
  ride.off = hill.off(on.x, on.z);

  // How long the stick has been held one way, and the push out of a turn as it is let go or put over.
  const hand = Math.abs(steer) > 0.1 ? Math.sign(steer) : 0;
  const heldFor = Math.abs(ride.held);
  const out = turns.pushes > 0 && on.grounded && hand !== Math.sign(ride.held) && !down ? turns.pushes * Math.max(0, Math.min(1, (heldFor - 0.35) / 0.5)) : 0;
  if (hand !== Math.sign(ride.held)) ride.held = 0;
  ride.held += hand * dt;

  if (on.grounded) {
    // Point where the stick says, across the trail, further the longer it is held; let go, and come back to the trail's own way.
    const share = turns.builds > 0 ? Math.min(1, Math.abs(ride.held) / turns.builds) : 1;
    const target = steer * own.most * (turns.tap + (1 - turns.tap) * share * share * (3 - 2 * share));
    const going = target * ride.angle > 0 && Math.abs(target) > Math.abs(ride.angle);
    const rate = own.turn * (ride.tucked ? TUCK.turn : 1) * (hand === 0 ? turns.back : going || ride.angle === 0 ? turns.turn : Math.max(turns.turn, turns.back));
    const wanted = Math.max(-rate, Math.min(rate, (target - ride.angle) * 5 * turns.turn));
    ride.turning += (wanted - ride.turning) * (1 - Math.exp(-own.begins * turns.begins * (0.4 + 0.6 * ride.holds) * dt));
    ride.angle += ride.turning * dt;
    // The trail turns under a hero, who carries on the way they were going until their edges bring them round.
    const bend = finished ? 0 : (hill.plan.bend?.curve(-on.z) ?? 0);
    if (bend !== 0) ride.angle -= (bend * Math.hypot(on.vx, on.vz) * RIDE.swings * dt) / RAD;
    const facing = trailAngle - ride.angle * RAD;
    on.facing = facing;
    const ahead = { x: Math.sin(facing), z: Math.cos(facing) };
    const side = { x: ahead.z, z: -ahead.x };

    // Along the skis: the hill's pull, the air, the snow, a push when slow, and the brake.
    let along = on.vx * ahead.x + on.vz * ahead.z;
    let across = on.vx * side.x + on.vz * side.z;
    const slope = hill.slope(on.x, on.z);
    const uphill = slope.x * ahead.x + slope.z * ahead.z;
    const sideways = slope.x * side.x + slope.z * side.z;
    along -= (RIDE.pull * uphill * dt) / Math.hypot(1, uphill);
    across -= (RIDE.pull * RIDE.slip * sideways * dt) / Math.hypot(1, sideways);
    const deep = Math.min(1, ride.off / 2.5);
    along -= along * Math.abs(along) * airHold(top) * (ride.tucked ? TUCK.air : 1) * dt;
    along -= Math.sign(along) * Math.min(Math.abs(along), (RIDE.drag + Math.max(0, along - top * 0.4) * RIDE.deepDrag * deep) * dt);
    ride.braking += ((finished ? 0.8 : Math.max(0, lean)) - ride.braking) * (1 - Math.exp(-12 * dt));
    if (!down) {
      if (ride.braking > 0.2) along -= Math.sign(along) * Math.min(Math.abs(along), RIDE.brake * ride.braking * (0.3 + 0.7 * ride.holds) * dt);
      else if (!finished) {
        const pushTo = top * (lean < -0.3 ? RIDE.pushUpTo : RIDE.pushTo);
        ride.pushing = along < pushTo * 1.02;
        if (along < pushTo) along = Math.min(pushTo, along + own.push * dt);
      }
    } else along -= Math.sign(along) * Math.min(Math.abs(along), 9 * dt);
    // Sliding sideways bites into the snow, and most of it becomes going forward.
    const kept = across * Math.exp(-own.grip * turns.grip * ride.holds * dt);
    along = Math.sign(along || 1) * Math.sqrt(along * along + RIDE.carve * (across * across - kept * kept));
    across = kept;
    if (out > 0 && along > 0) along = Math.max(along, Math.min(along + out, top * 1.3));
    // The speed of a pounce, over what the hill gives, fades once he is down.
    if (on.hero === 'Caputo' && !ride.springing && along > top * 1.25) along -= (along - top * 1.25) * (1 - Math.exp(-SPRING.fades * dt));
    on.vx = ahead.x * along + side.x * across;
    on.vz = ahead.z * along + side.z * across;
    ride.coyote = RIDE.coyote;
    ride.air = 0;
  } else {
    ride.air += dt;
    ride.coyote = Math.max(0, ride.coyote - dt);
    ride.braking *= Math.exp(-8 * dt);
    on.vy -= RIDE.gravity * dt;
    const right = { x: -way.z, z: way.x };
    if (!down) {
      if (!ride.springing) turnOver(ride, on, hill, input, dt);
      const moves = steer * RIDE.airSteer * (ride.trick ? RIDE.trickSteer : 1) * dt;
      on.vx += right.x * moves;
      on.vz += right.z * moves;
    }
    if (Math.hypot(on.vx, on.vz) > 1) {
      // In the air the hero points the way they fly.
      const flying = Math.atan2(on.vx, on.vz);
      const turn = Math.atan2(Math.sin(trailAngle - flying), Math.cos(trailAngle - flying)) / RAD;
      ride.angle += (Math.max(-own.most, Math.min(own.most, turn)) - ride.angle) * (1 - Math.exp(-6 * dt));
      on.facing = trailAngle - ride.angle * RAD;
    }
    ride.turning = 0;
  }

  // Jump, and pounce: gathered for on the snow, or a dive out of the air.
  const canPush = on.grounded || ride.coyote > 0;
  const speed = Math.hypot(on.vx, on.vz);
  /** How fast the snow under the hero rises at a speed over it. */
  const rises = (vx: number, vz: number): number => {
    const slope = hill.slope(on.x, on.z);
    return slope.x * vx + slope.z * vz;
  };
  const leap = (forward: number): void => {
    const to = Math.max(speed, Math.min(speed + forward, top * SPRING.most));
    on.vx += Math.sin(on.facing) * (to - speed);
    on.vz += Math.cos(on.facing) * (to - speed);
    ride.springing = true;
    ride.gathering = null;
    ride.rest = SPRING.rest;
  };
  if (on.hero === 'Caputo' && input.movePressed && !down && !finished && ride.rest <= 0 && !ride.springing && ride.gathering === null && !ride.trick) {
    if (canPush) ride.gathering = SPRING.gather;
    else {
      leap(SPRING.forward * 0.6);
      on.vy = Math.min(on.vy, rises(on.vx, on.vz) - SPRING.dive);
      events.push({ what: 'spring', dive: true });
    }
  }
  if (down || finished) ride.gathering = null;
  if (!down && !finished && canPush && ride.buffer > 0) {
    on.vy = Math.max(on.vy, on.vy * RIDE.jumpKeeps) + RIDE.jump;
    on.grounded = false;
    ride.buffer = 0;
    ride.coyote = 0;
    ride.air = 0;
    ride.gathering = null;
    events.push({ what: 'jump' });
  } else if (ride.gathering !== null && (ride.gathering -= dt) <= 0) {
    // Low: as fast down as the snow goes at the new speed, and a little up from that.
    leap(SPRING.forward);
    on.vy = rises(on.vx, on.vz) + SPRING.up;
    on.grounded = false;
    ride.coyote = 0;
    ride.air = 0;
    events.push({ what: 'spring', dive: false });
  }

  // Move, and meet the snow and the trees.
  on.x += on.vx * dt;
  on.z = Math.min(12, on.z + on.vz * dt);
  ride.pastFor = Math.max(0, ride.pastFor - dt);
  if (ride.pastFor === 0) ride.past = null;
  const tree = bumpTrees(ride, on, hill);
  const snow = hill.ground(on.x, on.z);
  if (on.grounded) {
    const following = (snow - on.y) / dt;
    if ((following - on.vy) / dt < -RIDE.gravity - RIDE.sticks && Math.hypot(on.vx, on.vz) > 3 && !tree) {
      // The snow falls away faster than a hero does: over the edge, and into the air.
      on.grounded = false;
      ride.air = 0;
      on.vy -= RIDE.gravity * dt;
      on.y = Math.max(snow, on.y + on.vy * dt);
    } else {
      on.y = snow;
      // Round a tree or up a sudden bank the snow can jump: never thrown by it.
      on.vy = Math.max(-40, Math.min(12, following));
    }
  } else {
    on.y += on.vy * dt;
    if (on.y <= snow) {
      const slope = hill.slope(on.x, on.z);
      const follows = slope.x * on.vx + slope.z * on.vz;
      const hard = Math.max(0, follows - on.vy);
      on.y = snow;
      on.vy = follows;
      on.grounded = true;
      ride.landed = hard;
      ride.springing = false;
      settle(ride, on, events);
      events.push({ what: 'land', hard });
    }
  }
  if (tree) events.push({ what: 'tree', tree });
  ride.fastest = Math.max(ride.fastest, Math.hypot(on.vx, on.vz));
  return events;
};

/** What a tree costs: the hero goes by it to one side, and keeps some, little or none of the speed. */
export const offTree = (ride: RideState, on: Riding, tree: HillTree): void => {
  const dx = on.x - tree.x;
  const dz = on.z - tree.z;
  const far = Math.hypot(dx, dz) || 1;
  const into = Math.min(0, (on.vx * dx + on.vz * dz) / far);
  const keeps = ride.numbers.tree === 'bump' ? 0.6 : ride.numbers.tree === 'tumble' ? 0.35 : 0;
  // What is left goes past the tree, on the side of it the hero is on.
  const hand = Math.sign(dx || 1) * RIDE.aside;
  const speed = -into * keeps;
  on.vx = (on.vx - (into * dx) / far) * keeps + hand;
  on.vz = (on.vz - (into * dz) / far) * keeps - speed;
  ride.past = tree;
  ride.pastFor = RIDE.letsBy;
};

/** Down in the snow for a moment. */
export const tumble = (ride: RideState, on: Riding): void => {
  ride.tumble = RIDER[on.hero].tumble;
  ride.trick = null;
  ride.gathering = null;
  ride.springing = false;
};

/** True once a hero is so far under the trail that they have gone over the side. */
export const lost = (on: Riding, hill: Hill): boolean => on.y < hill.trail(-on.z, on.x) - RIDE.lost;
