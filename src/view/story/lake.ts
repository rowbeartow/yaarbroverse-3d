// The storybook lake: granite shores thick with firs and golden undergrowth, a
// steep wooded island, the Selkirks across the water in evening light, and the
// lake itself (lake-water.ts), which mirrors them. Under the water, a bed of
// sand and pebbles with rocks, weed and sunken logs. It follows the lake
// painting of Caputo Mountain. Plain scenery: the rules never read any of it.
//
// As in the first look (../lake.ts), it lays itself out from the level's own
// pools: the shore rises just outside them on three sides, the north is open,
// and a log boom floats along every edge where the swimming stops.

import { AdditiveBlending, BufferGeometry, CircleGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Mesh, Object3D, Points, PointsMaterial, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Level, Solid } from '../../game/level';
import type { Forest } from '../forest';
import { LAKE_LOOK, linesOfSight, waterBounds } from '../lake';
import { noise, rough, seeded, smooth } from '../noise';
import { glowPicture } from '../pictures';
import { LAKE_AIR } from './air';
import { Firs } from './firs';
import { LakeWater, mirrored } from './lake-water';
import type { StoryMaterials } from './materials';
import { mountains, onFoothill } from './mountains';
import type { Plants } from './plants';
import { sheet } from './sheet';
import { storySky } from './sky';
import { post, wetLine } from './solids';
import { boulderShape } from './plants';

const TAU = Math.PI * 2;

/** The evening sunlight on the lake. */
export const LAKE_SUNLIGHT = { color: 0xffcf9a, strength: 4.6 };

/** Metres across a piece of ground, near the lake and far from it. */
const NEAR_PIECE = 36;
const FAR_PIECE = 72;

export interface StoryLake extends Forest {
  dispose(): void;
  /** Draws what the water mirrors; call before the scene. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, width: number, height: number): void;
}

export const buildStoryLake = (level: Level, materials: StoryMaterials, plants: Plants, renderer: WebGLRenderer): StoryLake => {
  const group = new Group();
  const random = seeded(20261224);
  const simple = materials.simple;
  const water = waterBounds(level);
  const { surface } = water;
  const bedY = water.floor - 0.35;
  const pools = level.water ?? [];
  const islands = level.solids.filter((s) => s.kind === 'island');
  const hidesView = linesOfSight(level);

  // ---------- The shape of the ground ----------
  const wander = (along: number, seed: number): number => LAKE_LOOK.shoreOut + LAKE_LOOK.shoreWander * rough(along * 0.045, seed, 0, 3);
  const opening = (z: number): number => 110 * smooth(water.minZ - 6, water.minZ - 150, z) ** 1.5;
  /** How far inland a spot is: more than 0 on land, less in the water. */
  const inlandAt = (x: number, z: number): number =>
    Math.max(z - (water.maxZ + wander(x, 5.3)), water.minX - wander(z, 1.7) - opening(z) - x, x - (water.maxX + wander(z, 8.9) + opening(z)));
  /** How far inside an island's edge a spot is, less than 0 outside. */
  const insideOf = (s: Solid, x: number, z: number): number => {
    // Corners cut round, so it is a shape and not a box.
    const dx = Math.abs(x - s.x) - (s.halfX - 7);
    const dz = Math.abs(z - s.z) - (s.halfZ - 7);
    const edge = dx > 0 && dz > 0 ? 7 - Math.hypot(dx, dz) : 7 - Math.max(dx, dz);
    return edge + 0.55 * rough(x * 0.21, z * 0.21, 2.4, 3) - 0.1;
  };
  /** The bed: gentle hollows, never higher than a swimmer can go. */
  const bedAt = (x: number, z: number): number => bedY - 0.75 * noise(x * 0.07, z * 0.07, 3.1) - 0.18 * noise(x * 0.4, z * 0.4, 9);
  /** Rock that stands up from the water in steps, `inland` metres from its edge. `tall` is how high the first bluff is. */
  const bluff = (x: number, z: number, inland: number, tall: number): number => {
    const step = inland * 0.75 + 0.8 * noise(x * 0.35, z * 0.35, 6);
    const ledges = (Math.floor(step) + smooth(0.45, 0.95, step - Math.floor(step))) / 0.75;
    return tall * smooth(0, 3.4, ledges) + 0.3 * rough(x * 0.6, z * 0.6, 1.2, 2) * smooth(0, 1, inland);
  };
  const groundAt = (x: number, z: number): number => {
    let height = bedAt(x, z);
    const inland = inlandAt(x, z);
    if (inland > -6) {
      const south = z - (water.maxZ + wander(x, 5.3)) >= inland - 0.01;
      const tall = (south ? 0.5 : 1.5) + (south ? 1.1 : 2.6) * noise(x * 0.06 + 4, z * 0.06, 2.7) ** 1.4;
      const fade = 1 - smooth(water.minZ - 30, water.minZ - 150, z);
      const hill = (LAKE_LOOK.hills + 8) * fade * smooth(9, 95, inland) * (0.5 + 0.6 * rough(x * 0.014, z * 0.014, 4.2, 3));
      const land = inland < 0 ? surface + inland * 1.7 : surface + bluff(x, z, inland, tall) + inland * 0.16 * (1 - smooth(10, 40, inland) * 0.6) + hill;
      height = Math.max(height, land);
    }
    for (const s of islands) {
      if (Math.abs(x - s.x) > s.halfX + 4 || Math.abs(z - s.z) > s.halfZ + 4) continue;
      const inside = insideOf(s, x, z);
      const tall = s.top - surface;
      const land =
        inside < 0
          ? surface + inside * 3.2
          : surface + bluff(x, z, inside * 0.62, tall * (0.55 + 0.4 * noise(x * 0.12, z * 0.12, 8))) + tall * 0.45 * smooth(3, 13, inside) + 2.6 * smooth(4, 16, inside) * noise(x * 0.07, z * 0.07, 7.1);
      height = Math.max(height, land);
    }
    return height;
  };
  /** How near the edge of any land: more than 0 on it. */
  const landAt = (x: number, z: number): number => Math.max(inlandAt(x, z), ...islands.map((s) => insideOf(s, x, z)));

