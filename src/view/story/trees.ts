// The storybook forest's trees: firs in full skirts of boughs, and the old
// cedars, with trunks like twisted rope, roots that grip the ground, long limbs
// and lichen hanging from them. One unit is one metre.

import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noise, seeded, smooth } from '../noise';
import { Leaves } from './leaves';
import { sheet } from './sheet';
import type { Sprig } from './foliage-sheet';

const TAU = Math.PI * 2;

/** Adds a bough to a tree: out from (x, y, z) toward `turn`, sagging, its tip lifting again. */
export const bough = (
  leaves: Leaves,
  at: { x: number; y: number; z: number },
  turn: number,
  long: number,
  options: { wide: number; drop: number; lift: number; picture: Sprig; light: number; steps?: number; mirror?: boolean; fold?: number; up?: number },
): void => {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  leaves.add({
    picture: options.picture,
    mirror: options.mirror,
    from: 0.03,
    steps: options.steps ?? 3,
    fold: options.fold ?? 0.22,
    side: { x: -sin, z: cos },
    path: (along) => ({
      x: at.x + cos * long * along * (1 - 0.06 * along),
      y: at.y - options.drop * long * along ** 1.25 + options.lift * long * along ** 4,
      z: at.z + sin * long * along * (1 - 0.06 * along),
      half: long * options.wide * 0.5,
    }),
    // Lit as part of a round tree, not as a flat board: outward, and up.
    normal: (along, across) => ({ x: cos * (0.5 + 0.35 * along) - sin * across * 0.35, y: options.up ?? 0.75, z: sin * (0.5 + 0.35 * along) + cos * across * 0.35 }),
    light: (along) => options.light * (0.3 + 0.7 * smooth(0, 0.75, along)),
    sway: (along) => along * along * Math.min(1.4, long * 0.4),
  });
};

/**
 * A fir's boughs, for a tree `tall` metres high standing at the origin. Skirts
 * of boughs from `bare` (a share of its height) to the tip, each skirt a little
 * shorter and turned from the last, with gaps the light gets through.
 */
export const firLeaves = (seed: number, tall: number, reach: number, bare: number, skirts: number, fullest: number, picture: Sprig = 'fir', steps = 3): BufferGeometry => {
  const random = seeded(seed);
  const leaves = new Leaves();
  for (let s = 0; s < skirts; s += 1) {
    const share = s / (skirts - 1);
    const height = bare + (0.985 - bare) * share ** 0.92;
    const y = tall * height;
    const wide = reach * (1 - share) ** 0.82 * (0.9 + 0.2 * random()) + 0.35;
    const count = Math.max(4, Math.round(fullest * (0.42 + 0.58 * (1 - share))));
    const start = random() * TAU;
    for (let k = 0; k < count; k += 1) {
      const turn = start + ((k + (random() - 0.5) * 0.6) / count) * TAU;
      const long = wide * (0.78 + 0.4 * random());
      bough(leaves, { x: 0, y: y + (random() - 0.5) * (tall / skirts) * 0.7, z: 0 }, turn, long, {
        wide: Math.min(0.85, 0.5 + 1.4 / count),
        drop: 0.62 - 0.3 * share + 0.12 * random(),
        lift: 0.2,
        picture,
        mirror: random() < 0.5,
        light: 0.34 + 0.66 * share ** 0.8,
        steps,
        fold: 0.26,
      });
    }
  }
  // The leader, standing up at the very top.
  for (let k = 0; k < 3; k += 1) {
    const turn = (k / 3) * TAU;
    leaves.add({
      picture,
      from: 0.45,
      steps: 1,
      side: { x: -Math.sin(turn), z: Math.cos(turn) },
      path: (along) => ({ x: 0, y: tall * (0.95 + 0.09 * along), z: 0, half: tall * 0.02 + 0.12 }),
      normal: () => ({ x: Math.cos(turn) * 0.4, y: 0.8, z: Math.sin(turn) * 0.4 }),
      light: () => 1,
      sway: (along) => along,
    });
  }
  return leaves.build();
};

/** A straight trunk one unit tall and one in radius at the foot, for the firs. */
export const firTrunk = (sides = 7): BufferGeometry =>
  sheet(
    4,
    sides,
    (across, down, point) => {
      const angle = across * TAU;
      const share = down ** 0.7;
      const flare = 1 + 0.9 * smooth(0.86, 1, down) ** 2 * (1 + 0.4 * Math.sin(angle * 4));
      const radius = (0.1 + 0.9 * share) * flare;
      point.x = Math.cos(angle) * radius;
      point.y = 1 - down;
      point.z = Math.sin(angle) * radius;
      point.s = Math.round(1) * across;
      point.t = down * 6;
      point.light = 0.5 + 0.35 * down;
      point.moss = smooth(0.5, 0.85, noise(Math.cos(angle) * 1.4 + 3, down * 6, Math.sin(angle) * 1.4)) * 0.8;
    },
    { closed: true },
  );

