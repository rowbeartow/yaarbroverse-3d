// Leafy shapes: strips cut from the foliage picture and bent into boughs,
// fronds, bushes and hanging moss. A shape is a list of strips drawn as one.

import { BufferGeometry, Float32BufferAttribute } from 'three';
import { sprig, type Sprig } from './foliage-sheet';

export interface Strip {
  /** Where along the strip (0 at the stem, 1 at the tip) each cross-line's middle is, and half its width. */
  path(along: number): { x: number; y: number; z: number; half: number };
  /** The direction across the strip, level with the ground unless it says otherwise. */
  side: { x: number; y?: number; z: number };
  steps: number;
  /** How far the edges hang below the middle, as a share of the half width. 0 keeps the strip flat, in one piece across. */
  fold?: number;
  picture: Sprig;
  /** The part of the picture's length used, stem to tip. */
  from?: number;
  to?: number;
  /** Mirrored, so two of the same picture do not match. */
  mirror?: boolean;
  /** Which way it is lit from: usually up and away from the plant's middle. */
  normal(along: number, across: number): { x: number; y: number; z: number };
  /** How much light reaches it, 0 to 1. */
  light(along: number): number;
  /** How much the wind moves it. */
  sway(along: number): number;
}

export class Leaves {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly sways: number[] = [];
  private readonly lights: number[] = [];
  private readonly index: number[] = [];

  get triangles(): number {
    return this.index.length / 3;
  }

  add(strip: Strip): void {
    const cell = sprig(strip.picture);
    const start = this.positions.length / 3;
    const lines = strip.fold ? [-1, 0, 1] : [-1, 1];
    const from = strip.from ?? 0;
    const to = strip.to ?? 1;
    for (let i = 0; i <= strip.steps; i += 1) {
      const along = i / strip.steps;
      const { x, y, z, half } = strip.path(along);
      const part = from + (to - from) * along;
      for (const line of lines) {
        this.positions.push(x + strip.side.x * half * line, y + (strip.side.y ?? 0) * half * line - Math.abs(line) * half * (strip.fold ?? 0), z + strip.side.z * half * line);
        const n = strip.normal(along, line);
        const length = Math.hypot(n.x, n.y, n.z) || 1;
        this.normals.push(n.x / length, n.y / length, n.z / length);
        const across = (strip.mirror ? -line : line) * 0.5 + 0.5;
        this.uvs.push(cell.left + (cell.right - cell.left) * across, cell.foot + (cell.tip - cell.foot) * part);
        this.sways.push(strip.sway(along));
        this.lights.push(strip.light(along));
      }
    }
    const wide = lines.length;
    for (let i = 0; i < strip.steps; i += 1) {
      for (let k = 0; k < wide - 1; k += 1) {
        const a = start + i * wide + k;
        this.index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
      }
    }
  }

  /** A sheet hung from its top edge, `across` a picture from side to side and `down` it from top to bottom. */
  curtain(
    picture: Sprig,
    columns: number,
    rows: number,
    place: (across: number, down: number) => { x: number; y: number; z: number; nx: number; ny: number; nz: number; light: number; sway: number },
  ): void {
    const cell = sprig(picture);
    const start = this.positions.length / 3;
    for (let r = 0; r <= rows; r += 1) {
      for (let c = 0; c <= columns; c += 1) {
        const p = place(c / columns, r / rows);
        this.positions.push(p.x, p.y, p.z);
        const length = Math.hypot(p.nx, p.ny, p.nz) || 1;
        this.normals.push(p.nx / length, p.ny / length, p.nz / length);
        this.uvs.push(cell.left + (cell.right - cell.left) * (c / columns), cell.tip + (cell.foot - cell.tip) * (r / rows));
        this.sways.push(p.sway);
        this.lights.push(p.light);
        if (r < rows && c < columns) {
          const a = start + r * (columns + 1) + c;
          this.index.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
        }
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('sway', new Float32BufferAttribute(this.sways, 1));
    geometry.setAttribute('light', new Float32BufferAttribute(this.lights, 1));
    geometry.setIndex(this.index);
    return geometry;
  }
}
