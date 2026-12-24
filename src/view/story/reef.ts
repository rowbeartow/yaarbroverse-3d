// The lake's reefs in the storybook look: worn granite rocks standing shoulder
// to shoulder out of the water wherever the swimming stops, each exactly where
// the rules have it (../../game/reef.ts). They are broken and uneven, so
// they read as a wall and not as footing; the round boulders with flat tops are
// the ones to stand on.

import { Group, type BufferGeometry } from 'three';
import type { Pillar } from '../../game/reef';
import { noise, seeded, smooth } from '../noise';
import { mirrored } from './lake-water';
import type { StoryMaterials } from './materials';
import { boulderShape, type Plants } from './plants';
import { solid, wetLine } from './solids';
import { joined } from './trees';

const TAU = Math.PI * 2;

/** How many rocks are drawn as one piece: enough to be cheap, few enough that a stretch behind the camera is left out. */
const TOGETHER = 13;

/** The few shapes every rock is cut from, each turned and stretched its own way. */
const SHAPES = 5;

/**
 * One rock: a broken boulder over the water, and under it straight down to the
 * bed, as wide as the rules have it. `at` is where its middle is.
 */
const reefRock = (cut: BufferGeometry, at: { x: number; z: number; radius: number; top: number }, surface: number, foot: number, random: () => number): BufferGeometry => {
  const shape = cut.clone();
  const turn = random() * TAU;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // The middle of the ball lies a little under the water; the shapes come out rather smaller than a ball of 1, so they are drawn bigger.
  const middle = surface - 0.25;
  const wide = at.radius * 1.14;
  const tall = (at.top - middle) / 0.68;
  const place = shape.getAttribute('position');
  const normal = shape.getAttribute('normal');
  const uv = shape.getAttribute('uv');
  const wear = shape.getAttribute('wear');
  const [offS, offT] = [random(), random()];
  for (let i = 0; i < place.count; i += 1) {
    let [x, y, z] = [place.getX(i), place.getY(i), place.getZ(i)];
    let [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    if (y < 0) {
      // The lower half is drawn out into a foot.
      const round = Math.hypot(x, z);
      const full = Math.max(round, 0.86 - 0.02 * y);
      const spread = round > 1e-4 ? full / round : 0;
      [x, z] = [x * spread, z * spread];
      const long = Math.hypot(nx, nz) || 1;
      [nx, ny, nz] = [nx / long, 0.12, nz / long];
      y = (y / 0.78) * (middle - foot);
    } else y *= tall;
    const [px, pz] = [(x * cos + z * sin) * wide, (z * cos - x * sin) * wide];
    // Slopes: a stretched shape faces the other way about from how it is stretched.
    if (ny !== 0.12) [nx, ny, nz] = [nx / wide, ny / tall, nz / wide];
    const long = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i, (nx * cos + nz * sin) / long, ny / long, (nz * cos - nx * sin) / long);
    place.setXYZ(i, at.x + px, middle + y, at.z + pz);
    uv.setXY(i, uv.getX(i) * 0.9 + offS, uv.getY(i) * 0.9 + offT - (y < 0 ? y * 0.2 : 0));
    const over = middle + y - surface;
    const patch = noise((at.x + px) * 0.9, over * 0.8, (at.z + pz) * 0.9);
    wear.setX(i, smooth(0.4, 0.9, over) * smooth(0.5, 0.7, patch) * smooth(0.1, 0.6, ny / long) * 0.8);
    wear.setY(i, (0.8 + 0.2 * smooth(0.25, 0.7, patch)) * wetLine(over) * (0.75 + 0.25 * smooth(0, 0.9, over)));
  }
  return shape;
};

/** Every reef of a lake. */
export const reefs = (pillars: readonly Pillar[], surface: number, floor: number, materials: StoryMaterials, plants: Plants): Group => {
  const group = new Group();
  group.name = 'lake-reef';
  const rocks = pillars.filter((p) => p.kind === 'rock');
  const random = seeded(20261225);
  const cuts = Array.from({ length: SHAPES }, (_, i) => boulderShape(31 + i * 7, materials.simple ? 1 : 2));
  const small = boulderShape(77, 1);
  // They come in the order they stand, so rocks drawn together are together.
  for (let from = 0; from < rocks.length; from += TOGETHER) {
    const some = rocks.slice(from, from + TOGETHER);
    const pieces = some.map((rock) => reefRock(cuts[Math.floor(random() * SHAPES)], rock, surface, floor - 0.8, random));
    // Broken bits fallen at their feet, close enough in that a swimmer still meets the rock itself.
    if (!materials.simple)
      for (const rock of some) {
        if (random() < 0.45) continue;
        const angle = random() * TAU;
        const radius = rock.radius * (0.35 + random() * 0.25);
        const out = rock.radius * 0.95 - radius * 0.3;
        pieces.push(reefRock(small, { x: rock.x + Math.cos(angle) * out, z: rock.z + Math.sin(angle) * out, radius, top: surface + 0.25 + random() * 0.6 }, surface, surface - 1.4, random));
      }
    const mesh = solid(joined(pieces), materials.granite);
    mesh.name = 'lake-reef';
    group.add(mirrored(mesh));
  }
  for (const cut of [...cuts, small]) cut.dispose();
  for (const rock of rocks) {
    // A fern or a tuft in a crack here and there.
    if (random() < 0.4) {
      const angle = random() * TAU;
      plants.put(random() < 0.5 ? 'fern' : 'tuft', rock.x + Math.cos(angle) * rock.radius * 0.45, rock.top - 0.5, rock.z + Math.sin(angle) * rock.radius * 0.45, 0.35 + random() * 0.3, random() * TAU, 0xf2f6d0);
    }
  }
  return group;
};
