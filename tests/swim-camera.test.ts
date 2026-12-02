// The swimmer's point of view underwater, and the stick that follows it
// (src/view/swim-camera.ts).

import { describe, expect, it } from 'vitest';
import { forwardOf, stickToLevel, wrapDegrees } from '../src/view/route-camera';
import { SWIM_CAMERA, StickFrame, SwimView, headingToFacing, mixFacing, tiltFor } from '../src/view/swim-camera';

const IDLE = { moveX: 0, moveZ: 0, jump: false, jumpPressed: false, move: false, movePressed: false };

describe('the swimmer\'s view underwater', () => {
  it('looks the way the swimmer heads, whichever way that is', () => {
    for (const heading of [0, 0.7, Math.PI / 2, Math.PI, -2.2]) {
      const look = forwardOf(headingToFacing(heading));
      expect(look.x).toBeCloseTo(Math.sin(heading), 6);
      expect(look.z).toBeCloseTo(Math.cos(heading), 6);
    }
  });

  it('starts from the route camera\'s facing and comes round to the swimmer\'s heading without a jump', () => {
    const view = new SwimView();
    // The route's camera looks along -z; the hero swims back toward it, along +z.
    view.begin(0);
    expect(view.yaw).toBe(0);
    let biggest = 0;
    for (let i = 0; i < 120; i += 1) {
      const was = view.yaw;
      view.step(0, 4, 0, 1 / 60);
      biggest = Math.max(biggest, Math.abs(wrapDegrees(view.yaw - was)));
    }
    expect(Math.abs(wrapDegrees(view.yaw - 180))).toBeLessThan(1);
    // Never more than a few degrees in one frame.
    expect(biggest).toBeLessThan(15);
  });

  it('turns the short way round', () => {
    const view = new SwimView();
    view.begin(170);
    view.step((Math.PI * 350) / 180, 4, 0, 1 / 60);
    // The heading is a facing of -170: 20 degrees on from 170, not 340 back.
    expect(wrapDegrees(view.yaw - 170)).toBeGreaterThan(0);
    expect(wrapDegrees(view.yaw - 170)).toBeLessThan(20);
  });

  it('looks down into a dive and up on the way to the surface, and level for a level swim', () => {
    expect(tiltFor(4, 0)).toBe(0);
    expect(tiltFor(4, -3)).toBeLessThan(-10);
    expect(tiltFor(4, 3)).toBeGreaterThan(10);
    expect(tiltFor(0, -50)).toBe(-SWIM_CAMERA.maxTilt);
    expect(tiltFor(0, 50)).toBe(SWIM_CAMERA.maxTilt);
  });

  it('mixes two facings the short way round, for the way in and the way back out', () => {
    expect(mixFacing(0, 90, 0)).toBe(0);
    expect(mixFacing(0, 90, 1)).toBe(90);
    expect(mixFacing(170, -170, 0.5)).toBeCloseTo(-180, 6);
    expect(Math.abs(mixFacing(10, -10, 0.5))).toBeCloseTo(0, 6);
  });
});

describe('the stick while the swimmer\'s view is up', () => {
  const down = { ...IDLE, moveZ: 1 };
  const up = { ...IDLE, moveZ: -1 };
  const left = { ...IDLE, moveX: -1 };

  it('follows the camera on land, as ever', () => {
    const frame = new StickFrame();
    expect(frame.facing(up, 0, false)).toBe(0);
    expect(frame.facing(up, 40, false)).toBe(40);
    expect(frame.facing(up, 90, false)).toBe(90);
  });

  it('keeps a held direction meaning what it meant, while the view comes round', () => {
    const frame = new StickFrame();
    // Swimming toward the camera, the stick held down, as the view turns right round to look ahead.
    const way = (facing: number): { x: number; z: number } => {
      const level = stickToLevel(down, frame.facing(down, facing, true));
      return { x: level.moveX, z: level.moveZ };
    };
    const first = way(0);
    for (const facing of [20, 60, 120, 180]) {
      const now = way(facing);
      expect(now.x).toBeCloseTo(first.x, 6);
      expect(now.z).toBeCloseTo(first.z, 6);
    }
  });

  it('a swimmer holding one way never turns round and round', () => {
    // The whole loop: the stick is held toward the camera, the hero heads where
    // the stick says, the view turns to the hero's heading, and the stick reads the view.
    const frame = new StickFrame();
    const view = new SwimView();
    view.begin(0);
    let heading = 0;
    const headings: number[] = [];
    for (let i = 0; i < 600; i += 1) {
      const level = stickToLevel(down, frame.facing(down, view.yaw, true));
      heading = Math.atan2(level.moveX, level.moveZ);
      view.step(heading, 4, 0, 1 / 60);
      headings.push(heading);
    }
    expect(new Set(headings.map((value) => value.toFixed(3))).size).toBe(1);
    expect(Math.abs(wrapDegrees(view.yaw - headingToFacing(heading)))).toBeLessThan(0.5);
  });

  it('a new push follows the picture as it is now: up is the way the swimmer looks', () => {
    const frame = new StickFrame();
    frame.facing(down, 0, true);
    expect(frame.facing(down, 180, true)).toBe(0);
    // Let go, then push up: straight on, the way the view looks.
    expect(frame.facing(IDLE, 180, true)).toBe(180);
    expect(frame.facing(up, 180, true)).toBe(180);
    // Swing the stick to the left without letting go: left of the picture as it is now.
    expect(frame.facing(left, 200, true)).toBe(200);
    expect(frame.facing(left, 260, true)).toBe(200);
  });

  it('a small wobble of a held stick is the same direction', () => {
    const frame = new StickFrame();
    frame.facing(down, 0, true);
    expect(frame.facing({ ...IDLE, moveX: 0.3, moveZ: 1 }, 90, true)).toBe(0);
  });

  it('after coming up, a direction still held carries on, and the next push follows the route\'s camera again', () => {
    const frame = new StickFrame();
    frame.facing(up, 180, true);
    expect(frame.facing(up, 90, false)).toBe(180);
    expect(frame.facing(left, 90, false)).toBe(90);
    expect(frame.facing(left, 0, false)).toBe(0);
  });
});
