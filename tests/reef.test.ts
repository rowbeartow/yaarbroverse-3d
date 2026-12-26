// What holds a swimmer back at the lake (src/game/reef.ts and swim.ts). The
// owner's word (2026-12-24): a barrier that cannot be seen makes it hard to
// tell where you can go. So wherever the swimming stops there is something
// standing there, no gap in it lets a swimmer past a section, and a pier's
// legs are solid.

import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../src/game/difficulty';
import { Game, IDLE } from '../src/game/game';
import { MOVE, STEP } from '../src/game/hero';
import type { Level, Solid } from '../src/game/level';
import { NO_WAY_THROUGH, reefAlong, slideRound, touchesPillar } from '../src/game/reef';
import { SWIM, keepInWater } from '../src/game/swim';
import { LAKE_DIFFICULTY } from '../src/levels/cocolalla/difficulty';
import { buildLake } from '../src/levels/cocolalla/layout';

const byId = (level: Level, id: string): Solid => level.solids.find((s) => s.id === id)!;
/** How far (x, z) is from a solid's side, seen from above: less than 0 inside it. */
const away = (s: Solid, x: number, z: number): number =>
  s.shape === 'round' ? Math.hypot(x - s.x, z - s.z) - s.halfX : Math.max(Math.abs(x - s.x) - s.halfX, Math.abs(z - s.z) - s.halfZ);

/** The lake as swimmers have it: which places their middle can be, on a fine grid, and which of those join up. */
const swimmable = (level: Level): { at: (x: number, z: number) => number } => {
  const cell = 0.2;
  const pools = level.water!;
  const minX = Math.min(...pools.map((w) => w.minX));
  const minZ = Math.min(...pools.map((w) => w.minZ));
  const wide = Math.ceil((Math.max(...pools.map((w) => w.maxX)) - minX) / cell);
  const long = Math.ceil((Math.max(...pools.map((w) => w.maxZ)) - minZ) / cell);
  // Land and rock that stand from the bed up. What floats, or has a way under it, does not hold anybody.
  const walls = level.solids.filter((s) => s.bottom <= pools[0].floor && s.motion === undefined);
  const rocks = level.pillars!.filter((p) => p.kind === 'rock');
  const open = new Uint8Array(wide * long);
  for (let k = 0; k < long; k += 1) {
    for (let i = 0; i < wide; i += 1) {
      const x = minX + (i + 0.5) * cell;
      const z = minZ + (k + 0.5) * cell;
      const pool = pools.find((w) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ);
      if (!pool) continue;
      const kept = keepInWater(pools, pool, x, z, SWIM.radius);
      if (Math.abs(kept.x - x) > 1e-6 || Math.abs(kept.z - z) > 1e-6) continue;
      if (walls.some((s) => away(s, x, z) < SWIM.radius) || rocks.some((p) => touchesPillar(p, x, z, SWIM.radius))) continue;
      open[k * wide + i] = 1;
    }
  }
  const part = new Int32Array(wide * long);
  let parts = 0;
  for (let from = 0; from < open.length; from += 1) {
    if (!open[from] || part[from]) continue;
    parts += 1;
    const queue = [from];
    part[from] = parts;
    while (queue.length) {
      const here = queue.pop()!;
      const i = here % wide;
      for (const next of [i > 0 ? here - 1 : -1, i < wide - 1 ? here + 1 : -1, here - wide, here + wide]) {
        if (next < 0 || next >= open.length || !open[next] || part[next]) continue;
        part[next] = parts;
        queue.push(next);
      }
    }
  }
  return { at: (x, z) => part[Math.floor((z - minZ) / cell) * wide + Math.floor((x - minX) / cell)] };
};

