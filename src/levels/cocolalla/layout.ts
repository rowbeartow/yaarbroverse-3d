// COCOLALLA LAKE: where everything is. Builds the level from the numbers in
// difficulty.ts. No drawing here; src/view/ turns this into shapes.
//
// The lake as reshaped in milestone nine (the owner's OK, 2026-11-16): the
// route winds round a wooded island and across the water, and the camera
// turns to follow it. Seen from above, north (-z) at the top:
//
//   1. The Shore Path: down the pebble beach, then boulder hops east along
//      the south shore to a grassy point. The camera looks east along them. Away.
//   2. The Crocodile Crossing: north up the east channel on the backs of
//      crocodiles that surface as the hero comes, with a rock half way, to a
//      rock island. Away.
//   3. The Swinging Pines: two rope swings west across a cove, to a rock
//      stack and then up to a ledge on the island's headland. Left.
//   4. The Sunken Logs: logs and boulders west along the island's north
//      shore, with a zigzag out into the channel, to a gravel bar too high
//      to climb onto from the water. The logs sink a moment after a hero
//      lands (on Easy they only bob); the boulders are where to stop. Left.
//   5. The Open Water: a long swim south down the middle of the lake, back
//      toward the camera, to a reed bar. Two log booms lie across it, each
//      with one gap (round through it, or dive under the boom), beds of weed
//      slow a swimmer at the surface, and there is a rest rock half way
//      (not on Hard). The crocodiles' water: on Normal and Hard they hunt a
//      swimmer anywhere in it, and giant mosquitoes dive at one at the surface.
//   6. The Rock Tunnel: west, with a dive through the passage under the
//      rocky point, to a small beach in the west cove. The camera turns west. Away.
//   7. Cattail Cove: old pier posts north up the west shore to the pier's
//      landing. The posts sink too (on Easy they only sag). Right.
//   8. The Old Pier: the boardwalk east out over the lake to the fishing
//      dock and the golden leaf. The camera turns north again. Right.
//      (The monster pike fight goes on the dock in a later milestone.)
//
// The water is seven pools, each a box, and one water where two touch. What
// keeps a swimmer from passing a section is always something to see: land, a
// rock face, or a reef of rocks standing over the water (reef.ts). Anything
// made of logs can be got past, round or under. Two pools are swum across on
// the route; the others are only where a missed jump lands.
//
// The way up onto the pier is the posts: the steps at the dock hang folded up
// under its edge until a hero has reached the landing once, and then stay down.
//
// Heights: the lake's surface is at 0. A shore no higher than 0.35 is walked
// out on from the water; anything up to 1.35 is climbed onto; higher than
// that can only be jumped onto.

import { COLLECT, type Pickup } from '../../game/collect';
import { CROC } from '../../game/crocodile';
import type { Difficulty } from '../../game/difficulty';
import type { EnemySpot } from '../../game/enemy';
import type { FishingSpot } from '../../game/fishing';
import type { PikeSpot } from '../../game/pike';
import { pierLegs, reefAlong, type Pillar } from '../../game/reef';
import type { RescueSpot } from '../../game/rescue';
import type { Level, Section, Solid } from '../../game/level';
import type { Motion } from '../../game/moving';
import { ROPE, type Rope } from '../../game/rope';
import type { Water } from '../../game/swim';
import { LAKE_DIFFICULTY, type LakeNumbers } from './difficulty';

export const LAKE_NAME = 'Cocolalla Lake';

/** Short prompts, each shown the first time the hero stands on that part of the lake. */
export const LAKE_HINTS: Record<string, string> = {
  beach: 'Hop along the boulders to the grassy point.',
  point: 'Watch the crocodiles come up one after another, and step as each one rises!',
  'mid-rock': 'Half way. On you go!',
  island: 'Jump at the rope and swing across. Press Jump to let go!',
  stack: 'Swing again, and let go near the top to reach the ledge.',
  headland: 'Jump along the logs. Fall in, and swim back to one.',
  'gravel-bar': 'Swim down the lake to the reed bar. Mind the crocodiles: when eyes sink, swim out of the way or dive!',
  'reed-bar': 'Swim to the rocks and dive through the gap.',
  'cove-beach': 'Up the posts to the old pier!',
  landing: 'Along the boardwalk to the fishing dock!',
  dock: 'Walblum is stranded on a log, and something huge is circling him. Fish for it from the jetty!',
  jetty: 'Cast just in front of the big shadow!',
  'pike-log': 'When its jaws open, step away. When it lies still, jump on it!',
};

/** Shown when a swimmer comes to the dock's steps while they hang folded, and when they swing down. */
export const LAKE_STEP_HINTS = {
  folded: 'These steps are folded up. The way onto the pier is over the posts!',
  lowered: 'The steps at the dock swing down. Now you can climb out there too.',
};

export const LAKE_GOAL_LINE = 'Walblum is safe, and the golden leaf is yours!';
export const LAKE_PIKE_NAME = 'The Monster Pike';
export const LAKE_RESCUED = 'Walblum';

