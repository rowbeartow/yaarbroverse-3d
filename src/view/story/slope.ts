// A ski slope's surroundings, laid out from the level's hill: the snow, groomed
// on the trails and deep beside them, firs with snow on their boughs, the poles
// along the trails' edges, the flags, the signs at the fork and the finish; and
// far below, the valley with its lake, and the mountains across it.
//
// Two things here are what makes the hill look steep. Everything that stands,
// stands upright, so the hill can be read against it. And the valley is a real
// place at a real depth: it is drawn small and near the camera, but moved as
// something far off moves, so it comes up toward a hero as they ride down.

import {
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Hill, SideName } from '../../game/hill';
import type { Level } from '../../game/level';
import type { Forest } from '../forest';
import { WIND, patched, type Lit } from '../materials';
import { noise, rough, seeded, smooth } from '../noise';
import { asTexture, canvasOf } from '../pictures';
import { AIR, SLOPE_AIR } from './air';
import { Firs } from './firs';
import type { StoryMaterials } from './materials';
import { viewsAt } from '../ski-camera';
import { bendCopies, bendShape, laid } from './bent';
import { buildCourse } from './course';
import { LiftView } from './lift';
import { mountains, summits } from './mountains';
import { SKY_LIGHT, skyLit } from './snow-light';
import { SLOPE_SKY, skyGlsl, storySky } from './sky';

/** Winter sunlight. */
export const SLOPE_SUNLIGHT = { color: 0xffe9cf, strength: 3.3 };

/** How far the valley floor lies below the top of the hill, metres. */
export const VALLEY_BELOW = 360;
/** The valley is drawn this many times smaller, and that much nearer. */
const SMALLER = 12;

/** Metres across a square of firs, and how near one is drawn as trees and not as their pictures: closer than on the lake, because there are hundreds of them beside a trail. */
const FIR_SQUARES = { across: 22, near: 27 };

/**
 * Soft noise as a picture, once and for all: how high it is in red, and which way it slopes in green and blue. The snow
 * and the valley fill the whole screen, and working noise out for every point of them in every frame was the dearest
 * thing on the slope (52 frames a second at the lowest on the owner's Mac, 2026-12-31).
 */
const CELLS = 32;
const noisePicture = (): DataTexture => {
  const size = 256;
  const random = seeded(23);
  const corners = Float32Array.from({ length: CELLS * CELLS }, () => random());
  const corner = (i: number, k: number): number => corners[(((k % CELLS) + CELLS) % CELLS) * CELLS + (((i % CELLS) + CELLS) % CELLS)];
  const at = (x: number, y: number): number => {
    const i = Math.floor(x);
    const k = Math.floor(y);
    const fx = (x - i) ** 2 * (3 - 2 * (x - i));
    const fy = (y - k) ** 2 * (3 - 2 * (y - k));
    return (corner(i, k) * (1 - fx) + corner(i + 1, k) * fx) * (1 - fy) + (corner(i, k + 1) * (1 - fx) + corner(i + 1, k + 1) * fx) * fy;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const p = (x * CELLS) / size;
      const q = (y * CELLS) / size;
      const here = at(p, q);
      data.set([here * 255, 127.5 + (here - at(p + 0.25, q)) * 200, 127.5 + (here - at(p, q + 0.25)) * 200, 255], (y * size + x) * 4);
    }
  }
  const picture = new DataTexture(data, size, size, RGBAFormat);
  picture.wrapS = RepeatWrapping;
  picture.wrapT = RepeatWrapping;
  picture.magFilter = LinearFilter;
  picture.minFilter = LinearMipmapLinearFilter;
  picture.generateMipmaps = true;
  picture.needsUpdate = true;
  return picture;
};

/** Draws something far off after everything near, and only where nothing near covers it: the sky and the valley are most of the picture, and the snow hides most of them. */
const behindAll = (mesh: Mesh, order: number): void => {
  const look = mesh.material as ShaderMaterial;
  if (!look.vertexShader.includes('gl_Position.z =')) look.vertexShader = look.vertexShader.replace(/(gl_Position = [^;]+;)/, '$1\n\tgl_Position.z = gl_Position.w * 0.9999995;');
  look.depthTest = true;
  look.depthWrite = false;
  mesh.renderOrder = order;
};

