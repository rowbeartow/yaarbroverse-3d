// THE PRACTICE SLOPE's hill: about 560 m down one mountainside. It starts on a
// flat top, parts round a wood into a green trail on the left, which comes down
// evenly and winds, and a black trail on the right, which goes over four edges,
// and comes back together above the finish. On both there is something to do
// every second or so: gates to thread, rocks and logs to dodge or jump, ice, a
// ramp, and marmots on sleds.

import { berryTrail, type Pickup } from '../../game/collect';
import type { Difficulty } from '../../game/difficulty';
import type { Gate, Ice, Log, SledSpot } from '../../game/course';
import { Hill, type HillTree, type Ramp, type Side, type SideName } from '../../game/hill';
import type { Level } from '../../game/level';
import { HILLS, ON_TRIAL, SLOPE, type SlopeNumbers } from './difficulty';

export const SLOPE_NAME = 'The Practice Slope';

const LONG = 587;
const FINISH = 560;
const PARTS = 36;
const JOINS = 534;
/** How far down each of the black trail's edges is. */
export const EDGES = [98, 190, 318, 440] as const;
/** Lines of flags stand where there is clear snow on both trails, so nobody starts again among rocks. */
const FLAGS = [90, 186, 336, 434];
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
const apart = (s: number): number => ease(PARTS, PARTS + 42, s) * (1 - ease(JOINS - 64, JOINS, s));

/** The small firs that stand on the trails: which trail, how far down, and how far across it (-1 to 1). The easiest to see come first. */
const ON_TRAIL: readonly [SideName, number, number][] = [
  ['green', 96, 0.45],
  ['black', 134, -0.5],
  ['green', 192, -0.5],
  ['black', 228, 0.5],
  ['green', 338, 0.45],
  ['black', 356, -0.45],
  ['green', 440, -0.5],
  ['black', 482, 0.5],
];

interface Laid {
  gates: Gate[];
  logs: Log[];
  ice: Ice[];
  sleds: SledSpot[];
  ramps: Ramp[];
}

/** Everything there is to do on both trails. Rocks go in with the trees, since a hero runs into both alike. */
const layCourse = (numbers: SlopeNumbers, green: Side, black: Side, trees: HillTree[]): Laid => {
  const random = seeded(4711);
  const half = numbers.wide / 2;
  const laid: Laid = { gates: [], logs: [], ice: [], sleds: numbers.sleds.map((s, i) => ({ id: `marmot-${i + 1}`, s, hand: i % 2 ? -1 : 1 })), ramps: [] };

  /** Gates from one place to another, swinging from side to side. */
  const gates = (side: Side, from: number, to: number, hand: number): void => {
    const count = Math.floor((to - from) / numbers.gates.apart) + 1;
    for (let i = 0; i < count; i += 1) {
      const s = from + i * numbers.gates.apart;
      laid.gates.push({ id: `${side.name}-${Math.round(s)}`, s, x: side.middle(s) + (i % 2 ? -hand : hand) * numbers.gates.swing * half, half: numbers.gates.half });
    }
  };
  /** Rows of rocks with a way through each, never twice running in the same place. */
  const rocks = (side: Side, from: number, to: number): void => {
    const { apart: next, many, gap } = numbers.rocks;
    let last = 0;
    for (let s = from; s <= to; s += next) {
      const room = half - gap / 2 - 0.2;
      let way = (random() * 2 - 1) * room;
      if (Math.abs(way - last) < room * 0.7) way = last > 0 ? way - room : way + room;
      // Never further from the last one than a hero at speed can get across.
      if (s > from) way = Math.max(last - 2.9, Math.min(last + 2.9, way));
      way = Math.max(-room, Math.min(room, way));
      last = way;
      // The nearest rocks stand at the edges of the way through, the rest beyond them.
      for (let i = 0; i < many; i += 1) {
        const hand = (i % 2 ? 1 : -1) * (way >= 0 ? 1 : -1);
        const across = way + hand * (gap / 2 + 0.75 + Math.floor(i / 2) * 2.1);
        if (Math.abs(across) > half - 0.3) continue;
        const at = s + (random() - 0.5) * 1.6;
        trees.push({ x: side.middle(at) + across, z: -at, tall: 0.85 + 0.25 * random(), radius: 0.62 + 0.2 * random(), rock: true });
      }
    }
  };
  /** A log, from one edge of the trail toward the other. */
  const log = (side: Side, s: number, hand: number): void => {
    const middle = side.middle(s);
    const reach = numbers.wide * numbers.log;
    const from = hand < 0 ? middle - half - 0.5 : middle + half + 0.5 - reach;
    laid.logs.push({ id: `${side.name}-log-${s}`, s, from: numbers.log >= 1 ? middle - half - 0.8 : from, to: numbers.log >= 1 ? middle + half + 0.8 : from + reach });
  };
  const ice = (side: Side, from: number, to: number, hand: number): void => {
    const reach = numbers.wide * numbers.ice;
    const middle = side.middle((from + to) / 2);
    const left = hand < 0 ? middle - half : middle + half - reach;
    laid.ice.push({ s: from, to, left, right: left + reach });
  };
  const ramp = (side: Side, s: number): void => {
    laid.ramps.push({ s, long: 6, high: 1.5, x: side.middle(s + 3), half: Math.min(2.4, half * 0.55) });
  };

  gates(black, 46, 88, 1);
  gates(black, 122, 138, -1);
  rocks(black, 151, 178);
  gates(black, 212, 214, 1);
  ice(black, 236, 262, 1);
  gates(black, 240, 262, -1);
  log(black, 274, -1);
  log(black, 290, 1);
  log(black, 306, -1);
  gates(black, 340, 356, -1);
  ramp(black, 366);
  rocks(black, 378, 384);
  gates(black, 396, 428, 1);
  gates(black, 464, 488, 1);
  log(black, 498, 1);
  gates(black, 512, 536, -1);

  gates(green, 48, 84, -1);
  log(green, 104, 1);
  log(green, 122, -1);
  rocks(green, 150, 170);
  gates(green, 204, 242, 1);
  ice(green, 252, 274, -1);
  gates(green, 256, 274, 1);
  rocks(green, 300, 318);
  ramp(green, 350);
  log(green, 361, 1);
  gates(green, 380, 430, -1);
  ice(green, 452, 474, 1);
  log(green, 486, -1);
  rocks(green, 510, 510);

  laid.gates.sort((a, b) => a.s - b.s);
  return laid;
};

