// Fishing, which any level can have: a spot to stand on beside water with
// fish in it. One button does it all, with the stick to aim.
//
//   1. Standing on the spot, press the move button: a ring shows on the water.
//      The stick moves it out, back and to either side at a steady pace, and
//      it stays where it is put. Press again, and the lure lands where the
//      ring is.
//   2. The bobber floats. A fish near enough comes over. It may nibble (the
//      bobber twitches: wait), then it bites (the bobber goes under): press
//      the button while the bite lasts to hook it.
//   3. With nothing at the lure, holding the button winds the line in. Wound
//      all the way in, the ring is back where it was, ready to cast again.
//   4. Reeling is a tug of war. Hold the button to reel while the fish tires.
//      When it thrashes, let go and let the line run: reeling through a thrash
//      strains the line, and a line strained too long snaps.
//   5. Reeled all the way in, the fish is landed: it counts for the run, and
//      goes back in the lake.
//
// Jump is not a fishing button. A hero who jumps, or who walks off while the
// lure waits, has stopped fishing (`game.ts` drops the line for a jump), and
// nothing is ever lost by a bad cast. On Easy nothing needs timing: the cast
// lands beside the nearest fish, a fish hooks itself and the line cannot snap
// (the numbers are the level's, in its `difficulty.ts`).
//
// No drawing here and no browser code. `game.ts` steps it while the hero
// stands on the spot; `docs/adding-a-level.md` says how to give a level one.

export type Species = 'perch' | 'bass' | 'trout' | 'pike';
export const SPECIES: readonly Species[] = ['perch', 'bass', 'trout', 'pike'];

/** What one kind of fish is like. Distances are metres out from the spot; sizes are centimetres. */
export interface SpeciesNumbers {
  /** How many of them are in the water at once. */
  count: number;
  /** The water they keep to: from this far out to this far out. */
  zone: [number, number];
  /** The smallest and biggest one can be, nose to tail. */
  size: [number, number];
  /** How many times it nibbles before it bites: at least, and at most. */
  nibbles: [number, number];
  /** Seconds it tires for between thrashes, and seconds a thrash lasts, for a middling one. A bigger one thrashes longer. */
  calm: number;
  thrash: number;
  /** How fast it takes line while it thrashes, in metres a second. */
  run: number;
}

/** What a difficulty changes. */
export interface FishingNumbers {
  /** True when a cast lands beside the nearest fish wherever the ring is (Easy). */
  castHelp: boolean;
  /** How near a fish the lure must land for the fish to come, in metres. */
  notice: number;
  /** A lure landing this near a shy fish (the trout) scares it off. 0 for never. */
  spook: number;
  /** Seconds a bite lasts. Infinity: the fish hooks itself and waits. */
  biteWindow: number;
  /** Nibbles added to every fish's own. */
  moreNibbles: number;
  /** True when pressing on a nibble scares the fish off. */
  nibbleScares: boolean;
  /** Seconds of reeling through a thrash before the line snaps. Infinity for never. */
  snap: number;
  /** Seconds of warning before a thrash: the fish shudders and splashes. */
  tell: number;
  /** How fast a fish that is not being reeled takes line back while it tires, in metres a second. */
  drift: number;
  /** How fast the line comes in while reeling, in metres a second. */
  reel: number;
  species: Record<Species, SpeciesNumbers>;
}

/** A fishing spot, as a level lays it. */
export interface FishingSpot {
  id: string;
  /** The solid to stand on, and where on it: within `radius` of (x, z). */
  solid: string;
  x: number;
  z: number;
  radius: number;
  /** Which way the water lies from the spot: a step of length 1 seen from above. */
  ahead: { x: number; z: number };
  /** How high the water stands. */
  surface: number;
  /** How near and how far a cast can land, and how far to either side. */
  near: number;
  far: number;
  halfWidth: number;
  /** Something floating in that water that nothing else goes through (Walblum's log): its middle, out from the spot and to the right, and how near the ring, a lure and a fish may come. */
  keepOff?: { out: number; across: number; radius: number };
  numbers: FishingNumbers;
}

export const FISHING = {
  /** Seconds a cast spends in the air. */
  castTime: 0.55,
  /** How fast the stick moves the ring, out, back and to either side, in metres a second. */
  aimSpeed: 7,
  /** Where the ring is the first time a cast is aimed: this far out, and this far to the right, clear of the hero standing between it and the camera. */
  firstAim: 6,
  firstAcross: 2.5,
  /** How fast the button winds an empty line in, in metres a second. */
  wind: 8,
  /** How far the stick must be pushed, and for how many seconds, for a hero whose lure waits to walk off and stop fishing. */
  walkPush: 0.5,
  walkAfter: 0.3,
  /** How fast a fish swims to a lure, and away when scared, in metres a second. */
  approach: 2.2,
  flee: 4.5,
  /** Seconds between nibbles, and from the last nibble to the bite. */
  nibbleGap: 0.75,
  /** Seconds a scared fish takes no interest in anything. */
  sulk: 5,
  /** How far from the spot a fish is landed: the line is in. */
  landAt: 1.6,
  /** Line a fish can take past the far end of the water before it is gone. */
  spare: 8,
  /** How fast the strain on the line eases when it is not being reeled through a thrash, in shares of the whole a second. */
  ease: 0.9,
  /** Seconds a landed fish is held up before the hero can do anything else, and at most. */
  showFirst: 1.6,
  show: 2.6,
  /** Seconds after a line snaps or a fish gets away before the next cast. */
  rue: 0.9,
  /** Seconds after it is landed before another fish of its kind is in the water. */
  restock: 4,
  /** How far below the surface fish swim. */
  depth: 0.45,
} as const;