describe.each(DIFFICULTIES)('the edges of the lake on %s', (difficulty) => {
  const level = buildLake(difficulty);
  const pools = level.water!;

  it('no swimmer gets past a section: every stretch of water is closed off by land, rock or a reef', () => {
    const map = swimmable(level);
    const middle = (id: string, at: string, dx: number, dz: number): number => {
      const s = byId(level, at);
      const part = map.at(s.x + dx, s.z + dz);
      expect(part, `${id}: a place to swim`).toBeGreaterThan(0);
      return part;
    };
    const parts = {
      shore: middle('shore', 'boulder-2', 0, -byId(level, 'boulder-2').halfX - 1.5),
      channel: middle('channel', 'mid-rock', 5, 0),
      cove: middle('cove', 'stack', 0, 5),
      logs: middle('logs', 'step-1', 0, 4),
      open: middle('open', 'reed-bar', 4, -9),
      tunnel: middle('tunnel', 'reed-bar', -9, 0),
      pier: middle('pier', 'pike-log', 0, -8),
    };
    // The way from each stretch to the next is over something, but for the last: the dive through the rocky point comes
    // out in the pier's water, where the posts are.
    const { tunnel, ...rest } = parts;
    expect(new Set(Object.values(rest)).size, JSON.stringify(parts)).toBe(6);
    expect(tunnel).toBe(parts.pier);
  });

  it('wherever the water ends there is something to see: the shore, a rock face or a reef', () => {
    const shoreX = [Math.min(...pools.map((w) => w.minX)), Math.max(...pools.map((w) => w.maxX))];
    const shoreZ = Math.max(...pools.map((w) => w.maxZ));
    const rocks = level.pillars!.filter((p) => p.kind === 'rock');
    const bare: string[] = [];
    for (const w of pools) {
      const edges: Array<[number, number, number, number]> = [
        [w.minX, w.minZ, w.maxX, w.minZ], [w.minX, w.maxZ, w.maxX, w.maxZ], [w.minX, w.minZ, w.minX, w.maxZ], [w.maxX, w.minZ, w.maxX, w.maxZ],
      ];
      for (const [x0, z0, x1, z1] of edges) {
        // The outer sides are the shore itself, drawn at the edge.
        if ((x0 === x1 && shoreX.includes(x0)) || (z0 === z1 && z0 === shoreZ)) continue;
        const long = Math.hypot(x1 - x0, z1 - z0);
        for (let t = 0; t <= long; t += 0.25) {
          const x = x0 + ((x1 - x0) * t) / long;
          const z = z0 + ((z1 - z0) * t) / long;
          // Held here? Not where the next pool's water carries on.
          const kept = keepInWater(pools, w, x, z, SWIM.radius);
          // In the corner of the shore it is the shore.
          if (shoreX.some((edge) => Math.abs(edge - x) < SWIM.radius + 0.01)) continue;
          if (Math.abs(kept.x - x) < 1e-6 && Math.abs(kept.z - z) < 1e-6) continue;
          const nearest = Math.min(...rocks.map((p) => Math.hypot(kept.x - p.x, kept.z - p.z) - p.radius), ...level.solids.filter((s) => s.bottom < w.floor && !s.motion).map((s) => away(s, kept.x, kept.z)));
          if (nearest - SWIM.radius > 0.8) bare.push(`${w.id} at ${x.toFixed(1)}, ${z.toFixed(1)}: ${nearest.toFixed(1)} m`);
        }
      }
    }
    expect(bare.join('\n')).toBe('');
  });

  it('a reef cannot be jumped over or stood on, from anywhere beside one', () => {
    const north = Math.min(...pools.map((w) => w.minZ));
    for (const [from, moveX, moveZ] of [['gravel-bar', 0, -1], ['leaf-log', 0, -1], ['dock', 1, 0], ['headland', 0, -1], ['reed-bar', 0, -1]] as const) {
      const game = new Game(level, difficulty, 'Yaarbro');
      for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
      game.startOn(from);
      const rocks = game.level.pillars!.filter((p) => p.kind === 'rock');
      let held = false;
      for (let i = 0; i < 8 / STEP; i += 1) {
        game.protectedFor = 10;
        // A running jump at the edge, and a hop at anything after it.
        held = game.grounded ? !held : game.vy > 0;
        game.step({ ...IDLE, moveX, moveZ, jump: held });
        expect(game.z, from).toBeGreaterThan(north - 2);
        if (game.grounded) expect(game.groundId, from).not.toBeNull();
        // Never inside a rock.
        if (!game.swimming) for (const p of rocks) if (game.y < p.top) expect(Math.hypot(game.x - p.x, game.z - p.z), from).toBeGreaterThan(p.radius + MOVE.bodyRadius - 0.35);
      }
      expect(game.falls, from).toBe(0);
    }
  });

  it('no reef rock stands on land, on a deck or in the way of a jump on the route', () => {
    const rocks = level.pillars!.filter((p) => p.kind === 'rock');
    const footing = level.solids.filter((s) => s.kind === 'deck' || (s.motion !== undefined && s.motion.kind !== 'lower') || (s.kind === 'boulder' && level.route.includes(s.id)));
    for (const s of footing) for (const p of rocks) expect(away(s, p.x, p.z) - p.radius, `${s.id} and a rock at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThan(0.1);
    // Nor in the second boom's gap, where a swimmer goes round it.
    const boom = level.solids.filter((s) => s.id.startsWith('boom-2-'));
    const end = Math.min(...boom.map((s) => s.x - s.halfX));
    for (const p of rocks) if (Math.abs(p.z - boom[0].z) < 3 && p.x < end) expect(end - p.x - p.radius).toBeGreaterThan(LAKE_DIFFICULTY[difficulty].boomGap - 0.3);
  });

  it("the pier's legs are solid to a swimmer at any depth, there is room to swim between them, and no two catch one", () => {
    const legs = level.pillars!.filter((p) => p.kind === 'leg');
    expect(legs.length).toBeGreaterThan(20);
    for (const a of legs) for (const b of legs) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius).toBeGreaterThan(SWIM.radius * 2 + 0.2);
    const corner = legs.find((p) => away(byId(level, 'dock'), p.x, p.z) < 0 && p.z < byId(level, 'dock').z && p.x > byId(level, 'dock').x + 2)!;
    for (const under of [false, true]) {
      const game = new Game(level, difficulty, 'Yaarbro');
      Object.assign(game, { x: corner.x + 0.02, z: corner.z - 3, y: under ? -2.4 : -SWIM.float, grounded: false, groundId: null, swimming: true, waterId: 'pier-water', under });
      let nearest = Infinity;
      for (let i = 0; i < 5 / STEP; i += 1) {
        game.step({ ...IDLE, moveZ: 1, move: under });
        nearest = Math.min(nearest, Math.hypot(game.x - corner.x, game.z - corner.z));
      }
      // Never through it, and never stuck on it: round it and on.
      expect(nearest).toBeGreaterThan(corner.radius + SWIM.radius - 0.02);
      expect(game.z).toBeGreaterThan(corner.z + 1);
    }
  });

  it('the way up to the dock is the posts: its steps hang folded, out of reach, until the landing is reached, and then stay down', () => {
    const steps = level.solids.filter((s) => s.motion?.kind === 'lower');
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.map((s) => s.id).every((id) => id.startsWith('dock-step-'))).toBe(true);
    const beside = (game: Game): void => {
      const s = byId(game.level, 'dock-step-1');
      Object.assign(game, { x: s.x, z: s.z + s.halfZ + 0.6, y: -SWIM.float, vx: 0, vy: 0, vz: 0, grounded: false, groundId: null, swimming: true, waterId: 'pier-water', under: false });
    };
    const climb = (game: Game): string | null => {
      for (let i = 0; i < 3 / STEP; i += 1) {
        game.step({ ...IDLE, moveZ: -1, jump: i % 20 < 10 });
        if (game.grounded && game.groundId) return game.groundId;
      }
      return null;
    };
    const game = new Game(level, difficulty, 'Yaarbro');
    beside(game);
    expect(climb(game)).toBeNull();
    // Up the posts once...
    game.startOn('landing');
    const told = [];
    for (let i = 0; i < 2 / STEP; i += 1) {
      game.step(IDLE);
      told.push(...game.events.filter((event) => event.type === 'piece' && event.kind === 'lower'));
    }
    expect(told.length).toBe(steps.length * 2);
    // ...and from then on they are a way out, even after a setback.
    beside(game);
    expect(climb(game)).toBe('dock-step-1');
    // Another game of the same level starts with them folded.
    const again = new Game(level, difficulty, 'Yaarbro');
    beside(again);
    expect(climb(again)).toBeNull();
  });
});

describe('a reef', () => {
  it('has no gap a swimmer fits through, whatever its seed, its line or its bend', () => {
    for (let seed = 1; seed < 60; seed += 1) {
      const rocks = reefAlong({ x: 0, z: 0 }, { x: 0, z: -40 }, 0, seed, seed % 2 ? { x: 1, z: 0 } : undefined, (seed % 5) * 0.5);
      for (let i = 1; i < rocks.length; i += 1) {
        const [a, b] = [rocks[i - 1], rocks[i]];
        expect(Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius).toBeLessThan(NO_WAY_THROUGH * 0.5);
      }
      // It reaches both ends of its line.
      expect(rocks[0].z + rocks[0].radius).toBeGreaterThan(0);
      expect(rocks[rocks.length - 1].z - rocks[rocks.length - 1].radius).toBeLessThanOrEqual(-40);
    }
  });

  it('turns a swimmer aside, and leaves one wedged between two rocks where they were', () => {
    const rock = { kind: 'rock' as const, x: 0, z: 0, radius: 1, top: 2 };
    const beside = slideRound([rock], 1.5, 0.1, 1.2, 0.1, 0.4);
    expect(Math.hypot(beside.x, beside.z)).toBeCloseTo(1.4, 2);
    expect(beside.bumped).toBe(rock);
    const two = [rock, { ...rock, x: 2.2 }];
    expect(slideRound(two, 1.1, 2, 1.1, 0.4, 0.4)).toMatchObject({ x: 1.1 });
    expect(slideRound([], 0, 0, 3, 4, 0.4)).toMatchObject({ x: 3, z: 4, bumped: null });
  });
});

