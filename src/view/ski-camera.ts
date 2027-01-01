// The camera behind a rider: what makes a hill look steep. The game's usual
// camera sits high and looks a little down, which on a steep hill puts the hero
// at the bottom of the picture and flattens everything under them. This one:
//   - rides behind the hero and a few metres over the snow, tipped down with
//     the hill, so the horizon is near the top of the picture and the valley
//     fills the space over the trail;
//   - reads the trail a little ahead, so it is already tipping when the hero
//     goes over an edge and never swings;
//   - in the air follows the snow more than the hero, so a jump goes up the
//     picture;
//   - sees a little wider the faster the ride.
// On some stretches it rides elsewhere (`views` on a hill, SKI_VIEWS): beside the
// hero on the mountain's side, so they ride across the picture and a jump is
// seen from the side, or down the hill in front of them, looking back up at
// what is coming after them. It swings round between them, and all of it
// follows the trail's bends (bend.ts).
// It never shakes and never rolls. No 3D code here, so it is tested.

import type { Hill, HillView } from '../game/hill';

export const SKI_CAMERA = {
  /** Metres behind the hero along the hill, and over it: the two heights the play page can switch between. */
  low: { back: 7.6, over: 3.5 },
  high: { back: 9.5, over: 5.4 },
  /**
   * How far down the camera looks: this share of the hill's own steepness, and this many degrees more. Less than the
   * whole of it on a steep hill, so the far side of the valley stays in the picture over the trail.
   */
  share: 0.87,
  down: 6,
  /** The stretch of trail it reads the steepness of: this far ahead of the hero, this long, metres. */
  ahead: 5,
  read: 14,
  /** How quickly it tips, comes round and follows along, across and up and down (shares a second). */
  tip: 2.4,
  round: 3.4,
  follow: 11,
  /** Across the hill it follows more loosely, so a turn takes the hero across the picture as well as the picture across the hill. */
  aside: 6.5,
  rise: 13,
  riseInAir: 5,
  /** How much of the way the hero points shows in the way the camera faces, and how much of a jump lifts it: more of what is over `tall` metres, so a hero thrown high stays in the picture. */
  turn: 0.4,
  jump: 0.4,
  tall: 2.5,
  lifts: 0.85,
  /** Degrees from the bottom of the picture to the top, at rest and at full speed. */
  sees: 60,
  seesFast: 68,
  /** How far it leans from the hero toward the middle of the trail, as a share. */
  lean: 0.14,
  /** A hero further than this from where the camera has them, metres, has been moved, and it goes there at once. */
  jumps: 8,
  /** It never comes nearer the snow than this. */
  clear: 1.5,
} as const;

/** Which of the two heights is in use. The play page changes it; the game itself never does. */
export const SKI_CAMERA_AT: { height: 'low' | 'high' } = { height: 'low' };

/** Where the camera rides on the other stretches. */
export const SKI_VIEWS: Record<HillView['kind'], { round: number; back: number; over: number; down: number; share: number; lead: number; sees: number }> = {
  /** `round`: which way it faces against the way the trail runs, degrees: -90 looks to the left of it. `lead`: metres ahead of the hero that it keeps in the middle. */
  side: { round: -90, back: 17, over: 5.2, down: 13, share: 0, lead: 7, sees: 58 },
  /** High in front, looking back up: the trail a hero is riding onto fills the lower half of the picture, and what is behind them the top. */
  front: { round: -180, back: 18.5, over: 10.5, down: 34, share: 1, lead: 0, sees: 68 },
};
/** Metres of trail the camera takes to swing from one to another: done by the time a stretch has begun. */
export const SKI_SWING = 42;

/** How much of each view is in use at `s` metres down: all of one, or some of two as the camera swings between them. */
export const viewsAt = (views: readonly HillView[], s: number): { side: number; front: number } => {
  const shares = { side: 0, front: 0 };
  for (const { from, to, kind } of views) {
    const ins = Math.min(1, Math.max(0, (s - from + SKI_SWING) / SKI_SWING));
    const out = Math.min(1, Math.max(0, (to - s) / SKI_SWING));
    const t = Math.min(ins, out);
    shares[kind] = Math.max(shares[kind], t * t * (3 - 2 * t));
  }
  return shares;
};

export interface SkiView {
  from: { x: number; y: number; z: number };
  /** Which way it looks: a direction one metre long. */
  look: { x: number; y: number; z: number };
  /** Degrees from the bottom of the picture to the top. */
  sees: number;
}

export interface Rider {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  grounded: boolean;
  /** The ride's top speed on ordinary snow. */
  top: number;
  /** In a pounce: the picture opens out at once, as at full speed and a little more. */
  springing?: boolean;
}

const ease = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const RAD = Math.PI / 180;
/** How far off the place is that the camera looks at, metres: two places put through the trail's bend make the way it looks. */
const LOOKS = 16;

export class SkiCamera {
  private at = { x: Infinity, y: 0, z: 0 };
  /** How far down the hill tips, and which way the hero heads off the trail's own way, radians. */
  private tipped = 0;
  private yaw = 0;
  private fast = 0;
  private back = 0;
  private over = 0;
  private shares = { side: 0, front: 0 };