export type FishMood = 'idle' | 'coming' | 'nibbling' | 'biting' | 'hooked' | 'fleeing' | 'landed' | 'fighting';

/**
 * A monster on the line (the lake's monster pike: see pike.ts). It is fished
 * for like any fish, but it is never landed. Reeling while it tires fills a
 * bar, and each time the bar is full it loses one of its `pips`; when they are
 * gone it drags the hero in. The bar only ever fills while it tires: reeling
 * through a thrash empties it and strains the line, and a line let go slack
 * while it tires lets it shake the hook.
 */
export interface MonsterNumbers {
  pips: number;
  /** Seconds of reeling that fill the bar for one hit. */
  fill: number;
  /** Seconds it tires for between thrashes, and seconds a thrash lasts: at least, and at most. */
  calm: [number, number];
  thrash: [number, number];
  /** How likely a hit is to set it off at once, and a thrash to be followed straight away by another warning (never twice running): 0 to 1. Every thrash has its warning all the same. */
  angry: number;
  again: number;
  /** Seconds of warning before a thrash or a run. After a hit it is a little shorter (`MONSTER.anger`). */
  tell: number;
  /** How likely it is to bolt for open water in place of a thrash (0 to 1, never twice running), for how long (at least, and at most), and how fast it then takes line. It is let go of like a thrash. The line it took, thrashing or running, has to be reeled back before reeling fills the bar again. */
  bolt: number;
  boltFor: [number, number];
  boltRun: number;
  /** How fast it takes line while it thrashes, in metres a second. */
  run: number;
  /** How much of the bar a second of reeling through a thrash empties. */
  drain: number;
  /** Seconds of reeling through a thrash before the line snaps, and seconds of slack line while it tires before it shakes the hook. Infinity for never. */
  snap: number;
  slack: number;
  /** True when it takes only a lure it can see, in front of its nose, and one dropped on its head frightens it off. */
  wary: boolean;
  /** How near its nose a lure must be for it to come, in metres. */
  sight: number;
  /** How many times it bumps the lure before it takes it: at least, and at most. Pressing on a bump frightens it off, where it is wary. */
  bumps: [number, number];
  /** Seconds a bite lasts. Infinity: it hooks itself. */
  biteWindow: number;
}

export const MONSTER = {
  /** A lure landing this near its middle is on its head. */
  head: 1.1,
  /** How squarely in front a lure must lie for it to see it: this share of the way to it is straight ahead. */
  front: 0.4,
  /** A lure that lands behind it is told of up to this much further off than it sees: someone was casting at it. */
  missed: 1.6,
  /** How fast the strain it puts on a line eases, in shares of the whole a second: slower than any fish's. */
  ease: 0.45,
  /** Reeling this long into a thrash is a slip, and costs nothing but strain. After it, the bar empties. */
  slip: 0.3,
  /** When a hit makes it angry: the warning before that thrash is this share of the usual one. */
  anger: 0.8,
  /** How fast reeling wins back the line it ran off with, in metres a second, and how much slower it gathers itself again meanwhile. Less than `taut` still out counts as none. */
  recover: 2.6,
  spent: 0.5,
  taut: 0.05,
  /** It runs no further from the spot than this. */
  furthest: 25,
  /** How far from the spot it is when its last pip on the line goes: still well out, where it can be seen over the words and the bars. */
  nearest: 12.5,
  /** How much wider than a fish it swims round what floats in its water. */
  wide: 0.7,
} as const;

/** Seconds the other fish take to hide from a fight with a monster, and to come back after it. */
const HIDE = 1.1;

/** The id of the monster among the fish, and how long it is in centimetres. */
export const MONSTER_ID = 0;
export const MONSTER_SIZE = 330;
/** With help (Easy), a cast whose ring is within this far of the monster lands beside it. */
export const MONSTER_HELP = 5;

/** One fish in the water. `out` and `across` are metres from the spot, along `ahead` and to its right. */
export interface Fish {
  id: number;
  species: Species;
  /** Centimetres, nose to tail. */
  size: number;
  out: number;
  across: number;
  /** Which way it faces, in radians from `ahead`, turning to the right. */
  heading: number;
  mood: FishMood;
  /** The middle of the patch it idles in, and where in its idle loop it is. */
  home: { out: number; across: number };
  loop: number;
  /** Seconds it has left to sulk, or (landed) until another takes its place. */
  wait: number;
  /** True for the monster: the game moves it while it is idle (it circles its log), and it is never landed. */
  monster?: boolean;
}

export type FishingPhase = 'off' | 'aim' | 'cast' | 'wait' | 'bite' | 'hooked' | 'show' | 'lost';