export interface CedarShape {
  trunk: BufferGeometry;
  leaves: BufferGeometry;
  hanging: BufferGeometry;
}

/**
 * How far the outside of a rope-barked trunk is from its middle, `angle` round
 * and `height` metres up, for a trunk `radius` across at its waist. The ropes
 * wander round it as they climb, and near the ground they spread into roots.
 */
export const ropeTrunk = (seed: number, radius: number, ropes: number, twist: number) => (angle: number, height: number): { out: number; groove: number } => {
  const turned = angle + twist * height + 0.28 * Math.sin(height * 0.35 + seed) + 0.12 * Math.sin(height * 0.9 + angle * 2 + seed * 3);
  const rope = Math.abs(Math.sin((turned * ropes) / 2));
  const fine = Math.abs(Math.sin((turned * ropes * 2 + Math.sin(height * 0.7 + seed)) / 2 + 0.6));
  const swell = 1 + 0.05 * Math.sin(angle * 2 + seed) + 0.04 * Math.sin(height * 0.5 + angle + seed);
  // The roots: every other rope carries on outward along the ground.
  const spread = Math.exp(-Math.max(0, height) * (0.95 / radius) * 1.15);
  const root = Math.max(0, Math.sin((turned * ropes) / 4 + seed)) ** 1.5;
  const out = radius * (swell * (0.9 + 0.13 * rope ** 0.7 + 0.035 * fine) + spread * (0.35 + 1.75 * root));
  return { out, groove: Math.min(1, 0.32 + 0.68 * rope ** 0.6 + 0.4 * spread * root) };
};

/**
 * An old cedar, its foot at the origin (with `sunk` metres of root below, for
 * sloping ground). Its limbs begin `clear` metres up, reach out, sag, and carry
 * sprays of boughs in clusters, with lichen hanging under them.
 */
