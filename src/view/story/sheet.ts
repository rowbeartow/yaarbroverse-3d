// The storybook look's building block for solid scenery: a sheet of points, or
// a tube of them, each saying where it is, where it sits on its picture, how
// much moss grows on it and how much light reaches it. Shapes that crowd each
// other darken where they meet, worked out as they are built, so nothing has
// to be worked out while the game runs.

import { BufferGeometry, Float32BufferAttribute } from 'three';

export interface SheetPoint {
  x: number;
  y: number;
  z: number;
  /** Where the point sits on its picture, in tiles. */
  s: number;
  t: number;
  /** 0 to 1: how much moss grows here. */
  moss: number;
  /** 0 (black) to 1: how much light finds its way here. */
  light: number;
  /** 0 to 1: how much of a second picture shows (a bank's rock below its roots). */
  blend: number;
}

export interface SheetOptions {
  /** Join the last column to the first, making a tube. */
  closed?: boolean;
  /** Turn the faces the other way round. */
  flip?: boolean;
}

/** A sheet of (rows + 1) by (cols + 1) points. A tube whose `across` runs x = cos, z = sin and whose `down` runs downward faces outward. */
export const sheet = (
  rows: number,
  cols: number,
  place: (across: number, down: number, point: SheetPoint) => void,
  options: SheetOptions = {},
): BufferGeometry => {
  const count = (rows + 1) * (cols + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const wear = new Float32Array(count * 3);
  const point: SheetPoint = { x: 0, y: 0, z: 0, s: 0, t: 0, moss: 0, light: 1, blend: 0 };
  for (let row = 0; row <= rows; row += 1) {
    for (let col = 0; col <= cols; col += 1) {
      const i = row * (cols + 1) + col;
      point.moss = 0;
      point.light = 1;
      point.blend = 0;
      place(col / cols, row / rows, point);
      positions[i * 3] = point.x;
      positions[i * 3 + 1] = point.y;
      positions[i * 3 + 2] = point.z;
      uvs[i * 2] = point.s;
      uvs[i * 2 + 1] = point.t;
      wear[i * 3] = point.moss;
      wear[i * 3 + 1] = point.light;
      wear[i * 3 + 2] = point.blend;
    }
  }
  const index: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const c = a + cols + 1;
      if (options.flip) index.push(a, c, a + 1, a + 1, c, c + 1);
      else index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('wear', new Float32BufferAttribute(wear, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (options.closed) joinSeam(geometry, rows, cols);
  return geometry;
};

/** The first and last column of a tube are the same place, so they share their shading. */
const joinSeam = (geometry: BufferGeometry, rows: number, cols: number): void => {
  const normal = geometry.getAttribute('normal');
  for (let row = 0; row <= rows; row += 1) {
    const first = row * (cols + 1);
    const last = first + cols;
    const x = normal.getX(first) + normal.getX(last);
    const y = normal.getY(first) + normal.getY(last);
    const z = normal.getZ(first) + normal.getZ(last);
    const length = Math.hypot(x, y, z) || 1;
    normal.setXYZ(first, x / length, y / length, z / length);
    normal.setXYZ(last, x / length, y / length, z / length);
  }
};
