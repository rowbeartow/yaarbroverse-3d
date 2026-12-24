// The camera underwater: a chase camera. While a hero's head is under, the
// picture moves in behind and a little above them and looks the way they are
// swimming, whichever way the route's camera faces, so their body and their
// heading are always in view; when they come up it eases back out to the
// route's view. Where rock, the bed or the surface stands in the way, it
// pulls in toward the swimmer. The stick follows the picture without ever
// turning a held direction round. No 3D code here, so it is tested.

import type { Input } from '../game/game';
import { turnToward, wrapDegrees } from './route-camera';

export const SWIM_CAMERA = {
  /** Where the camera sits: this far behind the swimmer, the way they head, and this far above the point it turns about. */
  back: 4.4,
  up: 1.5,
  /** The point it turns about: this far above the swimmer's place in the rules (their middle). */
  pivot: 0.55,
  /** Where it looks: this far ahead of the swimmer, and this far above their place. */
  lookAhead: 2.4,
  lookUp: 0.7,
  /** How quickly the view comes in when the head goes under, and goes back out when it comes up (shares a second). */
  in: 2.4,
  out: 1.7,
  /** How quickly the view comes round to the way the swimmer heads: it closes this share of what is left each second, roughly. */
  turn: 3.2,
  /** And never faster than this (degrees a second), so a dive back toward the camera brings the view round without a whip. */
  turnMost: 150,
  /** Coming up from a dive, the picture comes back round to the route's facing no faster than this (degrees a second). */
  settle: 100,
  /** Looking up or down with the swim: how much of the climb or dive shows, the most it tilts (degrees), and how quickly it gets there. */
  tilt: 0.55,
  maxTilt: 24,
  tiltEase: 4,
  /** Blocked, it comes no nearer the swimmer than this; nearer than `hideHero` they are not drawn, as the picture would be inside them. */
  closest: 0.5,
  hideHero: 0.75,
  /** It stays this far clear of rock, and keeps this share of the clear way as a cushion. */
  clear: 0.3,
  cushion: 0.9,
  /** How many places along the way from the swimmer to the camera are tried for rock. */
  tries: 16,
  /** How quickly it moves back out once the way is clear again (shares a second). Pulling in is at once. */
  ease: 3,
  /** A stick pushed less than this is at rest. */
  rest: 0.2,
  /** A held stick that swings further than this (degrees) is a new direction. */
  swing: 35,
};

type Spot = { x: number; y: number; z: number };

/**
 * How far along the way from the swimmer (`from`) to where the camera wants
 * to be (`to`) the camera may go, 0 to 1: the whole way when nothing is in
 * it, or short of the first place `blocked` says is rock (or out of the
 * water), with a cushion. Never nearer the swimmer than `SWIM_CAMERA.closest`.
 */
export const pullIn = (from: Spot, to: Spot, blocked: (at: Spot) => boolean): number => {
  const long = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (long < 1e-6) return 1;
  const least = Math.min(1, SWIM_CAMERA.closest / long);
  for (let i = 1; i <= SWIM_CAMERA.tries; i += 1) {
    const t = i / SWIM_CAMERA.tries;
    if (blocked({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t })) {
      return Math.max(least, ((i - 1) / SWIM_CAMERA.tries) * SWIM_CAMERA.cushion);
    }
  }
  return 1;
};

/** How far out the camera is a moment later: in at once when the way is blocked, back out gently when it clears. Both are shares of the whole way. */
export const easeOut = (now: number, allowed: number, dt: number): number => (allowed <= now ? allowed : now + (allowed - now) * (1 - Math.exp(-SWIM_CAMERA.ease * dt)));

/** The rules' heading for a hero (radians, 0 along +z) as a camera facing (degrees, 0 looks along -z). */
export const headingToFacing = (heading: number): number => wrapDegrees(180 - (heading * 180) / Math.PI);

/** How far up or down the view tilts for a swimmer moving at this speed across and this speed up (degrees, up is positive). */
export const tiltFor = (across: number, up: number): number => {
  const degrees = ((Math.atan2(up, Math.max(across, 2)) * 180) / Math.PI) * SWIM_CAMERA.tilt;
  return Math.max(-SWIM_CAMERA.maxTilt, Math.min(SWIM_CAMERA.maxTilt, degrees));
};

/** Which way the swimmer's view looks, eased from frame to frame. */
export class SwimView {
  /** Degrees seen from above (0 looks along -z), and degrees up from level. */
  yaw = 0;
  tilt = 0;

  /** The view starts from the way the route's camera faces, so going under never jumps. */
  begin(cameraFacing: number): void {
    this.yaw = cameraFacing;
    this.tilt = 0;
  }

