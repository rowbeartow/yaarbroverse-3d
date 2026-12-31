// THE PRACTICE SLOPE's hill: about 320 m down one mountainside. It starts on a
// flat top, parts round a wood into a green trail on the left, which comes down
// evenly and winds, and a black trail on the right, which goes over two edges,
// and comes back together above the finish.

import { berryTrail, type Pickup } from '../../game/collect';
import type { Difficulty } from '../../game/difficulty';
import { Hill, type HillTree, type Side, type SideName } from '../../game/hill';
import type { Level } from '../../game/level';
import { HILLS, ON_TRIAL, SLOPE } from './difficulty';

export const SLOPE_NAME = 'The Practice Slope';

const LONG = 345;
const FINISH = 318;
const PARTS = 36;
const JOINS = 292;
/** How far down each of the black trail's two edges is. */
export const EDGES = [98, 190] as const;
const FLAGS = [70, 160, 250];
/** How far to each side of the middle the trails run once they have parted. */
const APART = 17;

/** The lip before an edge, degrees: below nothing is uphill. */
const LIP = -7;

/** The same numbers every time, so the slope is the same on every visit. */
const seeded = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
};

const ease = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const apart = (s: number): number => ease(PARTS, PARTS + 42, s) * (1 - ease(JOINS - 42, JOINS, s));

/** The small firs that stand on the trails: which trail, how far down, and how far across it (-1 to 1). The easiest to see come first. */
const ON_TRAIL: readonly [SideName, number, number][] = [
  ['green', 128, 0.45],
  ['black', 150, -0.5],
  ['green', 176, -0.5],
  ['black', 236, 0.5],
  ['green', 222, 0.35],
  ['black', 88, 0.6],
  ['green', 100, -0.4],
  ['black', 176, 0.35],
  ['black', 262, -0.45],
  ['green', 250, 0.5],
  ['black', 122, -0.6],
];