export const cedar = (seed: number, radius: number, tall: number, clear: number, limbs: number, reach: number, detail = 1): CedarShape => {
  const random = seeded(seed * 7919);
  const shape = ropeTrunk(seed, radius, 11, 0.09);
  const sunk = 2.5;
  const lean = { x: (random() - 0.5) * 0.05, z: (random() - 0.5) * 0.04 };
  const at = (height: number): { x: number; z: number } => ({
    x: lean.x * height + 0.18 * Math.sin(height * 0.16 + seed),
    z: lean.z * height + 0.14 * Math.sin(height * 0.13 + seed * 2),
  });
  const thin = (height: number): number => 1 - 0.72 * smooth(clear * 0.5, tall, height);
  const trunk = sheet(
    Math.round((detail > 0.6 ? 26 : 12)),
    detail > 0.6 ? 44 : 22,
    (across, down, point) => {
      const angle = across * TAU;
      // Rows crowd toward the ground, where the roots are.
      const height = tall - (tall + sunk) * down ** 0.42;
      const { out, groove } = shape(angle, Math.max(height, 0));
      const r = out * thin(height);
      const middle = at(height);
      point.x = middle.x + Math.cos(angle) * r;
      point.y = height;
      point.z = middle.z + Math.sin(angle) * r;
      point.s = across * Math.max(2, Math.round((TAU * radius) / 2));
      point.t = -height / 2;
      point.light = groove * (0.55 + 0.45 * smooth(tall, clear * 0.8, height));
      const patch = noise(Math.cos(angle) * 1.3 + seed, height * 0.3, Math.sin(angle) * 1.3);
      point.moss = Math.max(smooth(3.2, 0.2, height) * smooth(0.25, 0.6, patch + 0.12), smooth(0.62, 0.82, patch) * 0.8);
    },
    { closed: true },
  );

  const leaves = new Leaves();
  const hanging = new Leaves();
  const wood: BufferGeometry[] = [trunk];
  for (let k = 0; k < limbs; k += 1) {
    const share = k / Math.max(1, limbs - 1);
    const height = clear + (tall - clear) * share ** 0.9 * 0.96;
    const turn = k * 2.39996 + seed + (random() - 0.5) * 0.5;
    const long = reach * (1 - 0.62 * share) * (0.75 + 0.45 * random());
    const thick = radius * thin(height) * 0.24 * (0.8 + 0.4 * random());
    const from = at(height);
    const start = radius * thin(height) * 0.75;
    const curl = (random() - 0.5) * 0.9;
    const rise = 0.25 + 0.35 * random();
    const limb = (along: number): { x: number; y: number; z: number; turn: number } => {
      const heading = turn + curl * along;
      const out = start + (long - start) * along;
      return {
        x: from.x + Math.cos(turn + curl * along * 0.5) * out,
        y: height + long * (rise * Math.sin(along * 2.2) * 0.35 - 0.24 * along * along),
        z: from.z + Math.sin(turn + curl * along * 0.5) * out,
        turn: heading,
      };
    };
    if (share < 0.9) {
      wood.push(
        sheet(
          detail > 0.6 ? 7 : 4,
          6,
          (across, down, point) => {
            const middle = limb(down);
            const r = thick * (1 - 0.8 * down) * (1 + 0.8 * smooth(0.18, 0, down));
            const angle = across * TAU;
            point.x = middle.x - Math.sin(middle.turn) * Math.cos(angle) * r;
            point.y = middle.y + Math.sin(angle) * r;
            point.z = middle.z + Math.cos(middle.turn) * Math.cos(angle) * r;
            point.s = across;
            point.t = down * long * 0.5;
            point.light = 0.5 + 0.3 * down;
            point.moss = Math.sin(angle) > 0.3 ? 0.75 : 0;
          },
          { closed: true },
        ),
      );
    }
    // Sprays along the outer part of the limb, to both sides and at its end.
    const sprays = Math.max(3, Math.round((detail > 0.6 ? 7 : 4) * (1 - 0.4 * share)));
    for (let j = 0; j < sprays; j += 1) {
      const along = 0.3 + (0.7 * j) / (sprays - 1);
      const place = limb(along);
      const last = j === sprays - 1;
      for (const hand of last ? [0] : [-1, 1]) {
        const size = long * (0.42 - 0.12 * along) * (0.85 + 0.35 * random()) + 0.7;
        bough(leaves, place, place.turn + hand * (0.95 - 0.3 * along) + (random() - 0.5) * 0.3, size, {
          wide: 0.62,
          drop: 0.34 + 0.22 * random(),
          lift: 0.14,
          picture: random() < 0.5 ? 'cedarA' : 'cedarB',
          mirror: random() < 0.5,
          light: 0.62 + 0.38 * Math.max(along, share),
          steps: 3,
          fold: 0.24,
          up: 0.85,
        });
      }
      if (random() < 0.5 && detail > 0.6) {
        const drape = 0.8 + 1.6 * random();
        const across = random() * TAU;
        hanging.add({
          picture: random() < 0.5 ? 'beardA' : 'beardB',
          steps: 2,
          side: { x: Math.cos(across), z: Math.sin(across) },
          // The picture hangs from its top, so its stem end is the bottom of the strip.
          path: (a) => ({ x: place.x, y: place.y - drape * (1 - a), z: place.z, half: 0.13 + drape * 0.07 }),
          normal: () => ({ x: Math.cos(place.turn) * 0.6, y: 0.5, z: Math.sin(place.turn) * 0.6 }),
          light: () => 0.85,
          sway: (a) => (1 - a) * 1.6,
        });
      }
    }
  }
  // Short dead limbs lower down, each with a beard of lichen and a sprig or two.
  if (detail > 0.6) {
    for (let k = 0; k < 9; k += 1) {
      const height = clear * (0.42 + 0.52 * ((k + random() * 0.6) / 9));
      const turn = k * 2.39996 + seed * 1.3;
      const long = 1.1 + random() * 2.2;
      const from = at(height);
      const start = radius * thin(height) * 0.8;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const place = (along: number): { x: number; y: number; z: number } => ({
        x: from.x + cos * (start + long * along),
        y: height + long * (0.3 * along - 0.35 * along * along),
        z: from.z + sin * (start + long * along),
      });
      wood.push(
        sheet(
          4,
          5,
          (across, down, point) => {
            const middle = place(down);
            const r = 0.17 * (1 - 0.75 * down) * (1 + smooth(0.25, 0, down));
            const angle = across * TAU;
            point.x = middle.x - sin * Math.cos(angle) * r;
            point.y = middle.y + Math.sin(angle) * r;
            point.z = middle.z + cos * Math.cos(angle) * r;
            point.s = across;
            point.t = down * long * 0.5;
            point.light = 0.75;
            point.moss = Math.sin(angle) > 0 ? 0.9 : 0;
          },
          { closed: true },
        ),
      );
      for (let j = 0; j < 3; j += 1) {
        const spot = place(0.3 + 0.32 * j);
        const drape = 1 + random() * 2.2;
        hanging.add({
          picture: random() < 0.5 ? 'beardA' : 'beardB',
          steps: 2,
          side: { x: Math.cos(turn + 0.6 * j), z: Math.sin(turn + 0.6 * j) },
          path: (a) => ({ x: spot.x, y: spot.y - drape * (1 - a), z: spot.z, half: 0.16 + drape * 0.09 }),
          normal: () => ({ x: cos * 0.7, y: 0.4, z: sin * 0.7 }),
          light: () => 1,
          sway: (a) => (1 - a) * 1.8,
        });
      }
      if (random() < 0.7) bough(leaves, place(0.8), turn + (random() - 0.5), 1.2 + random(), { wide: 0.6, drop: 0.5, lift: 0.1, picture: 'cedarB', light: 0.95 });
    }
  }
  return { trunk: joined(wood), leaves: leaves.build(), hanging: hanging.build() };
};


/** Several shapes drawn as one; the pieces are let go. */
export const joined = (pieces: BufferGeometry[]): BufferGeometry => {
  if (pieces.length === 1) return pieces[0];
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error('These shapes cannot be joined: their points carry different things');
  for (const piece of pieces) piece.dispose();
  return whole;
};
