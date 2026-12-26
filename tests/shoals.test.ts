// The shoals to see underwater (src/view/shoal-spots.ts): in every pool of the
// lake, clear of everything, never on the way through, and never like the
// fishing water's own fish, which are more and bigger. They are scenery: the
// rules know nothing of them.

import { readFileSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../src/game/difficulty';
import { SPECIES } from '../src/game/fishing';
import { buildLake } from '../src/levels/cocolalla/layout';
import { LEVELS } from '../src/levels/index';
import { SHOAL, clearRound, fishAt, giveWay, shoalsOf } from '../src/view/shoal-spots';

describe.each(DIFFICULTIES)('the shoals of the lake on %s', (difficulty) => {
  const level = buildLake(difficulty);
  const shoals = shoalsOf(level);
  const pools = level.water!;
  /** Every place any fish ever is, a swimmer at its tail or not. */
  const everywhere = shoals.flatMap((shoal) =>
    shoal.fish.flatMap((fish) =>
      Array.from({ length: 60 }, (_, i) => {
        const at = fishAt(shoal, fish, i * 0.21);
        return { shoal, fish, ...at };
      }),
    ),
  );

  it('there is one in every pool a hero can dive in, five or six fish in each, always the same', () => {
    for (const pool of pools) expect(shoals.some((shoal) => shoal.pool === pool.id), pool.id).toBe(true);
    for (const shoal of shoals) {
      expect(shoal.fish.length).toBeGreaterThanOrEqual(SHOAL.least);
      expect(shoal.fish.length).toBeLessThanOrEqual(SHOAL.most);
    }
    expect(shoalsOf(level)).toEqual(shoals);
  });

  it('no fish ever touches rock, post, log, reef or shore, even giving way to a swimmer', () => {
    const touching = everywhere.filter(({ shoal, fish, x, z }) => Math.hypot(x - shoal.x, z - shoal.z) > SHOAL.far + 1e-6 || clearRound(level, { x, z }) <= SHOAL.shy + fish.long / 2);
    expect(touching.map(({ shoal, x, z }) => `${shoal.pool} at ${x.toFixed(1)}, ${z.toFixed(1)}`)).toEqual([]);
  });

  it('they keep under the surface and off the bed', () => {
    for (const { shoal, fish, y } of everywhere) {
      const pool = pools.find((each) => each.id === shoal.pool)!;
      expect(y + fish.long / 2).toBeLessThan(pool.surface - 0.7);
      expect(y - fish.long / 2).toBeGreaterThan(pool.floor + 0.4);
    }
  });

  it('they are never on the way through, nor over anything to pick up', () => {
    const stops = level.route.map((id) => level.solids.find((s) => s.id === id)).filter((s) => s !== undefined);
    let nearestWay = Infinity;
    let nearestPickup = Infinity;
    for (const { x, z } of everywhere) {
      for (let i = 1; i < stops.length; i += 1) {
        const [a, b] = [stops[i - 1], stops[i]];
        const [lx, lz] = [b.x - a.x, b.z - a.z];
        const t = Math.max(0, Math.min(1, ((x - a.x) * lx + (z - a.z) * lz) / (lx * lx + lz * lz)));
        nearestWay = Math.min(nearestWay, Math.hypot(x - a.x - lx * t, z - a.z - lz * t));
      }
      for (const each of level.pickups ?? []) nearestPickup = Math.min(nearestPickup, Math.hypot(x - each.x, z - each.z));
    }
    expect(nearestWay).toBeGreaterThan(1.9);
    expect(nearestPickup).toBeGreaterThan(0.95);
  });

  it('the fishing water keeps the most fish and the biggest, and none of these is in it, near the pike or near Walblum', () => {
    const { fishing, pike, rescue } = level;
    const theirs = SPECIES.reduce((sum, species) => sum + fishing!.numbers.species[species].count, 0);
    // No two shoals are in sight of each other, so this is all a swimmer sees at once.
    for (const shoal of shoals) for (const other of shoals) if (other !== shoal) expect(Math.hypot(shoal.x - other.x, shoal.z - other.z)).toBeGreaterThanOrEqual(SHOAL.apart);
    expect(SHOAL.most).toBeLessThan(theirs);
    // The middling ones there are drawn three times their real length (src/view/fishing.ts).
    for (const kind of ['perch', 'bass', 'trout'] as const) {
      const [small, big] = fishing!.numbers.species[kind].size;
      expect(SHOAL.long[kind][1], kind).toBeLessThan((((small + big) / 2) * 3) / 100);
    }
    for (const { x, z, fish } of everywhere) {
      expect(['perch', 'bass', 'trout']).toContain(fish.kind);
      const out = (x - fishing!.x) * fishing!.ahead.x + (z - fishing!.z) * fishing!.ahead.z;
      const across = Math.abs((x - fishing!.x) * fishing!.ahead.z - (z - fishing!.z) * fishing!.ahead.x);
      expect(out > -5 && out < fishing!.far + 5 && across < fishing!.halfWidth + 4).toBe(false);
      expect(Math.hypot(x - pike!.home.x, z - pike!.home.z)).toBeGreaterThan(pike!.circle + 6);
      for (const at of [rescue!.log, rescue!.climbAt, rescue!.waitAt]) expect(Math.hypot(x - at.x, z - at.z)).toBeGreaterThan(5);
    }
  });
});

it('a fish gives way to a swimmer, away from them, and no further than it has room for', () => {
  expect(giveWay({ x: 0, z: 0 }, { x: 0, z: SHOAL.shyWithin + 1 })).toEqual({ x: 0, z: 0 });
  const aside = giveWay({ x: 1, z: 0 }, { x: 0, z: 0 });
  expect(aside.x).toBeGreaterThan(0.3);
  expect(aside.z).toBeCloseTo(0);
  for (let gap = 0; gap < 4; gap += 0.1) expect(Math.hypot(...Object.values(giveWay({ x: gap, z: 0 }, { x: 0, z: 0 })))).toBeLessThanOrEqual(SHOAL.shy);
});

it('a level with no water has none', () => {
  for (const entry of LEVELS) if (!entry.build('normal').water?.length) expect(shoalsOf(entry.build('normal'))).toEqual([]);
});

it('their model is small and light: a whole shoal is drawn for less than two of the jetty\'s fish and a pike', async () => {
  const path = 'assets/fish/shoal.glb';
  expect(statSync(path).size).toBeLessThan(250 * 1024);
  const document = await new NodeIO().readBinary(new Uint8Array(readFileSync(path)));
  const meshes = document.getRoot().listMeshes();
  expect(meshes.map((mesh) => mesh.getName()).sort()).toEqual(['bass', 'perch', 'trout']);
  for (const mesh of meshes) {
    const [primitive] = mesh.listPrimitives();
    expect(primitive.getIndices()!.getCount() / 3).toBeLessThanOrEqual(1600);
    // Nose to +z, a metre long, about its own middle: the drawing counts on it.
    expect(primitive.getAttribute('POSITION')!.getMax([])[2]).toBeCloseTo(0.5, 1);
    expect(primitive.getAttribute('POSITION')!.getMin([])[2]).toBeCloseTo(-0.5, 1);
  }
});
