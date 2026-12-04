// The beacon a swimmer underwater makes for (where it stands is
// swim-guide.ts): a gold light with a soft halo and a shaft of light through
// it from the lake bed to the surface. It shows through the murk and through
// rock, from anywhere in the pool, so it can always be found, and it is drawn
// whenever a hero is in the water. Looks only. Three small draws while it shows.

import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry, Sprite, SpriteMaterial, type Vector3 } from 'three';
import type { SwimTarget } from './swim-guide';

const GOLD = 0xffd65a;

/** A soft round glow, bright in the middle. */
const glowPicture = (): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = context.createImageData(64, 64);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const far = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5);
      const value = Math.round(255 * Math.pow(1 - far, 2));
      const at = (y * 64 + x) * 4;
      image.data[at] = image.data[at + 1] = image.data[at + 2] = value;
      image.data[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return new CanvasTexture(canvas);
};

export class SwimBeacon {
  readonly group = new Group();
  private readonly orb: Mesh;
  private readonly halo: Sprite;
  private readonly shaft: Mesh;
  private readonly glow = glowPicture();
  /** How far in it has faded, 0 to 1; and how far it has stood down because the swimmer is in front of it, 0 to 1. */
  private shown = 0;
  private aside = 0;

  constructor() {
    // Through murk and rock alike: no fog, and drawn over whatever stands in front.
    const seen = { fog: false, depthTest: false, depthWrite: false, transparent: true } as const;
    this.orb = new Mesh(new SphereGeometry(1, 16, 10), new MeshBasicMaterial({ color: 0xfff1b8, ...seen }));
    this.halo = new Sprite(new SpriteMaterial({ map: this.glow, color: GOLD, blending: AdditiveBlending, ...seen }));
    this.shaft = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: this.glow, color: GOLD, blending: AdditiveBlending, ...seen }));
    for (const each of [this.shaft, this.halo, this.orb]) {
      each.renderOrder = 20;
      each.frustumCulled = false;
    }
    this.group.add(this.shaft, this.halo, this.orb);
    this.group.visible = false;
  }

  /**
   * Stands it at `target`, or fades it out with none. `camera` is where the
   * picture is taken from, `floor` and `surface` the pool's. `behindHero`: the
   * swimmer is in front of it on the screen, so it goes faint and leaves them
   * plain to see; its shaft still marks the place.
   */
  update(target: SwimTarget | null, camera: Vector3, floor: number, surface: number, time: number, dt: number, behindHero = false): void {
    this.aside += ((behindHero ? 1 : 0) - this.aside) * (1 - Math.exp(-8 * dt));
    this.shown += ((target ? 1 : 0) - this.shown) * (1 - Math.exp(-6 * dt));
    this.group.visible = this.shown > 0.02 && target !== null;
    if (!this.group.visible || !target) return;
    const far = Math.hypot(target.x - camera.x, target.y - camera.y, target.z - camera.z);
    const beat = 0.5 + 0.5 * Math.sin(time * 4.5);
    // Never smaller on the screen than a far-off lamp, never bigger than a beach ball up close.
    const size = Math.max(0.28, Math.min(2.4, far * 0.035)) * (1 + 0.15 * beat);
    this.orb.position.set(target.x, target.y, target.z);
    this.orb.scale.setScalar(size);
    this.halo.position.copy(this.orb.position);
    this.halo.scale.setScalar(size * (5 + beat));
    // The shaft: from the bed to the surface through the beacon, turned to face the camera.
    // It stands well up out of the water too, so it shows from the surface and from the far side of the pool.
    const tall = surface - floor + 7;
    this.shaft.position.set(target.x, floor + tall / 2, target.z);
    this.shaft.scale.set(Math.max(0.8, size * 2.2), tall, 1);
    this.shaft.rotation.y = Math.atan2(camera.x - target.x, camera.z - target.z);
    const plain = 1 - 0.88 * this.aside;
    (this.orb.material as MeshBasicMaterial).opacity = this.shown * plain;
    (this.halo.material as SpriteMaterial).opacity = this.shown * (0.75 + 0.25 * beat) * plain;
    (this.shaft.material as MeshBasicMaterial).opacity = this.shown * (0.5 - 0.25 * this.aside);
  }

  /** What is on screen, for the browser checks. */
  info(): { shown: boolean; aside: boolean; x: number; y: number; z: number } {
    const { x, y, z } = this.orb.position;
    return { shown: this.group.visible, aside: this.aside > 0.5, x, y, z };
  }

  dispose(): void {
    this.glow.dispose();
    this.orb.geometry.dispose();
    this.shaft.geometry.dispose();
    for (const each of [this.orb, this.shaft]) (each.material as MeshBasicMaterial).dispose();
    this.halo.material.dispose();
  }
}
