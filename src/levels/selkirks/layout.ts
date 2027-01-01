// THE SELKIRKS: a mountain to ride down, about 1,250 m of trail from a flat top
// to the finish, in five stretches with a line of flags at the end of each:
//
//   first turns       one wide trail, looking down the whole mountain
//   the fork          green winds wide to the left, black goes over two edges
//   the ramps         across the bowl from left to right, seen from the side
//   the avalanche     toward the camera, with the snow coming down behind
//   marmot meadow     it forks again and heads back left, marmots on sleds ahead
//
// Everything here is laid out on the trail straightened out: `s` metres down it
// and x across it. BENDS is how it turns over the mountain (src/game/bend.ts).

import type { Pickup } from '../../game/collect';
import { Bend, type Turn } from '../../game/bend';
import type { Difficulty } from '../../game/difficulty';
import { Hill, type HillTree, type HillView, type Side, type Stretch } from '../../game/hill';
import type { Level } from '../../game/level';
import { Berries, Layer, ease, planter, seeded, sledSpots } from '../ski/lay';
import { PICKED, SELKIRKS, STEEP, type SelkirkNumbers } from './difficulty';

export const SELKIRKS_NAME = 'The Selkirks';

const LONG = 1326;
const FINISH = 1250;
const FORKS = [{ parts: 165, joins: 440 }, { parts: 944, joins: 1180 }] as const;
/** How far down each edge of the black trail is, in the two forks, and each the whole trail goes over. */
export const EDGES = { black: [212, 300, 994, 1068], shared: [112, 1198] } as const;
/** How far to each side of the middle the trails run once they have parted. */
const APART = 17;
const LIP = -7;

/** Where each stretch begins, for a play page to start on and for the words on the way. */
export const STRETCHES = [
  { name: 'First turns', s: 0 },
  { name: 'The fork', s: 152 },
  { name: 'The ramps', s: 454 },
  { name: 'The avalanche', s: 704 },
  { name: 'Marmot meadow', s: 918 },
] as const;
/** Lines of flags: at the end of each stretch, and once or twice within it, always where there is clear snow. */
// None within the avalanche: a hero set down in front of it, standing still, could not get away.
const FLAGS = [150, 286, 400, 454, 574, 702, 918, 982, 1056, 1117, 1184];

/** Which way the trail heads, seen from above: 0 straight for the lake, 90 to the right of it. */
const BENDS: readonly Turn[] = [
  { s: 30, over: 90, heading: 24 },
  { s: 110, over: 130, heading: -34 },
  { s: 290, over: 110, heading: -4 },
  { s: 410, over: 150, heading: 74 },
  { s: 690, over: 150, heading: 6 },
  { s: 850, over: 150, heading: -66 },
  { s: 1110, over: 120, heading: -14 },
];
/** Where the camera rides elsewhere than behind (src/view/ski-camera.ts). */
const VIEWS: readonly HillView[] = [
  { from: 490, to: 748, kind: 'side' },
  { from: 748, to: 944, kind: 'front' },
];
export const AVALANCHE = { from: 738, to: 902 } as const;

/** Which side the mountain rises on: the left where the trail heads left of the lake, the right across the bowl, and neither as it comes round. */
const mountain = (s: number): number => -1 + 2 * ease(425, 475, s) - 2 * ease(730, 860, s);

const apart = (s: number): number => FORKS.reduce((sum, { parts, joins }) => sum + ease(parts, parts + 42, s) * (1 - ease(joins - 64, joins, s)), 0);

/** How one trail weaves, where there is only one. */
const weaves = (s: number): number => 3 * Math.sin(s / 24) * ease(20, 60, s) * (1 - ease(FORKS[0].parts - 40, FORKS[0].parts, s)) + 2.4 * Math.sin((s - 700) / 20) * ease(760, 790, s) * (1 - ease(880, 915, s));

