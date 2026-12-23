// Where a swimmer underwater is sent, and the arrow that points there
// (src/view/swim-guide.ts).

import { describe, expect, it } from 'vitest';
import { buildLake } from '../src/levels/cocolalla/layout';
import { SWIM_GUIDE, guideArrow, nextOnRoute, swimTarget } from '../src/view/swim-guide';
import { insideSolid } from '../src/view/water';

const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;

describe('where a swimmer is sent', () => {
  it('the next place on the route, after the solid last stood on', () => {
    const level = buildLake('normal');
    expect(nextOnRoute(level, 'gravel-bar')?.id).toBe('reed-bar');
    expect(nextOnRoute(level, 'reed-bar')?.id).toBe('cove-beach');
    expect(nextOnRoute(level, 'no-such-place')).toBeNull();
  });

  it.each(DIFFICULTIES)('on %s in the Open Water: the near edge of the reed bar, just under the surface', (difficulty) => {
    const level = buildLake(difficulty);
    const pool = level.water!.find((w) => w.id === 'open-water')!;
    const bar = level.solids.find((s) => s.id === 'reed-bar')!;
    const swimmer = { x: (pool.minX + pool.maxX) / 2, y: pool.floor + 1, z: (pool.minZ + pool.maxZ) / 2 };
    const target = swimTarget(level, 'gravel-bar', pool, swimmer)!;
    expect(target.kind).toBe('out');
    expect(target.to).toBe('reed-bar');
    expect(Math.abs(target.x - bar.x)).toBeLessThanOrEqual(bar.halfX + 1e-6);
    expect(Math.abs(target.z - bar.z)).toBeLessThanOrEqual(bar.halfZ + 1e-6);
    expect(target.y).toBeCloseTo(pool.surface - SWIM_GUIDE.underSurface, 6);
  });

  it.each(DIFFICULTIES)('on %s at the Rock Tunnel: the mouth of the tunnel, then its far end, then the cove beach; never the dead-end pocket', (difficulty) => {
    const level = buildLake(difficulty);
    const pool = level.water!.find((w) => w.id === 'tunnel-water')!;
    const rock = level.solids.find((s) => s.id === 'rock-tunnel')!;
    const bar = level.solids.find((s) => s.id === 'reed-bar')!;
    const beach = level.solids.find((s) => s.id === 'cove-beach')!;
    // Which way the tunnel runs: from the reed bar's side to the beach's.
    const toward = Math.sign(beach.x - rock.x);
    const y = pool.floor + 1;
    // Off the reed bar, to one side of the tunnel's line: sent to the mouth on this side, under the roof, in open water.
    const before = swimTarget(level, 'reed-bar', pool, { x: bar.x + toward * (bar.halfX + 1), y, z: rock.z + 2 })!;
    expect(before.kind).toBe('through');
    expect(before.z).toBeCloseTo(rock.z, 6);
    expect((before.x - rock.x) * toward).toBeCloseTo(-(rock.halfX + SWIM_GUIDE.outside), 6);
    expect(before.y).toBeLessThan(rock.bottom);
    expect(insideSolid(level.solids, before.x, before.y, before.z, 0)).toBe(false);
    // Inside the tunnel: sent to its far end.
    const within = swimTarget(level, 'reed-bar', pool, { x: rock.x, y: before.y, z: rock.z })!;
    expect(within.kind).toBe('through');
    expect((within.x - rock.x) * toward).toBeCloseTo(rock.halfX + SWIM_GUIDE.outside, 6);
    expect(insideSolid(level.solids, within.x, within.y, within.z, 0)).toBe(false);
    // Through it: the beach, and the way up.
    const after = swimTarget(level, 'reed-bar', pool, { x: rock.x + toward * (rock.halfX + 2), y, z: rock.z })!;
    expect(after).toMatchObject({ kind: 'out', to: 'cove-beach' });
    // In the pocket off the tunnel (Normal and Hard), still sent along the tunnel.
    const pocket = level.solids.find((s) => s.id === 'rock-pocket-roof');
    if (pocket) {
      const lost = swimTarget(level, 'reed-bar', pool, { x: pocket.x, y: before.y, z: pocket.z })!;
      expect(lost.kind).toBe('through');
      expect(lost.z).toBeCloseTo(rock.z, 6);
    }
  });

  it('the whole way through the tunnel, swimming at each beacon in turn gets there without touching rock', () => {
    for (const difficulty of DIFFICULTIES) {
      const level = buildLake(difficulty);
      const pool = level.water!.find((w) => w.id === 'tunnel-water')!;
      const bar = level.solids.find((s) => s.id === 'reed-bar')!;
      const beach = level.solids.find((s) => s.id === 'cove-beach')!;
      const rock = level.solids.find((s) => s.id === 'rock-tunnel')!;
      const toward = Math.sign(beach.x - rock.x);
      const at = { x: bar.x + toward * (bar.halfX + 0.8), y: pool.floor + 1.2, z: bar.z + 1.5 };
      let arrived = false;
      for (let step = 0; step < 4000 && !arrived; step += 1) {
        const target = swimTarget(level, 'reed-bar', pool, at)!;
        const d = { x: target.x - at.x, y: target.y - at.y, z: target.z - at.z };
        const far = Math.hypot(d.x, d.y, d.z);
        if (target.kind === 'out' && far < 0.6) arrived = true;
        const pace = Math.min(0.05, far);
        at.x += (d.x / (far || 1)) * pace;
        at.y += (d.y / (far || 1)) * pace;
        at.z += (d.z / (far || 1)) * pace;
        const blockers = level.solids.filter((s) => s.id !== 'cove-beach' && s.id !== 'reed-bar');
        expect(insideSolid(blockers, at.x, at.y, at.z, -0.05), `${difficulty} step ${step}`).toBe(false);
      }
      expect(arrived, difficulty).toBe(true);
    }
  });
});

