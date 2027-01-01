// THE PRACTICE SLOPE's hill: about 560 m down one mountainside. It starts on a
// flat top, parts round a wood into a green trail on the left, which comes down
// evenly and winds, and a black trail on the right, which goes over four edges,
// and comes back together above the finish. On both there is something to do
// every second or so: gates to thread, rocks and logs to dodge or jump, ice, a
// ramp, and marmots on sleds.

import type { Difficulty } from '../../game/difficulty';
import { Hill, type HillTree, type Side, type SideName } from '../../game/hill';
import type { Level } from '../../game/level';
import { Berries, Layer, ease, planter, seeded, sledSpots } from '../ski/lay';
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

/** Everything there is to do on both trails. */
const layCourse = (numbers: SlopeNumbers, green: Side, black: Side, trees: HillTree[]): Layer => {
  const lay = new Layer(numbers, trees);
  lay.gate(black, 46, 88, 1);
  lay.gate(black, 122, 138, -1);
  lay.rocks(black, 151, 178);
  lay.gate(black, 212, 214, 1);
  lay.ice(black, 236, 262, 1);
  lay.gate(black, 240, 262, -1);
  lay.log(black, 274, -1);
  lay.log(black, 290, 1);
  lay.log(black, 306, -1);
  lay.gate(black, 340, 356, -1);
  lay.ramp(black, 366);
  lay.rocks(black, 378, 384);
  lay.gate(black, 396, 428, 1);
  lay.gate(black, 464, 488, 1);
  lay.log(black, 498, 1);
  lay.gate(black, 512, 536, -1);

  lay.gate(green, 48, 84, -1);
  lay.log(green, 104, 1);
  lay.log(green, 122, -1);
  lay.rocks(green, 150, 170);
  lay.gate(green, 204, 242, 1);
  lay.ice(green, 252, 274, -1);
  lay.gate(green, 256, 274, 1);
  lay.rocks(green, 300, 318);
  lay.ramp(green, 350);
  lay.log(green, 361, 1);
  lay.gate(green, 380, 430, -1);
  lay.ice(green, 452, 474, 1);
  lay.log(green, 486, -1);
  lay.rocks(green, 510, 510);

  return lay;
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
  const put = planter(trees, sides);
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
  const hill = new Hill({ long: LONG, finish: FINISH, forks: [{ parts: PARTS, joins: JOINS }], sides, rim: numbers.rim, trees, flags: FLAGS, ramps: course.ramps });
  const berries = new Berries(hill, half);
  const laid = course.laid();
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
    course: { ...laid, sleds: sledSpots(numbers.sleds), marmots: numbers.marmots },
    pickups: [
      ...berries.line('top', green, 20, 34, 5),
      // One in every gate, and an arc over each edge and each ramp.
      ...berries.inGates(laid.gates),
      ...EDGES.flatMap((edge, i) => berries.arc(`edge-${i + 1}`, black, edge + 1, top * 1.15, 1.6)),
      ...course.ramps.flatMap((ramp, i) => berries.offRamp(`ramp-${i + 1}`, ramp, top)),
      ...berries.line('home', green, FINISH - 20, FINISH - 6, 5),
    ],
    route: [],
    goalLine: 'All the way down!',
  };
};