/** Fixed sizes that do not change with difficulty. */
export const LAKE_SHAPE = {
  /** The lake's water: its surface and its floor. */
  surface: 0,
  floor: -4,
  /** Where the south shore's waterline is (z), and how far west of the beach the first pool reaches. */
  shoreZ: 5,
  westOfBeach: 3,
  /** The pebble beach at the start: from x 0 to this, and from the shore out to this z. */
  beachLength: 14,
  beachOut: -1,
  /** Shores walked out on from the water stand this high. */
  shoreTop: 0.3,
  /** The line the shore path's boulders follow (z), how far north and south of it they sit in turn, and their tops. */
  pathZ: -3,
  boulderSide: 0.6,
  boulderTop: 0.6,
  /** The grassy point: how long it is east to west, and half its width. */
  pointLength: 8,
  pointHalfWidth: 4,
  /** The east channel: how wide it is, from the wooded island's east face to the east shore. */
  channelWidth: 20,
  /** The rock island at the top of the east channel: half its size each way, how high it stands (too high to climb onto from the water), and how far its low step reaches out on the cove side. */
  islandHalfX: 4.5,
  islandHalfZ: 4,
  islandTop: 1.6,
  stepOut: 2.4,
  /**
   * The crocodile stepping stones: how far in from the channel's west side
   * their line runs, how far left and right of it they lie in turn, half the
   * size of a back (along the crocodile, and across it: the footing is the
   * whole crocodile as drawn, head to tail, and src/view/croc-stones.ts
   * draws it to this size), how high a back
   * floats, how near a hero must come to a row's first crocodile to wake the
   * row, and how long one takes to come up.
   */
  crossIn: 3.2,
  stoneSide: 0.5,
  stoneHalfX: 2.3,
  stoneHalfZ: 0.75,
  stoneTop: 0.4,
  /** How deep a crocodile's body reaches under its back: shallow enough to swim under. */
  stoneThickness: 0.55,
  stoneWake: 9,
  stoneRise: 0.45,
  /** How far a back dips under a hero's weight. */
  stoneDip: 0.12,
  /** The rock half way across, where a hero who fell in can climb out and go on. */
  midRockRadius: 1.6,
  /** The wooded island: its south face (z), how far its north face lies south of the line the logs follow, and how high it stands (too high to jump onto from anywhere). */
  woodedSouth: -10,
  woodedBack: 10,
  woodedTop: 5.2,
  /** The north channel: how far north of the logs' line the swimming stops. */
  northReach: 14,
  /**
   * The rope swings across the cove: how long each rope is, how far past the
   * edge before it it hangs, how high its end hangs over that edge's top (a
   * jump reaches it), and how far north of the line the snag that holds it stands.
   */
  ropeLength: 7,
  ropeOut: 3,
  ropeAbove: 2.3,
  snagBack: 3,
  /** The rock stack between the two ropes: how far past the first rope its middle is, and its top (it can be climbed onto from the water). */
  stackAhead: 6.5,
  stackTop: 1.2,
  /** The headland's ledge: half its length east to west, how far north of the logs' line it reaches, and how high it stands (too high to climb onto). */
  headlandHalfX: 4.5,
  headlandNorth: 5,
  headlandTop: 2.6,
  /** The sunken logs: how long each is, its top, and how thick. The boulders between them are higher. */
  logLength: 5,
  /** The tipping log off the zigzag: the gap to it from the corner boulder, its size, and how fast it tips. */
  leafLogGap: 1.2,
  leafLogLength: 5,
  leafLogHalfWidth: 0.7,
  leafLogRate: 1.2,
  /**
   * The Open Water's furniture, placed by how far along the swim it is (0 the gravel bar, 1 the reed bar):
   * the two booms (the first further than a jump from the gravel bar), their thickness and the length of each log in them; the two weed beds and their size;
   * and the rest rock, how far off the line it stands, its size and its height (low enough to climb onto).
   */
  boomAt: [0.42, 0.74],
  boomHalf: 0.45,
  boomPiece: 5.5,
  weedAt: [0.2, 0.88],
  weedHalfX: 5,
  weedHalfZ: 2.2,
  restAt: 0.58,
  restAside: 5,
  restRadius: 2.2,
  restTop: 0.8,
  /** How far under a rope's end a berry of a swing's trail hangs: about where the middle of a hero holding on passes. */
  swingHang: 1.1,
  /** The scouts and the mosquito: how far in from its ground's edge a scout waits and keeps, and how high the mosquito hovers and may fly over its ground. */
  scoutIn: 1.6,
  /** How much further east the grassy point reaches when a scout lives on it: the scout's own ground. */
  scoutRoom: 6,
  scoutInset: 0.7,
  mosquitoHover: 3.4,
  mosquitoFloor: 0.8,
  mosquitoCeiling: 5,
  /**
   * Drawing only, to keep the lake at 60 frames a second with room to spare:
   * an enemy is drawn within this many metres of the hero, and never more than
   * this many at once (the nearest). The lake's haze is clear, so the distance
   * is as far as a lurking crocodile's eyes can be made out.
   */
  enemySight: { within: 45, most: 6 },
  /** Sinking logs and posts: how far one settles under a hero, how far under the water it goes, and how long going under takes (a base, and more for each metre it has to go). */
  sinkBob: 0.14,
  sinkUnder: 0.6,
  sinkDown: 0.5,
  sinkDownEach: 0.25,
  logTop: 0.5,
  logThickness: 1,
  stepBoulderTop: 0.9,
  stepBoulderRadius: 1.1,
  /** The zigzag in the logs: which way its boulders run from the line, as a step of length 1 (west and north, then west and south). */
  zigWest: 0.57,
  zigNorth: 0.82,
  /** The gravel bar: too high to climb onto from the water. Half its width east to west. */
  gravelBarTop: 1.6,
  gravelBarHalfX: 4,
  /** The reed bar at the end of the long swim: how far west of the gravel bar its middle is, its middle (z), and half its size. */
  reedBarWest: 24,
  reedBarZ: -4,
  reedBarHalfX: 5,
  reedBarHalfZ: 3,
  /**
   * The rocky point: how far past the reed bar it begins (well past where a
   * running jump into the water lands, so a dive is needed), how far north it
   * runs from the shore, how high its top stands (too high to climb onto),
   * how low the passage's roof comes, and half the passage's width.
   */
  pointAhead: 9.5,
  rockNorth: -15,
  rockTop: 1.7,
  tunnelRoof: -1.9,
  tunnelHalfWidth: 3,
  /** Half the width of the side pocket off the tunnel (Normal and Hard). */
  pocketHalf: 1.3,
  /** The swim from the far side of the rocky point to the cove's beach, and half the beach's size. */
  afterTunnel: 6,
  coveBeachHalfX: 4,
  coveBeachHalfZ: 5,
  /** The old pier: the first post's top, how far east and west the posts sit in turn, the landing's half size, and the boardwalk's half width and length, and the dock's. */
  firstPostTop: 0.6,
  postSide: 0.5,
  landingHalf: 2.6,
  boardwalkHalfWidth: 1.2,
  boardwalkLength: 16,
  dockHalfWidth: 4,
  /** Long enough that the golden leaf at its east end is well away from the jetty at its west end. */
  dockLength: 9,
  /** How far in from the dock's east end the golden leaf hangs, and how far from its west end the middle of the jetty is. */
  leafFromEast: 1.2,
  jettyFromWest: 2.4,
  /**
   * The ways out of the pier's water. A low rock beside the posts: how far east of their line, how far north of the rocky
   * point, its size and its top (low enough to climb onto from the water, and to hop from back onto the second post).
   * And steps up the dock's south side: the lowest one's top, the most one rises over the last (under a jump), their size,
   * and how far in from the dock's east end the lowest is.
   */
  postRockAside: 3.2,
  postRockOut: 2.2,
  postRockRadius: 1.3,
  postRockTop: 0.7,
  dockStepTop: 0.9,
  dockStepRise: 1.3,
  dockStepSize: 1.8,
  dockStepIn: 2.6,
  /** How many seconds the dock's steps take to swing down once a hero has reached the pier. */
  dockStepLower: 1.4,
  /** How far to the shore's side the reef by the grassy point stands at its north end, clear of the first crocodile. */
  reefAside: 1.8,
  /** How deep the reef down the open water's west side is, from its line to the furthest rock: the open water's crocodiles, weed and booms' gaps keep clear of it. Its line lies this far west of where the two waters meet, or as near the dock as this. */
  reefOut: 4.6,
  reefBack: 2.6,
  reefFromDock: 0.9,
  /** How far the long reefs wind in and out. */
  reefBend: 1.6,
  /**
   * The fishing jetty off the dock's north side: its size, how far in from its end the fishing spot is and how wide,
   * and the water a cast can reach: from this near to this far out, and this far to either side.
   */
  jettyHalfWidth: 1.6,
  jettyLength: 3.4,
  fishingIn: 1.1,
  fishingRadius: 1.3,
  fishingNear: 3,
  fishingFar: 24,
  fishingHalfWidth: 7,
  /**
   * The monster pike. The drifting log it circles: how far out from the fishing spot and how far to the side (west is
   * negative), and how far out it circles. The floating log a hero fights it from: how far west of the spot its middle is
   * (clear of the water a cast can reach), from how far out to how far out it lies, its width and how high its top floats
   * (low enough to climb onto from the water). And how far from the pool's edges the pike keeps.
   */
  pikeHomeOut: 18.5,
  pikeHomeAside: -1.5,
  pikeCircle: 4.5,
  pikeLogAside: -9.5,
  pikeLogFrom: 4.5,
  pikeLogTo: 12.5,
  pikeLogWidth: 2,
  pikeLogTop: 0.4,
  pikeMargin: 2.5,
  /** Nothing in the water comes nearer the middle of Walblum's log than this: the fish, a lure, and the pike itself. */
  walblumClear: 2.4,
  /** Walblum waits this far west of the golden leaf, on the dock. */
  walblumBeside: 1.1,
  fallY: -6,
  depth: -40,
} as const;