/** How far to the left and the right of the middle the snow is drawn: further on the mountain's side, where that is always the left. */
const sidesOf = (hill: Hill): { left: number; right: number } => (hill.plan.mountain ? { left: -96, right: 96 } : { left: -112, right: 84 });

/** The snow as drawn: the hill's own height, with a little roll and lump to it off the trails. */
const drawn = (hill: Hill, x: number, z: number): number => {
  const off = hill.off(x, z);
  const lumps = off <= 0.8 ? 0 : smooth(0.8, 5, off) * (0.3 * rough(x * 0.24, 2.7, z * 0.24) + 0.1 * rough(x * 0.9, 5.1, z * 0.9));
  // Past where anyone can ride, the hill falls away to the valley.
  const past = Math.max(0, -z - hill.plan.long - 6);
  // And the ridge on the left rolls over, out of reach among its trees.
  const ridge = Math.max(0, (hill.plan.mountain ? Math.abs(x) : -x) - 62);
  return hill.snow(x, z) + lumps - 0.09 * past * past - 0.022 * ridge * ridge;
};

const snowLook = (simple: boolean, noiseMap: DataTexture): Lit => {
  // Snow has no shine to speak of: it is lit by the sun and by one soft light from the sky and the valley, worked out here, in place of the whole sky's reflection.
  const material = new MeshLambertMaterial({ color: 0xffffff });
  patched(material, `snow:${simple}`, (shader) => {
    shader.uniforms.uNoise = { value: noiseMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 lie;\nvarying vec3 vLie;\nvarying vec3 vSnowAt;\nvarying float vUpright;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLie = lie;\n\tvSnowAt = position;\n\tvUpright = normal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
// x: how groomed (1) or deep (0). y: metres across from the middle of the trail. z: how much light a tree beside it lets in.
varying vec3 vLie;
varying vec3 vSnowAt;
varying float vUpright;
uniform sampler2D uNoise;
float snowNoise( vec2 p ) { return texture2D( uNoise, p / ${CELLS.toFixed(1)} ).r; }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
	float groomed = smoothstep( 0.35, 0.65, vLie.x );
	diffuseColor.rgb = mix( vec3( 0.87, 0.89, 0.92 ), vec3( 0.80, 0.84, 0.90 ), groomed );
	// Patches of older and newer snow, longer down the hill than across it: something for the eye to see go by.
	float patches = snowNoise( vec2( vLie.y * 0.55, vSnowAt.z * 0.21 ) ) * 0.6 + snowNoise( vec2( vLie.y * 1.7 + 9.0, vSnowAt.z * 0.75 ) ) * 0.4;
	diffuseColor.rgb *= 0.90 + 0.17 * patches;
	// The seams between the groomer's passes, running straight down the trail.
	float seam = abs( fract( vLie.y / 3.4 + 0.5 ) - 0.5 ) * 3.4;
	diffuseColor.rgb *= 1.0 - 0.13 * groomed * ( 1.0 - smoothstep( 0.03, 0.16 + fwidth( vLie.y ) * 1.5, seam ) );
	${
          simple
            ? ''
            : `// The fine ridges a groomer leaves, near enough to see.
	float ridge = vLie.y * 27.0;
	float fine = groomed * ( 1.0 - smoothstep( 0.5, 2.0, fwidth( ridge ) ) );
	diffuseColor.rgb *= 1.0 - 0.07 * fine * ( 0.5 + 0.5 * sin( ridge ) );`
        }
	// Too steep for snow to lie: bare rock.
	float bare = smoothstep( 0.66, 0.56, vUpright + ( patches - 0.5 ) * 0.12 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.18, 0.24 ) * ( 0.7 + 0.6 * patches ), bare );
	diffuseColor.rgb *= mix( vec3( 0.66, 0.74, 0.88 ), vec3( 1.0 ), vLie.z );`,
      );
    if (simple) return;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>${SKY_LIGHT}`,
    ).replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `#include <normal_fragment_maps>
	{
		vec3 nudge = vec3( cos( ridge ) * 0.16 * fine, 0.0, 0.0 );
		float deepness = 1.0 - groomed;
		float close = 1.0 - smoothstep( 25.0, 90.0, length( vViewPosition ) );
		vec2 lumps = ( texture2D( uNoise, vSnowAt.xz * ${(1.6 / CELLS).toFixed(4)} ).gb - 0.5 ) * ${(255 / 200).toFixed(3)};
		nudge.xz += lumps * 0.9 * deepness * close;
		normal = normalize( normal + ( viewMatrix * vec4( nudge, 0.0 ) ).xyz );
	}`,
    );
  });
  return material;
};