export type FishingEvent =
  /** `wound`: the empty line is wound all the way in, and the ring is out again to aim the next cast. */
  | { what: 'start' | 'stop' | 'cast' | 'plop' | 'scared' | 'missed' | 'snapped' | 'away' | 'wound' }
  | { what: 'nibble' | 'bite' | 'hooked' | 'tell' | 'thrash' | 'calm'; species: Species }
  | { what: 'landed'; species: Species; size: number }
  /** The monster was frightened off: a lure on its head, a press while it only bumped the lure, or a bite let go by. */
  | { what: 'spooked'; why: 'head' | 'bump' | 'late' }
  /** A lure landed near the monster where it does not see it. It bumped the lure. It shook the hook out of a slack line. */
  /** `taut`: the line the monster ran off with is all won back, and reeling counts toward a hit again. */
  | { what: 'unseen' | 'bump' | 'thrown' | 'taut' }
  /** Reeling through the monster's thrash: the bar is emptying. Said once a thrash. */
  | { what: 'wasted' }
  /** The monster lost a pip on the line (`left` still to go on the line), or lost its last one there and drags the hero in. */
  | { what: 'pip'; left: number }
  | { what: 'dragged' };

/** A fish that has been landed this run. */
export interface Catch {
  species: Species;
  size: number;
}

export interface FishingState {
  phase: FishingPhase;
  /** Seconds in this phase. */
  timer: number;
  /** Where the ring is while aiming, then where the lure is. */
  out: number;
  across: number;
  /** Where the ring was when the last cast was made: it comes back there to aim the next. */
  aimOut: number;
  aimAcross: number;
  fish: Fish[];
  /** The fish that is at the lure or on the line, by id. */
  taker: number | null;
  /** Nibbles still to come before the bite, and seconds to the next one. */
  nibbles: number;
  next: number;
  /** On the line: metres of line out, how strained it is (0 to 1), and what the fish is doing. */
  line: number;
  strain: number;
  fight: 'calm' | 'tell' | 'thrash';
  fightFor: number;
  /** How long what it is doing lasts in all, from its start (the monster's thrashes differ in length). */
  fightLasts: number;
  /** True while the button reels a fish in, or winds an empty line in. */
  reeling: boolean;
  /** While the lure waits: whether the button has been up since it landed (a hold from the cast winds nothing in), and the same for the stick. */
  armed: boolean;
  stickFree: boolean;
  /** Seconds the stick has been pushed while the lure waits. */
  walkFor: number;
  /** The fish being held up. */
  shown: Catch | null;
  /** Whether the button was held on the last step. */
  held: boolean;
  /** The monster's numbers while there is one in the water, and how many pips it has left on the line. */
  monster: MonsterNumbers | null;
  pips: number;
  /** The monster on the line: how full the bar for the next hit is (0 to 1), seconds the line has been slack, metres it has run off with, and how long the line was when it was hooked. */
  work: number;
  loose: number;
  ran: number;
  hookedAt: number;
  /** Whether reeling through this thrash has been told of. */
  told: boolean;
  /** Whether this thrash came straight after another (a monster's: see `again`). */
  twice: boolean;
  /** Whether a monster has taken a hit and not thrashed since. */
  lull: boolean;
  /** Whether what a monster is gathering itself for, or is at, is a run for open water and not a thrash. */
  bolting: boolean;
  /** Thrashes since its last run. */
  unbolted: number;
  /** True while a monster is being fought, set by the game: every other fish hides. How hidden they are, 0 to 1. */
  scatter: boolean;
  hidden: number;
  /** The source of every chance here: the same run always meets the same fish. */
  seed: number;
  nextId: number;
}

