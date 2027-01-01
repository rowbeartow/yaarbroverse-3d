// The avalanche drawn (the rules are src/game/avalanche.ts): a wall of billows
// that boils up at its front and rolls over behind it, with lumps of snow
// bounding along before it. One draw for the billows and one for the lumps.
// Looks only: its front is where the rules have it.

import { CanvasTexture, Color, Group, IcosahedronGeometry, InstancedMesh, MeshLambertMaterial, Object3D, Sprite, SpriteMaterial } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SlideSpot, SlideState } from '../game/avalanche';
import type { Hill } from '../game/hill';
import { noise, seeded } from './noise';
import { laid } from './story/bent';
import { skyLit } from './story/snow-light';

export const AVALANCHE_LOOK = {
  billows: 170,
  lumps: 34,
  /** Soft clouds of powder hanging over the front: few, for each is a big part of the picture. */
  clouds: 7,
  /** How far back from its front a billow rolls, how high the highest get, metres, and how many times a second one comes round. */
  deep: 24,
  high: 10,
  rolls: 0.42,
  /** How far past each edge of the trail it reaches. */
  beyond: 11,
  /** Seconds it takes to lie down once it is spent. */
  settles: 2.6,
} as const;

export class AvalancheView {
  readonly group = new Group();
  private readonly billows: InstancedMesh;
  private readonly lumps: InstancedMesh;
  private readonly look: MeshLambertMaterial;
  private readonly place = new Object3D();
  private readonly seeds: { across: number; phase: number; size: number; spin: number }[];
  private readonly clouds: Sprite[] = [];
  private readonly powder: SpriteMaterial | null = null;
  private clock = 0;

  constructor(
    private readonly hill: Hill,
    private readonly spot: SlideSpot,
    simple: boolean,
  ) {
    const { billows, lumps } = AVALANCHE_LOOK;
    const random = seeded(31);
    const ball = new IcosahedronGeometry(1, simple ? 1 : 2);
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    // Its corners shared, so it is lit as one soft lump and not as a cut stone.
    const puff = mergeVertices(ball, 1e-3);
    const at = puff.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const out = 0.72 + 0.56 * noise(x * 1.7 + 3, y * 1.7, z * 1.7);
      at.setXYZ(i, x * out, y * out, z * out);
    }
    puff.computeVertexNormals();
    this.look = skyLit(new MeshLambertMaterial({ color: 0xffffff, emissive: 0x3c4a60 }), simple);
    this.billows = new InstancedMesh(puff, this.look, billows);
    this.lumps = new InstancedMesh(new IcosahedronGeometry(1, 0), this.look, lumps);
    this.seeds = Array.from({ length: billows + lumps }, () => ({ across: random() * 2 - 1, phase: random(), size: random(), spin: random() * 6 }));
    const tint = new Color();
    for (let i = 0; i < billows; i += 1) this.billows.setColorAt(i, tint.setScalar(0.84 + 0.16 * this.seeds[i].size));
    for (const mesh of [this.billows, this.lumps]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    if (!simple) {
      const picture = document.createElement('canvas');
      picture.width = picture.height = 64;
      const pen = picture.getContext('2d', { willReadFrequently: true })!;
      const soft = pen.createRadialGradient(32, 32, 2, 32, 32, 32);
      soft.addColorStop(0, 'rgba(255,255,255,0.75)');
      soft.addColorStop(0.55, 'rgba(244,248,255,0.34)');
      soft.addColorStop(1, 'rgba(240,246,255,0)');
      pen.fillStyle = soft;
      pen.fillRect(0, 0, 64, 64);
      this.powder = new SpriteMaterial({ map: new CanvasTexture(picture), transparent: true, depthWrite: false, opacity: 0.7 });
      for (let i = 0; i < AVALANCHE_LOOK.clouds; i += 1) {
        const cloud = new Sprite(this.powder);
        cloud.renderOrder = 6;
        this.clouds.push(cloud);
        this.group.add(cloud);
      }
    }
    this.group.visible = false;
  }

  update(state: SlideState, dt: number): void {
    const { settles, deep, high, rolls, beyond, billows } = AVALANCHE_LOOK;
    const lying = state.phase === 'spent' ? state.clock / settles : 0;
    this.group.visible = state.phase === 'running' || (state.phase === 'spent' && lying < 1);
    if (!this.group.visible) return;
    this.clock += dt * (1 - 0.8 * Math.min(1, lying));
    const { hill, place } = this;
    const { bend, sides } = hill.plan;
    const grows = Math.min(1, state.phase === 'running' ? 0.25 + state.clock / 1.6 : 1) * (1 - lying ** 2);
    const middle = (sides[0].middle(state.s) + sides[1].middle(state.s)) / 2;
    const wide = sides[0].half + beyond;
    const put = (mesh: InstancedMesh, i: number, s: number, x: number, up: number, size: number, turn: number): void => {
      const down = Math.min(s, this.spot.to + 6);
      const on = laid(bend, x, -down);
      place.position.set(on.x, hill.trail(down, x) + up, on.z);
      place.rotation.set(turn, turn * 0.7 + i, turn * 0.4);
      place.scale.setScalar(Math.max(0.001, size));
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    };
    this.seeds.forEach((seed, i) => {
      if (i < billows) {
        // Up at the front, over the top and down behind, growing as it goes. The front bulges and lags across its width.
        const t = (seed.phase + this.clock * rolls * (0.8 + 0.4 * seed.size)) % 1;
        const x = middle + seed.across * wide;
        const lags = 4 * seed.across ** 2 + 3 * noise(seed.across * 3, this.clock * 0.6, 1);
        const rise = Math.sin(Math.min(1, t * 1.7) * Math.PI * 0.62);
        const size = (1.5 + 3.6 * Math.sqrt(t) * (0.7 + 0.5 * seed.size)) * (1 - Math.max(0, t - 0.82) / 0.18) * grows;
        put(this.billows, i, state.s - 1.2 - lags - t * deep, x, (rise * high * (0.45 + 0.55 * seed.size) - size * 0.1) * grows, size, seed.spin + this.clock * (1 + seed.size));
      } else {
        // Lumps bounding out in front.
        const t = (seed.phase + this.clock * (0.7 + 0.5 * seed.size)) % 1;
        const x = middle + seed.across * (wide - 8);
        put(this.lumps, i - billows, state.s - 3 + 6 * Math.sin(t * Math.PI) * (0.4 + 0.6 * seed.size), x, 2.6 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t) + 0.2, (0.18 + 0.42 * seed.size) * grows, this.clock * 7 + seed.spin);
      }
    });
    // The powder drifts up off the front and thins as it goes.
    this.clouds.forEach((cloud, i) => {
      const t = (i / this.clouds.length + this.clock * 0.16) % 1;
      const across = ((i * 0.618) % 1) * 2 - 1;
      const s = Math.min(state.s + 1.5 - t * 12, this.spot.to + 4);
      const x = middle + across * wide * 0.8;
      const on = laid(bend, x, -s);
      const size = (5 + 9 * t) * grows * Math.sin(Math.min(1, t * 4) * 1.57) * Math.sin(Math.min(1, (1 - t) * 3) * 1.57);
      cloud.position.set(on.x, hill.trail(s, x) + 1.5 + t * 9, on.z);
      cloud.scale.setScalar(Math.max(0.001, size));
    });
    this.billows.instanceMatrix.needsUpdate = true;
    this.lumps.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.billows.geometry.dispose();
    this.lumps.geometry.dispose();
    this.billows.dispose();
    this.lumps.dispose();
    this.look.dispose();
    this.powder?.map?.dispose();
    this.powder?.dispose();
  }
}