const layCourse = (numbers: SelkirkNumbers, green: Side, black: Side, trees: HillTree[]): { lay: Layer; big: { s: number; long: number; high: number; x: number; half: number }[] } => {
  const lay = new Layer(numbers, trees);
  const one = green;

  // First turns: room to learn on, and the first of everything.
  lay.gate(one, 38, 86, 1);
  lay.log(one, 98, 1);
  lay.gate(one, 116, 130, -1);
  lay.rocks(one, 140, 140);

  // The fork. Black: over the edges, through trees and rocks.
  lay.gate(black, 176, 200, 1);
  lay.gate(black, 226, 242, -1);
  lay.rocks(black, 256, 274);
  lay.gate(black, 314, 332, 1);
  lay.log(black, 346, -1);
  lay.ice(black, 358, 384, 1);
  lay.gate(black, 362, 380, -1);
  lay.log(black, 396, 1);
  lay.gate(black, 412, 438, 1);
  // Green: wider round, with a ramp of its own.
  lay.gate(green, 176, 204, -1);
  lay.log(green, 218, 1);
  lay.rocks(green, 234, 252);
  lay.gate(green, 264, 288, 1);
  lay.ice(green, 304, 326, -1);
  lay.gate(green, 308, 326, 1);
  lay.log(green, 342, -1);
  lay.ramp(green, 358);
  lay.log(green, 369, 1);
  lay.rocks(green, 388, 388);
  lay.gate(green, 404, 436, -1);

  // The ramps: three big ones, each over rocks, with logs to hop between them.
  const wide = Math.min(3.4, numbers.wide * 0.36);
  /** A ramp is no higher than the speed there is to take it at. */
  const high = (most: number): number => most * numbers.ramps;
  const big = [
    lay.ramp(one, 506, high(1.9), 8, wide),
    lay.ramp(one, 592, high(2.2), 8, wide),
    lay.ramp(one, 654, high(2.5), 9, wide),
  ];
  for (const { s, long, x } of big) for (const off of [-1.5, 0, 1.5]) lay.rock(x + off * 1.5, s + long + 3.2 + Math.abs(off) * 0.6);
  lay.gate(one, 465, 484, 1);
  lay.gate(one, 536, 538, -1);
  lay.log(one, 552, -1);
  lay.gate(one, 564, 566, 1);
  lay.log(one, 624, 1);
  lay.gate(one, 638, 640, -1);
  lay.log(one, 688, -1);

  // The avalanche: each thing plain to see from in front, and none of them close together.
  lay.gate(one, 722, 724, 1);
  lay.log(one, 772, 1);
  lay.gate(one, 790, 792, -1);
  lay.rocks(one, 808, 808);
  lay.log(one, 828, -1);
  lay.gate(one, 846, 848, 1);
  lay.rocks(one, 864, 864);
  lay.log(one, 884, 1);
  lay.gate(one, 902, 904, -1);

  lay.gate(one, 930, 932, 1);

  // Marmot meadow. Black: down into the gully.
  lay.gate(black, 964, 966, 1);
  lay.gate(black, 1008, 1024, -1);
  lay.rocks(black, 1036, 1044);
  lay.gate(black, 1082, 1098, 1);
  lay.log(black, 1110, -1);
  lay.rocks(black, 1130, 1130);
  lay.gate(black, 1142, 1176, -1);
  lay.gate(green, 964, 966, -1);
  lay.log(green, 992, 1);
  lay.gate(green, 1006, 1024, 1);
  lay.log(green, 1040, -1);
  lay.ramp(green, 1072);
  lay.rocks(green, 1090, 1090);
  lay.ice(green, 1104, 1126, 1);
  lay.gate(green, 1106, 1124, -1);
  lay.log(green, 1138, 1);
  lay.gate(green, 1152, 1176, 1);

  // One more edge, all together, and home.
  lay.gate(one, 1212, 1228, -1);
  return { lay, big };
};