/** A number from 0 up to 1, the next in the state's own sequence. */
const chance = (state: FishingState): number => {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(state.seed ^ (state.seed >>> 15), 1 | state.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const between = (state: FishingState, [low, high]: readonly [number, number]): number => low + (high - low) * chance(state);

/** Puts a new fish of a kind in its water. */
const stock = (state: FishingState, spot: FishingSpot, species: Species): Fish => {
  const numbers = spot.numbers.species[species];
  const home = { out: between(state, numbers.zone), across: between(state, [-spot.halfWidth * 0.8, spot.halfWidth * 0.8]) };
  const fish: Fish = {
    id: state.nextId,
    species,
    // Most are middling; a big one is rare.
    size: Math.round(numbers.size[0] + (numbers.size[1] - numbers.size[0]) * chance(state) ** 1.7),
    out: home.out,
    across: home.across,
    heading: between(state, [0, Math.PI * 2]),
    mood: 'idle',
    home,
    loop: between(state, [0, 1]),
    wait: 0,
  };
  state.nextId += 1;
  return fish;
};

export const newFishing = (spot: FishingSpot, seed = 20261119): FishingState => {
  const state: FishingState = {
    phase: 'off', timer: 0, out: spot.near, across: 0, aimOut: Math.min(spot.far, Math.max(spot.near, FISHING.firstAim)), aimAcross: Math.min(spot.halfWidth, FISHING.firstAcross), fish: [], taker: null, nibbles: 0, next: 0,
    line: 0, strain: 0, fight: 'calm', fightFor: 0, fightLasts: 0, reeling: false, armed: false, stickFree: false, walkFor: 0, shown: null, held: false, monster: null, pips: 0, work: 0, loose: 0, ran: 0, hookedAt: 0, told: false, twice: false, lull: false, bolting: false, unbolted: 0, scatter: false, hidden: 0, seed, nextId: 1,
  };
  for (const species of SPECIES) for (let i = 0; i < spot.numbers.species[species].count; i += 1) state.fish.push(stock(state, spot, species));
  return state;
};

/** Puts the monster in the water at (out, across), to be fished for; or takes it out again (`numbers` null). */
export const setMonster = (state: FishingState, numbers: MonsterNumbers | null, out = 0, across = 0): void => {
  state.fish = state.fish.filter((fish) => !fish.monster);
  if (state.taker === MONSTER_ID) state.taker = null;
  state.monster = numbers;
  if (!numbers) return;
  state.fish.push({ id: MONSTER_ID, species: 'pike', size: MONSTER_SIZE, out, across, heading: 0, mood: 'idle', home: { out, across }, loop: 0, wait: 0, monster: true });
};

/** The monster among the fish, if it is in the water. */
export const monsterOf = (state: FishingState): Fish | null => state.fish.find((fish) => fish.monster) ?? null;

/** True when a hero standing at (x, z) on the solid `groundId` is on the spot. */
export const onSpot = (spot: FishingSpot, groundId: string | null, x: number, z: number): boolean =>
  groundId === spot.solid && Math.hypot(x - spot.x, z - spot.z) <= spot.radius;

/** Where a point `out` metres out and `across` to the right is in the level. */
export const fishingPoint = (spot: FishingSpot, out: number, across: number): { x: number; z: number } => ({
  x: spot.x + spot.ahead.x * out - spot.ahead.z * across,
  z: spot.z + spot.ahead.z * out + spot.ahead.x * across,
});

/** How much of its size range a fish fills: 0 the smallest of its kind, 1 the biggest. */
export const bigness = (spot: FishingSpot, fish: Pick<Fish, 'species' | 'size'>): number => {
  const [low, high] = spot.numbers.species[fish.species].size;
  return Math.max(0, Math.min(1, (fish.size - low) / Math.max(1, high - low)));
};

const takerOf = (state: FishingState): Fish | null => state.fish.find((fish) => fish.id === state.taker) ?? null;

/** Swims a fish toward a point at a speed. True when it is there. */
const swimTo = (fish: Fish, out: number, across: number, speed: number, dt: number): boolean => {
  const far = Math.hypot(out - fish.out, across - fish.across);
  if (far > 1e-3) fish.heading = Math.atan2(across - fish.across, out - fish.out);
  if (far <= speed * dt) {
    fish.out = out;
    fish.across = across;
    return true;
  }
  fish.out += ((out - fish.out) / far) * speed * dt;
  fish.across += ((across - fish.across) / far) * speed * dt;
  return false;
};

/** Moves a point that is too near what floats in the water straight out from it. */
const keepOff = (spot: FishingSpot, at: { out: number; across: number }, more = 0): void => {
  const log = spot.keepOff;
  if (!log) return;
  const [dOut, dAcross] = [at.out - log.out, at.across - log.across];
  const far = Math.hypot(dOut, dAcross);
  const least = log.radius + more;
  if (far >= least) return;
  // Dead centre, or square behind it from the spot: to the side, so nothing sticks there.
  const [x, y] = far < 1e-3 || Math.abs(dAcross) < 1e-3 ? [dOut, dAcross + 0.05] : [dOut, dAcross];
  const long = Math.hypot(x, y);
  at.out = log.out + (x / long) * least;
  at.across = log.across + (y / long) * least;
};

/** The fish go about their own business: idling round home, sulking, and being replaced once landed. */
const stepFish = (state: FishingState, spot: FishingSpot, dt: number): void => {
  state.hidden = Math.max(0, Math.min(1, state.hidden + (state.scatter ? dt : -dt) / HIDE));
  for (let i = 0; i < state.fish.length; i += 1) {
    const fish = state.fish[i];
    if (fish.mood === 'landed') {
      fish.wait -= dt;
      if (fish.wait <= 0) state.fish[i] = stock(state, spot, fish.species);
      continue;
    }
    if (fish.mood === 'fleeing') {
      fish.wait -= dt;
      const there = swimTo(fish, fish.home.out, fish.home.across, FISHING.flee, dt);
      if (there && fish.wait <= 0) fish.mood = 'idle';
      continue;
    }
    // The monster circles its log: the game moves it.
    if (fish.mood !== 'idle' || fish.monster) continue;
    if (state.scatter) {
      // Every fish makes itself scarce, off to the side it is nearer.
      swimTo(fish, fish.home.out, (fish.home.across < 0 ? -1 : 1) * (spot.halfWidth + 3), FISHING.flee, dt);
      continue;
    }
    // A slow figure of eight round home, each fish at its own place in it.
    fish.loop = (fish.loop + dt / 14) % 1;
    const angle = fish.loop * Math.PI * 2;
    swimTo(fish, fish.home.out + 1.2 * Math.sin(angle), fish.home.across + 1.8 * Math.sin(angle * 2) * 0.5 + 0.9 * Math.cos(angle), 0.7, dt);
    keepOff(spot, fish);
  }
};

const scare = (state: FishingState, fish: Fish): void => {
  // The monster does not flee: it goes back to circling its log.
  fish.mood = fish.monster ? 'idle' : 'fleeing';
  fish.wait = FISHING.sulk;
  if (state.taker === fish.id) state.taker = null;
};

const stop = (state: FishingState, events: FishingEvent[]): void => {
  const fish = takerOf(state);
  if (fish && fish.mood !== 'landed') scare(state, fish);
  state.phase = 'off';
  state.timer = 0;
  state.taker = null;
  state.strain = 0;
  state.reeling = false;
  state.shown = null;
  state.walkFor = 0;
  events.push({ what: 'stop' });
};

/** Ends fishing at once, whatever was happening: the hero was hurt, or left the spot. A hooked fish gets away. */
export const dropLine = (state: FishingState): FishingEvent[] => {
  const events: FishingEvent[] = [];
  if (state.phase !== 'off') stop(state, events);
  return events;
};

/** Whether a lure at (out, across) lies in front of the monster's nose, however far off. */
const before = (monster: Pick<Fish, 'out' | 'across' | 'heading'>, out: number, across: number): boolean => {
  const [dOut, dAcross] = [out - monster.out, across - monster.across];
  return dOut * Math.cos(monster.heading) + dAcross * Math.sin(monster.heading) >= Math.hypot(dOut, dAcross) * MONSTER.front;
};

/** Whether the monster, wary, sees a lure at (out, across): near enough, and in front of its nose. */
export const seesLure = (monster: Pick<Fish, 'out' | 'across' | 'heading'>, sight: number, out: number, across: number): boolean =>
  Math.hypot(out - monster.out, across - monster.across) <= sight && before(monster, out, across);

/** The nearest fish that would come to a lure at (out, across), if any. */
const fishFor = (state: FishingState, spot: FishingSpot, out: number, across: number): Fish | null => {
  let best: Fish | null = null;
  let nearest = spot.numbers.notice;
  for (const fish of state.fish) {
    if (fish.mood !== 'idle') continue;
    const far = Math.hypot(fish.out - out, fish.across - across);
    // The monster takes a lure in its reach before any other fish dares.
    if (fish.monster) {
      const n = state.monster;
      if (n && (n.wary ? seesLure(fish, n.sight, out, across) : far <= n.sight)) return fish;
      continue;
    }
    if (state.hidden === 0 && far <= nearest) {
      best = fish;
      nearest = far;
    }
  }
  return best;
};

/** Everything that ends with the fish gone and the line in the water. */
const lose = (state: FishingState, fish: Fish): void => {
  scare(state, fish);
  state.phase = 'lost';
  state.timer = 0;
  state.strain = 0;
  state.reeling = false;
};

/** True while a monster has line to be won back: reeling does that first, and only then counts toward a hit. */
export const lineTaken = (state: Pick<FishingState, 'ran'>): boolean => state.ran > MONSTER.taut;

/** A monster gathers itself: the warning, `share` of the usual, and what for is settled now. */
const gather = (state: FishingState, monster: MonsterNumbers, share = 1): void => {
  state.fight = 'tell';
  state.fightFor = state.fightLasts = monster.tell * share;
  // Never two runs one after the other, and never more than two thrashes without one.
  state.bolting = !state.bolting && monster.bolt > 0 && (chance(state) < monster.bolt || state.unbolted >= 2);
  state.unbolted = state.bolting ? 0 : state.unbolted + 1;
};

/**
 * The tug of war with a monster. Reeling while it tires (or gathers itself to
 * thrash or run) first wins back the line it took, and then fills the bar. Full, that is a hit, and it may be angry at once. Letting
 * go through a thrash keeps what is in the bar.
 */
const fightMonster = (state: FishingState, fish: Fish, monster: MonsterNumbers, events: FishingEvent[], reeling: boolean, dt: number): void => {
  state.reeling = reeling;
  // Winded from its run, it is slower to gather itself.
  state.fightFor -= dt * (state.fight === 'calm' && lineTaken(state) ? MONSTER.spent : 1);
  if (state.fightFor <= 0) {
    if (state.fight === 'calm') gather(state, monster);
    else if (state.fight === 'tell') {
      state.fight = 'thrash';
      state.fightFor = between(state, state.bolting ? monster.boltFor : monster.thrash);
      state.told = false;
      state.walkFor = 0;
      state.lull = false;
    } else if (!state.twice && monster.again > 0 && chance(state) < monster.again) {
      // Not done yet: it gathers itself again, with the usual warning.
      state.twice = true;
      gather(state, monster);
    } else {
      state.fight = 'calm';
      state.fightFor = between(state, monster.calm);
      state.loose = 0;
      state.twice = false;
    }
    state.fightLasts = state.fightFor;
    events.push({ what: state.fight, species: fish.species });
  }
  if (state.fight === 'thrash' && reeling) {
    if (monster.snap !== Infinity) state.strain += dt / monster.snap;
    // `walkFor` is free on the line: here it counts how long this thrash has been reeled through.
    state.walkFor += dt;
    if (state.walkFor > MONSTER.slip) {
      state.work = Math.max(0, state.work - monster.drain * dt);
      if (!state.told) {
        state.told = true;
        events.push({ what: 'wasted' });
      }
    }
  } else {
    state.strain = Math.max(0, state.strain - MONSTER.ease * dt);
    if (state.fight === 'thrash') {
      const most = Math.max(3, MONSTER.furthest - (state.line - state.ran));
      state.ran = Math.max(state.ran, Math.min(most, state.ran + (state.bolting ? monster.boltRun : monster.run) * dt));
    }
    else if (reeling) {
      state.loose = 0;
      if (lineTaken(state)) {
        state.ran = Math.max(0, state.ran - MONSTER.recover * dt);
        // All of it back: from here reeling counts again.
        if (!lineTaken(state)) events.push({ what: 'taut' });
      } else state.work += dt / monster.fill;
    } else if (state.fight === 'calm') state.loose += dt;
  }
  if (state.work >= 1) {
    state.work = 0;
    state.pips -= 1;
    events.push({ what: 'pip', left: state.pips });
    // Never two hits running with no thrash between.
    const quiet = state.lull;
    state.lull = true;
    if (state.fight === 'tell' && monster.angry < 1) {
      // Already gathering itself: what it has given warning of still comes, in fair time after the hit.
      state.fightFor = state.fightLasts = Math.max(state.fightFor, monster.tell * MONSTER.anger);
    } else if (monster.angry >= 1 || quiet || chance(state) < monster.angry) {
      gather(state, monster, MONSTER.anger);
      if (state.pips > 0) events.push({ what: 'tell', species: fish.species });
    } else {
      // This time the hit takes it out of it: it tires on, for as long as it likes.
      state.fight = 'calm';
      state.fightFor = state.fightLasts = between(state, monster.calm);
    }
  }
  // Each hit, and each part of one, brings it that much nearer.
  const each = Math.max(0, state.hookedAt - MONSTER.nearest) / monster.pips;
  const wanted = state.hookedAt - (monster.pips - state.pips + state.work) * each + state.ran;
  state.line += Math.max(-6 * dt, Math.min(6 * dt, wanted - state.line));
};

export interface FishingInput {
  /** The move button. */
  button: boolean;
  /** The stick, along `ahead` and to the right of it (each -1 to 1). */
  out: number;
  across: number;
}

/**
 * Advances fishing by one step. `standing` is whether the hero is on the
 * spot and free to fish. Returns what happened; `landed` is the catch.
 */
export const stepFishing = (state: FishingState, spot: FishingSpot, input: FishingInput, standing: boolean, dt: number): FishingEvent[] => {
  const events: FishingEvent[] = [];
  const n = spot.numbers;
  const pressed = input.button && !state.held;
  state.held = input.button;
  stepFish(state, spot, dt);
  state.timer += dt;

  if (state.phase !== 'off' && !standing) {
    stop(state, events);
    return events;
  }

  switch (state.phase) {
    case 'off': {
      if (!standing || !pressed) break;
      state.phase = 'aim';
      state.timer = 0;
      state.out = state.aimOut;
      state.across = state.aimAcross;
      events.push({ what: 'start' });
      break;
    }
    case 'aim': {
      if (!pressed) {
        // The stick puts the ring anywhere in the water a cast can reach, and it stays there.
        const push = Math.hypot(input.out, input.across);
        const scale = (push > 1 ? 1 / push : 1) * FISHING.aimSpeed * dt;
        state.out = Math.max(spot.near, Math.min(spot.far, state.out + input.out * scale));
        state.across = Math.max(-spot.halfWidth, Math.min(spot.halfWidth, state.across + input.across * scale));
        keepOff(spot, state);
        break;
      }
      state.aimOut = state.out;
      state.aimAcross = state.across;
      // A second press: the lure flies. With help it lands beside the fish nearest the ring.
      if (n.castHelp) {
        let nearest: Fish | null = null;
        for (const fish of state.fish) {
          if (fish.mood !== 'idle' || (state.hidden > 0 && !fish.monster)) continue;
          if (!nearest || Math.hypot(fish.out - state.out, fish.across - state.across) < Math.hypot(nearest.out - state.out, nearest.across - state.across)) nearest = fish;
        }
        // A cast anywhere near the monster's shadow is a cast at the monster.
        const monster = monsterOf(state);
        if (monster && monster.mood === 'idle' && Math.hypot(monster.out - state.out, monster.across - state.across) <= MONSTER_HELP) nearest = monster;
        if (nearest) {
          state.out = Math.max(spot.near, Math.min(spot.far, nearest.out - 0.6));
          state.across = nearest.across;
          keepOff(spot, state);
        }
      }
      state.phase = 'cast';
      state.timer = 0;
      events.push({ what: 'cast' });
      break;
    }
    case 'cast': {
      if (state.timer < FISHING.castTime) break;
      state.phase = 'wait';
      state.timer = 0;
      state.taker = null;
      state.reeling = false;
      state.armed = false;
      state.stickFree = false;
      state.walkFor = 0;
      events.push({ what: 'plop' });
      const monster = monsterOf(state);
      if (monster?.mood === 'idle' && state.monster?.wary) {
        const far = Math.hypot(monster.out - state.out, monster.across - state.across);
        if (far < MONSTER.head) {
          scare(state, monster);
          events.push({ what: 'spooked', why: 'head' });
        } else if (far < state.monster.sight + MONSTER.missed && !before(monster, state.out, state.across)) events.push({ what: 'unseen' });
      }
      // A lure dropped on a shy fish's head scares it.
      if (n.spook > 0) {
        for (const fish of state.fish) {
          if (fish.species === 'trout' && fish.mood === 'idle' && Math.hypot(fish.out - state.out, fish.across - state.across) < n.spook) {
            scare(state, fish);
            events.push({ what: 'scared' });
          }
        }
      }
      break;
    }
    case 'wait': {
      // A hold left over from the cast winds nothing in, and a stick still pushed from aiming walks nowhere.
      if (!input.button) state.armed = true;
      const push = Math.hypot(input.out, input.across);
      if (push < FISHING.walkPush) {
        state.stickFree = true;
        state.walkFor = 0;
      } else if (state.stickFree) state.walkFor += dt;
      let fish = takerOf(state);
      const atLure = fish !== null && fish.mood === 'nibbling';
      // Walking off: the line is dropped. A fish at the lure keeps the hero where they are.
      if (!atLure && state.walkFor >= FISHING.walkAfter) {
        stop(state, events);
        break;
      }
      // With nothing at the lure the button winds the line in, and a fish on its way follows the lure.
      state.reeling = input.button && state.armed && !atLure;
      if (state.reeling) {
        const far = Math.hypot(state.out, state.across);
        const left = Math.max(FISHING.landAt, far - FISHING.wind * dt);
        state.out *= left / far;
        state.across *= left / far;
        if (left <= FISHING.landAt) {
          // Wound all the way in: the ring is back where the last cast went, ready for the next.
          if (fish) {
            fish.mood = 'idle';
            state.taker = null;
          }
          state.phase = 'aim';
          state.timer = 0;
          state.reeling = false;
          state.out = state.aimOut;
          state.across = state.aimAcross;
          events.push({ what: 'wound' });
          break;
        }
      }
      if (!fish) {
        fish = fishFor(state, spot, state.out, state.across);
        if (!fish) break;
        state.taker = fish.id;
        fish.mood = 'coming';
      }
      if (fish.mood === 'coming') {
        const there = swimTo(fish, state.out, state.across, FISHING.approach, dt);
        if (!there) {
          keepOff(spot, fish);
          break;
        }
        fish.mood = 'nibbling';
        const [least, most] = n.species[fish.species].nibbles;
        // The monster does not nibble: it bumps the lure with its nose, or takes it whole.
        state.nibbles = fish.monster && state.monster ? Math.round(between(state, state.monster.bumps)) : least + Math.floor(chance(state) * (most - least + 1)) + (most > 0 ? n.moreNibbles : 0);
        state.next = FISHING.nibbleGap * 0.6;
        break;
      }
      if (pressed && fish.monster && state.monster?.wary) {
        scare(state, fish);
        events.push({ what: 'spooked', why: 'bump' });
        break;
      }
      // Nibbling: pressing now does nothing, or on Hard scares it.
      if (pressed && n.nibbleScares && !fish.monster) {
        scare(state, fish);
        events.push({ what: 'scared' });
        break;
      }
      state.next -= dt;
      if (state.next > 0) break;
      if (state.nibbles > 0) {
        state.nibbles -= 1;
        // The gap before a monster's bite is never quite the same.
        state.next = fish.monster ? between(state, [FISHING.nibbleGap * 0.8, FISHING.nibbleGap * 1.8]) : FISHING.nibbleGap;
        events.push(fish.monster ? { what: 'bump' } : { what: 'nibble', species: fish.species });
        break;
      }
      fish.mood = 'biting';
      state.phase = 'bite';
      state.timer = 0;
      events.push({ what: 'bite', species: fish.species });
      break;
    }
    case 'bite': {
      const fish = takerOf(state);
      if (!fish) {
        state.phase = 'wait';
        break;
      }
      // Without a limit the fish has hooked itself: any press, now or later, starts the reel.
      const window = fish.monster && state.monster ? state.monster.biteWindow : n.biteWindow;
      const hooks = pressed || (input.button && window === Infinity);
      if (hooks) {
        fish.mood = 'hooked';
        state.phase = 'hooked';
        state.timer = 0;
        state.line = Math.hypot(fish.out, fish.across);
        state.strain = 0;
        state.fight = 'calm';
        if (fish.monster && state.monster) {
          // No two fights go the same way: where and when it was hooked decides what it does.
          state.seed = Math.imul(state.seed ^ Math.round(fish.out * 9973 + fish.across * 7919), 0x9e3779b1) | 0;
          state.twice = false;
          state.lull = false;
          state.bolting = false;
          state.unbolted = 0;
          // One that is angry at every hit lets itself be reeled for a good while first, so the first hit shows how it is done.
          state.fightFor = state.monster.angry >= 1 ? state.monster.calm[1] : between(state, state.monster.calm);
          state.pips = state.monster.pips;
          state.work = 0;
          state.loose = 0;
          state.ran = 0;
          state.hookedAt = state.line;
        } else state.fightFor = n.species[fish.species].calm * (0.7 + 0.3 * chance(state));
        events.push({ what: 'hooked', species: fish.species });
        break;
      }
      // A fish that has hooked itself waits for ever (Easy): a hero who would rather walk off can.
      if (window === Infinity) {
        if (Math.hypot(input.out, input.across) < FISHING.walkPush) {
          state.stickFree = true;
          state.walkFor = 0;
        } else if (state.stickFree) state.walkFor += dt;
        if (state.walkFor >= FISHING.walkAfter) {
          stop(state, events);
          break;
        }
      }
      if (state.timer >= window) {
        scare(state, fish);
        state.phase = 'wait';
        state.timer = 0;
        events.push(fish.monster ? { what: 'spooked', why: 'late' } : { what: 'missed' });
      }
      break;
    }
    case 'hooked': {
      const fish = takerOf(state);
      if (!fish) {
        state.phase = 'off';
        break;
      }
      const monster = fish.monster ? state.monster : null;
      if (monster) fightMonster(state, fish, monster, events, input.button, dt);
      else {
        const kind = n.species[fish.species];
        state.reeling = input.button;
        state.fightFor -= dt;
        if (state.fightFor <= 0) {
          if (state.fight === 'calm') {
            state.fight = 'tell';
            state.fightFor = n.tell;
            events.push({ what: 'tell', species: fish.species });
          } else if (state.fight === 'tell') {
            state.fight = 'thrash';
            state.fightFor = kind.thrash * (0.7 + 0.7 * bigness(spot, fish));
            events.push({ what: 'thrash', species: fish.species });
          } else {
            state.fight = 'calm';
            state.fightFor = kind.calm * (0.8 + 0.4 * chance(state));
            events.push({ what: 'calm', species: fish.species });
          }
        }
        if (state.fight === 'thrash') {
          if (state.reeling && n.snap !== Infinity) state.strain += dt / n.snap;
          else state.strain = Math.max(0, state.strain - FISHING.ease * dt);
          // It only takes line where a line can snap: on Easy a thrash just holds.
          if (!state.reeling && n.snap !== Infinity) state.line += kind.run * dt;
        } else {
          state.strain = Math.max(0, state.strain - FISHING.ease * dt);
          if (state.reeling) state.line -= n.reel * dt;
          else state.line += n.drift * dt;
        }
      }
      // The fish is at the end of the line, weaving a little as it comes.
      const bearing = Math.atan2(fish.across, Math.max(0.1, fish.out));
      const bolts = monster !== null && state.bolting && state.fight === 'thrash';
      const wild = state.fight === 'thrash' && !bolts;
      const weave = bearing + (wild ? 0.5 : 0.15) * Math.sin(state.timer * (wild ? 9 : 2.2)) * dt;
      fish.out = Math.cos(weave) * state.line;
      fish.across = Math.sin(weave) * state.line;
      if (monster) fish.across = Math.max(-spot.halfWidth, Math.min(spot.halfWidth, fish.across));
      fish.heading = bolts ? weave + Math.sin(state.timer * 7) * 0.15 : wild ? weave + Math.sin(state.timer * 14) * 1.2 : weave + Math.PI;
      keepOff(spot, fish, monster ? MONSTER.wide : 0);
      state.out = fish.out;
      state.across = fish.across;
      if (state.strain >= 1) {
        lose(state, fish);
        events.push({ what: 'snapped' });
      } else if (monster && state.loose >= monster.slack) {
        lose(state, fish);
        events.push({ what: 'thrown' });
      } else if (monster && state.pips <= 0) {
        // With its last pip on the line gone it drags the hero in.
        fish.mood = 'fighting';
        state.phase = 'off';
        state.timer = 0;
        state.taker = null;
        state.strain = 0;
        state.reeling = false;
        events.push({ what: 'dragged' });
      } else if (!monster && state.line >= spot.far + FISHING.spare) {
        lose(state, fish);
        events.push({ what: 'away' });
      } else if (!monster && state.line <= FISHING.landAt) {
        fish.mood = 'landed';
        fish.wait = FISHING.restock;
        state.shown = { species: fish.species, size: fish.size };
        state.phase = 'show';
        state.timer = 0;
        state.taker = null;
        state.reeling = false;
        events.push({ what: 'landed', species: fish.species, size: fish.size });
      }
      break;
    }
    case 'show': {
      if (state.timer >= FISHING.show || (state.timer >= FISHING.showFirst && pressed)) {
        state.phase = 'off';
        state.timer = 0;
        state.shown = null;
        events.push({ what: 'stop' });
      }
      break;
    }
    case 'lost': {
      if (state.timer >= FISHING.rue) {
        state.phase = 'off';
        state.timer = 0;
        events.push({ what: 'stop' });
      }
      break;
    }
  }
  return events;
};