  /** Straight to where it wants to be: at the start, and after a fall. */
  snap(rider: Rider, hill: Hill): void {
    this.at = { x: rider.x, y: hill.ground(rider.x, rider.z), z: rider.z };
    this.tipped = this.reads(rider, hill);
    this.yaw = 0;
    this.fast = 0;
    const { back, over } = SKI_CAMERA[SKI_CAMERA_AT.height];
    this.back = back;
    this.over = over;
    this.shares = viewsAt(hill.plan.views ?? [], -rider.z);
  }

  private reads(rider: Rider, hill: Hill): number {
    const { ahead, read } = SKI_CAMERA;
    return hill.steepness(-rider.z + ahead, rider.x, read);
  }

  step(rider: Rider, hill: Hill, dt: number): void {
    // Sent back up the hill, or just begun: the picture goes there at once.
    if (Math.hypot(this.at.x - rider.x, this.at.z - rider.z) > SKI_CAMERA.jumps) this.snap(rider, hill);
    const { at } = this;
    const speed = Math.hypot(rider.vx, rider.vz);
    this.tipped = ease(this.tipped, this.reads(rider, hill), SKI_CAMERA.tip, dt);
    const way = hill.way(rider.x, rider.z);
    const heads = speed > 1 ? wrap(Math.atan2(rider.vx, rider.vz) - Math.atan2(way.x, way.z)) : 0;
    const trail = wrap(Math.atan2(way.x, way.z) - Math.PI);
    this.yaw = ease(this.yaw, trail + Math.max(-1.2, Math.min(1.2, heads)) * SKI_CAMERA.turn, SKI_CAMERA.round, dt);
    at.x = ease(at.x, rider.x, SKI_CAMERA.aside, dt);
    at.z = ease(at.z, rider.z, SKI_CAMERA.follow, dt);
    const snow = hill.ground(rider.x, rider.z);
    const up = rider.y - snow;
    at.y = ease(at.y, snow + up * SKI_CAMERA.jump + Math.max(0, up - SKI_CAMERA.tall) * (SKI_CAMERA.lifts - SKI_CAMERA.jump), rider.grounded ? SKI_CAMERA.rise : SKI_CAMERA.riseInAir, dt);
    this.fast = ease(this.fast, rider.springing ? 1.5 : Math.min(1, Math.max(0, speed / rider.top - 0.4) / 0.9), rider.springing ? 9 : 2, dt);
    const { back, over } = SKI_CAMERA[SKI_CAMERA_AT.height];
    this.back = ease(this.back, back, 3, dt);
    this.over = ease(this.over, over, 3, dt);
    this.shares = viewsAt(hill.plan.views ?? [], -rider.z);
  }

  /** Which way the camera faces against the way the trail runs, degrees: 0 down it. What the stick means follows this. */
  get round(): number {
    return this.mix((view) => view.round, 0);
  }

  /** One of the camera's numbers, between the view behind the hero and whichever others are in use. */
  private mix(of: (view: (typeof SKI_VIEWS)['side']) => number, behind: number): number {
    const { side, front } = this.shares;
    return behind * Math.max(0, 1 - side - front) + of(SKI_VIEWS.side) * side + of(SKI_VIEWS.front) * front;
  }

  view(hill: Hill): SkiView {
    const { at, tipped } = this;
    const { side, front } = this.shares;
    const behind = Math.max(0, 1 - side - front);
    const round = this.round * RAD;
    const back = this.mix((view) => view.back, this.back);
    const over = this.mix((view) => view.over, this.over);
    // The way it faces, on the straightened hill: down it is -z.
    const faces = Math.PI + this.yaw * (behind + 0.4 * front) - round;
    const flat = { x: Math.sin(faces), z: Math.cos(faces) };
    const middle = hill.sideAt(-at.z, at.x).middle(-at.z);
    const lead = this.mix((view) => view.lead, 0);
    const along = Math.cos(round);
    const x = at.x + (middle - at.x) * SKI_CAMERA.lean - flat.x * back * Math.cos(tipped);
    const z = at.z - lead - flat.z * back * Math.cos(tipped);
    // Back up the line of the hill, then up off the snow; and over an edge the snow behind stands higher than that line.
    const y = Math.max(at.y - lead * Math.tan(tipped) * 0.6 + back * Math.sin(tipped) * along + over, hill.ground(x, z) + SKI_CAMERA.clear);
    const down = tipped * this.mix((view) => view.share, SKI_CAMERA.share) * along + this.mix((view) => view.down, SKI_CAMERA.down) * RAD;
    const sees = this.mix((view) => view.sees, SKI_CAMERA.sees + (SKI_CAMERA.seesFast - SKI_CAMERA.sees) * this.fast);
    let from = { x, z };
    let way = flat;
    const { bend } = hill.plan;
    if (bend) {
      // Both the camera and what it looks at lie on the bent trail, so it looks into a turn.
      from = bend.to(x, z);
      const to = bend.to(x + flat.x * LOOKS, z + flat.z * LOOKS);
      const far = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      way = { x: (to.x - from.x) / far, z: (to.z - from.z) / far };
    }
    return { from: { x: from.x, y, z: from.z }, look: { x: way.x * Math.cos(down), y: -Math.sin(down), z: way.z * Math.cos(down) }, sees };
  }

  /** How far down the picture is tipped, degrees, for the checks. */
  get tilt(): number {
    return (this.tipped / RAD) * SKI_CAMERA.share + SKI_CAMERA.down;
  }
}
