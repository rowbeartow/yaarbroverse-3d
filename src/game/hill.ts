// A hill to ride down, which any level can have in place of footing: snow with
// a height everywhere, a trail (or two side by side) down it, trees to steer
// round, flags that a fall goes back to, and a finish line. `ride.ts` has how a
// hero rides it. No browser or 3D code here.
//
// The way down is -z, as everywhere in the game: `s` is metres along it from
// the start (s = -z), and x is across it. A side of the hill is made of
// stretches, each with a steepness in degrees, eased into one another. Where a
// stretch turns quickly from flat to steep the trail goes over an edge: from
// above it the snow beyond cannot be seen, and a fast hero flies off it.
// All of it is laid out straight; `bend` has how the trail turns over the
// mountain, for whatever draws it (bend.ts).

import type { Bend } from './bend';

/** One stretch of a side: how steep it is, where it begins, and over how many metres it eases in from the one before. */
export interface Stretch {
  from: number;
  /** Degrees down. */
  steep: number;
  ease: number;
}

export type SideName = 'green' | 'black';

export interface Side {
  name: SideName;
  /** The middle of the trail, metres across, at `s` metres down. */
  middle(s: number): number;
  /** Half the trail's width. */
  half: number;
  stretches: readonly Stretch[];
}

export interface HillTree {
  x: number;
  z: number;
  /** Its height, and the thickness a hero bumps into. */
  tall: number;
  radius: number;
  /** A rock in place of a tree: low enough to jump. */
  rock?: boolean;
}

/** A ramp of packed snow: it rises from `s` over `long` metres to `high`, and ends in a lip that throws a hero up. */
export interface Ramp {
  s: number;
  long: number;
  high: number;
  x: number;
  half: number;
}

/** What is past the outside edge of the trail: snow banked up, level powder, or nothing (a drop). */
export type Rim = 'bank' | 'powder' | 'drop';

/** Where the two sides part, and where they have come back together. */
export interface Fork {
  parts: number;
  joins: number;
}

/** A stretch of the hill seen from elsewhere than behind the hero. */
export interface HillView {
  from: number;
  to: number;
  /** `side`: from the mountain's side, so the hero rides across the picture. `front`: from down the hill, so they ride toward it. */
  kind: 'side' | 'front';
}

export interface HillPlan {
  /** Metres from the start to the end of the snow a hero can reach. */
  long: number;
  /** Crossing this far down finishes the run. */
  finish: number;
  /** Each place where the two sides part, and where they have come back together. In between two of them there is one trail. */
  forks: readonly Fork[];
  sides: readonly [Side, Side];
  /** The outside edge on the side away from the mountain, where the hill falls away to the valley. */
  rim: Rim;
  /** Which side the mountain rises on at `s`: -1 the left, 1 the right, 0 neither, a ridge with both sides open. Left out, always the left. */
  mountain?(s: number): number;
  /** How the trail turns over the mountain. Left out, it runs straight. */
  bend?: Bend;
  /** Stretches the camera rides elsewhere than behind the hero (src/view/ski-camera.ts). */
  views?: readonly HillView[];
  /** A chairlift beside the trail, scenery only: from and to how far down, and how far out from the trail's edge (below 0 to the left). */
  lift?: { from: number; to: number; aside: number };
  /** How far below the top the valley floor lies, for drawing it. */
  valley?: number;
  trees: readonly HillTree[];
  /** How far down each line of flags stands: riding past one makes it the place a fall goes back to. */
  flags: readonly number[];
  ramps?: readonly Ramp[];
}

const smooth = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How finely a side's height is worked out, metres. */
const FINE = 0.5;

/** The height of a side all the way down, from its stretches. Cubic between samples, so its slope never jumps. */
class Profile {
  private readonly heights: number[] = [];
  private readonly slopes: number[] = [];

  constructor(
    private readonly stretches: readonly Stretch[],
    private readonly from: number,
    to: number,
    private readonly extra: (s: number) => number = () => 0,
  ) {
    let y = 0;
    let before = this.steepAt(from);
    for (let s = from; s <= to + FINE; s += FINE) {
      // The middle of each half metre, so a sharp edge is not stepped over.
      const slope = this.steepAt(s);
      if (s > from) y -= ((before + slope + 4 * this.steepAt(s - FINE / 2)) / 6) * FINE;
      before = slope;
      this.heights.push(y);
      this.slopes.push(slope);
    }
    // The start stands at height 0.
    const zero = this.at(0);
    for (let i = 0; i < this.heights.length; i += 1) this.heights[i] -= zero;
  }