export const buildSlope = (difficulty: Difficulty): Level => {
  const numbers = SLOPE[difficulty];
  const { flat, headwall } = HILLS[ON_TRIAL.steepness];
  const half = numbers.wide / 2;
  const [first, second] = EDGES;
  const even = (flat + headwall) / 2;

  const green: Side = {
    name: 'green',
    half,
    middle: (s) => apart(s) * (-APART + 3.2 * Math.sin((s - PARTS) / 15)),
    // Steady all the way, with a roll where the black trail has its edges.
    stretches: [
      { from: -40, steep: 1.5, ease: 1 },
      { from: 8, steep: even * 0.72, ease: 16 },
      { from: first, steep: even * 1.15, ease: 14 },
      { from: first + 40, steep: even * 0.7, ease: 20 },
      { from: second, steep: even * 1.2, ease: 14 },
      { from: second + 42, steep: even * 0.75, ease: 20 },
      { from: JOINS - 14, steep: 5, ease: 26 },
    ],
  };
  const black: Side = {
    name: 'black',
    half,
    middle: (s) => apart(s) * APART,
    stretches: [
      { from: -40, steep: 1.5, ease: 1 },
      { from: 8, steep: even * 0.72, ease: 16 },
      { from: first - 20, steep: flat, ease: 9 },
      // Over the edge: a small lip that throws a hero up, then flat to steep in a couple of metres.
      { from: first - 5, steep: LIP, ease: 4 },
      { from: first, steep: headwall, ease: 3 },
      { from: first + 38, steep: even * 0.8, ease: 16 },
      { from: second - 20, steep: flat, ease: 9 },
      { from: second - 5, steep: LIP * 1.3, ease: 4 },
      { from: second, steep: headwall * 1.04, ease: 2.6 },
      { from: second + 44, steep: even * 0.8, ease: 16 },
      { from: JOINS - 14, steep: 5, ease: 26 },
    ],
  };
  const sides = [green, black] as const;

  // Trees: thick on the mountain's side, a wood between the trails, a few on the valley's side so the view stays open.
  const random = seeded(20261231);
  const trees: HillTree[] = [];
  const edge = (x: number, s: number): number => Math.min(...sides.map((side) => Math.abs(x - side.middle(s)) - side.half));
  const put = (x: number, s: number, tall: number, clear: number): void => {
    if (edge(x, s) < clear) return;
    if (trees.some((other) => Math.hypot(other.x - x, other.z + s) < 2.1)) return;
    trees.push({ x, z: -s, tall, radius: 0.22 + tall * 0.012 });
  };
  for (let s = -34; s < LONG + 6; s += 1.7) {
    const from = green.middle(s) - half;
    for (let i = 0; i < 2; i += 1) put(from - 2.6 - random() * random() * 34, s + random() * 1.7, 9 + random() * 10, 2.4);
    if (random() < 0.85) put((random() * 2 - 1) * APART, s + random() * 1.7, 7 + random() * 8, 2.2);
    if (random() < 0.2 && s < LONG - 20) put(black.middle(s) + half + 3 + random() * 9, s + random() * 1.7, 5 + random() * 5, 2.6);
  }
  for (const [name, s, across] of ON_TRAIL.slice(0, numbers.onTrail)) {
    const side = name === 'green' ? green : black;
    trees.push({ x: side.middle(s) + across * half, z: -s, tall: 3.6 + 1.4 * random(), radius: 0.3 });
  }

  const hill = new Hill({ long: LONG, finish: FINISH, parts: PARTS, joins: JOINS, sides, rim: numbers.rim, trees, flags: FLAGS });
  const on = (side: Side, s: number, across = 0, up = 0.9): { x: number; y: number; z: number } => {
    const x = side.middle(s) + across * half;
    return { x, y: hill.ground(x, -s) + up, z: -s };
  };
  /** Berries lying along a trail, a line of them from one place across it to another. */
  const line = (id: string, side: Side, from: number, to: number, count: number, a: number, b: number): Pickup[] =>
    Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1);
      return { id: `${id}-${i + 1}`, kind: 'berry' as const, ...on(side, from + (to - from) * t, a + (b - a) * ease(0, 1, t)) };
    });
  /** Berries in an arc off an edge, about where a jump there flies. */
  const arc = (id: string, s: number, reach: number, up: number): Pickup[] => berryTrail(id, on(black, s, 0, 1.2), on(black, s + reach, 0, 1.6), 6, up);
  const { top } = numbers.ride;

  return {
    name: SLOPE_NAME,
    solids: [],
    spawn: { x: 0, y: hill.ground(0, 0), z: 0 },
    leaf: { x: 0, y: hill.ground(0, -FINISH - 5) + 1.8, z: -FINISH - 5, radius: 1.2 },
    // A fall is measured from the trail (`lost` in ride.ts): the bottom of this hill is far below its top.
    fallY: -Infinity,
    coyoteTime: 0.1,
    ledgeHelp: 0,
    hearts: numbers.hearts,
    protection: numbers.protection,
    knockback: 1,
    hill,
    ride: { ...numbers.ride, turns: ON_TRIAL.turns },
    pickups: [
      ...line('top', green, 20, 34, 5, 0, 0),
      ...line('green-a', green, 82, 116, 8, -0.5, 0.4),
      ...line('green-b', green, 138, 172, 8, -0.4, 0.45),
      ...line('green-c', green, 196, 244, 10, 0.4, -0.4),
      ...line('black-a', black, 74, 92, 5, -0.2, 0),
      ...arc('black-edge-a', EDGES[0] + 1, top * 1.15, 1.6),
      ...line('black-b', black, 140, 170, 7, 0.4, -0.1),
      ...arc('black-edge-b', EDGES[1] + 1, top * 1.25, 1.8),
      ...line('black-c', black, 226, 256, 7, -0.4, 0.1),
      ...line('home', green, 296, 312, 5, 0, 0),
    ],
    route: [],
    goalLine: 'All the way down!',
  };
};
