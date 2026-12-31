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
// It never shakes and never rolls. No 3D code here, so it is tested.

import type { Hill } from '../game/hill';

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

export class SkiCamera {
  private at = { x: Infinity, y: 0, z: 0 };
  /** How far down the hill tips, and which way the picture faces, radians. */
  private tipped = 0;
  private yaw = Math.PI;
  private fast = 0;
  private back = 0;
  private over = 0;

  /** Straight to where it wants to be: at the start, and after a fall. */
  snap(rider: Rider, hill: Hill): void {
    this.at = { x: rider.x, y: hill.ground(rider.x, rider.z), z: rider.z };
    this.tipped = this.reads(rider, hill);
    const way = hill.way(rider.x, rider.z);
    this.yaw = Math.atan2(way.x, way.z);
    this.fast = 0;
    const { back, over } = SKI_CAMERA[SKI_CAMERA_AT.height];
    this.back = back;
    this.over = over;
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
    const trail = Math.atan2(way.x, way.z);
    const heads = speed > 1 ? wrap(Math.atan2(rider.vx, rider.vz) - trail) : 0;
    this.yaw += wrap(trail + Math.max(-1.2, Math.min(1.2, heads)) * SKI_CAMERA.turn - this.yaw) * (1 - Math.exp(-SKI_CAMERA.round * dt));
    at.x = ease(at.x, rider.x, SKI_CAMERA.aside, dt);
    at.z = ease(at.z, rider.z, SKI_CAMERA.follow, dt);
    const snow = hill.ground(rider.x, rider.z);
    const up = rider.y - snow;
    at.y = ease(at.y, snow + up * SKI_CAMERA.jump + Math.max(0, up - SKI_CAMERA.tall) * (SKI_CAMERA.lifts - SKI_CAMERA.jump), rider.grounded ? SKI_CAMERA.rise : SKI_CAMERA.riseInAir, dt);
    this.fast = ease(this.fast, rider.springing ? 1.5 : Math.min(1, Math.max(0, speed / rider.top - 0.4) / 0.9), rider.springing ? 9 : 2, dt);
    const { back, over } = SKI_CAMERA[SKI_CAMERA_AT.height];
    this.back = ease(this.back, back, 3, dt);
    this.over = ease(this.over, over, 3, dt);
  }

  view(hill: Hill): SkiView {
    const { at, tipped } = this;
    const flat = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
    const middle = hill.sideAt(-at.z, at.x).middle(-at.z);
    const x = at.x + (middle - at.x) * SKI_CAMERA.lean - flat.x * this.back * Math.cos(tipped);
    const z = at.z - flat.z * this.back * Math.cos(tipped);
    // Back up the line of the hill, then up off the snow; and over an edge the snow behind stands higher than that line.
    const y = Math.max(at.y + this.back * Math.sin(tipped) + this.over, hill.ground(x, z) + SKI_CAMERA.clear);
    const down = tipped * SKI_CAMERA.share + (SKI_CAMERA.down * Math.PI) / 180;
    return {
      from: { x, y, z },
      look: { x: flat.x * Math.cos(down), y: -Math.sin(down), z: flat.z * Math.cos(down) },
      sees: SKI_CAMERA.sees + (SKI_CAMERA.seesFast - SKI_CAMERA.sees) * this.fast,
    };
  }

  /** How far down the picture is tipped, degrees, for the checks. */
  get tilt(): number {
    return ((this.tipped * 180) / Math.PI) * SKI_CAMERA.share + SKI_CAMERA.down;
  }
}