  /** Metres down for each metre along. */
  private steepAt(s: number): number {
    let slope = Math.tan((this.stretches[0].steep * Math.PI) / 180);
    for (let i = 1; i < this.stretches.length; i += 1) {
      const { from, steep, ease } = this.stretches[i];
      if (s <= from) break;
      slope += (Math.tan((steep * Math.PI) / 180) - slope) * smooth(from, from + ease, s);
    }
    return slope + this.extra(s);
  }

  at(s: number): number {
    const at = Math.min(this.heights.length - 1.001, Math.max(0, (s - this.from) / FINE));
    const i = Math.floor(at);
    const t = at - i;
    const a = this.heights[i];
    const b = this.heights[i + 1];
    const u = -this.slopes[i] * FINE;
    const v = -this.slopes[i + 1] * FINE;
    const y = a * (1 + 2 * t) * (1 - t) ** 2 + u * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + v * t * t * (t - 1);
    // Before its first sample the hill carries on at the same steepness.
    return s < this.from ? a + (this.from - s) * this.slopes[0] : y;
  }
}

/** How far past the trail's outside edge the snow is still what the rim says, before the mountain or the drop takes over. */
const SHOULDER = 7;

/** How far above the place where two sides have joined they stand level with each other, metres: about where the ground between them begins to close up. */
const TOGETHER = 66;

export class Hill {
  private readonly heights: Record<SideName, Profile>;
  private readonly blocks = new Map<number, HillTree[]>();
  /** In each fork, from `level` down the two sides are one height, so there is no step between them where they meet. */
  private readonly forks: readonly (Fork & { level: number })[];

  constructor(readonly plan: HillPlan) {
    const { long, sides } = plan;
    const [green, black] = sides;
    const back = -40;
    const greenAlone = new Profile(green.stretches, back, long + 60);
    const blackAlone = new Profile(black.stretches, back, long + 60);
    // Both sides come down the same height by the place they begin to come together: what is left between them in each fork is spread along the green one.
    this.forks = plan.forks.map(({ parts, joins }) => ({ parts, joins, level: Math.max(parts + 1, joins - TOGETHER) }));
    let owed = 0;
    const spread = this.forks.map(({ parts, level }, i) => {
      // Level with each other again where the next fork begins, too.
      const at = this.forks[i + 1]?.parts ?? level;
      const gap = blackAlone.at(at) - greenAlone.at(at);
      const own = gap - owed;
      owed = gap;
      return { parts, level, own };
    });
    const extra = (s: number): number => {
      const fork = spread.find((each) => s > each.parts && s < each.level);
      if (!fork) return 0;
      const run = fork.level - fork.parts;
      return (-fork.own * 2 * Math.sin(((s - fork.parts) / run) * Math.PI) ** 2) / run;
    };
    this.heights = { black: blackAlone, green: new Profile(green.stretches, back, long + 60, extra) };
    for (const tree of plan.trees) {
      const key = Math.floor(-tree.z / 8);
      this.blocks.set(key, [...(this.blocks.get(key) ?? []), tree]);
    }
  }

  /** How far across the hill the ground belongs to the black side, 0 to 1. */
  private blackness(s: number, x: number): number {
    const [green, black] = this.plan.sides;
    const left = green.middle(s) + green.half + 1;
    const right = black.middle(s) - black.half - 1;
    return right - left < 2 ? 0.5 : smooth(left, right, x);
  }

  /** The height of the trail itself at `s`, on the side `x` is nearer to. */
  trail(s: number, x: number): number {
    // Between two forks there is one trail, and one height for it.
    let one = 1;
    for (const { parts, joins, level } of this.forks) if (s > parts && s < joins) one = Math.max(smooth(level - 14, level, s), 1 - smooth(parts, parts + 6, s));
    const black = Math.max(this.blackness(s, x), one);
    return this.heights.green.at(s) * (1 - black) + this.heights.black.at(s) * black;
  }

  /** The side nearer to (x, s). */
  sideAt(s: number, x: number): Side {
    const [green, black] = this.plan.sides;
    return Math.abs(x - green.middle(s)) <= Math.abs(x - black.middle(s)) ? green : black;
  }