  // ---------- The ground, in pieces ----------
  // Where it is under the water it is sand and pebbles, and out of it forest floor; between them, rock on both sides of the line.
  const pieceOf = (x0: number, z0: number, size: number, points: number): void => {
    const n = points;
    const wide = n + 1;
    const positions = new Float32Array(wide * wide * 3);
    const normals = new Float32Array(wide * wide * 3);
    const uvs = new Float32Array(wide * wide * 2);
    const wear = new Float32Array(wide * wide * 3);
    const e = size / n;
    // The ground's heights over the square and one step past it, so its slopes can be read off without asking again.
    const heights = new Float32Array((n + 3) * (n + 3));
    for (let k = 0; k < n + 3; k += 1) for (let i = 0; i < n + 3; i += 1) heights[k * (n + 3) + i] = groundAt(x0 + (i - 1) * e, z0 + (k - 1) * e);
    const heightAt = (i: number, k: number): number => heights[(k + 1) * (n + 3) + i + 1];
    for (let k = 0; k <= n; k += 1) {
      for (let i = 0; i <= n; i += 1) {
        const at = k * wide + i;
        const x = x0 + i * e;
        const z = z0 + k * e;
        const y = heightAt(i, k);
        const dx = (heightAt(i + 1, k) - heightAt(i - 1, k)) / 2;
        const dz = (heightAt(i, k + 1) - heightAt(i, k - 1)) / 2;
        const long = Math.hypot(dx, e, dz);
        const steep = 1 - e / long;
        const over = y - surface;
        const land = landAt(x, z);
        positions.set([x, y, z], at * 3);
        normals.set([-dx / long, e / long, -dz / long], at * 3);
        // Laid from above; down a steep face the drop carries the picture on the way the face looks, so it does not smear.
        const lean = (d: number): number => Math.max(-1, Math.min(1, (-d / long) * 1.6));
        uvs.set([(x - y * lean(dx)) / 5, (z - y * lean(dz)) / 5], at * 2);
        const rock = Math.max(smooth(0.14, 0.34, steep), 1 - smooth(0.2, 1.3, Math.abs(over + 0.3)));
        wear.set(
          [
            over > 0.2 ? 0.75 * smooth(0.5, 0.72, noise(x * 0.3, z * 0.3, 5)) * (1 - 0.6 * rock) : 0,
            (over > -0.6 ? wetLine(over) : 1) * (0.72 + 0.28 * noise(x * 0.5, z * 0.5, 1)) * (land > 4 ? 0.85 : 1),
            over < -1.4 ? smooth(0.62, 0.8, noise(x * 0.16, z * 0.16, 12)) : rock,
          ],
          at * 3,
        );
      }
    }
    const dry: number[] = [];
    const wet: number[] = [];
    for (let k = 0; k < n; k += 1) {
      for (let i = 0; i < n; i += 1) {
        const a = k * wide + i;
        const c = a + wide;
        for (const three of [[a, c, a + 1], [a + 1, c, c + 1]]) {
          const high = Math.max(...three.map((p) => positions[p * 3 + 1]));
          // The water hides what is far out and deep.
          (high < surface - 0.05 ? wet : dry).push(...three);
        }
      }
    }
    const shared = new BufferGeometry();
    shared.setAttribute('position', new Float32BufferAttribute(positions, 3));
    shared.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    shared.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    shared.setAttribute('wear', new Float32BufferAttribute(wear, 3));
    for (const [index, material, name] of [[dry, materials.shore, 'lake-shore'], [wet, materials.bed, 'lake-floor']] as const) {
      if (!index.length) continue;
      const geometry = new BufferGeometry();
      for (const key of ['position', 'normal', 'uv', 'wear']) geometry.setAttribute(key, shared.getAttribute(key));
      geometry.setIndex([...index]);
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      const onIsland = islands.some((s) => Math.abs(x0 + size / 2 - s.x) < s.halfX && Math.abs(z0 + size / 2 - s.z) < s.halfZ);
      mesh.name = name === 'lake-shore' && onIsland ? 'lake-island' : name;
      if (name === 'lake-shore') mirrored(mesh);
      group.add(mesh);
    }
  };
  const nearBox = {
    minX: water.minX - NEAR_PIECE,
    maxX: water.minX - NEAR_PIECE + Math.ceil((water.maxX - water.minX + NEAR_PIECE * 2) / NEAR_PIECE) * NEAR_PIECE,
    minZ: water.maxZ + NEAR_PIECE - Math.ceil((water.maxZ - water.minZ + NEAR_PIECE * 2) / NEAR_PIECE) * NEAR_PIECE,
    maxZ: water.maxZ + NEAR_PIECE,
  };
  /** Whether a square has a shore line in it, or near enough to need its shape drawn finely. */
  const hasShore = (x0: number, z0: number, size: number): boolean => {
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i <= 6; i += 1) {
      for (let k = 0; k <= 6; k += 1) {
        const land = landAt(x0 + (i / 6) * size, z0 + (k / 6) * size);
        low = Math.min(low, land);
        high = Math.max(high, land);
      }
    }
    return low < 6 && high > -3;
  };
  for (let x = nearBox.minX; x < nearBox.maxX - 1; x += NEAR_PIECE) {
    for (let z = nearBox.minZ; z < nearBox.maxZ - 1; z += NEAR_PIECE) pieceOf(x, z, NEAR_PIECE, hasShore(x, z, NEAR_PIECE) ? (simple ? 18 : 50) : simple ? 8 : 16);
  }
  // Far ground, coarser, and a little lower where it runs in under the near ground.
  for (let x = nearBox.minX - FAR_PIECE * 2; x < nearBox.maxX + FAR_PIECE * 2; x += FAR_PIECE) {
    for (let z = nearBox.maxZ + FAR_PIECE * 2; z > nearBox.minZ - FAR_PIECE * 3; z -= FAR_PIECE) {
      const [x0, z0] = [x, z - FAR_PIECE];
      const covered = x0 >= nearBox.minX - 0.1 && x0 + FAR_PIECE <= nearBox.maxX + 0.1 && z0 >= nearBox.minZ - 0.1 && z <= nearBox.maxZ + 0.1;
      let land = false;
      for (let i = 0; i <= 4; i += 1) for (let k = 0; k <= 4; k += 1) land ||= inlandAt(x0 + (i / 4) * FAR_PIECE, z0 + (k / 4) * FAR_PIECE) > -4;
      if (covered || !land) continue;
      pieceFar(x0, z0);
    }
  }
  function pieceFar(x0: number, z0: number): void {
    const n = simple ? 8 : 16;
    const mesh = new Mesh(
      sheet(n, n, (across, down, point) => {
        point.x = x0 + across * FAR_PIECE;
        point.z = z0 + down * FAR_PIECE;
        const inNear = point.x > nearBox.minX - 0.5 && point.x < nearBox.maxX + 0.5 && point.z > nearBox.minZ - 0.5 && point.z < nearBox.maxZ + 0.5;
        point.y = inNear ? Math.min(groundAt(point.x, point.z), surface) - 6 : groundAt(point.x, point.z);
        point.s = point.x / 5;
        point.t = point.z / 5;
        point.moss = 0.5 * noise(point.x * 0.05, point.z * 0.05);
        point.blend = 1 - smooth(1, 4, point.y - surface);
      }, { flip: true }),
      materials.shore,
    );
    mesh.name = 'lake-shore';
    group.add(mirrored(mesh));
  }

  // ---------- Firs ----------
  const firs = new Firs(random);
  const tints = [0xffffff, 0xe6efe0, 0xf4eccb, 0xd8e6e2, 0xffe9b8];
  const tree = (x: number, z: number, tall: number): boolean => {
    if (hidesView(x, z)) return false;
    // Boughs stay over the land, clear of anything to stand on.
    if (landAt(x, z) < 1 + tall * 0.1) return false;
    if (level.solids.some((s) => s.kind !== 'island' && Math.abs(s.x - x) < s.halfX + 2.5 + tall * 0.12 && Math.abs(s.z - z) < s.halfZ + 2.5 + tall * 0.12)) return false;
    firs.add(x, groundAt(x, z) - 0.4, z, tall, tints[Math.floor(random() * tints.length)]);
    return true;
  };
  const share = simple ? 0.4 : 1;
  const width = water.maxX - water.minX;
  const length = water.maxZ - water.minZ;
  /** A place `inland` metres back from the shore, somewhere along it. */
  const ashore = (inland: number): { x: number; z: number } => {
    const along = random() * (width + 60 + (length + 120) * 2);
    if (along < width + 60) {
      const x = water.minX - 30 + along;
      return { x, z: water.maxZ + wander(x, 5.3) + inland };
    }
    const west = along < width + 60 + length + 120;
    const z = water.maxZ + 20 - random() * (length + 120);
    return { x: west ? water.minX - wander(z, 1.7) - opening(z) - inland : water.maxX + wander(z, 8.9) + opening(z) + inland, z };
  };
  for (let i = 0; i < 1250 * share; i += 1) {
    const inland = i % 3 === 0 ? 2.5 + random() * 14 : 14 + random() ** 1.3 * 105;
    const { x, z } = ashore(inland);
    tree(x, z, inland < 17 ? 7 + random() * 10 : 12 + random() * 15);
  }
  for (const s of islands) {
    for (let i = 0; i < ((s.halfX * s.halfZ * 4) / 13) * share; i += 1) {
      const x = s.x + (random() * 2 - 1) * (s.halfX - 2);
      const z = s.z + (random() * 2 - 1) * (s.halfZ - 2);
      const inside = insideOf(s, x, z);
      // Young ones lean over the edge, old ones stand in the middle.
      if (random() < 0.25 + 0.75 * smooth(1, 6, inside)) tree(x, z, 5 + Math.min(11, inside) * (0.5 + random() * 0.6));
    }
  }
  // Across the water, on the foothills.
  for (let i = 0; i < (simple ? 160 : 620); i += 1) {
    const at = onFoothill(-1.75 + random() * 3.5, 0.12 + random() * 0.9);
    firs.addFar(at.x, at.y - 1, at.z, 7 + random() * 7, [0xa9c4c4, 0xc4d0b4, 0x9cbcc4, 0xd8cfa4][Math.floor(random() * 4)]);
  }
  firs.build(renderer, materials, { ...LAKE_SUNLIGHT, from: LAKE_AIR.light });
  group.add(firs.group);

  // ---------- Undergrowth, rocks and reeds ----------
  const clearOfSolids = (x: number, z: number, spare: number): boolean => !level.solids.some((s) => s.kind !== 'island' && Math.abs(s.x - x) < s.halfX + spare && Math.abs(s.z - z) < s.halfZ + spare);
  const grow = (x: number, z: number): void => {
    const land = landAt(x, z);
    if (land < 0.7 || !clearOfSolids(x, z, 0.6)) return;
    const y = groundAt(x, z);
    const patch = noise(x * 0.14 + 9, z * 0.14);
    const pick = random();
    const warm = 0xfff0c0;
    if (patch > 0.5 && pick < 0.3) plants.put('gold', x, y - 0.1, z, 0.9 + random() * 1.1, random() * TAU);
    else if (pick < 0.46) plants.put('fern', x, y - 0.05, z, 0.9 + random() * 0.9, random() * TAU, warm);
    else if (pick < 0.78) plants.put('bush', x, y - 0.1, z, 0.7 + random() * 1.1, random() * TAU, random() < 0.5 ? warm : 0xd8ead4);
    else if (pick < 0.88) plants.put('berry', x, y - 0.1, z, 0.9 + random() * 0.7, random() * TAU);
    else plants.put('boulder', x, y + 0.05, z, 0.4 + random() * 1.1, random() * TAU);
  };
  for (let i = 0; i < 2400 * share; i += 1) {
    const { x, z } = ashore(0.8 + random() ** 1.7 * 30);
    if (z > water.minZ - 40) grow(x, z);
  }
  for (const s of islands) for (let i = 0; i < s.halfX * s.halfZ * 0.55 * share; i += 1) grow(s.x + (random() * 2 - 1) * s.halfX, s.z + (random() * 2 - 1) * s.halfZ);

  // Rocks fallen in along every waterline, outside the pools' own edges.
  const inPool = (x: number, z: number, spare: number): boolean => pools.some((p) => x > p.minX - spare && x < p.maxX + spare && z > p.minZ - spare && z < p.maxZ + spare);
  const edgeRock = (x: number, z: number, size: number): void => {
    if (clearOfSolids(x, z, size + 0.8)) plants.put('boulder', x, surface - size * 0.25, z, size, random() * TAU);
  };
  for (let i = 0; i < (width + length * 2) * 1.1; i += 1) {
    const size = 0.35 + random() ** 2 * 1.2;
    const { x, z } = ashore(-0.2 + random() * 0.9);
    if (z > water.minZ - 40 && !inPool(x, z, size * 0.5)) edgeRock(x, z, size);
  }
  for (const s of islands) {
    for (let i = 0; i < (s.halfX + s.halfZ) * 2.4; i += 1) {
      const t = random() * 2 - 1;
      const side = random() < 0.5 ? -1 : 1;
      const long = random() < s.halfX / (s.halfX + s.halfZ);
      const size = 0.35 + random() ** 2 * 0.9;
      const x = long ? s.x + t * (s.halfX - 5) : s.x + side * (s.halfX - size * 0.7);
      const z = long ? s.z + side * (s.halfZ - size * 0.7) : s.z + t * (s.halfZ - 5);
      edgeRock(x, z, size);
    }
  }
  /** Whether a spot lies near the way a hero goes, from one place on the route to the next. */
  const steps = level.route.map((id) => level.solids.find((s) => s.id === id)).filter((s): s is Solid => s !== undefined);
  const onTheWay = (x: number, z: number, spare: number): boolean =>
    steps.some((to, i) => {
      const from = steps[i - 1];
      if (!from) return false;
      const [lx, lz] = [to.x - from.x, to.z - from.z];
      const t = Math.max(0, Math.min(1, ((x - from.x) * lx + (z - from.z) * lz) / (lx * lx + lz * lz || 1)));
      return Math.hypot(x - from.x - lx * t, z - from.z - lz * t) < spare;
    });
  // Cattails in the shallows: in the coves by the shores, and round the low banks out in the lake.
  const stand = (x: number, z: number, count: number, reach: number): void => {
    for (let k = 0; k < count; k += 1) {
      const px = x + (random() + random() - 1) * reach;
      const pz = z + (random() + random() - 1) * reach;
      if (!clearOfSolids(px, pz, 0.35) || hidesView(px, pz, 2.2) || onTheWay(px, pz, 2.6) || landAt(px, pz) > 0.3) continue;
      plants.put('cattail', px, surface - 0.35, pz, 0.85 + random() * 0.5, random() * TAU, random() < 0.4 ? 0xfff2c4 : 0xffffff);
    }
  };
  for (let i = 0; i < Math.round((width + length * 2) / 7); i += 1) {
    const { x, z } = ashore(-1.4 - random() * 2.2);
    if (z > water.minZ) stand(x, z, 9, 1.8);
  }
  for (const s of level.solids) {
    if (s.kind !== 'bank' || s.top - surface > 0.8 || s.halfX > 15) continue;
    for (let i = 0; i < Math.round((s.halfX + s.halfZ) * 1.1); i += 1) {
      const side = random() * 4;
      const t = random() * 2 - 1;
      const [x, z] = side < 1 ? [s.x - s.halfX - 0.9, s.z + t * s.halfZ] : side < 2 ? [s.x + s.halfX + 0.9, s.z + t * s.halfZ] : side < 3 ? [s.x + t * s.halfX, s.z - s.halfZ - 0.9] : [s.x + t * s.halfX, s.z + s.halfZ + 0.9];
      stand(x, z, 3, 0.7);
    }
  }

  // ---------- Under the water ----------
  const bed = new Group();
  bed.name = 'lake-bed';
  // Bare sand where the fish are, so they show against it from the jetty.
  const fished = level.fishing;
  const amongFish = (x: number, z: number): boolean => {
    if (!fished) return false;
    const out = (x - fished.x) * fished.ahead.x + (z - fished.z) * fished.ahead.z;
    const side = Math.abs((x - fished.x) * fished.ahead.z - (z - fished.z) * fished.ahead.x);
    return out > 0 && out < fished.far + 1 && side < fished.halfWidth + 1.5;
  };
  const spots = (rate: number): Array<{ x: number; z: number }> => {
    const found: Array<{ x: number; z: number }> = [];
    for (const p of pools) {
      const count = (((p.maxX - p.minX) * (p.maxZ - p.minZ)) / 100) * rate * share;
      for (let i = 0; i < count; i += 1) {
        const x = p.minX + 0.5 + random() * (p.maxX - p.minX - 1);
        const z = p.minZ + 0.5 + random() * (p.maxZ - p.minZ - 1);
        if (clearOfSolids(x, z, 1.4) && landAt(x, z) < -2 && !amongFish(x, z)) found.push({ x, z });
      }
    }
    return found;
  };
  const place = new Object3D();
  const tint = new Color();
  const scatter = (shape: BufferGeometry, material: Mesh['material'], list: Array<{ x: number; z: number }>, put: (at: { x: number; z: number }, i: number) => void): InstancedMesh => {
    const mesh = new InstancedMesh(shape, material, Math.max(1, list.length));
    list.forEach((at, i) => {
      place.rotation.set(0, random() * TAU, 0);
      put(at, i);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, tint.setHSL(0.09, 0.18, 0.78 + random() * 0.2));
    });
    mesh.count = list.length;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    bed.add(mesh);
    return mesh;
  };
  // Rocks, half sunk in the sand, their tops under the deepest a swimmer goes.
  scatter(boulderShape(5, simple ? 1 : 2), materials.granite, spots(3.2), (at) => {
    const size = 0.3 + random() ** 2 * 1.2;
    place.position.set(at.x, Math.min(water.floor - 0.12 - size * 0.75, bedAt(at.x, at.z) + size * 0.3), at.z);
    place.scale.set(size * (0.9 + random() * 0.5), size, size * (0.9 + random() * 0.5));
  });
  // Sunken logs.
  const sunk = post(materials, 0.28, 0.36, -0.5, 0.5, 2.2, { moss: 0.5 }).rotateZ(Math.PI / 2);
  scatter(sunk, materials.drift, spots(0.2), (at) => {
    place.position.set(at.x, bedAt(at.x, at.z) + 0.12, at.z);
    place.scale.set(3 + random() * 4, 1, 1);
  });
  group.add(bed);
  // Weed in thickets, below the depth swimmers keep to, so it never stands between the camera and the hero.
  for (const at of spots(1.7)) {
    const many = 3 + Math.floor(random() * 6);
    for (let k = 0; k < many; k += 1) {
      const x = at.x + (random() - 0.5) * 2.4;
      const z = at.z + (random() - 0.5) * 2.4;
      plants.put('weed', x, bedAt(x, z) - 0.05, z, 0.75 + random() * 0.55, random() * TAU, random() < 0.3 ? 0xffd9a0 : 0xffffff);
    }
  }

  // ---------- The log booms ----------
  const booms: Array<{ x: number; z: number; alongX: boolean }> = [];
  const seen = new Set<string>();
  const boomAt = (x: number, z: number, alongX: boolean): void => {
    const key = `${Math.round(x * 2)}:${Math.round(z * 2)}:${alongX}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (landAt(x, z) > -1.2) return;
    if (level.solids.some((s) => Math.abs(s.x - x) < s.halfX + 0.6 && Math.abs(s.z - z) < s.halfZ + 0.6 && s.top > surface - 0.5 && s.bottom < surface)) return;
    booms.push({ x, z, alongX });
  };
  const close = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;
  for (const p of pools) {
    const acrossCount = Math.max(1, Math.round((p.maxX - p.minX) / LAKE_LOOK.boomLog));
    const alongCount = Math.max(1, Math.round((p.maxZ - p.minZ) / LAKE_LOOK.boomLog));
    for (let i = 0; i < acrossCount; i += 1) {
      const x = p.minX + ((i + 0.5) / acrossCount) * (p.maxX - p.minX);
      boomAt(x, p.minZ, true);
      if (!close(p.maxZ, water.maxZ)) boomAt(x, p.maxZ, true);
    }
    for (let i = 0; i < alongCount; i += 1) {
      const z = p.minZ + ((i + 0.5) / alongCount) * (p.maxZ - p.minZ);
      if (!close(p.minX, water.minX)) boomAt(p.minX, z, false);
      if (!close(p.maxX, water.maxX)) boomAt(p.maxX, z, false);
    }
  }
  const long = LAKE_LOOK.boomLog - 0.3;
  const count = Math.max(booms.length, 1);
  const boom = new InstancedMesh(post(materials, 0.33, 0.37, -long / 2, long / 2, 7.7, { moss: 0 }), materials.drift, count);
  const ends = new CircleGeometry(0.35, 14);
  ends.rotateX(-Math.PI / 2);
  const caps = [1, -1].map((end) => new InstancedMesh(end > 0 ? ends.clone().translate(0, long / 2 - 0.01, 0) : ends.clone().rotateX(Math.PI).translate(0, -long / 2 + 0.01, 0), materials.rings, count));
  for (const mesh of [boom, ...caps]) {
    mesh.count = booms.length;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  boom.name = 'lake-boom';
  mirrored(boom);
  const bobs = booms.map(() => random() * TAU);
  const placeBooms = (time: number): void => {
    booms.forEach((each, i) => {
      const drift = Math.sin(i * 1.7) * 0.2;
      place.position.set(each.x + (each.alongX ? 0 : drift), surface + 0.06 + Math.sin(time * 1.1 + bobs[i]) * 0.05, each.z + (each.alongX ? drift : 0));
      const roll = Math.sin(time * 0.8 + bobs[i]) * 0.03 + Math.sin(i * 2.3) * 0.05;
      if (each.alongX) place.rotation.set(0, roll, Math.PI / 2);
      else place.rotation.set(Math.PI / 2, 0, roll);
      place.scale.setScalar(1);
      place.updateMatrix();
      for (const mesh of [boom, ...caps]) mesh.setMatrixAt(i, place.matrix);
    });
    for (const mesh of [boom, ...caps]) mesh.instanceMatrix.needsUpdate = true;
  };
  placeBooms(0);

  // ---------- Motes of evening light ----------
  const moteCount = 170;
  const moteBox = { x: 34, y: 9, z: 34 };
  const moteHomes = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i += 1) moteHomes.set([random() * moteBox.x, random() * moteBox.y, random() * moteBox.z], i * 3);
  const moteShape = new BufferGeometry();
  moteShape.setAttribute('position', new Float32BufferAttribute(new Float32Array(moteCount * 3), 3));
  const motes = new Points(
    moteShape,
    new PointsMaterial({ map: glowPicture('mote', 'rgba(255, 248, 215, 0.9)', 'rgba(255, 240, 190, 0)'), color: 0xffcf8a, size: 0.12, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false }),
  );
  (motes.material as PointsMaterial).defines = { AIR_GLOW: '' };
  motes.frustumCulled = false;
  motes.renderOrder = 7;
  group.add(motes);

  // ---------- The sky, the mountains and the water ----------
  const sky = storySky('lake', simple);
  sky.add(mountains(simple));
  const across = firs.far();
  if (across) sky.add(across);
  mirrored(sky);
  group.add(sky);
  /** Only what stands still and breaks the surface gets foam baked round it. */
  const breaks = level.solids.filter((s) => s.kind !== 'island' && s.kind !== 'deck' && !s.motion && s.bottom < surface && s.top > surface);
  const lake = new LakeWater(
    {
      minX: nearBox.minX,
      maxX: nearBox.maxX,
      minZ: nearBox.minZ,
      maxZ: nearBox.maxZ,
      surface,
      ground: groundAt,
      clear: (x, z) => {
        let least = 9;
        for (const s of breaks) {
          const away = s.shape === 'round' ? Math.hypot(x - s.x, z - s.z) - s.halfX : Math.hypot(Math.max(0, Math.abs(x - s.x) - s.halfX), Math.max(0, Math.abs(z - s.z) - s.halfZ));
          least = Math.min(least, away);
        }
        return least;
      },
    },
    sky,
    simple,
  );
  group.add(lake.mesh);

  let light = simple;
  return {
    group,
    sky,
    crowns: firs.crowns,
    lakeBed: true,
    fog: LAKE_LOOK.haze,
    update(time, heroZ, heroX = 0) {
      firs.show(heroX, heroZ, light);
      placeBooms(time);
      if (motes.visible) {
        const at = moteShape.getAttribute('position');
        const wrap = (value: number, middle: number, size: number): number => middle - size / 2 + ((((value - middle + size / 2) % size) + size) % size);
        for (let i = 0; i < moteCount; i += 1) {
          const [hx, hy, hz] = [moteHomes[i * 3], moteHomes[i * 3 + 1], moteHomes[i * 3 + 2]];
          at.setXYZ(i, wrap(hx + time * 0.18 + Math.sin(time * 0.4 + i) * 0.5, heroX, moteBox.x), surface + 0.4 + hy + Math.sin(time * 0.5 + i * 2.1) * 0.3, wrap(hz + Math.cos(time * 0.3 + i) * 0.5, heroZ - 4, moteBox.z));
        }
        at.needsUpdate = true;
      }
    },
    setDetail(detail) {
      light = simple || detail < 0.3;
      motes.visible = !light;
    },
    reflect(renderer_, scene, camera, wide, high) {
      lake.reflect(renderer_, scene, camera, wide, high);
    },
    dispose() {
      lake.dispose();
      firs.dispose();
    },
  };
};