/** A length of the snow: drawn from every corner it has while it is near, and from every other one each way once it is far down the hill. */
interface SnowLength {
  mesh: Mesh;
  near: number;
  far: number;
  full: BufferGeometry;
  light: BufferGeometry;
}
/** How far ahead of the hero the snow is drawn in full, metres. */
const SNOW_FULL = 130;

/** The snow, in lengths, so what is behind the hero is left out. Finer where the hill bends. */
const snow = (hill: Hill, material: Lit, simple: boolean): SnowLength[] => {
  const columns: number[] = [];
  const { left: LEFT, right: RIGHT } = sidesOf(hill);
  for (let x = LEFT; x < RIGHT; ) {
    columns.push(x);
    x += Math.abs(x) < 30 ? (simple ? 2 : 1) : simple ? 7 : 3.2;
  }
  columns.push(RIGHT);
  const rows: number[] = [];
  const end = hill.plan.long + 34;
  for (let s = -44; s < end; ) {
    rows.push(s);
    const bend = Math.max(...[-15, 15].map((x) => Math.abs(hill.steepness(s + 2.4, x, 1.6) - hill.steepness(s - 0.8, x, 1.6)) / 3.2));
    s += bend > 0.035 ? (simple ? 1 : 0.5) : simple ? 3 : 1.35;
  }
  rows.push(end);
  const heights = rows.map((s) => columns.map((x) => drawn(hill, x, -s)));
  const wide = columns.length;
  const lengths: SnowLength[] = [];
  const each = 36;
  for (let from = 0; from < rows.length - 1; from += each) {
    const to = Math.min(rows.length - 1, from + each);
    const positions: number[] = [];
    const normals: number[] = [];
    const lie: number[] = [];
    for (let r = from; r <= to; r += 1) {
      const s = rows[r];
      const before = Math.max(0, r - 1);
      const after = Math.min(rows.length - 1, r + 1);
      const trees = hill.treesNear(-s);
      for (let c = 0; c < wide; c += 1) {
        const x = columns[c];
        const left = Math.max(0, c - 1);
        const right = Math.min(wide - 1, c + 1);
        const dx = (heights[r][right] - heights[r][left]) / (columns[right] - columns[left]);
        const ds = (heights[after][c] - heights[before][c]) / (rows[after] - rows[before]);
        const long = Math.hypot(dx, 1, ds);
        positions.push(x, heights[r][c], -s);
        normals.push(-dx / long, 1 / long, ds / long);
        const off = hill.off(x, -s);
        let light = 1;
        if (off > 0) for (const tree of trees) light = Math.min(light, 0.45 + 0.55 * smooth(0.3, tree.tall * 0.2 + 0.8, Math.hypot(tree.x - x, tree.z + s)));
        // The groomed edge is put half a metre out, where the poles stand.
        lie.push(1 - smooth(0, 1.4, off), x - hill.sideAt(s, x).middle(s), light);
      }
    }
    /** Its faces, from every corner or from every other one; the last row and column are always in, so nothing falls short. */
    const faces = (step: number): number[] => {
      const index: number[] = [];
      for (let r = 0; r < to - from; r += step) {
        for (let c = 0; c < wide - 1; c += step) {
          const [a, b] = [r * wide + c, r * wide + Math.min(wide - 1, c + step)];
          const on = (Math.min(to - from, r + step) - r) * wide;
          index.push(a, b, a + on, b, b + on, a + on);
        }
      }
      return index;
    };
    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
    shape.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    shape.setAttribute('lie', new Float32BufferAttribute(lie, 3));
    shape.setIndex(faces(1));
    bendShape(shape, hill.plan.bend);
    const light = new BufferGeometry();
    for (const name of ['position', 'normal', 'lie']) light.setAttribute(name, shape.getAttribute(name));
    light.setIndex(faces(2));
    const mesh = new Mesh(shape, material);
    mesh.receiveShadow = true;
    lengths.push({ mesh, near: -rows[from], far: -rows[to], full: shape, light });
  }
  return lengths;
};