describe('the arrow to a beacon off the screen', () => {
  it('is not shown while the beacon is in view', () => {
    expect(guideArrow({ x: 1, y: 0, ahead: 10 }, { x: 0.3, y: -0.2 })).toBeNull();
  });

  it('sits toward the edge the beacon left by, pointing at it', () => {
    const right = guideArrow({ x: 20, y: 0, ahead: 5 }, { x: 2.4, y: 0 })!;
    expect(right.x).toBeCloseTo(SWIM_GUIDE.arrowAt, 6);
    expect(right.y).toBeCloseTo(0, 6);
    expect(right.angle).toBeCloseTo(0, 6);
    const up = guideArrow({ x: 0, y: 20, ahead: 5 }, { x: 0, y: 3 })!;
    expect(up.y).toBeCloseTo(SWIM_GUIDE.arrowAt, 6);
    expect(up.angle).toBeCloseTo(Math.PI / 2, 6);
  });

  it('behind the swimmer, it points to the side to turn to, never up the middle', () => {
    const behindLeft = guideArrow({ x: -3, y: 0.5, ahead: -10 }, { x: 0.2, y: 0 })!;
    expect(behindLeft.x).toBeLessThan(-0.5);
    const dead = guideArrow({ x: 0, y: 0, ahead: -10 }, { x: 0, y: 0 })!;
    expect(Math.abs(dead.x)).toBeGreaterThan(0.5);
  });

  it('always sits inside the screen', () => {
    for (let i = 0; i < 200; i += 1) {
      const angle = (i / 200) * Math.PI * 2;
      const arrow = guideArrow({ x: Math.cos(angle) * 9, y: Math.sin(angle) * 9, ahead: i % 2 ? 4 : -4 }, { x: Math.cos(angle) * 3, y: Math.sin(angle) * 3 })!;
      expect(Math.max(Math.abs(arrow.x), Math.abs(arrow.y))).toBeLessThanOrEqual(SWIM_GUIDE.arrowAt + 1e-9);
    }
  });
});