/** Which way the camera faces through each section, in degrees seen from above (0 looks north, 270 west), and where it sits further back. */
export const LAKE_CAMERA = {
  /** East along the boulders, so up on the keys runs along them. It turns north on the grassy point, a roomy bank, never on a boulder or a crocodile (the owner's word, 2026-11-16). */
  shore: 90,
  /**
   * Straight up the rows of crocodiles, so up on the keys runs along them. A
   * precise stretch lines the camera up with the way across: a keyboard has
   * only eight directions (the owner's rule, 2026-11-16).
   */
  crossing: 0,
  pines: 0,
  logs: 0,
  /** The swim comes back toward the camera: it sits further back and higher, so the water ahead shows. */
  open: 0,
  openPull: 1.4,
  tunnel: 270,
  cove: 270,
  pier: 0,
} as const;

/**
 * Builds the lake for one difficulty. `numbers` is only passed by tests that
 * try out other values; the game always uses the ones in difficulty.ts.
 */
export function buildLake(difficulty: Difficulty, numbers: LakeNumbers = LAKE_DIFFICULTY[difficulty]): Level {
  const n = numbers;
  const shape = LAKE_SHAPE;
  const solids: Solid[] = [];
  const route: string[] = [];
  const sections: Section[] = [];
  const water: Water[] = [];
  const section = (name: string, facing: number, pull?: number): void => {
    sections.push(pull === undefined ? { name, solids: [], facing } : { name, solids: [], facing, pull });
  };
  const add = (solid: Solid, onRoute = true): Solid => {
    solids.push(solid);
    if (onRoute) {
      route.push(solid.id);
      sections[sections.length - 1].solids.push(solid.id);
    }
    return solid;
  };
  /** A box from x `west` to `east` and z `north` to `south` (north is the smaller z). */
  const box = (id: string, kind: Solid['kind'], west: number, east: number, north: number, south: number, top: number, bottom: number = shape.depth, extra: Partial<Solid> = {}, onRoute = true): Solid =>
    add({ id, kind, shape: 'box', x: (west + east) / 2, z: (north + south) / 2, halfX: (east - west) / 2, halfZ: (south - north) / 2, top, bottom, ...extra }, onRoute);
  const round = (id: string, kind: Solid['kind'], x: number, z: number, radius: number, top: number): Solid =>
    add({ id, kind, shape: 'round', x, z, halfX: radius, halfZ: radius, top, bottom: shape.depth });
  const pool = (id: string, west: number, east: number, north: number, south: number): void => {
    water.push({ id, minX: west, maxX: east, minZ: north, maxZ: south, surface: shape.surface, floor: shape.floor });
  };
  /**
   * A log or post that sinks (see moving.ts): it settles `sinkBob` under a hero, and if it `sinks`, goes right under
   * `tell` seconds after they land, the higher it stands the longer it takes, and is back `back` seconds later.
   */
  const sinking = (top: number, sinks: boolean, tell: number, back: number): Motion => {
    const depth = top - shape.surface + shape.sinkUnder;
    return { kind: 'sink', tell, sinks, bob: shape.sinkBob, depth, down: shape.sinkDown + depth * shape.sinkDownEach, back };
  };
  /** Bank number `number` (the beach is 0) is a checkpoint on this difficulty. */
  const safe = (number: number): boolean => number === 0 || n.checkpoints.includes(number);

  // 1. THE SHORE PATH: east along the south shore.
  section('The Shore Path', LAKE_CAMERA.shore);
  box('beach', 'bank', 0, shape.beachLength, shape.beachOut, shape.shoreZ + 2, shape.shoreTop, shape.depth, { safe: true });
  let x = shape.beachLength;
  for (let i = 0; i < n.boulderCount; i += 1) {
    x += n.boulderGap + n.boulderRadius;
    round(`boulder-${i + 1}`, 'boulder', x, shape.pathZ + (i % 2 === 0 ? -shape.boulderSide : shape.boulderSide), n.boulderRadius, shape.boulderTop);
    x += n.boulderRadius;
  }
  x += n.boulderGap;
  // The point's west edge is where the shore's water ends and the east channel's begins.
  const channelWest = x;
  // With a scout on it the point reaches further east, so the scout has ground of its own away from the first crocodile jump.
  const pointEast = channelWest + shape.pointLength + (n.pointScout ? shape.scoutRoom : 0);
  box('point', 'bank', channelWest, pointEast, shape.pathZ - shape.pointHalfWidth, shape.pathZ + shape.pointHalfWidth, shape.shoreTop, shape.depth, { safe: safe(1) });
  const channelEast = channelWest + shape.channelWidth;

  // 2. THE CROCODILE CROSSING: north up the east channel on the backs of crocodiles, with a rock half way.
  section('The Crocodile Crossing', LAKE_CAMERA.crossing);
  /** The line the rock island, the cove's ropes and the sunken logs lie along (z). */
  const lineZ = shape.pathZ - shape.pointHalfWidth - n.crossing - shape.islandHalfZ;
  const northEdge = lineZ - shape.northReach;
  const crossX = channelWest + shape.crossIn;
  {
    // As many crocodiles as fit the crossing at about `stoneGap` apart, in two rows with the rock between.
    const from = shape.pathZ - shape.pointHalfWidth;
    const span = n.crossing - shape.midRockRadius * 2;
    const count = Math.max(2, Math.floor((span - n.stoneGap) / (shape.stoneHalfZ * 2 + n.stoneGap)));
    const gap = (span - count * shape.stoneHalfZ * 2) / (count + 2);
    const first = Math.ceil(count / 2);
    let z = from;
    /** The first crocodile of the row being laid, and how far along its row this one is. */
    let row = { x: 0, z: 0 };
    let rowFirst = '';
    let along = 0;
    for (let i = 0; i < count; i += 1) {
      if (i === first) {
        z -= gap + shape.midRockRadius;
        round('mid-rock', 'boulder', crossX, z, shape.midRockRadius, shape.boulderTop);
        z -= shape.midRockRadius;
      }
      z -= gap + shape.stoneHalfZ;
      const x = crossX + (i % 2 === 0 ? -shape.stoneSide : shape.stoneSide);
      if (i === 0 || i === first) {
        row = { x, z };
        rowFirst = `stone-${i + 1}`;
        along = 0;
      }
      add({
        id: `stone-${i + 1}`, kind: 'log', shape: 'box', x, z, halfX: shape.stoneHalfX, halfZ: shape.stoneHalfZ,
        top: shape.stoneTop, bottom: shape.stoneTop - shape.stoneThickness,
        motion: {
          kind: 'float', wake: shape.stoneWake, from: row, delay: along * n.stoneStagger, rise: shape.stoneRise,
          up: n.stoneUp, period: n.stonePeriod ?? Infinity, tell: n.stoneTell, dip: shape.stoneDip, snap: n.stoneSnap ?? Infinity,
          ...(n.stoneWait ? { waitFor: rowFirst } : {}),
        },
      });
      along += 1;
      z -= shape.stoneHalfZ;
    }
  }
  // The rock island stands across the corner where the east channel meets the north one, too high to climb onto from the water:
  // the way onto it is the last crocodile's back.
  box('island', 'bank', channelWest - shape.islandHalfX, channelWest + shape.islandHalfX, lineZ - shape.islandHalfZ, lineZ + shape.islandHalfZ, shape.islandTop, shape.depth, { safe: safe(2) });
  // A low step on its cove side, clear of the run-up to the rope: the way back up for a hero who misses a swing.
  box('island-step', 'bank', channelWest - shape.islandHalfX - shape.stepOut, channelWest - shape.islandHalfX, lineZ + 1.2, lineZ + shape.islandHalfZ, shape.shoreTop, shape.depth, {}, false);

  // 3. THE SWINGING PINES: west across the cove on two ropes, to a rock stack and then up to the headland's ledge.
  section('The Swinging Pines', LAKE_CAMERA.pines);
  x = channelWest - shape.islandHalfX;
  const ropes: Rope[] = [];
  /** Hangs a rope `ropeOut` past the edge at `x`, its end a jump's height over a bank whose top is `top`. */
  const rope = (id: string, top: number, to: string): number => {
    const at = x - shape.ropeOut;
    ropes.push({ id, x: at, y: top + shape.ropeAbove + shape.ropeLength, z: lineZ, length: shape.ropeLength, ahead: { x: -1, z: 0 }, to, foot: { x: at + 0.6, z: lineZ - shape.snagBack } });
    route.push(id);
    return at;
  };
  x = rope('rope-1', shape.islandTop, 'stack') - shape.stackAhead;
  round('stack', 'boulder', x, lineZ, n.stackRadius, shape.stackTop);
  x -= n.stackRadius;
  x = rope('rope-2', shape.stackTop, 'headland') - n.ledgeAhead;
  const woodedNorth = lineZ + shape.woodedBack;
  // The headland reaches from the wooded island out past the logs' line; its middle parts the cove's water from the logs'.
  const headlandX = x - shape.headlandHalfX;
  box('headland', 'crag', x - shape.headlandHalfX * 2, x, lineZ - shape.headlandNorth, woodedNorth, shape.headlandTop, shape.depth, { safe: safe(3) });
  // Behind the ledge the island's bank is a rock face, so the ledge reads as the end of the way, not a path inland.
  box('headland-back', 'crag', x - shape.headlandHalfX * 2 - 1, x + 1, woodedNorth, woodedNorth + 4, shape.woodedTop + 0.4, shape.depth, {}, false);
  x -= shape.headlandHalfX * 2;

  // 4. THE SUNKEN LOGS: west along the island's north shore, with a zigzag out into the channel.
  section('The Sunken Logs', LAKE_CAMERA.logs);
  const step = (id: string, at: number, z: number): Solid => round(id, 'boulder', at, z, shape.stepBoulderRadius, shape.stepBoulderTop);
  let steps = 0;
  for (let i = 0; i < n.logCount; i += 1) {
    x -= n.logGap;
    box(`log-${i + 1}`, 'log', x - shape.logLength, x, lineZ - n.logWidth / 2, lineZ + n.logWidth / 2, shape.logTop, shape.logTop - shape.logThickness, { motion: sinking(shape.logTop, n.logSinks, n.logTell, n.logBack) });
    x -= shape.logLength;
    if (i === n.logCount - 1) break;
    if (i === 1) {
      // The zigzag: boulders out to the north-west and back, each a jump from the last.
      const reach = n.logGap + shape.stepBoulderRadius;
      const stride = n.logGap + shape.stepBoulderRadius * 2;
      let zx = x - reach * shape.zigWest;
      let zz = lineZ - reach * shape.zigNorth;
      step(`step-${(steps += 1)}`, zx, zz);
      zx -= stride * shape.zigWest;
      zz -= stride * shape.zigNorth;
      step(`step-${(steps += 1)}`, zx, zz);
      // Off the zigzag's far corner, away from the route: a tipping log running north, with a hidden leaf over its far end.
      const tipNorth = zz - shape.stepBoulderRadius - shape.leafLogGap;
      // It stays inside the logs' water, so going off it is a swim.
      const tipLength = Math.min(shape.leafLogLength, tipNorth - (northEdge + 1));
      box('leaf-log', 'log', zx - shape.leafLogHalfWidth, zx + shape.leafLogHalfWidth, tipNorth - tipLength, tipNorth, shape.stepBoulderTop, shape.stepBoulderTop - shape.logThickness, { motion: { kind: 'tip', tell: n.leafLogTell, dip: n.leafLogDip, rate: shape.leafLogRate } }, false);
      zx -= stride * shape.zigWest;
      zz += stride * shape.zigNorth;
      step(`step-${(steps += 1)}`, zx, zz);
      // The next log's near end is one more such jump on, back on the line.
      x = zx - reach * shape.zigWest + n.logGap;
    } else {
      x -= n.logGap + shape.stepBoulderRadius;
      step(`step-${(steps += 1)}`, x, lineZ);
      x -= shape.stepBoulderRadius;
    }
  }
  x -= n.logGap;
  // The gravel bar closes the north channel's west end; its middle parts the logs' water from the open water.
  const barX = x - shape.gravelBarHalfX;
  box('gravel-bar', 'bank', x - shape.gravelBarHalfX * 2, x, northEdge, woodedNorth, shape.gravelBarTop, shape.depth, { safe: safe(4) });
  const woodedWest = x - shape.gravelBarHalfX * 2;
  // The wooded island the route goes round. Scenery to the eye, a wall to a hero: nobody stands on it.
  box('wooded-island', 'island', woodedWest, channelWest, woodedNorth, shape.woodedSouth, shape.woodedTop, shape.depth, {}, false);

  // 5. THE OPEN WATER: south down the middle of the lake, back toward the camera.
  section('The Open Water', LAKE_CAMERA.open, LAKE_CAMERA.openPull);
  route.push('open-water');
  const reedX = woodedWest - shape.reedBarWest;
  box('reed-bar', 'bank', reedX - shape.reedBarHalfX, reedX + shape.reedBarHalfX, shape.reedBarZ - shape.reedBarHalfZ, shape.reedBarZ + shape.reedBarHalfZ, shape.shoreTop, shape.depth, { safe: safe(5) });
  // The way a swimmer takes: off the bar's west side where the logs come in, to the reed bar's north-east corner.
  const openSwim = { x0: woodedWest - 1, z0: lineZ, x1: reedX + shape.reedBarHalfX - 1, z1: shape.reedBarZ - shape.reedBarHalfZ };

  // 6. THE ROCK TUNNEL: west, under the rocky point that runs out from the south shore.
  section('The Rock Tunnel', LAKE_CAMERA.tunnel);
  route.push('tunnel-water');
  x = reedX - shape.reedBarHalfX - shape.pointAhead;
  const rockEast = x;
  const rockWest = x - n.tunnelLength;
  const tunnelNorth = shape.reedBarZ - shape.tunnelHalfWidth;
  const tunnelSouth = shape.reedBarZ + shape.tunnelHalfWidth;
  box('rock-north', 'crag', rockWest, rockEast, shape.rockNorth, tunnelNorth, shape.rockTop, shape.depth, {}, false);
  box('rock-tunnel', 'arch', rockWest, rockEast, tunnelNorth, tunnelSouth, shape.rockTop, shape.tunnelRoof, {}, false);
  // On Normal and Hard a pocket runs south off the middle of the tunnel, underwater and roofed with rock: a dead end, with a hidden leaf.
  const pocketX = (rockWest + rockEast) / 2;
  const pocketSouth = tunnelSouth + n.tunnelPocket;
  if (n.tunnelPocket > 0) {
    box('rock-pocket-east', 'crag', pocketX + shape.pocketHalf, rockEast, tunnelSouth, pocketSouth, shape.rockTop, shape.depth, {}, false);
    box('rock-pocket-west', 'crag', rockWest, pocketX - shape.pocketHalf, tunnelSouth, pocketSouth, shape.rockTop, shape.depth, {}, false);
    box('rock-pocket-roof', 'arch', pocketX - shape.pocketHalf, pocketX + shape.pocketHalf, tunnelSouth, pocketSouth, shape.rockTop, shape.tunnelRoof, {}, false);
  }
  box('rock-south', 'crag', rockWest, rockEast, pocketSouth, shape.shoreZ + 2, shape.rockTop, shape.depth, {}, false);
  x = rockWest - shape.afterTunnel;
  const coveX = x - shape.coveBeachHalfX;
  box('cove-beach', 'bank', x - shape.coveBeachHalfX * 2, x, shape.reedBarZ - shape.coveBeachHalfZ, shape.reedBarZ + shape.coveBeachHalfZ, shape.shoreTop, shape.depth, { safe: safe(6) });
  const westEdge = x - shape.coveBeachHalfX * 2 - 2;

  // 7. CATTAIL COVE: the old pier's posts, north up the west shore to the pier's landing.
  section('Cattail Cove', LAKE_CAMERA.cove);
  let z = shape.reedBarZ - shape.coveBeachHalfZ;
  let postTop = shape.firstPostTop;
  for (let i = 0; i < n.postCount; i += 1) {
    z -= n.postGap + n.postRadius;
    round(`post-${i + 1}`, 'stump', coveX + (i % 2 === 0 ? 0 : shape.postSide), z, n.postRadius, postTop).motion = sinking(postTop, n.postSinks, n.postTell, n.postBack);
    z -= n.postRadius;
    if (i < n.postCount - 1) postTop += n.postRise;
  }
  z -= n.postGap;
  const deck = postTop + n.postRise;
  // A way out for whoever falls off the higher posts (the owner's rule: no stretch of water is a trap). A low rock just
  // north of the rocky point, beside the second post, which is still low enough to hop back onto from it.
  add({ id: 'post-rock', kind: 'boulder', shape: 'round', x: coveX + shape.postRockAside, z: shape.rockNorth - shape.postRockOut, halfX: shape.postRockRadius, halfZ: shape.postRockRadius, top: shape.postRockTop, bottom: shape.depth }, false);
  // A square landing where the pier turns: room to stand while the camera comes round.
  // It is the doorstep of the pike fight, so it is a checkpoint on every difficulty: losing to the pike costs the fight, not the posts.
  box('landing', 'deck', coveX - shape.landingHalf, coveX + shape.landingHalf, z - shape.landingHalf * 2, z, deck, deck - 0.4, { safe: true });
  const pierZ = z - shape.landingHalf;

  // 8. THE OLD PIER: the boardwalk east out over the lake, and the fishing dock.
  section('The Old Pier', LAKE_CAMERA.pier);
  x = coveX + shape.landingHalf;
  box('boardwalk', 'deck', x, x + shape.boardwalkLength, pierZ - shape.boardwalkHalfWidth, pierZ + shape.boardwalkHalfWidth, deck, deck - 0.4);
  x += shape.boardwalkLength;
  box('dock', 'deck', x, x + shape.dockLength, pierZ - shape.dockHalfWidth, pierZ + shape.dockHalfWidth, deck, deck - 0.4);
  x += shape.dockLength;
  // The fishing jetty: a short walk out from the dock's north side, off the scouts' ground, with the lake open in front of it.
  // The jetty leaves the dock's west end and the golden leaf is at its far east end, so going fishing never ends the level by accident.
  const dockX = x - shape.dockLength + shape.jettyFromWest;
  // Steps up out of the water on the dock's south side, away from the fishing: the pier's way out, and the way back after the
  // pike. They hang folded up until a hero has come up the posts once, so the posts are the way to the dock.
  const stepCount = Math.max(1, Math.ceil((deck - shape.dockStepTop) / shape.dockStepRise));
  for (let i = 0; i < stepCount; i += 1) {
    const top = shape.dockStepTop + ((deck - shape.dockStepTop) * i) / stepCount;
    const east = x - shape.dockStepIn - i * shape.dockStepSize;
    box(`dock-step-${i + 1}`, 'deck', east - shape.dockStepSize, east, pierZ + shape.dockHalfWidth, pierZ + shape.dockHalfWidth + shape.dockStepSize, top, top - 0.4, { motion: { kind: 'lower', by: ['landing', 'boardwalk', 'dock', 'jetty'], time: shape.dockStepLower } }, false);
    sections[sections.length - 1].solids.push(`dock-step-${i + 1}`);
  }
  const jettyNorth = pierZ - shape.dockHalfWidth - shape.jettyLength;
  box('jetty', 'deck', dockX - shape.jettyHalfWidth, dockX + shape.jettyHalfWidth, jettyNorth, pierZ - shape.dockHalfWidth, deck, deck - 0.4, {}, false);
  // It is part of the pier, so the camera keeps looking north from it, out over the fishing water.
  sections[sections.length - 1].solids.push('jetty');
  const fishing: FishingSpot = {
    id: 'jetty-fishing',
    solid: 'jetty',
    x: dockX,
    z: jettyNorth + shape.fishingIn,
    radius: shape.fishingRadius,
    ahead: { x: 0, z: -1 },
    surface: shape.surface,
    near: shape.fishingNear,
    far: shape.fishingFar,
    halfWidth: shape.fishingHalfWidth,
    // Walblum's log lies in that water: no fish, no lure and no pike goes through it.
    keepOff: { out: shape.pikeHomeOut, across: shape.pikeHomeAside, radius: shape.walblumClear },
    numbers: n.fishing,
  };
  // THE MONSTER PIKE (see pike.ts). It circles a drifting log out in the fishing water, where a cast reaches it. West of
  // that water, clear of every cast, floats the log a hero fights it from once it has dragged them in.
  const logX = fishing.x + shape.pikeLogAside;
  box('pike-log', 'log', logX - shape.pikeLogWidth / 2, logX + shape.pikeLogWidth / 2, fishing.z - shape.pikeLogTo, fishing.z - shape.pikeLogFrom, shape.surface + shape.pikeLogTop, shape.surface - 0.5, {}, false);
  sections[sections.length - 1].solids.push('pike-log');

  // The water.
  pool('shore-water', -shape.westOfBeach, channelWest, shape.woodedSouth, shape.shoreZ);
  pool('channel-water', channelWest, channelEast, northEdge, shape.shoreZ);
  pool('cove-water', headlandX, channelWest, northEdge, woodedNorth);
  pool('logs-water', barX, headlandX, northEdge, woodedNorth);
  pool('open-water', reedX, barX, northEdge, shape.shoreZ);
  pool('tunnel-water', westEdge, reedX, shape.rockNorth, shape.shoreZ);
  pool('pier-water', westEdge, reedX, northEdge, shape.rockNorth);
  const pierWater = water[water.length - 1];
  // Between the open water and the pier's lies a reef, as far back from the open water as the dock leaves room for.
  const reefX = Math.max(reedX - shape.reefBack, x + shape.reefFromDock);
  const reefEast = reefX + shape.reefOut;
  const pike: PikeSpot = {
    id: 'monster-pike',
    name: LAKE_PIKE_NAME,
    water: pierWater.id,
    surface: shape.surface,
    home: { x: fishing.x + shape.pikeHomeAside, z: fishing.z - shape.pikeHomeOut },
    circle: shape.pikeCircle,
    log: 'pike-log',
    ahead: fishing.ahead,
    // North of the jetty only: it never comes in under the dock.
    patch: { minX: pierWater.minX + shape.pikeMargin, maxX: Math.min(pierWater.maxX, reefX) - shape.pikeMargin, minZ: pierWater.minZ + shape.pikeMargin, maxZ: jettyNorth - shape.pikeMargin },
    numbers: n.pike,
  };

  // THE REEFS (see reef.ts): rocks wherever the swimming stops and there is no land or rock face to stop it.
  const pillars: Pillar[] = [];
  {
    const reef = (fromX: number, fromZ: number, toX: number, toZ: number, keep?: { x: number; z: number }, bend = 0): void => {
      pillars.push(...reefAlong({ x: fromX, z: fromZ }, { x: toX, z: toZ }, shape.surface, 41 + pillars.length, keep, bend));
    };
    const north = { x: 0, z: -1 };
    const west = { x: -1, z: 0 };
    const east = { x: 1, z: 0 };
    const south = shape.shoreZ + 0.6;
    // Right across the lake, where it opens to the mountains. It winds, but not where the tipping log reaches out to it.
    reef(barX, northEdge, westEdge - 1, northEdge, north, shape.reefBend);
    reef(barX, northEdge, headlandX, northEdge, north);
    reef(headlandX, northEdge, channelEast + 1, northEdge, north, shape.reefBend);
    // Out from the beach's west side, and off the wooded island's far corner: past them the water is nobody's.
    reef(-shape.westOfBeach, shape.woodedSouth - 0.4, -shape.westOfBeach, south, west, 1);
    reef(barX, shape.woodedSouth - 0.4, barX, south, east, 1);
    // Each of these starts where it meets the land, so it is always closed there and never reaches over it.
    // Either side of the grassy point, so the way north is the crocodiles.
    const pointSide = channelWest - 0.8;
    reef(pointSide, shape.pathZ - shape.pointHalfWidth, channelWest - shape.reefAside, shape.woodedSouth - 0.4);
    reef(pointSide, shape.pathZ + shape.pointHalfWidth, pointSide, south);
    // Either side of the rock island, on the cove's side of it, clear of the crocodiles' backs.
    reef(channelWest - 0.6, lineZ - shape.islandHalfZ, channelWest - 0.6, northEdge, west);
    reef(channelWest - 0.6, lineZ + shape.islandHalfZ, channelWest - 0.6, woodedNorth + 0.4, west);
    // Off the headland's end, out to the north.
    reef(headlandX, lineZ - shape.headlandNorth, headlandX, northEdge);
    // Down the lake between the pier's water and the open water, on the open water's side, clear of the dock; and from
    // the rocky point across to it: the way on is the tunnel.
    reef(reefX, shape.rockNorth, reefX, northEdge, east, -shape.reefBend);
    reef(reedX + 1, shape.rockNorth - 0.4, reefX, shape.rockNorth - 0.4, north);
    reef(rockEast, shape.rockNorth, reedX + 1, shape.rockNorth, { x: 0, z: 1 });
    // Either side of the reed bar.
    reef(reedX, shape.reedBarZ - shape.reedBarHalfZ, reedX, shape.rockNorth - 1);
    reef(reedX, shape.reedBarZ + shape.reedBarHalfZ, reedX, south);
    // The pier's own legs. Its steps hang from the dock and have none.
    pillars.push(...pierLegs(['landing', 'dock', 'boardwalk', 'jetty'].map((id) => solids.find((s) => s.id === id)!)));
  }

  // The crocodiles: spread along the long swim, each `crocAside` to the side of the way down, taking turns west and east.
  const enemies: EnemySpot[] = [];
  const swimLength = Math.hypot(openSwim.x1 - openSwim.x0, openSwim.z1 - openSwim.z0);
  const along = { x: (openSwim.x1 - openSwim.x0) / swimLength, z: (openSwim.z1 - openSwim.z0) / swimLength };
  for (let i = 0; i < n.crocCount; i += 1) {
    const share = (i + 1) / (n.crocCount + 1);
    const side = i % 2 === 0 ? 1 : -1;
    // West and a little north of the way down is open lake; east of it is the wooded island.
    const cx = Math.max(reefEast + 1, Math.min(woodedWest - 2, openSwim.x0 + (openSwim.x1 - openSwim.x0) * share - along.z * side * n.crocAside));
    const cz = Math.max(northEdge + 2, openSwim.z0 + (openSwim.z1 - openSwim.z0) * share + along.x * side * n.crocAside);
    // Its water reaches this far up and down the lake from where it waits. One that hunts has all the open water;
    // one that does not never has the whole swim, so on Easy it can be passed wide.
    const half = n.crocHunt ? swimLength : Math.min(swimLength / (2 * n.crocCount), n.crocPatch * 1.5);
    enemies.push({
      id: `croc-open-${i + 1}`,
      kind: 'crocodile',
      x: cx,
      y: shape.surface - CROC.lurkDepth,
      z: cz,
      // Its water: inside the open water, clear of the bars at either end.
      arena: {
        minX: Math.max(reefEast + 0.6, cx - (n.crocHunt ? swimLength : n.crocPatch)),
        maxX: Math.min(woodedWest - 1, cx + (n.crocHunt ? swimLength : n.crocPatch)),
        minZ: Math.max(northEdge + 1, cz - half),
        maxZ: Math.min(openSwim.z1 - 2, cz + half),
      },
      surface: shape.surface,
      floor: shape.floor,
    });
  }

  // On Normal and Hard one more waits under the sunken logs, for anyone who falls in or goes down with a log: it hunts all of the logs' water.
  if (n.crocUnderLogs) {
    const cx = (barX + headlandX) / 2;
    enemies.push({
      id: 'croc-logs',
      kind: 'crocodile',
      x: cx,
      y: shape.surface - CROC.lurkDepth,
      z: lineZ + 4,
      arena: { minX: barX + 1, maxX: headlandX - 1, minZ: northEdge + 1, maxZ: woodedNorth - 1 },
      // It leaves a hero on the logs alone.
      swimmersOnly: true,
      surface: shape.surface,
      floor: shape.floor,
    });
  }

  /** How far east the Open Water's water reaches at `z`: to the wooded island's west face where the island stands, else to the pool's edge. */
  const openEast = (z: number): number => (z > woodedNorth && z < shape.woodedSouth ? woodedWest : barX);
  // THE OPEN WATER's furniture (milestone ten). None of it is on the route: the way is still gravel bar, water, reed bar.
  {
    const open = water.find((w) => w.id === 'open-water')!;
    const at = (share: number, aside = 0): { x: number; z: number } => ({
      x: openSwim.x0 + (openSwim.x1 - openSwim.x0) * share - along.z * aside,
      z: openSwim.z0 + (openSwim.z1 - openSwim.z0) * share + along.x * aside,
    });
    // Two log booms right across, in lengths, each with one gap: the first at the east end, the second at the west.
    // They float too low to stand under and cannot be climbed onto: round through the gap, or dive under.
    shape.boomAt.forEach((share, index) => {
      const z = at(share).z;
      const west = index === 1 ? reefEast + n.boomGap : reefX + shape.reefOut / 2;
      const east = openEast(z) - (index === 0 ? n.boomGap : 0);
      const pieces = Math.max(1, Math.round((east - west) / shape.boomPiece));
      const each = (east - west) / pieces;
      for (let i = 0; i < pieces; i += 1) {
        box(`boom-${index + 1}-${i + 1}`, 'log', west + each * i, west + each * (i + 1), z - shape.boomHalf, z + shape.boomHalf, shape.surface + shape.boomHalf, shape.surface - shape.boomHalf, { noClimb: true }, false);
      }
    });
    // Beds of weed across the straight line, before the first boom and after the second.
    open.weeds = shape.weedAt.map((share) => {
      const middle = at(share);
      return { minX: Math.max(reefEast, middle.x - shape.weedHalfX), maxX: Math.min(open.maxX, middle.x + shape.weedHalfX), minZ: middle.z - shape.weedHalfZ, maxZ: middle.z + shape.weedHalfZ };
    });
    // The rest rock, half way and a little off the line, low enough to climb onto.
    if (n.restRock !== 'none') {
      const spot = at(shape.restAt, -shape.restAside);
      add({ id: 'rest-rock', kind: 'boulder', shape: 'round', x: spot.x, z: spot.z, halfX: shape.restRadius, halfZ: shape.restRadius, top: shape.restTop, bottom: shape.depth, safe: n.restRock === 'checkpoint' }, false);
    }
    // Giant mosquitoes over the swim. The first has the stretch between the booms, the second the stretch after them:
    // none is over the way into the water, so the jump in is never under a dive.
    const stretches = [[shape.boomAt[0], shape.boomAt[1]], [shape.boomAt[1], 0.97]];
    for (let i = 0; i < n.openMosquitoes; i += 1) {
      const [from, to] = stretches[i % stretches.length];
      const home = at((from + to) / 2);
      enemies.push({
        id: `mosquito-open-${i + 1}`, kind: 'mosquito', x: home.x, y: shape.surface + shape.mosquitoHover, z: home.z,
        arena: { minX: reefEast, maxX: open.maxX - 1, minZ: at(from).z + 1.5, maxZ: at(to).z - 1.5 },
        floor: shape.surface + shape.mosquitoFloor, ceiling: shape.surface + shape.mosquitoCeiling,
      });
    }
  }

  // The land and air enemies, as in the grove. Each has a wide, flat place to itself: none is over a jump, a swing or a piece that sinks.
  const find = (id: string): Solid => solids.find((s) => s.id === id)!;
  const patch = (s: Solid, inset: number): EnemySpot['arena'] => ({ minX: s.x - s.halfX + inset, maxX: s.x + s.halfX - inset, minZ: s.z - s.halfZ + inset, maxZ: s.z + s.halfZ - inset });
  if (n.pointScout) {
    // On the grassy point's east end, away from where the boulders bring a hero in and from the first crocodile.
    const point = find('point');
    // Its ground is the point's east end only. It never comes west of it, and does not notice a hero stepping onto the crocodiles.
    const west = point.x + point.halfX - shape.scoutRoom + shape.scoutInset;
    const arena = { ...patch(point, shape.scoutInset), minX: west };
    enemies.push({ id: 'scout-point', kind: 'marmot', x: point.x + point.halfX - shape.scoutIn, y: point.top, z: arena.maxZ - 0.9, beat: { x: point.x + point.halfX - shape.scoutIn, z: arena.minZ + 0.9 }, arena, notice: 0 });
  }
  if (n.barMosquito) {
    // Over the middle of the gravel bar, which is wide and solid: it meets a hero who has finished the logs.
    const bar = find('gravel-bar');
    enemies.push({ id: 'mosquito-bar', kind: 'mosquito', x: bar.x, y: bar.top + shape.mosquitoHover, z: bar.z, arena: patch(bar, 0.4), floor: bar.top + shape.mosquitoFloor, ceiling: bar.top + shape.mosquitoCeiling });
  }
  {
    // On the fishing dock, which is wide, and never on the narrow boardwalk: the last thing between a hero and the golden leaf.
    const dock = find('dock');
    for (let i = 0; i < n.dockScouts; i += 1) {
      const side = i === 0 ? 1 : -1;
      // They take fright and run off when the monster pike is hooked.
      (pike.scares ??= []).push(`scout-dock-${i + 1}`);
      enemies.push({ id: `scout-dock-${i + 1}`, kind: 'marmot', x: dock.x + (i === 0 ? 0.5 : -0.5), y: dock.top, z: dock.z + side * (dock.halfZ - shape.scoutIn), beat: { x: dock.x + (i === 0 ? 0.5 : -0.5), z: dock.z + side * 0.8 }, arena: patch(dock, shape.scoutInset), notice: shape.scoutInset });
    }
  }

  // TO COLLECT (see collect.ts). Huckleberries in trails along the way, with side trails that tempt a hero off it,
  // and three hidden leaves in the hardest spots: on the tipping log, past a crocodile, and behind a dive.
  const byId = new Map(solids.map((s) => [s.id, s]));
  const pickups: Pickup[] = [];
  const berry = (id: string, x: number, y: number, z: number): void => void pickups.push({ id, kind: 'berry', x, y, z });
  const over = (id: string, s: Solid, dx = 0, dz = 0): void => berry(id, s.x + dx, s.top + COLLECT.hang, s.z + dz);
  /** How deep a berry hangs for a swimmer at the surface to take it, and for one swimming under a boom or the tunnel's roof. */
  const afloat = shape.surface - 0.6;
  const underRoof = shape.tunnelRoof - 0.5;
  // 1. The Shore Path: one over each boulder.
  sections[0].solids.slice(1, -1).forEach((id, index) => over(`shore-${index + 1}`, byId.get(id)!));
  // 2. The Crocodile Crossing: one over each back. On Hard it is toward one end, so each landing has to be placed.
  solids.filter((s) => s.motion?.kind === 'float').forEach((s, index) => over(`croc-${index + 1}`, s, n.stoneSnap === undefined ? 0 : s.halfX * 0.55));
  // 3. The Swinging Pines: an arc along each swing, where a hero's middle passes. The last marks where to let go.
  ropes.forEach((r, index) => {
    for (let k = 0; k < 4; k += 1) {
      const angle = ROPE.swing * (-0.45 + 0.42 * k);
      berry(`swing-${index + 1}-${k + 1}`, r.x + r.ahead.x * Math.sin(angle) * r.length, r.y - Math.cos(angle) * r.length - shape.swingHang, r.z + r.ahead.z * Math.sin(angle) * r.length);
    }
  });
  // 4. The Sunken Logs: one over each end of each log, and the hidden leaf over the far end of the tipping log.
  solids.filter((s) => /^log-\d+$/.test(s.id)).forEach((s, index) => {
    over(`log-${index + 1}-a`, s, s.halfX * 0.55);
    over(`log-${index + 1}-b`, s, -s.halfX * 0.55);
  });
  const leafLog = byId.get('leaf-log')!;
  over('leaf-log-berry', leafLog, 0, leafLog.halfZ * 0.4);
  pickups.push({ id: 'leaf-logs', kind: 'leaf', x: leafLog.x, y: leafLog.top + COLLECT.hang, z: leafLog.z - leafLog.halfZ + 0.9 });
  // 5. The Open Water: a trail through each boom's gap and one under each boom on the straight line; and the hidden leaf
  // deep down past a crocodile (on Easy beside its water, not in it).
  {
    const lineX = (z: number): number => openSwim.x0 + ((openSwim.x1 - openSwim.x0) * (z - openSwim.z0)) / (openSwim.z1 - openSwim.z0);
    shape.boomAt.forEach((share, index) => {
      const z = openSwim.z0 + (openSwim.z1 - openSwim.z0) * share;
      const gapX = index === 0 ? openEast(z) - n.boomGap / 2 : reefEast + n.boomGap / 2;
      [-2.2, 0, 2.2].forEach((dz, k) => {
        berry(`gap-${index + 1}-${k + 1}`, gapX, afloat, z + dz);
        berry(`under-${index + 1}-${k + 1}`, lineX(z + dz), dz === 0 ? shape.surface - shape.boomHalf - 1.3 : shape.surface - 1.2, z + dz);
      });
    });
    const croc = enemies.find((each) => each.id === 'croc-open-1')!;
    const beside = n.crocHunt ? 0 : n.crocPatch + 1.6;
    const leafX = Math.min(openEast(croc.z) - 1.5, croc.x + beside);
    pickups.push({ id: 'leaf-open', kind: 'leaf', x: leafX, y: shape.floor + 1, z: croc.z });
    berry('leaf-open-berry', leafX, shape.floor + 2.2, croc.z);
  }
  // 6. The Rock Tunnel: a trail that goes down to the gap and through it; and the hidden leaf at the end of the side
  // pocket (on Easy, low at the side of the tunnel).
  {
    const rock = byId.get('rock-tunnel')!;
    berry('dive-1', rock.x + rock.halfX + 3.2, afloat, rock.z);
    berry('dive-2', rock.x + rock.halfX + 1.2, underRoof + 0.5, rock.z);
    berry('dive-3', rock.x, underRoof, rock.z);
    berry('dive-4', rock.x - rock.halfX - 1.2, underRoof + 0.5, rock.z);
    pickups.push(
      n.tunnelPocket > 0
        ? { id: 'leaf-tunnel', kind: 'leaf', x: rock.x, y: shape.floor + 0.9, z: rock.z + rock.halfZ + n.tunnelPocket - 0.9 }
        : { id: 'leaf-tunnel', kind: 'leaf', x: rock.x, y: shape.floor + 0.8, z: rock.z + rock.halfZ - 0.8 },
    );
  }
  // 7. Cattail Cove: one over each post. 8. The Old Pier: along the boardwalk to the dock.
  solids.filter((s) => /^post-\d+$/.test(s.id)).forEach((s, index) => over(`post-${index + 1}`, s));
  const walk = byId.get('boardwalk')!;
  for (let k = 0; k < 5; k += 1) over(`pier-${k + 1}`, walk, -walk.halfX + ((k + 0.5) * walk.halfX * 2) / 5);

  // WALBLUM (see rescue.ts): stranded on the drifting log the pike circles. Freed, he paddles to the dock's north side
  // below the golden leaf, climbs up and waits beside it: the last thing in the level.
  const leaf = { x: x - shape.leafFromEast, y: deck + 1.3, z: pierZ, radius: 0.7 };
  const rescue: RescueSpot = {
    name: LAKE_RESCUED,
    log: pike.home,
    surface: shape.surface,
    climbAt: { x: leaf.x - shape.walblumBeside, z: pierZ - shape.dockHalfWidth - 0.5 },
    waitAt: { x: leaf.x - shape.walblumBeside, y: deck, z: pierZ },
  };

  return {
    name: LAKE_NAME,
    pickups,
    enemies,
    enemyTuning: {
      warning: n.crocWarning,
      speed: 1,
      rest: n.crocRest,
      aimLine: n.crocLine,
      crocSpeed: n.crocSpeed,
      crocReach: n.crocReach,
      crocHits: n.crocHits,
      crocLead: n.crocLead,
      patrolSpeed: n.scoutPatrol,
      chaseSpeed: n.scoutChase,
      followSpeed: n.mosquitoFollow,
      hoverAbove: shape.mosquitoHover,
      divePause: n.mosquitoPause,
      scoutHits: n.scoutHealth,
      mosquitoHits: 1,
    },
    solids,
    spawn: { x: shape.beachLength / 2, y: shape.shoreTop, z: shape.shoreZ - 1 },
    leaf,
    rescue,
    water,
    pillars,
    ropes,
    ropeHelp: n.ropeHelp,
    fishing,
    pike,
    lightEnemies: true,
    enemySight: shape.enemySight,
    jumpAssist: n.jumpAssist,
    breath: n.breath,
    fallY: shape.fallY,
    coyoteTime: n.coyoteTime,
    ledgeHelp: n.ledgeHelp,
    hearts: n.hearts,
    protection: n.protection,
    knockback: n.knockback,
    route,
    sections,
    hints: LAKE_HINTS,
    stepHints: LAKE_STEP_HINTS,
    goalLine: LAKE_GOAL_LINE,
  };
}
