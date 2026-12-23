// Where each bough, frond, leaf and flower sits on the foliage picture
// (assets/textures/grove_foliage, drawn by tools/textures/foliage.py). The
// numbers are pixels from the top left, the same as CELLS there: change both
// together.

const SIZE = 2048;

const CELLS = {
  cedarA: [0, 0, 512, 1024],
  cedarB: [512, 0, 512, 1024],
  fir: [1024, 0, 512, 1024],
  fern: [1536, 0, 512, 1024],
  leafA: [0, 1024, 512, 512],
  leafB: [512, 1024, 512, 512],
  grass: [1024, 1024, 512, 512],
  umbel: [1536, 1024, 256, 512],
  beardA: [1792, 1024, 128, 512],
  beardB: [1920, 1024, 128, 512],
  /** Moss hanging over an edge, solid along its top. It joins up with itself sideways. */
  fringe: [0, 1536, 1536, 256],
  berry: [1536, 1536, 512, 512],
  clover: [0, 1792, 256, 256],
  moss: [256, 1792, 256, 256],
  daisy: [512, 1792, 256, 256],
  bell: [768, 1792, 256, 256],
  fiddle: [1024, 1792, 256, 256],
  leaf: [1280, 1792, 256, 256],
} as const;

export type Sprig = keyof typeof CELLS;

export interface SprigPlace {
  /** Left, right, bottom and top on the picture, 0 to 1, for a picture stored top row first. */
  left: number;
  right: number;
  foot: number;
  tip: number;
}

/** A sprig's place. `foot` is the stem end (the bottom of its cell), `tip` the far end. */
export const sprig = (name: Sprig): SprigPlace => {
  const [x, y, w, h] = CELLS[name];
  return { left: x / SIZE, right: (x + w) / SIZE, foot: (y + h) / SIZE, tip: y / SIZE };
};
