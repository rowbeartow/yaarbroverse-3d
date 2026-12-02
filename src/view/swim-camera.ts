// The camera underwater: the swimmer's own point of view. While a hero's head
// is under, the picture moves in to their eyes and looks where they are
// swimming, whichever way the route's camera faces; when they come up it eases
// back out to the route's view. The stick follows the picture without ever
// turning a held direction round. No 3D code here, so it is tested.

import type { Input } from '../game/game';
import { wrapDegrees } from './route-camera';

export const SWIM_CAMERA = {
  /** The eyes: this far above the swimmer's place in the rules, and this far ahead of it, so their own head is behind the picture. */
  eye: 0.55,
  ahead: 0.45,
  /** How quickly the view comes in when the head goes under, and goes back out when it comes up (shares a second). */
  in: 2.4,
  out: 1.7,
  /** How quickly the view comes round to the way the swimmer heads: it closes this share of what is left each second, roughly. */
  turn: 4.5,
  /** Looking up or down with the swim: how much of the climb or dive shows, the most it tilts (degrees), and how quickly it gets there. */
  tilt: 0.7,
  maxTilt: 32,
  tiltEase: 4,
  /** The swimmer is not drawn once the view is this far in: the picture is inside their head. */
  hideHero: 0.55,
  /** A stick pushed less than this is at rest. */
  rest: 0.2,
  /** A held stick that swings further than this (degrees) is a new direction. */
  swing: 35,
};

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
    this.yaw = wrapDegrees(this.yaw + left * (1 - Math.exp(-SWIM_CAMERA.turn * dt)));
    this.tilt += (tiltFor(across, up) - this.tilt) * (1 - Math.exp(-SWIM_CAMERA.tiltEase * dt));
  }
}

/** A facing between two, `share` of the way from `from` to `to` the short way round. */
export const mixFacing = (from: number, to: number, share: number): number => wrapDegrees(from + wrapDegrees(to - from) * share);

/**
 * Which way the stick's "up" points. On land it is the camera's facing, as
 * ever. While the swimmer's view is up (`swimView`), the picture turns to
 * follow the swimmer, and a stick that followed it would turn a held
 * direction round and round: a hero swimming toward the camera would have
 * the view come round behind them, "toward the camera" would then mean back
 * the way they came, and they would turn again. So a direction that is held
 * keeps meaning what it meant when it was first pushed. Let go, or push
 * another way, and the stick follows the picture as it is at that moment.
 */
export class StickFrame {
  private held: { facing: number; angle: number } | null = null;

  facing(input: Pick<Input, 'moveX' | 'moveZ'>, cameraFacing: number, swimView: boolean): number {
    if (Math.hypot(input.moveX, input.moveZ) < SWIM_CAMERA.rest) {
      this.held = null;
      return cameraFacing;
    }
    const angle = (Math.atan2(input.moveX, input.moveZ) * 180) / Math.PI;
    if (this.held && Math.abs(wrapDegrees(angle - this.held.angle)) > SWIM_CAMERA.swing) this.held = null;
    if (!this.held) {
      if (!swimView) return cameraFacing;
      this.held = { facing: cameraFacing, angle };
    }
    return this.held.facing;
  }
}