const paint = (shape: BufferGeometry, color: number): BufferGeometry => {
  const tint = new Color(color);
  const count = shape.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colors.set([tint.r, tint.g, tint.b], i * 3);
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
  shape.deleteAttribute('uv');
  return shape.index ? shape.toNonIndexed() : shape;
};

/** A pole with its foot at the origin, and a flag on it that points to +x. */
const pole = (tall: number, thick: number, stick: number, cloth: number, flag: { long: number; high: number } | null): BufferGeometry => {
  const parts = [paint(new CylinderGeometry(thick * 0.8, thick, tall, 6).translate(0, tall / 2, 0), stick)];
  if (flag) {
    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute([0, tall, 0, 0, tall - flag.high, 0, flag.long, tall - flag.high * 0.5, 0.05], 3));
    shape.computeVertexNormals();
    parts.push(paint(shape, cloth));
  }
  return mergeGeometries(parts);
};

const TRAIL_COLORS: Record<SideName, { stick: number; cloth: number }> = { green: { stick: 0x1f8a4c, cloth: 0x2fbf6a }, black: { stick: 0x15181f, cloth: 0xff7a1a } };

/** A board with a picture drawn on it, on two legs, standing at the origin and facing up the hill (+z). */
const board = (draw: (pen: CanvasRenderingContext2D, wide: number, high: number) => void, wide: number, high: number, foot: number, simple: boolean): Group => {
  const group = new Group();
  const { canvas, pen } = canvasOf(256, Math.round((256 * high) / wide));
  draw(pen, canvas.width, canvas.height);
  const face = new Mesh(new PlaneGeometry(wide, high), skyLit(new MeshLambertMaterial({ map: asTexture(canvas), side: DoubleSide }), simple));
  face.position.y = foot + high / 2;
  const legs = skyLit(new MeshLambertMaterial({ color: 0x5a4030 }), simple);
  for (const side of [-1, 1]) {
    const leg = new Mesh(new CylinderGeometry(0.07, 0.08, foot + high, 6), legs);
    leg.position.set(side * wide * 0.38, (foot + high) / 2 - 0.3, -0.08);
    group.add(leg);
  }
  group.add(face);
  group.traverse((part) => (part.castShadow = true));
  return group;
};

const trailSign = (name: SideName) => (pen: CanvasRenderingContext2D, wide: number, high: number): void => {
  pen.fillStyle = '#f7f4ea';
  pen.fillRect(0, 0, wide, high);
  pen.strokeStyle = '#5a4030';
  pen.lineWidth = 10;
  pen.strokeRect(5, 5, wide - 10, high - 10);
  pen.fillStyle = name === 'green' ? '#1f9a55' : '#14161c';
  const y = high * 0.42;
  const size = high * 0.27;
  pen.beginPath();
  if (name === 'green') pen.arc(wide / 2, y, size, 0, Math.PI * 2);
  else {
    pen.moveTo(wide / 2, y - size * 1.15);
    pen.lineTo(wide / 2 + size * 1.05, y);
    pen.lineTo(wide / 2, y + size * 1.15);
    pen.lineTo(wide / 2 - size * 1.05, y);
  }
  pen.fill();
  // An arrow to the trail's side.
  const way = name === 'green' ? -1 : 1;
  const at = high * 0.84;
  pen.lineWidth = 12;
  pen.strokeStyle = pen.fillStyle;
  pen.beginPath();
  pen.moveTo(wide / 2 - way * 60, at);
  pen.lineTo(wide / 2 + way * 60, at);
  pen.moveTo(wide / 2 + way * 34, at - 20);
  pen.lineTo(wide / 2 + way * 62, at);
  pen.lineTo(wide / 2 + way * 34, at + 20);
  pen.stroke();
};

const finishBanner = (pen: CanvasRenderingContext2D, wide: number, high: number): void => {
  pen.fillStyle = '#c8352b';
  pen.fillRect(0, 0, wide, high);
  const size = high / 6;
  for (let i = 0; i < wide / size; i += 1) {
    pen.fillStyle = i % 2 ? '#fff' : '#14161c';
    pen.fillRect(i * size, 0, size, size);
    pen.fillStyle = i % 2 ? '#14161c' : '#fff';
    pen.fillRect(i * size, high - size, size, size);
  }
  pen.fillStyle = '#fff';
  pen.font = `800 ${Math.round(high * 0.5)}px system-ui, sans-serif`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText('FINISH', wide / 2, high * 0.53);
};

