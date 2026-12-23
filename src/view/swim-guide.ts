// Where a swimmer underwater should head: the next place on the level's
// route, or the way through a rock tunnel that stands in between. The view
// stands a beacon there and, when the beacon is off the screen, points an
// arrow at it. Looks only: the rules never see it. No 3D code, so it is tested.

import type { Level, Solid } from '../game/level';
import type { Water } from '../game/swim';

export const SWIM_GUIDE = {
  /** A tunnel's mouth is marked this far outside its rock, and this far under its roof. */
  outside: 1.2,
  underRoof: 0.7,
  /** The beacon on the way out of the water stands this far under the surface, so it is seen from below. */
  underSurface: 0.35,
  /** The arrow shows when the beacon is further than this from the middle of the screen (1 is the edge), or behind. */
  inView: 0.82,
  /** How far from the middle of the screen the arrow sits (1 is the edge). */
  arrowAt: 0.74,
};

export interface SwimTarget {
  x: number;
  y: number;
  z: number;
  /** `through`: the mouth or the far end of a tunnel to swim through. `out`: the place to climb out. */
  kind: 'through' | 'out';
  /** The solid it leads to. */
  to: string;
}

type Point = { x: number; y: number; z: number };

const inside = (s: Solid, x: number, z: number, margin = 0): boolean =>
  s.shape === 'round' ? Math.hypot(x - s.x, z - s.z) < s.halfX + margin : Math.abs(x - s.x) < s.halfX + margin && Math.abs(z - s.z) < s.halfZ + margin;

/** The solid on the route that comes after `lastStood`: where the hero is heading. Null at the end of the route, or when `lastStood` is not on it. */
export const nextOnRoute = (level: Level, lastStood: string | null): Solid | null => {
  const solids = new Map(level.solids.map((solid) => [solid.id, solid]));
  const route = level.route.filter((id) => solids.has(id));
  const at = lastStood === null ? -1 : route.indexOf(lastStood);
  if (lastStood !== null && at < 0) return null;
  const next = route[at + 1];
  return next ? (solids.get(next) ?? null) : null;
};

/** The point of a solid's edge nearest a swimmer, seen from above. */
const nearestEdge = (s: Solid, x: number, z: number): { x: number; z: number } => {
  if (s.shape === 'round') {
    const away = Math.hypot(x - s.x, z - s.z) || 1;
    return { x: s.x + ((x - s.x) / away) * s.halfX, z: s.z + ((z - s.z) / away) * s.halfX };
  }
  return { x: Math.max(s.x - s.halfX, Math.min(s.x + s.halfX, x)), z: Math.max(s.z - s.halfZ, Math.min(s.z + s.halfZ, z)) };
};

/**
 * A rock with water under it (an arch) that stands between the swimmer and
 * where they are heading, with a clear mouth on each side: the tunnel to swim
 * through. Returns the mouth to make for, or the far end once inside, or null
 * when no tunnel is in the way (or the swimmer is through it).
 */
const throughTunnel = (level: Level, pool: Water, from: Point, goal: { x: number; z: number }): { x: number; y: number; z: number } | null => {
  for (const arch of level.solids) {
    // Water under it, rock over it.
    // A floating boom is no tunnel: a swimmer passes under it anywhere along it.
    if (arch.shape !== 'box' || arch.gone || arch.noClimb || arch.motion || arch.bottom >= pool.surface || arch.bottom <= pool.floor) continue;
    for (const axis of ['x', 'z'] as const) {
      const half = axis === 'x' ? arch.halfX : arch.halfZ;
      const middle = axis === 'x' ? arch.x : arch.z;
      const goalSide = Math.sign((axis === 'x' ? goal.x : goal.z) - middle);
      // How far along the tunnel the swimmer and the goal are, toward the goal.
      const swimmerAlong = ((axis === 'x' ? from.x : from.z) - middle) * goalSide;
      const goalAlong = ((axis === 'x' ? goal.x : goal.z) - middle) * goalSide;
      if (goalSide === 0 || goalAlong < half || swimmerAlong >= half) continue;
      const mouth = (along: number): { x: number; z: number } => (axis === 'x' ? { x: middle + along * goalSide, z: arch.z } : { x: arch.x, z: middle + along * goalSide });
      const near = mouth(-(half + SWIM_GUIDE.outside));
      const far = mouth(half + SWIM_GUIDE.outside);
      const y = Math.max(pool.floor + 0.5, arch.bottom - SWIM_GUIDE.underRoof);
      // Both mouths open onto water, not into more rock: a pocket off a tunnel is no way through.
      const open = (p: { x: number; z: number }): boolean => !level.solids.some((s) => s !== arch && !s.gone && s.bottom < y && s.top > y && inside(s, p.x, p.z));
      if (!open(near) || !open(far)) continue;
      // Not yet at the mouth: make for it. At it or inside: make for the far end.
      const atMouth = swimmerAlong > -(half + SWIM_GUIDE.outside) - 0.6 && inside(arch, from.x, from.z, SWIM_GUIDE.outside + 0.6);
      return { ...(atMouth ? far : near), y };
    }
  }
  return null;
};

/**
 * Where a swimmer in `pool` should head: the way through a tunnel that stands
 * between them and the next place on the route, or else the nearest edge of
 * that place, just under the surface. Null when there is nowhere to send them.
 */
export const swimTarget = (level: Level, lastStood: string | null, pool: Water, swimmer: Point): SwimTarget | null => {
  const next = nextOnRoute(level, lastStood);
  if (!next) return null;
  const edge = nearestEdge(next, swimmer.x, swimmer.z);
  const tunnel = throughTunnel(level, pool, swimmer, edge);
  if (tunnel) return { ...tunnel, kind: 'through', to: next.id };
  return { x: edge.x, y: Math.min(pool.surface, next.top) - SWIM_GUIDE.underSurface, z: edge.z, kind: 'out', to: next.id };
};

/**
 * The arrow that points at a beacon off the screen. `view` is the beacon as
 * the camera sees it: x to the right, y up, and `ahead` positive in front of
 * the camera; `screen` is where it lands on the screen (-1 to 1 each way)
 * when it is in front. Returns where the arrow sits (-1 to 1 each way) and
 * which way it points (radians, 0 to the right, turning up), or null when the
 * beacon is in view.
 */
export const guideArrow = (view: { x: number; y: number; ahead: number }, screen: { x: number; y: number }): { x: number; y: number; angle: number } | null => {
  const behind = view.ahead <= 0;
  if (!behind && Math.abs(screen.x) <= SWIM_GUIDE.inView && Math.abs(screen.y) <= SWIM_GUIDE.inView) return null;
  // In front, it points where the beacon left the screen. Behind, it points the way to turn: to its side, never up the middle.
  let dx = behind ? view.x : screen.x;
  let dy = behind ? view.y * 0.5 : screen.y;
  if (behind && Math.abs(dx) < 1e-3) dx = 1;
  const long = Math.hypot(dx, dy) || 1;
  dx /= long;
  dy /= long;
  const reach = SWIM_GUIDE.arrowAt / Math.max(Math.abs(dx), Math.abs(dy));
  return { x: dx * reach, y: dy * reach, angle: Math.atan2(dy, dx) };
};