  /** Eases toward the swimmer's heading, the short way round, and toward the tilt of their climb or dive. */
  step(heading: number, across: number, up: number, dt: number): void {
    const left = wrapDegrees(headingToFacing(heading) - this.yaw);
    const most = SWIM_CAMERA.turnMost * dt;
    this.yaw = wrapDegrees(this.yaw + Math.max(-most, Math.min(most, left * (1 - Math.exp(-SWIM_CAMERA.turn * dt)))));
    this.tilt += (tiltFor(across, up) - this.tilt) * (1 - Math.exp(-SWIM_CAMERA.tiltEase * dt));
  }
}

/** A facing between two, `share` of the way from `from` to `to` the short way round. */
export const mixFacing = (from: number, to: number, share: number): number => wrapDegrees(from + wrapDegrees(to - from) * share);

/**
 * Which way the whole picture faces, from frame to frame: the route's own
 * facing on land and at the surface, the swimmer's own view through a dive.
 * Only a dive moves the picture in behind the swimmer. The plunge of a jump
 * into the water does not: it lasts a second, and a view that swung round
 * for it and back again turned the player about for nothing. Coming up from
 * a dive, the picture starts from where the dive left it facing and comes
 * round to the route's facing at a steady pace, never in a whip.
 */
export class PictureTurn {
  /** The route's view (degrees seen from above), and the swimmer's. */
  yaw = 0;
  readonly swim = new SwimView();
  /** How far in the swimmer's view is, 0 to 1, in time. */
  private depth = 0;
  /** True while the picture is on its way back from a dive's facing to the route's. */
  private settling = false;

  /** Puts the picture straight at a facing, with no dive on (a restart). */
  snap(facing: number): void {
    this.yaw = facing;
    this.depth = 0;
    this.settling = false;
  }

  /** `wanted` is the facing the route asks for, or null on a level whose camera never turns by the route. */
  step(diver: { diving: boolean; heading: number; across: number; up: number }, wanted: number | null, dt: number): void {
    if (diver.diving) {
      if (this.depth === 0) this.swim.begin(this.yaw);
      this.swim.step(diver.heading, diver.across, diver.up, dt);
    }
    this.depth = Math.max(0, Math.min(1, this.depth + (diver.diving ? dt * SWIM_CAMERA.in : -dt * SWIM_CAMERA.out)));
    if (diver.diving && this.depth === 1) {
      // All the way in: the route's view waits, out of sight, facing the same way.
      this.yaw = this.swim.yaw;
      this.settling = true;
      return;
    }
    const to = wanted ?? 0;
    if (!this.settling) {
      if (wanted !== null) this.yaw = turnToward(this.yaw, wanted, dt);
    } else if (!diver.diving) {
      const most = SWIM_CAMERA.settle * dt;
      const turn = wrapDegrees(turnToward(this.yaw, to, dt) - this.yaw);
      this.yaw = wrapDegrees(this.yaw + Math.max(-most, Math.min(most, turn)));
      // The swimmer's view, on its way out, goes round with it.
      this.swim.yaw = this.yaw;
      if (Math.abs(wrapDegrees(to - this.yaw)) < 1) this.settling = false;
    }
  }

  /** How far the picture is into the swimmer's view, 0 to 1, eased at both ends. */
  get share(): number {
    return this.depth * this.depth * (3 - 2 * this.depth);
  }

  /** Which way the picture faces now. The stick follows it. */
  get facing(): number {
    return this.depth > 0 ? mixFacing(this.yaw, this.swim.yaw, this.share) : this.yaw;
  }
}

/**
 * Which way the stick's "up" points. On land it is the camera's facing, as
 * ever. In the water (`swims`: from the splash until the hero is out and the
 * swimmer's view has gone) the picture turns to
 * follow the swimmer, and a stick that followed it would turn a held
 * direction round and round: a hero swimming toward the camera would have
 * the view come round behind them, "toward the camera" would then mean back
 * the way they came, and they would turn again. So a direction that is held
 * keeps meaning what it meant when it was first pushed. Let go, or push
 * another way, and the stick follows the picture as it is at that moment.
 */
export class StickFrame {
  private held: { facing: number; angle: number } | null = null;

  facing(input: Pick<Input, 'moveX' | 'moveZ'>, cameraFacing: number, swims: boolean): number {
    if (Math.hypot(input.moveX, input.moveZ) < SWIM_CAMERA.rest) {
      this.held = null;
      return cameraFacing;
    }
    const angle = (Math.atan2(input.moveX, input.moveZ) * 180) / Math.PI;
    if (this.held && Math.abs(wrapDegrees(angle - this.held.angle)) > SWIM_CAMERA.swing) this.held = null;
    if (!this.held) {
      if (!swims) return cameraFacing;
      this.held = { facing: cameraFacing, angle };
    }
    return this.held.facing;
  }
}
