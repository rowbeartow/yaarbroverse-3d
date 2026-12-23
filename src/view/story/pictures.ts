// Pictures the storybook look draws in code when the game starts.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { seeded } from '../noise';

const cache = new Map<string, CanvasTexture>();

const draw = (name: string, size: number, paint: (pen: CanvasRenderingContext2D, size: number) => void): CanvasTexture => {
  const found = cache.get(name);
  if (found) return found;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('This browser cannot draw pictures');
  paint(pen, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  cache.set(name, texture);
  return texture;
};

/** A mushroom cap from above: orange-red, darker at the rim, with fat cream spots that stand a little proud. */
export const capPicture = (): CanvasTexture =>
  draw('story-cap', 512, (pen, size) => {
    const random = seeded(29);
    const middle = size / 2;
    const red = pen.createRadialGradient(middle * 0.86, middle * 0.84, 0, middle, middle, middle);
    red.addColorStop(0, '#f2703a');
    red.addColorStop(0.5, '#dd4a22');
    red.addColorStop(0.86, '#bb3216');
    red.addColorStop(1, '#8c220f');
    pen.fillStyle = red;
    pen.fillRect(0, 0, size, size);
    // Fine streaks running out to the rim.
    for (let i = 0; i < 260; i += 1) {
      const turn = random() * Math.PI * 2;
      const from = middle * (0.2 + random() * 0.6);
      pen.strokeStyle = random() < 0.5 ? 'rgba(255, 170, 110, 0.12)' : 'rgba(110, 20, 8, 0.13)';
      pen.lineWidth = 1 + random() * 2.5;
      pen.beginPath();
      pen.moveTo(middle + Math.cos(turn) * from, middle + Math.sin(turn) * from);
      pen.lineTo(middle + Math.cos(turn) * (from + 60), middle + Math.sin(turn) * (from + 60));
      pen.stroke();
    }
    const spot = (x: number, y: number, radius: number): void => {
      const squash = 0.78 + random() * 0.24;
      const lean = random() * 3;
      const blob = (dx: number, dy: number, grow: number, colour: string): void => {
        pen.fillStyle = colour;
        pen.beginPath();
        pen.ellipse(x + dx, y + dy, radius * grow, radius * squash * grow, lean, 0, Math.PI * 2);
        pen.fill();
      };
      blob(2.5, 3.5, 1.08, 'rgba(90, 16, 6, 0.5)');
      blob(0, 0, 1, '#e8d6ae');
      blob(-1.5, -2, 0.88, '#fbf0d4');
    };
    const placed: Array<[number, number, number]> = [];
    for (const [count, from, to, big] of [
      [1, 0, 0.05, 46],
      [6, 0.34, 0.48, 34],
      [10, 0.6, 0.74, 25],
      [16, 0.84, 0.95, 15],
    ] as const) {
      const start = random() * Math.PI * 2;
      for (let i = 0; i < count; i += 1) {
        const turn = start + ((i + (random() - 0.5) * 0.5) / count) * Math.PI * 2;
        const out = middle * (from + random() * (to - from));
        const x = middle + Math.cos(turn) * out;
        const y = middle + Math.sin(turn) * out;
        const radius = big * (0.75 + random() * 0.45);
        if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < pr + radius + 5)) continue;
        placed.push([x, y, radius]);
        spot(x, y, radius);
      }
    }
  });

/** Leaf shade: where leaves overhead stop the sun. Clusters of small leaves with sky between them, so the ground is dappled. */
export const leafShadePicture = (): CanvasTexture =>
  draw('story-shade', 1024, (pen, size) => {
    const random = seeded(77);
    pen.clearRect(0, 0, size, size);
    pen.fillStyle = '#000';
    const leaf = (x: number, y: number, long: number, turn: number): void => {
      // Drawn again past each edge, so the picture repeats without a seam.
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          if (x + dx < -long || x + dx > size + long || y + dy < -long || y + dy > size + long) continue;
          pen.beginPath();
          pen.ellipse(x + dx, y + dy, long, long * 0.42, turn, 0, Math.PI * 2);
          pen.fill();
        }
      }
    };
    for (let i = 0; i < 40; i += 1) {
      const cx = random() * size;
      const cy = random() * size;
      const wide = 40 + random() * 62;
      for (let k = 0; k < 46; k += 1) {
        const turn = random() * Math.PI * 2;
        const out = Math.sqrt(random()) * wide * (0.7 + 0.6 * random());
        leaf(cx + Math.cos(turn) * out, cy + Math.sin(turn) * out, 8 + random() * 13, random() * Math.PI);
      }
    }
  });