export const buildSlope = (difficulty: Difficulty): Level => {
  const numbers = SLOPE[difficulty];
  const { flat, headwall } = HILLS[ON_TRIAL.steepness];
  const half = numbers.wide / 2;
  const even = (flat + headwall) / 2;

  const green: Side = {
    name: 'green',
    half,
    middle: (s) => apart(s) * (-APART + 3.2 * Math.sin((s - PARTS) / 15)),
    // Steady all the way, with a roll where the black trail has its edges.
    stretches: [
      { from: -40, steep: 1.5, ease: 1 },
      { from: 8, steep: even * 0.72, ease: 16 },
      ...EDGES.flatMap((edge) => [
        { from: edge, steep: even * 1.18, ease: 14 },
        { from: edge + 41, steep: even * 0.72, ease: 20 },
      ]),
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
      ...EDGES.flatMap((edge, i) => [
        { from: edge - 20, steep: flat, ease: 9 },
        // Over the edge: a small lip that throws a hero up, then flat to steep in a couple of metres. Each is a little sharper than the last.
        { from: edge - 5, steep: LIP * (1 + 0.15 * i), ease: 4 },
        { from: edge, steep: headwall * (1 + 0.02 * i), ease: 3 - 0.2 * i },
        { from: edge + 40, steep: even * 0.8, ease: 16 },
      ]),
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

  const course = layCourse(numbers, green, black, trees);
  const hill = new Hill({ long: LONG, finish: FINISH, parts: PARTS, joins: JOINS, sides, rim: numbers.rim, trees, flags: FLAGS, ramps: course.ramps });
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
    course: { gates: course.gates, logs: course.logs, ice: course.ice, sleds: course.sleds, marmots: numbers.marmots },
    pickups: [
      ...line('top', green, 20, 34, 5, 0, 0),
      // One in every gate, and an arc over each edge and each ramp.
      ...course.gates.map((gate) => ({ id: `in-${gate.id}`, kind: 'berry' as const, x: gate.x, y: hill.ground(gate.x, -gate.s) + 0.9, z: -gate.s })),
      ...EDGES.flatMap((edge, i) => arc(`edge-${i + 1}`, edge + 1, top * 1.15, 1.6)),
      ...course.ramps.flatMap((ramp, i) => {
        const from = ramp.s + ramp.long + 2;
        const to = from + top * 0.75;
        return berryTrail(`ramp-${i + 1}`, { x: ramp.x, y: hill.snow(ramp.x, -from) + 2, z: -from }, { x: ramp.x, y: hill.snow(ramp.x, -to) + 1.6, z: -to }, 5, 0.9);
      }),
      ...line('home', green, FINISH - 20, FINISH - 6, 5, 0, 0),
    ],
    route: [],
    goalLine: 'All the way down!',
  };
};