  /** Metres past the nearest edge of the groomed trail, 0 on it. */
  off(x: number, z: number): number {
    const s = -z;
    return Math.max(0, Math.min(...this.plan.sides.map((side) => Math.abs(x - side.middle(s)) - side.half)));
  }

  /** True where the two sides are apart, or on their way to it. */
  forked(s: number): boolean {
    return this.forks.some(({ parts, joins }) => s > parts && s < joins);
  }

  /** Metres past the outside edge on the left and on the right. */
  private outside(s: number, x: number): { left: number; right: number } {
    const [green, black] = this.plan.sides;
    return { left: Math.max(0, green.middle(s) - green.half - x), right: Math.max(0, x - (black.middle(s) + black.half)) };
  }

  /** The height of the snow at (x, z), ramps and all: what a hero rides on. */
  ground(x: number, z: number): number {
    return this.snow(x, z) + this.ramp(x, z);
  }

  /** How high over the snow a ramp stands at (x, z). */
  ramp(x: number, z: number): number {
    let high = 0;
    for (const ramp of this.plan.ramps ?? []) {
      const along = (-z - ramp.s) / ramp.long;
      const beside = ramp.half - Math.abs(x - ramp.x);
      if (along <= 0 || along > 1 || beside <= 0) continue;
      high = Math.max(high, ramp.high * along ** 2 * Math.min(1, beside / 0.5));
    }
    return high;
  }

  /** The height of the hill's own snow at (x, z). */
  snow(x: number, z: number): number {
    const s = -z;
    let y = this.trail(s, x);
    const { left, right } = this.outside(s, x);
    const mountain = this.plan.mountain?.(s) ?? -1;
    if (left > 0) y += this.beside(left, Math.max(0, -mountain));
    if (right > 0) y += this.beside(right, Math.max(0, mountain));
    // Past the finish the snow is swept up into a bowl, so nobody rides off the end.
    const past = s - (this.plan.finish + 12);
    if (past > 0) y += Math.min(6, 0.05 * past ** 2) * (1 - smooth(14, 26, Math.abs(x)));
    // To either side of the finish the mountain goes on down.
    return y - 0.42 * Math.max(0, s - this.plan.finish + 8) * smooth(15, 34, Math.abs(x));
  }

  /** The height over the trail `out` metres past its edge: on the mountain's side a bank and then up into the trees, on the other what the rim says. */
  private beside(out: number, mountain: number): number {
    const { rim } = this.plan;
    const rises = 0.045 * Math.min(out, SHOULDER) ** 2 + 17 * (1 - Math.exp(-Math.max(0, out - SHOULDER) / 32));
    if (mountain >= 1) return rises;
    const open =
      rim === 'drop' ? -0.02 * out ** 2 - 1.25 * Math.max(0, out - 2.2) : (rim === 'bank' ? 0.05 : 0.022) * Math.min(out, SHOULDER) ** 2 - 0.55 * Math.max(0, out - SHOULDER - 1.5);
    return rises * mountain + open * (1 - mountain);
  }

  /** How much the ground rises for each metre toward +x and toward +z. */
  slope(x: number, z: number): { x: number; z: number } {
    const d = 0.3;
    return { x: (this.ground(x + d, z) - this.ground(x - d, z)) / (2 * d), z: (this.ground(x, z + d) - this.ground(x, z - d)) / (2 * d) };
  }

  /** Which way the trail runs at (x, z), seen from above: a direction one metre long. */
  way(x: number, z: number): { x: number; z: number } {
    const s = -z;
    const side = this.sideAt(s, x);
    const across = (side.middle(s + 1.5) - side.middle(s - 1.5)) / 3;
    const long = Math.hypot(across, 1);
    return { x: across / long, z: -1 / long };
  }

  /** How steep the trail is at `s` near `x`, in radians down. */
  steepness(s: number, x: number, over = 2): number {
    return Math.atan((this.trail(s - over / 2, x) - this.trail(s + over / 2, x)) / over);
  }

  /** The trees within a few metres of `z`. */
  treesNear(z: number): readonly HillTree[] {
    const key = Math.floor(-z / 8);
    return [...(this.blocks.get(key - 1) ?? []), ...(this.blocks.get(key) ?? []), ...(this.blocks.get(key + 1) ?? [])];
  }
}
