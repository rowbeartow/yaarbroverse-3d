// How a hill's trail turns over the ground. The rules ride a hill as if its
// trail ran straight down -z: `s` metres along it and `x` across it
// (hill.ts). A mountain does not run straight, so a hill can carry a bend: for
// every place along the trail, which way it heads seen from above. Whatever
// draws the hill, or measures its route, puts each place through `to` and has
// it where it lies on the mountain. The rules take one thing from it: how hard
// the trail turns, which swings a rider toward the outside (ride.ts).
//
// Headings are degrees seen from above, as for a camera's facing: 0 runs along
// -z, 90 along +x. No browser or 3D code here.

/** From `s` metres down, over `over` metres, the trail comes round to `heading`. */
export interface Turn {
  s: number;
  over: number;
  heading: number;
}

export interface Placed {
  x: number;
  z: number;
  /** How far everything there is turned about the upright, radians, as a `rotation.y`. */
  turn: number;
}

const EVERY = 1;
const RAD = Math.PI / 180;
/** Ground further toward the inside of a turn than this share of the turn's own radius is drawn in to it, so the mountain never folds over itself. */
const FOLDS = 0.8;

const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export class Bend {
  private readonly at: { x: number; z: number; heading: number }[] = [];

  constructor(
    private readonly turns: readonly Turn[],
    long: number,
  ) {
    let x = 0;
    let z = 0;
    let heading = this.headingAt(0) * RAD;
    for (let s = 0; s <= long + 80; s += EVERY) {
      this.at.push({ x, z, heading });
      const next = this.headingAt(s + EVERY) * RAD;
      const middle = (heading + next) / 2;
      x += Math.sin(middle) * EVERY;
      z -= Math.cos(middle) * EVERY;
      heading = next;
    }
  }

  /** Which way the trail heads at `s`, degrees. */
  headingAt(s: number): number {
    let heading = 0;
    for (const turn of this.turns) {
      if (s <= turn.s) break;
      heading += (turn.heading - heading) * ease((s - turn.s) / turn.over);
    }
    return heading;
  }

  /** How hard the trail turns at `s`: radians for each metre, above 0 to the right. */
  curve(s: number): number {
    return ((this.headingAt(s + 2) - this.headingAt(s - 2)) * RAD) / 4;
  }

  /** Where a place on the straightened hill lies on the mountain. */
  to(x: number, z: number): Placed {
    const s = -z;
    const last = this.at.length - 1;
    const i = Math.min(last - 1, Math.max(0, Math.floor(s / EVERY)));
    const a = this.at[i];
    const b = this.at[i + 1];
    const t = s / EVERY - i;
    // Before the start and past the end it runs straight on.
    const inside = t >= 0 && t <= 1;
    const heading = inside ? a.heading + (b.heading - a.heading) * t : t < 0 ? a.heading : b.heading;
    const from = inside || t < 0 ? a : b;
    const on = inside || t < 0 ? t * EVERY : (t - 1) * EVERY;
    const way = { x: Math.sin(heading), z: -Math.cos(heading) };
    const middle = inside ? { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t } : { x: from.x + way.x * on, z: from.z + way.z * on };
    const curve = this.curve(s);
    const most = Math.abs(curve) < 1e-5 ? Infinity : FOLDS / Math.abs(curve);
    const across = curve > 0 ? Math.min(x, most) : Math.max(x, -most);
    return { x: middle.x - way.z * across, z: middle.z + way.x * across, turn: -heading };
  }
}