export const buildSelkirks = (difficulty: Difficulty): Level => {
  const numbers = SELKIRKS[difficulty];
  const { flat, headwall } = STEEP[PICKED.mountain ?? numbers.mountain];
  const half = numbers.wide / 2;
  const even = (flat + headwall) / 2;
  const { top } = numbers.ride;

  /** Over an edge: a small lip that throws a hero up, then flat to steep in a couple of metres. Each is a little sharper than the last. */
  const over = (edge: number, i: number): Stretch[] => [
    { from: edge - 20, steep: flat, ease: 9 },
    { from: edge - 5, steep: LIP * (1 + 0.1 * i), ease: 4 },
    { from: edge, steep: headwall * (1 + 0.02 * i), ease: 3 - 0.15 * i },
    { from: edge + 40, steep: even * 0.8, ease: 16 },
  ];
  /** Where the trails are one. */
  const top0: Stretch[] = [{ from: -40, steep: 1.5, ease: 1 }, { from: 8, steep: even * 0.7, ease: 16 }, ...over(EDGES.shared[0], 0)];
  const across: Stretch[] = [
    { from: 446, steep: even * 0.74, ease: 20 },
    // Each ramp throws a hero out over a steeper piece, which takes the landing.
    ...[514, 600, 663].flatMap((s) => [{ from: s, steep: even * 1.15, ease: 5 }, { from: s + 24, steep: even * 0.74, ease: 14 }]),
    { from: 706, steep: even * 0.82, ease: 24 },
    { from: 905, steep: even * 0.6, ease: 20 },
  ];
  const home: Stretch[] = [...over(EDGES.shared[1], 2), { from: FINISH - 14, steep: 5, ease: 26 }, { from: FINISH + 27, steep: 48, ease: 9 }];
  /** Steady, with a roll where the black trail has its edges. */
  const roll = (edge: number): Stretch[] => [{ from: edge, steep: even * 1.18, ease: 14 }, { from: edge + 41, steep: even * 0.72, ease: 20 }];
  const { black: edges } = EDGES;
  const green: Side = {
    name: 'green',
    half,
    middle: (s) => weaves(s) + apart(s) * (-APART + 3.2 * Math.sin((s - FORKS[0].parts) / 15)),
    stretches: [...top0, ...roll(edges[0]), ...roll(edges[1]), ...across, ...roll(edges[2]), ...roll(edges[3]), ...home],
  };
  const black: Side = {
    name: 'black',
    half,
    middle: (s) => weaves(s) + apart(s) * APART,
    stretches: [...top0, ...over(edges[0], 0), ...over(edges[1], 1), ...across, ...over(edges[2], 2), ...over(edges[3], 3), ...home],
  };
  const sides = [green, black] as const;
  const bend = new Bend(BENDS, LONG);

  // Trees: thick on the mountain's side, a wood between the trails, a few on the valley's side so the view stays open.
  const random = seeded(20270101);
  const trees: HillTree[] = [];
  const put = planter(trees, sides);
  for (let s = -34; s < LONG + 6; s += 1.8) {
    const at = (): number => s + random() * 1.8;
    const rises = mountain(s);
    // Beside the ramps the camera rides where the woods would stand, so they begin behind it.
    const clear = s > 445 && s < 790 ? 27 : 2.6;
    for (const hand of [-1, 1]) {
      const edge = hand < 0 ? green.middle(s) - half : black.middle(s) + half;
      const curve = bend.curve(s);
      // Toward the inside of a turn there is only so much room.
      const most = curve * hand > 0 ? Math.min(44, 0.7 / Math.abs(curve) - Math.abs(edge)) : 44;
      const thick = Math.max(0, rises * hand);
      for (let i = 0; i < 2; i += 1) if (random() < thick) put(edge + hand * Math.min(most, clear + random() * random() * 34), at(), 9 + random() * 10, 2.4);
      if (random() < 0.2 * (1 - thick) && s < FINISH - 20 && !(s > 445 && s < 930)) put(edge + hand * Math.min(most, 3 + random() * 9), at(), 5 + random() * 5, 2.6);
    }
    // Past the run-out the woods close across the trail, and hide where the mountain ends.
    if (s > FINISH + 26) for (let i = 0; i < 3; i += 1) put((random() * 2 - 1) * (half + 7), at(), 8 + random() * 9, -2 * half);
    if (random() < 0.85 * apart(s)) put((random() * 2 - 1) * APART, at(), 7 + random() * 8, 2.2);
  }

  const { lay, big } = layCourse(numbers, green, black, trees);
  const plan = { long: LONG, finish: FINISH, forks: FORKS, sides, rim: numbers.rim, trees, flags: FLAGS, ramps: lay.ramps, mountain, bend, views: VIEWS, lift: { from: 462, to: 736, aside: -9 } };
  const bare = new Hill(plan);
  // The valley floor lies well below the finish, however steep the mountain.
  const hill = new Hill({ ...plan, valley: Math.round(110 - bare.trail(FINISH, 0)) });
  const berries = new Berries(hill, half);
  const laid = lay.laid();
  const leaf = (id: string, side: Side, s: number, aside: number, up: number): Pickup => {
    const x = side.middle(s) + aside;
    return { id, kind: 'leaf', x, y: hill.snow(x, -s) + up, z: -s };
  };

  return {
    name: SELKIRKS_NAME,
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
    ride: { ...numbers.ride, turns: PICKED.turns },
    course: { ...laid, sleds: sledSpots(numbers.sleds), marmots: numbers.marmots },
    slide: { spot: AVALANCHE, numbers: numbers.avalanche },
    pickups: [
      ...berries.line('top', green, 16, 30, 5),
      ...berries.inGates(laid.gates),
      ...EDGES.black.flatMap((edge, i) => berries.arc(`edge-${i + 1}`, black, edge + 1, top * 1.15, 1.6)),
      ...EDGES.shared.flatMap((edge, i) => berries.arc(`lip-${i + 1}`, green, edge + 1, top * 1.15, 1.6)),
      ...lay.ramps.flatMap((ramp, i) => berries.offRamp(`ramp-${i + 1}`, ramp, top, big.includes(ramp) ? 1.8 : 0.9)),
      ...berries.line('chased', green, 752, 766, 4),
      ...berries.line('home', green, FINISH - 18, FINISH - 6, 4),
      // Three to hunt for: high over the black trail's second edge, over the last big ramp for a jump off its lip, and against the bank at the very edge of the green trail in the meadow.
      leaf('leaf-edge', black, edges[1] + numbers.leaves.edge[0], 0, numbers.leaves.edge[1]),
      leaf('leaf-ramp', green, big[2].s + big[2].long + numbers.leaves.ramp[0], big[2].x - green.middle(big[2].s + big[2].long + numbers.leaves.ramp[0]), numbers.leaves.ramp[1]),
      leaf('leaf-wood', green, 1030, -(half - 0.5), 0.5),
    ],
    route: [],
    goalLine: 'All the way down the mountain!',
  };
};
