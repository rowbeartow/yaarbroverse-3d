// What there is to do on the way down a hill (hill.ts), which any level with
// one can have: gates to ride between, logs to jump or find a way round, ice
// that will not hold an edge, ramps that throw a hero up, and marmots on
// sleds, who come out in front and lob snowballs back. Rocks are trees that are
// low enough to jump (`rock` on a tree). `game.ts` steps this after the ride and
// says what a hit costs. No browser or 3D code here.
//
// As on the hill, `s` is metres down it (s = -z) and x is across.

import type { Hill } from './hill';
import { RIDE, type RideState, type Riding } from './ride';

/** Two poles to ride between: the middle, and half the way from one to the other. */
export interface Gate {
  id: string;
  s: number;
  x: number;
  half: number;
}
/** A fallen fir lying across the hill from x `from` to `to`. */
export interface Log {
  id: string;
  s: number;
  from: number;
  to: number;
}
/** Bare ice from `s` to `to`, across from x `left` to `right`. */
export interface Ice {
  s: number;
  to: number;
  left: number;
  right: number;
}
/** Where a marmot waits with his sled: he sets off when a hero comes near. */
export interface SledSpot {
  id: string;
  s: number;
  /** Which side of the trail he comes from: -1 left, 1 right. */
  hand: number;
}

/** What a difficulty changes about the marmots. */
export interface SledNumbers {
  /** Metres ahead of the hero he rides, and the fastest he goes, as a share of the hero's top speed. */
  ahead: number;
  most: number;
  /** Seconds between throws, of winding up for one, and of a snowball in the air. */
  rest: number;
  winds: number;
  flies: number;
  /** How far ahead of the hero he aims: 0 at where they are across the trail, 1 at where they will be if they do not turn. */
  leads: number;
  /** Snowballs before he is out of breath, and seconds he can then be caught in. */
  throws: number;
  tired: number;
  /** Whether a ring on the snow shows where each snowball will come down. */
  marks: boolean;
}

export interface Course {
  gates: readonly Gate[];
  logs: readonly Log[];
  ice: readonly Ice[];
  sleds: readonly SledSpot[];
  marmots: SledNumbers;
}

export const COURSE = {
  /** A gate passed: the push it gives, metres a second, and the most speed it can push to, as a share of `top`. */
  push: 1.5,
  most: 1.35,
  /** How high a log lies over the snow, half its thickness, and what is left of the clearance a hero needs. */
  log: { high: 0.62, half: 0.45, body: 0.3 },
  /** How far off a hero is when a marmot sets off, and how wide he and a hero are together. */
  wakes: 30,
  touches: 1.35,
  /** How far across the trail he weaves, as a share of its half, and how quickly. */
  weaves: 0.55,
  /** A snowball: how near the hero it has to be to hit, how far over their feet it still does, and how much of one's flight has to be left for the next marmot to wait. */
  ball: { near: 0.95, over: 1.9, turns: 0.45 },
  /** The push a hero gets for knocking a marmot off his sled. */
  prize: 3,
  prizeMost: 1.6,
} as const;

export type SledPhase = 'waiting' | 'riding' | 'winding' | 'tired' | 'leaving' | 'beaten' | 'gone';

export interface Sledder {
  spot: SledSpot;
  phase: SledPhase;
  x: number;
  y: number;
  z: number;
  vx: number;
  /** Down the hill, metres a second. */
  speed: number;
  /** Seconds left in this phase, or until the next throw. */
  timer: number;
  left: number;
  /** Seconds since he set off, for his weaving. */
  clock: number;
  /** Drawn tumbling off to this side once he is beaten. */
  thrown: number;
}

export interface Snowball {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Where it will come down, and seconds until it does. */
  to: { x: number; z: number };
  left: number;
}

export interface CourseState {
  /** The next gate to come on each run, by how far down it is, and how many have been ridden through in a row, this run and at most. */
  next: number;
  row: number;
  through: number;
  best: number;
  sledders: Sledder[];
  balls: Snowball[];
  made: number;
  /** On ice now. */
  icy: boolean;
  /** Logs that have been hit, which let the hero by. */
  hit: string | null;
}

export type CourseEvent =
  /** Between the poles, and how many in a row now; or past the outside of one. */
  | { what: 'gate'; id: string; row: number }
  | { what: 'missed'; id: string; row: number }
  /** Into a log. */
  | { what: 'log'; id: string }
  | { what: 'sled'; id: string; did: 'sets-off' | 'winds-up' | 'throws' | 'tires' | 'beaten' | 'bumped' }
  | { what: 'snowball'; did: 'hit' | 'lands'; x: number; z: number };

export const newCourse = (course: Course): CourseState => ({
  next: 0,
  row: 0,
  through: 0,
  best: 0,
  sledders: course.sleds.map((spot) => ({ spot, phase: 'waiting', x: 0, y: 0, z: -spot.s, vx: 0, speed: 0, timer: 0, left: course.marmots.throws, clock: 0, thrown: 0 })),
  balls: [],
  made: 0,
  icy: false,
  hit: null,
});

