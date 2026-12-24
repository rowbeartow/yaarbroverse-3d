// Lily pads on a pool's beds of weed (the rules: `weeds` on a pool,
// src/game/swim.ts), in the storybook look: notched pads that ride the waves,
// their rims turned up here and there, and a few white flowers. As with the
// plain beds (weed-beds.ts), none lies outside the bed's box in the rules, so
// where it looks weedy is where a swimmer is slowed.

import { Color, DoubleSide, Group, InstancedMesh, MeshLambertMaterial, Object3D, type BufferGeometry } from 'three';
import type { Water } from '../../game/swim';
import { WIND, patched } from '../materials';
import { rough, seeded } from '../noise';
import { wavesGlsl } from '../water';
import { sheet } from './sheet';

const TAU = Math.PI * 2;
const PADS = { density: 3, small: 0.2, large: 0.58, flowers: 0.12 } as const;
const GREENS = [0x5f8f2f, 0x76a23a, 0x4d7d33, 0x8fae45, 0x6b8f3c, 0xb08a3e];

/** A pad one metre in radius: a disc with a notch, a little dished, its rim curling up in places. */
const padShape = (): BufferGeometry =>
  sheet(3, 18, (across, down, point) => {
    const angle = 0.16 + across * (TAU - 0.32);
    const r = down * (1 + 0.03 * Math.sin(angle * 7));
    point.x = Math.cos(angle) * r;
    point.z = Math.sin(angle) * r;
    point.y = 0.02 + 0.1 * down ** 4 * Math.max(0, rough(Math.cos(angle) * 1.3, Math.sin(angle) * 1.3, 2) + 0.35);
  }, { flip: true });

/** A flower about a metre across: rings of pointed petals, opening. */
const flowerShape = (): BufferGeometry =>
  sheet(3, 24, (across, down, point) => {
    const angle = across * TAU;
    const petal = Math.abs(Math.sin(angle * 4));
    const r = 0.08 + down * (0.3 + 0.7 * petal ** 0.7) * 0.5;
    point.x = Math.cos(angle) * r;
    point.z = Math.sin(angle) * r;
    point.y = 0.08 + down * 0.42 * (0.55 + 0.45 * petal);
  }, { flip: true });

/** Rides the lake's own waves. */
const floats = (material: MeshLambertMaterial, name: string): MeshLambertMaterial => {
  patched(material, `floats:${name}`, (shader) => {
    shader.uniforms.uTime = WIND.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
	{
		vec2 p = instanceMatrix[ 3 ].xz + position.xz * 0.35;
		float h = 0.0; vec2 g = vec2( 0.0 );
		${wavesGlsl()}
		transformed.y += h / instanceMatrix[ 1 ].y;
	}`,
      );
  });
  return material;
};

export class LilyBeds {
  readonly group = new Group();
  private readonly pads = padShape();
  private readonly flowers = flowerShape();
  private readonly green = floats(new MeshLambertMaterial({ side: DoubleSide }), 'pad');
  private readonly white = floats(new MeshLambertMaterial({ color: 0xfff4f2, emissive: 0x4a3036, side: DoubleSide }), 'flower');

  constructor(waters: readonly Water[]) {
    const random = seeded(20261117);
    const place = new Object3D();
    const tint = new Color();
    for (const water of waters) {
      for (const bed of water.weeds ?? []) {
        const halfX = (bed.maxX - bed.minX) / 2;
        const halfZ = (bed.maxZ - bed.minZ) / 2;
        const count = Math.round(halfX * halfZ * 4 * PADS.density);
        const pads = new InstancedMesh(this.pads, this.green, count);
        const flowers = new InstancedMesh(this.flowers, this.white, Math.ceil(count * PADS.flowers));
        pads.name = 'weed-beds';
        let blooms = 0;
        for (let i = 0; i < count; i += 1) {
          const size = PADS.small + (PADS.large - PADS.small) * random() ** 1.6;
          // Thickest toward the middle, ragged at the edge, and all inside the box.
          const x = bed.minX + halfX + (random() + random() - 1) * (halfX - size);
          const z = bed.minZ + halfZ + (random() + random() - 1) * (halfZ - size);
          place.position.set(x, water.surface + 0.015 + (i % 9) * 0.004, z);
          place.rotation.set(0, random() * TAU, 0);
          place.scale.setScalar(size);
          place.updateMatrix();
          pads.setMatrixAt(i, place.matrix);
          pads.setColorAt(i, tint.setHex(GREENS[Math.floor(random() ** 1.4 * GREENS.length)]).multiplyScalar(0.8 + random() * 0.4));
          if (blooms < flowers.count && i % Math.round(1 / PADS.flowers) === 0) {
            place.scale.setScalar(0.34 + random() * 0.16);
            place.updateMatrix();
            flowers.setMatrixAt(blooms, place.matrix);
            blooms += 1;
          }
        }
        flowers.count = blooms;
        pads.receiveShadow = true;
        this.group.add(pads, flowers);
      }
    }
  }

  dispose(): void {
    this.pads.dispose();
    this.flowers.dispose();
    this.green.dispose();
    this.white.dispose();
  }
}