/** How high the valley's ground is at a real place, in metres over its floor. */
const valleyHeight = (x: number, z: number): number => {
  const far = Math.hypot(x, z + 200);
  // Rolling farmland by the lake, foothills beyond, and the shoulders of the mountain we are on to either side.
  const hills = smooth(1900, 3900, far) * (90 + 330 * noise(x * 0.0011 + 3, z * 0.0011, 4.2) ** 1.4);
  const beside = smooth(500, 1500, Math.abs(x)) * smooth(1500, 200, Math.hypot(x, z)) * (150 + 120 * noise(x * 0.002, z * 0.002, 9));
  return hills + beside + 18 * noise(x * 0.004, z * 0.004, 2);
};

/** The valley far below: its ground, woods, fields and lake, drawn small and close and moved as something far off. */
const valley = (simple: boolean, noiseMap: DataTexture, deep: number): Mesh => {
  const rings = simple ? 26 : 52;
  const around = simple ? 60 : 132;
  const positions: number[] = [];
  const own: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rings; r += 1) {
    const radius = 90 * (4900 / 90) ** (r / rings);
    for (let i = 0; i <= around; i += 1) {
      const turn = (i / around) * Math.PI * 2;
      const x = Math.sin(turn) * radius;
      const z = -Math.cos(turn) * radius;
      const y = valleyHeight(x, z);
      const e = 30 + radius * 0.02;
      const nx = (valleyHeight(x - e, z) - valleyHeight(x + e, z)) / (2 * e);
      const nz = (valleyHeight(x, z - e) - valleyHeight(x, z + e)) / (2 * e);
      positions.push(x / SMALLER, (y - deep) / SMALLER, z / SMALLER);
      own.push(nx, nz, y);
    }
  }
  // The far rings first: each nearer one is drawn over what it hides.
  for (let r = rings - 1; r >= 0; r -= 1) {
    for (let i = 0; i < around; i += 1) {
      const a = r * (around + 1) + i;
      const b = a + around + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('own', new Float32BufferAttribute(own, 3));
  shape.setIndex(index);
  const look = new ShaderMaterial({
    fog: false,
    side: DoubleSide,
    defines: { PLAIN_SKY: '' },
    uniforms: { ...AIR.uniforms, uWindTime: WIND.time, uNoise: { value: noiseMap } },
    vertexShader: /* glsl */ `
attribute vec3 own;
varying vec3 vOwn;
varying vec3 vAt;
varying vec3 vRay;
void main() {
	vOwn = own;
	vAt = position * ${SMALLER.toFixed(1)};
	vRay = ( modelMatrix * vec4( position, 1.0 ) ).xyz - cameraPosition;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: /* glsl */ `
${skyGlsl(SLOPE_SKY)}
uniform sampler2D uNoise;
float landNoise( vec2 p ) { return texture2D( uNoise, p / ${CELLS.toFixed(1)} ).r; }
varying vec3 vOwn;
varying vec3 vAt;
varying vec3 vRay;
void main() {
	vec3 ray = normalize( vRay );
	vec2 at = vAt.xz;
	float broad = landNoise( at * 0.0021 + 7.0 ) * 0.6 + landNoise( at * 0.0062 ) * 0.4;
	float fine = landNoise( at * 0.021 ) * 0.6 + landNoise( at * 0.052 + 3.0 ) * 0.4;
	vec3 facing = normalize( vec3( vOwn.x, 1.0, vOwn.y ) + vec3( fine - 0.5, 0.0, broad - 0.5 ) * 0.5 );
	float sun = clamp( dot( facing, uAirSun ) * 1.25, 0.0, 1.0 );
	vec3 wood = mix( vec3( 0.022, 0.055, 0.075 ), vec3( 0.075, 0.115, 0.085 ), sun ) * ( 0.7 + 0.6 * fine );
	vec3 field = mix( vec3( 0.30, 0.40, 0.58 ), vec3( 0.86, 0.84, 0.82 ), sun );
	float open = smoothstep( 0.58, 0.64, broad + ( fine - 0.5 ) * 0.22 ) * ( 1.0 - smoothstep( 120.0, 260.0, vOwn.z ) );
	open = max( open, smoothstep( 260.0, 400.0, vOwn.z + ( fine - 0.5 ) * 160.0 ) );
	vec3 color = mix( wood, field, open );
	// The lake: long, with bays and points, straight down the hill from the trail.
	vec2 l = ( at - vec2( 260.0, -1650.0 ) ) / vec2( 1150.0, 620.0 );
	float shore = length( l ) + ( broad - 0.5 ) * 0.9 + ( landNoise( at * 0.0045 + 20.0 ) - 0.5 ) * 0.35;
	float lake = 1.0 - smoothstep( 0.86, 0.885, shore );
	vec3 up = reflect( ray, normalize( vec3( ( landNoise( at * 0.03 + uWindTime * 0.05 ) - 0.5 ) * 0.05, 1.0, ( fine - 0.5 ) * 0.05 ) ) );
	vec3 water = mix( vec3( 0.015, 0.075, 0.16 ), skyColor( normalize( vec3( up.x, max( up.y, 0.02 ), up.z ) ) ) * 0.75, 0.38 );
	color = mix( color, vec3( 0.75, 0.80, 0.86 ), ( 1.0 - smoothstep( 0.885, 0.92, shore ) ) * ( 1.0 - lake ) * 0.8 );
	color = mix( color, water, lake );
	// The air between: the farther, the paler and bluer.
	float away = length( vRay ) * ${SMALLER.toFixed(1)};
	vec3 haze = skyColor( normalize( vec3( ray.x, 0.02, ray.z ) ) ) * 0.86;
	color = mix( color, haze, 1.0 - exp( - away * 0.00016 - max( away - 2600.0, 0.0 ) * 0.00010 ) );
	gl_FragColor = vec4( color, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(shape, look);
  mesh.name = 'valley';
  mesh.frustumCulled = false;
  return mesh;
};

/** Flakes in the air, for something to rush past: each falls through a box that goes along with the hero. */
const flakes = (count: number): { mesh: Mesh; middle: { value: { x: number; y: number; z: number } } } => {
  const shape = new InstancedBufferGeometry();
  const disc = new CircleGeometry(1, 6);
  shape.setAttribute('position', disc.getAttribute('position'));
  shape.setIndex(disc.getIndex());
  const random = seeded(5);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i += 1) seeds[i] = random();
  shape.setAttribute('own', new InstancedBufferAttribute(seeds, 4));
  const middle = { value: { x: 0, y: 0, z: 0 } };
  const mesh = new Mesh(
    shape,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uMiddle: middle, uWindTime: WIND.time },
      vertexShader: /* glsl */ `
attribute vec4 own;
uniform vec3 uMiddle;
uniform float uWindTime;
varying float vShow;
void main() {
	vec3 box = vec3( 30.0, 16.0, 40.0 );
	float t = uWindTime * ( 0.8 + 0.5 * own.w );
	vec3 p = own.xyz * box + vec3( t * 1.1 + sin( t + own.x * 40.0 ), - t * 1.3, sin( t * 0.7 + own.y * 40.0 ) );
	vec3 corner = uMiddle - box * vec3( 0.5, 0.35, 0.7 );
	p = corner + mod( p - corner, box );
	vec4 seen = viewMatrix * vec4( p, 1.0 );
	seen.xy += position.xy * ( 0.022 + 0.022 * own.w );
	vShow = smoothstep( 1.5, 4.0, - seen.z ) * smoothstep( 34.0, 18.0, - seen.z );
	gl_Position = projectionMatrix * seen;
}`,
      fragmentShader: /* glsl */ `
varying float vShow;
void main() { gl_FragColor = vec4( vec3( 1.0 ), 0.75 * vShow ); }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return { mesh, middle };
};

export const buildStorySlope = (level: Level, materials: StoryMaterials, renderer: WebGLRenderer): Forest & { dispose(): void } => {
  const { hill } = level;
  if (!hill) throw new Error('A ski slope needs a hill');
  const { plan } = hill;
  const simple = materials.simple;
  const group = new Group();
  group.name = 'ski-slope';
  const random = seeded(11);

  const noiseMap = noisePicture();
  const look = snowLook(simple, noiseMap);
  const lengths = snow(hill, look, simple);
  for (const { mesh } of lengths) group.add(mesh);

  // The firs stand where the rules have them, so what is bumped into is what is seen.
  const firs = new Firs(random, FIR_SQUARES);
  const tints = [0xffffff, 0xeef6ff, 0xf4f1e6, 0xe2eef2];
  const trees = plan.trees.filter((tree) => !tree.rock);
  const { bend } = plan;
  for (const tree of trees) {
    const at = laid(bend, tree.x, tree.z);
    firs.add(at.x, drawn(hill, tree.x, tree.z) - 0.35, at.z, tree.tall, tints[Math.floor(random() * tints.length)]);
  }
  firs.build(renderer, materials, { ...SLOPE_SUNLIGHT, from: SLOPE_AIR.light }, materials.snowBoughs, 0.84);
  group.add(firs.group);

  // Their shadows, laid across the trail by rough shapes that are never seen: the firs near and far cast them alike, so none pops up ahead.
  const darkness = mergeGeometries([
    new ConeGeometry(0.2, 0.5, 6, 1, true).translate(0, 0.38, 0),
    new ConeGeometry(0.15, 0.42, 6, 1, true).rotateY(0.5).translate(0, 0.6, 0),
    new ConeGeometry(0.09, 0.32, 6, 1, true).translate(0, 0.84, 0),
    new CylinderGeometry(0.02, 0.025, 0.2, 5, 1, true).translate(0, 0.08, 0),
  ]);
  const place = new Object3D();
  const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });
  // In lengths of the hill, so that only those near the sun's picture are drawn into it.
  const reach = 48;
  for (let from = -reach; from < plan.long + reach; from += reach) {
    const here = trees.filter((tree) => -tree.z >= from && -tree.z < from + reach);
    if (!here.length) continue;
    const casters = new InstancedMesh(darkness, unseen, here.length);
    here.forEach((tree, i) => {
      place.position.set(tree.x, drawn(hill, tree.x, tree.z) - 0.35, tree.z);
      place.rotation.set(0, random() * Math.PI, 0);
      place.scale.set(tree.tall, tree.tall, tree.tall);
      place.updateMatrix();
      casters.setMatrixAt(i, place.matrix);
    });
    casters.castShadow = true;
    bendCopies(casters, bend);
    group.add(casters);
  }

  // Poles down both edges of both trails, a flag on each: green for the green trail, black and orange for the black one.
  place.scale.setScalar(1);
  const cloth = skyLit(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), simple);
  for (const side of plan.sides) {
    const { stick, cloth: flag } = TRAIL_COLORS[side.name];
    const spots: { x: number; z: number; turn: number }[] = [];
    for (let s = 6; s < plan.finish; s += 9) {
      // Where there is one trail, one line of poles down each edge.
      if (side.name === 'black' && Math.abs(side.middle(s) - plan.sides[0].middle(s)) < 0.5) continue;
      for (const hand of [-1, 1]) {
        const x = side.middle(s) + hand * (side.half + 0.35);
        // Where the two trails are one, no poles stand in the middle of it.
        if (plan.sides.some((other) => other !== side && Math.abs(x - other.middle(s)) < other.half + 0.3)) continue;
        spots.push({ x, z: -s, turn: hand > 0 ? 0 : Math.PI });
      }
    }
    const poles = new InstancedMesh(pole(1.7, 0.035, stick, flag, { long: 0.55, high: 0.36 }), cloth, spots.length);
    spots.forEach(({ x, z, turn }, i) => {
      place.position.set(x, drawn(hill, x, z) - 0.1, z);
      place.rotation.set(0, turn, 0);
      place.updateMatrix();
      poles.setMatrixAt(i, place.matrix);
    });
    poles.castShadow = true;
    bendCopies(poles, bend);
    group.add(poles);
  }

  // The tall flags of each line a fall goes back to.
  const tallSpots: { x: number; z: number; turn: number }[] = [];
  for (const s of plan.flags) for (const side of plan.sides) for (const hand of [-1, 1]) tallSpots.push({ x: side.middle(s) + hand * (side.half + 0.7), z: -s, turn: hand > 0 ? 0 : Math.PI });
  const tall = new InstancedMesh(pole(5.4, 0.06, 0xf5f2e8, 0xff5a2a, { long: 1.7, high: 1.15 }), cloth, tallSpots.length);
  tallSpots.forEach(({ x, z, turn }, i) => {
    place.position.set(x, drawn(hill, x, z) - 0.2, z);
    place.rotation.set(0, turn, 0);
    place.updateMatrix();
    tall.setMatrixAt(i, place.matrix);
  });
  tall.castShadow = true;
  bendCopies(tall, bend);
  group.add(tall);

  // The signs where the trails part, and the banner over the finish: high enough to ride under, camera and all.
  const stand = (thing: Group, x: number, z: number): void => {
    const at = laid(bend, x, z);
    thing.position.set(at.x, drawn(hill, x, z), at.z);
    thing.rotation.y = at.turn;
    group.add(thing);
  };
  for (const { parts } of plan.forks) for (const [name, x] of [['green', -2.6], ['black', 2.6]] as const) stand(board(trailSign(name), 2.3, 2.3, 1, simple), x, -(parts + 27));
  const across = Math.max(...plan.sides.map((side) => side.half)) * 2 + 2.4;
  const arch = board(finishBanner, across, across * 0.15, 7.2, simple);
  stand(arch, 0, -plan.finish);

  const things = level.course ? buildCourse(level.course, hill, (x, z) => drawn(hill, x, z), simple) : null;
  if (things) group.add(things.group);
  const lift = plan.lift ? new LiftView(hill, plan.lift, (x, z) => drawn(hill, x, z), simple) : null;
  if (lift) group.add(lift.group);

  const air = flakes(simple ? 40 : 260);
  group.add(air.mesh);

  // Farthest first among themselves, and all of them after what is near.
  const sky = storySky('slope', simple);
  behindAll(sky, 1);
  const ranges = mountains(simple, SLOPE_SKY);
  ranges.children.forEach((range, i) => behindAll(range as Mesh, 1.1 + i * 0.1));
  sky.add(ranges);
  const below = valley(simple, noiseMap, plan.valley ?? VALLEY_BELOW);
  behindAll(below, 1.9);
  sky.add(below);
  // The peaks over the top of the hill: only where a camera looks back up it.
  const over = plan.views?.some((view) => view.kind === 'front') ? summits(simple, SMALLER, SLOPE_SKY) : null;
  if (over) {
    over.children.forEach((peaks) => behindAll(peaks as Mesh, 1.95));
    sky.add(over);
  }
  group.add(sky);

  let plain = simple;
  return {
    group,
    sky,
    crowns: firs.crowns,
    fog: { near: SLOPE_AIR.near, far: 900 },
    update(time, heroZ, heroX = 0) {
      if (lift && plan.lift) {
        lift.group.visible = -heroZ > plan.lift.from - 160 && -heroZ < plan.lift.to + 120;
        if (lift.group.visible) lift.update(time);
      }
      // What is behind the hero is only seen where the camera looks at it.
      const views = viewsAt(plan.views ?? [], -heroZ);
      if (over) over.visible = views.front > 0;
      const behind = views.front > 0 ? 190 : views.side > 0 ? 70 : 26;
      for (const { mesh, near, far, full, light } of lengths) {
        mesh.visible = far <= heroZ + behind;
        mesh.geometry = near < heroZ - SNOW_FULL ? light : full;
      }
      const at = laid(bend, heroX, heroZ);
      firs.show(at.x, at.z, plain);
      const ahead = laid(bend, heroX, heroZ - 6 * (1 - 2 * views.front));
      air.middle.value = { x: ahead.x, y: hill.ground(heroX, heroZ) + 3, z: ahead.z };
    },
    place(camera: Vector3) {
      // Everything about the valley is a twelfth of its size, so it moves a twelfth as far.
      for (const far of over ? [below, over] : [below]) far.position.set(-camera.x / SMALLER, -camera.y / SMALLER, -camera.z / SMALLER);
    },
    setDetail(share) {
      plain = simple || share < 0.3;
      (air.mesh.geometry as InstancedBufferGeometry).instanceCount = Math.round((simple ? 40 : 260) * share);
    },
    dispose() {
      firs.dispose();
      things?.dispose();
      lift?.dispose();
      for (const { full, light } of lengths) {
        full.dispose();
        light.dispose();
      }
      look.dispose();
      noiseMap.dispose();
    },
  };
};