/** Puts everything below `s` back as it was at the start, for a hero sent back to there. */
export const resetCourse = (state: CourseState, course: Course, s: number): void => {
  const fresh = newCourse(course);
  state.next = course.gates.filter((gate) => gate.s < s).length;
  state.row = 0;
  state.sledders = fresh.sledders.map((each, i) => (each.spot.s >= s ? each : { ...state.sledders[i], phase: 'gone' as const }));
  state.balls = [];
  state.hit = null;
  state.icy = false;
};

export const onIce = (course: Course, x: number, z: number): boolean => course.ice.some((ice) => -z >= ice.s && -z <= ice.to && x >= ice.left && x <= ice.right);

const push = (on: Riding, ride: RideState, by: number, most: number): void => {
  const speed = Math.hypot(on.vx, on.vz);
  const to = Math.max(speed, Math.min(speed + by, ride.numbers.top * most));
  if (speed < 0.5) return;
  on.vx *= to / speed;
  on.vz *= to / speed;
};

/** One step of everything on the way down. `before` is where the hero was, in metres down, a step ago. `rams`: the hero's own move is on, and would knock a marmot off his sled. */
/** Whether a marmot is there to be struck from a distance (ability.ts). */
export const sledUp = (sled: Sledder): boolean => sled.phase === 'riding' || sled.phase === 'winding' || sled.phase === 'tired';

/** Knocks a marmot off his sled, and gives the hero the push for it. */
export const strikeSled = (sled: Sledder, ride: RideState, on: Riding): void => {
  sled.phase = 'beaten';
  sled.thrown = Math.sign(sled.x - on.x) || 1;
  sled.timer = 1.6;
  push(on, ride, COURSE.prize, COURSE.prizeMost);
};

export const stepCourse = (state: CourseState, course: Course, ride: RideState, on: Riding, hill: Hill, before: number, rams: boolean, frozen: boolean, dt: number): CourseEvent[] => {
  const events: CourseEvent[] = [];
  const s = -on.z;
  const over = on.y - hill.ground(on.x, on.z);
  state.icy = on.grounded && onIce(course, on.x, on.z);

  // Gates, in the air or on the snow. The two trails each have their own, so one on the other trail is neither passed nor missed.
  while (state.next < course.gates.length && course.gates[state.next].s <= s) {
    const gate = course.gates[state.next];
    state.next += 1;
    if (before > gate.s || hill.sideAt(gate.s, gate.x) !== hill.sideAt(gate.s, on.x)) continue;
    if (Math.abs(on.x - gate.x) <= gate.half) {
      state.row += 1;
      state.through += 1;
      state.best = Math.max(state.best, state.row);
      push(on, ride, COURSE.push, COURSE.most);
      events.push({ what: 'gate', id: gate.id, row: state.row });
    } else {
      if (state.row > 0) events.push({ what: 'missed', id: gate.id, row: state.row });
      state.row = 0;
    }
  }

  // Logs: over the top, round the end, or into it.
  for (const log of course.logs) {
    if (log.id === state.hit || before > log.s || s < log.s - RIDE.body) continue;
    if (on.x < log.from - RIDE.body || on.x > log.to + RIDE.body) continue;
    if (over > COURSE.log.high - COURSE.log.body) continue;
    state.hit = log.id;
    events.push({ what: 'log', id: log.id });
  }

  const { marmots } = course;
  const { top } = ride.numbers;
  const heroSpeed = Math.max(0, -on.vz);
  for (const sled of state.sledders) {
    if (sled.phase === 'gone') continue;
    sled.timer -= dt;
    if (sled.phase === 'waiting') {
      const side = hill.sideAt(sled.spot.s, on.x);
      sled.x = side.middle(sled.spot.s) + sled.spot.hand * (side.half + 1.6);
      sled.z = -sled.spot.s;
      sled.y = hill.ground(sled.x, sled.z);
      if (s < sled.spot.s - COURSE.wakes || frozen) continue;
      sled.phase = 'riding';
      sled.speed = heroSpeed * 0.6;
      sled.timer = marmots.rest * 0.8;
      sled.clock = sled.spot.hand > 0 ? 0.25 : 2;
      events.push({ what: 'sled', id: sled.spot.id, did: 'sets-off' });
    }
    if (sled.phase === 'beaten' || sled.phase === 'leaving') {
      // Off the side and away.
      sled.x += sled.thrown * 7 * dt;
      sled.z -= sled.speed * dt;
      sled.speed *= Math.exp(-1.6 * dt);
      sled.y = hill.ground(sled.x, sled.z);
      if (sled.timer <= 0) sled.phase = 'gone';
      continue;
    }
    sled.clock += dt;
    const down = -sled.z;
    const side = hill.sideAt(down, sled.x);
    const gap = down - s;
    // Keeps his distance while he has snowballs, and drops back when he is out of breath.
    const tired = sled.phase === 'tired';
    const wants = tired ? top * 0.55 : heroSpeed + (marmots.ahead - gap) * 1.6;
    const speed = Math.max(3, Math.min(top * marmots.most, wants));
    sled.speed += (speed - sled.speed) * (1 - Math.exp(-3.5 * dt));
    const aim = side.middle(down + 4) + Math.sin(sled.clock * (tired ? 0.9 : 1.7)) * side.half * COURSE.weaves;
    const vx = Math.max(-7, Math.min(7, (aim - sled.x) * 2.4));
    sled.vx += (vx - sled.vx) * (1 - Math.exp(-5 * dt));
    sled.x += sled.vx * dt;
    sled.z -= sled.speed * dt;
    sled.y = hill.ground(sled.x, sled.z);
    if (-sled.z > hill.plan.finish - 12) {
      sled.phase = 'leaving';
      sled.thrown = Math.sign(sled.x - side.middle(down)) || 1;
      sled.timer = 1.6;
      continue;
    }
    // He never throws at a hero who is down or hardly moving: he waits for them.
    const fair = !frozen && ride.tumble <= 0 && heroSpeed > top * 0.45;
    if (!fair && sled.phase === 'riding') sled.timer = Math.max(sled.timer, marmots.rest * 0.5);
    // Nor at one in the air, who cannot turn aside, nor on the heels of another's snowball.
    const clear = on.grounded && !frozen && ride.tumble <= 0 && !state.balls.some((ball) => ball.left > marmots.flies * COURSE.ball.turns);
    if (sled.phase === 'riding' && sled.timer <= 0 && gap > 5) {
      sled.phase = 'winding';
      sled.timer = marmots.winds;
      events.push({ what: 'sled', id: sled.spot.id, did: 'winds-up' });
    } else if (sled.phase === 'winding' && sled.timer <= 0 && !clear) {
      // Holds it over his head until the hero can do something about it.
      sled.timer = 0;
    } else if (sled.phase === 'winding' && sled.timer <= 0) {
      // Lobbed to come down where the hero will be when it does.
      const flies = marmots.flies;
      const to = { x: on.x + on.vx * flies * marmots.leads, z: on.z + on.vz * flies };
      const from = { x: sled.x, y: sled.y + 1.1, z: sled.z };
      const lands = hill.ground(to.x, to.z) + 0.7;
      state.made += 1;
      state.balls.push({ id: state.made, ...from, vx: (to.x - from.x) / flies, vz: (to.z - from.z) / flies, vy: (lands - from.y) / flies + 0.5 * RIDE.gravity * flies, to, left: flies });
      sled.left -= 1;
      sled.phase = sled.left > 0 ? 'riding' : 'tired';
      sled.timer = sled.left > 0 ? marmots.rest * (state.made % 2 ? 0.8 : 1.15) : marmots.tired;
      events.push({ what: 'sled', id: sled.spot.id, did: 'throws' });
      if (sled.left === 0) events.push({ what: 'sled', id: sled.spot.id, did: 'tires' });
    } else if (tired && sled.timer <= 0) {
      sled.phase = 'leaving';
      sled.thrown = Math.sign(sled.x - side.middle(down)) || 1;
      sled.timer = 1.6;
      continue;
    }
    // Caught up with: knocked off his sled by a tuck, a pounce or a landing on top of him, and only bumped into otherwise.
    if (frozen || Math.hypot(on.x - sled.x, on.z - sled.z) > COURSE.touches || over > 1.9) continue;
    const wins = rams || (!on.grounded && on.vy < -2);
    if (wins) strikeSled(sled, ride, on);
    else Object.assign(sled, { phase: 'beaten', thrown: Math.sign(sled.x - on.x) || 1, timer: 1.6 });
    events.push({ what: 'sled', id: sled.spot.id, did: wins ? 'beaten' : 'bumped' });
  }

  // Snowballs.
  for (const ball of state.balls) {
    ball.left -= dt;
    ball.vy -= RIDE.gravity * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    const { near, over: tall } = COURSE.ball;
    const high = ball.y - on.y;
    if (!frozen && Math.hypot(ball.x - on.x, ball.z - on.z) < near && high > -0.4 && high < tall) {
      ball.left = -1;
      events.push({ what: 'snowball', did: 'hit', x: ball.x, z: ball.z });
    } else if (ball.left <= 0) {
      ball.left = -1;
      events.push({ what: 'snowball', did: 'lands', x: ball.x, z: ball.z });
    }
  }
  if (state.balls.some((ball) => ball.left < 0)) state.balls = state.balls.filter((ball) => ball.left >= 0);
  return events;
};
