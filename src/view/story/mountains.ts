// The Selkirks across the water, as in the lake painting: wooded foothills,
// then bare ridges, then high peaks with snow on them, pink where the low sun
// strikes and blue where it does not, paler with every range. They stand round
// the camera and move with it, like the sky, so they are never reached.

import { DoubleSide, Float32BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial } from 'three';
import { noise, rough, smooth } from '../noise';
import { AIR, WET_GLSL } from './air';
import { LAKE_SKY, skyGlsl } from './sky';
import { WIND } from '../materials';

interface Range {
  /** How far off its foot and its crest are drawn, in metres. */
  from: number;
  to: number;
  /** How high its tallest stands, in metres at that distance. */
  tall: number;
  seed: number;
  /** How many peaks to a turn. */
  peaks: number;
  /** 0 a wooded hill, 1 bare rock with snow on it. */
  bare: number;
  /** How much of it the air hides. */
  pale: number;
}

const RANGES: readonly Range[] = [
  { from: 340, to: 415, tall: 45, seed: 3.4, peaks: 15, bare: 1, pale: 0.16 },
  { from: 275, to: 335, tall: 23, seed: 9.2, peaks: 19, bare: 0.45, pale: 0.17 },
  { from: 215, to: 270, tall: 21, seed: 17.7, peaks: 15, bare: 0, pale: 0.1 },
];

/** Sharp crests: noise folded at its middle. */
const ridged = (x: number, y: number, seed: number): number => {
  let sum = 0;
  let size = 1;
  let weight = 1;
  let total = 0;
  for (let i = 0; i < 4; i += 1) {
    const n = (1 - Math.abs(noise(x / size + seed, y / size, seed * 1.7 + i) * 2 - 1)) ** 2;
    sum += n * size * weight;
    total += size;
    weight = Math.min(1, n * 1.8);
    size *= 0.5;
  }
  return sum / total;
};

/** How high a range stands `turn` radians round from north and `in_` of the way from its foot (0) to its crest (1) and down behind (over 1). */
const heightOf = (range: Range, turn: number, in_: number): number => {
  const x = (turn / (Math.PI * 2)) * range.peaks * 2;
  // The tallest stand a little right of straight ahead, as in the painting.
  const crowd = 0.55 + 0.45 * Math.exp(-(((turn - 0.12) / 0.5) ** 2)) + 0.12 * Math.sin(turn * 3 + range.seed);
  const slope = smooth(0, 1, in_) ** 1.15;
  if (range.bare < 0.2) return range.tall * (0.75 + 0.25 * crowd) * slope * (0.06 + 1.5 * noise(x * 0.62, in_ * 1.1, range.seed) ** 2) + rough(x * 5, in_ * 6, range.seed) * 0.7 * slope;
  return range.tall * crowd * slope * (0.22 + 1.02 * ridged(x, in_ * 2.1, range.seed));
};

const rangeShape = (range: Range, steps: number, rows: number): BufferGeometry => {
  const positions: number[] = [];
  const normals: number[] = [];
  const own: number[] = [];
  const index: number[] = [];
  const place = (turn: number, in_: number): [number, number, number] => {
    const radius = range.from + (range.to - range.from) * in_;
    return [Math.sin(turn) * radius, heightOf(range, turn, in_), -Math.cos(turn) * radius];
  };
  for (let i = 0; i <= steps; i += 1) {
    const turn = -Math.PI + (i / steps) * Math.PI * 2;
    for (let r = 0; r <= rows; r += 1) {
      const in_ = r / rows;
      const [x, y, z] = place(turn, in_);
      const a = place(turn + 0.006, in_);
      const b = place(turn, in_ + 0.03);
      const u = [a[0] - x, a[1] - y, a[2] - z];
      const v = [b[0] - x, b[1] - y, b[2] - z];
      const n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
      const length = Math.hypot(n[0], n[1], n[2]) * Math.sign(n[1] || 1) || 1;
      // The foot reaches below the horizon, behind the far water.
      positions.push(x, r === 0 ? -9 : y, z);
      normals.push(n[0] / length, n[1] / length, n[2] / length);
      own.push(y / range.tall, range.bare, range.pale);
      if (i < steps && r < rows) {
        const at = i * (rows + 1) + r;
        index.push(at, at + 1, at + rows + 1, at + 1, at + rows + 2, at + rows + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('own', new Float32BufferAttribute(own, 3));
  geometry.setIndex(index);
  return geometry;
};

/** A place on the wooded foothills, `turn` round from north, for a fir to stand. */
export const onFoothill = (turn: number, in_: number): { x: number; y: number; z: number } => {
  const range = RANGES[2];
  const radius = range.from + (range.to - range.from) * in_;
  return { x: Math.sin(turn) * radius, y: heightOf(range, turn, in_), z: -Math.cos(turn) * radius };
};

/** The peaks over the top of a ski hill: where each stands (metres from the top of the trail), how high over it, and how wide its foot is. */
const SUMMITS = [
  { x: 70, z: 440, tall: 320, wide: 900 },
  { x: -400, z: 620, tall: 120, wide: 700 },
  { x: 560, z: 470, tall: 190, wide: 760 },
  { x: 1050, z: 330, tall: 30, wide: 640 },
] as const;
/** How far under the top of the trail their feet are. */
const FOOT = 760;

const summitAt = (x: number, z: number): number => {
  let y = 0;
  SUMMITS.forEach((peak, i) => {
    const near = Math.max(0, 1 - Math.hypot(x - peak.x, z - peak.z) / peak.wide);
    y = Math.max(y, (peak.tall + FOOT) * near ** 1.25 * (0.58 + 0.42 * ridged(x * 0.0085, z * 0.0035, 5.3 + i * 3) + 0.34 * ridged(x * 0.021, z * 0.011, 2.1 + i)));
  });
  return y - FOOT;
};

/** The peaks themselves, `smaller` times smaller than life, to be drawn near and moved as something far off. Seen only from below them, down the hill. */
export const summits = (simple: boolean, smaller: number, sky: Parameters<typeof skyGlsl>[0]): Group => {
  const group = new Group();
  group.name = 'lake-mountains';
  const [across, rows] = simple ? [40, 12] : [170, 44];
  const positions: number[] = [];
  const normals: number[] = [];
  const own: number[] = [];
  const index: number[] = [];
  const e = 9;
  for (let r = 0; r <= rows; r += 1) {
    // The far side first: each nearer row is drawn over what it hides.
    const z = 900 - (r / rows) * 860;
    for (let c = 0; c <= across; c += 1) {
      const x = -1100 + (c / across) * 2800;
      const y = summitAt(x, z);
      const nx = (summitAt(x - e, z) - summitAt(x + e, z)) / (2 * e);
      const nz = (summitAt(x, z - e) - summitAt(x, z + e)) / (2 * e);
      // Lit as a painter would: the whole side faces the sun, so its spurs are told apart by which way across they face.
      const long = Math.hypot(nx * 2.4, 0.8, nz * 0.3);
      positions.push(x / smaller, y / smaller, z / smaller);
      normals.push((nx * 2.4) / long, 0.8 / long, (nz * 0.3) / long);
      // Below 0: the same thin air all the way down, for they are near.
      own.push(0.02 + (y + 330) / 620, 1, -0.24);
      if (r < rows && c < across) {
        const a = r * (across + 1) + c;
        index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
      }
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  shape.setAttribute('own', new Float32BufferAttribute(own, 3));
  shape.setIndex(index);
  const mesh = new Mesh(shape, rangeLook(sky));
  mesh.frustumCulled = false;
  group.add(mesh);
  return group;
};

const rangeLook = (sky: Parameters<typeof skyGlsl>[0]): ShaderMaterial =>
  new ShaderMaterial({
    side: DoubleSide,
    fog: false,
    // They lie in front of the sky and behind all else, whatever their distance; among themselves they sort by drawing order.
    depthWrite: false,
    uniforms: { ...AIR.uniforms, uWindTime: WIND.time },
    vertexShader: /* glsl */ `
attribute vec3 own;
varying vec3 vOwn;
varying vec3 vFace;
varying vec3 vAt;
void main() {
	vOwn = own;
	vFace = normal;
	vAt = position;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: /* glsl */ `
${skyGlsl(sky)}
${WET_GLSL}
varying vec3 vOwn;
varying vec3 vFace;
varying vec3 vAt;
void main() {
	vec3 ray = normalize( vAt );
	vec3 facing = normalize( vFace );
	float turn = atan( vAt.x, - vAt.z );
	// Broken rock: the facing nudged from place to place.
	// Longer down the slope than across it, as gullies are.
	vec2 p = vec2( turn * 170.0 + vAt.y * 0.35, vAt.y * 0.42 );
	float grain = skyNoise( p ) * 0.6 + skyNoise( p * 2.7 ) * 0.4;
	facing = normalize( facing + vec3( grain - 0.5, 0.0, skyNoise( p * 1.9 + 4.0 ) - 0.5 ) * 0.55 );
	float sun = clamp( dot( facing, normalize( uAirSun + vec3( 0.0, 0.12, 0.0 ) ) ) * 1.35 + 0.22, 0.0, 1.0 );
	float lit = smoothstep( 0.12, 0.62, sun );
	// Snow lies on what is high and not too steep.
	float snow = smoothstep( 0.30, 0.48, vOwn.x + ( facing.y - 0.55 ) * 0.5 + ( grain - 0.5 ) * 0.3 ) * smoothstep( 0.5, 1.0, vOwn.y );
	vec3 rock = mix( vec3( 0.105, 0.14, 0.25 ), vec3( 0.55, 0.35, 0.28 ), lit );
	vec3 cold = mix( vec3( 0.36, 0.48, 0.80 ), vec3( 1.22, 0.92, 0.82 ), lit );
	vec3 wood = mix( vec3( 0.014, 0.050, 0.068 ), vec3( 0.085, 0.115, 0.045 ), lit * 0.7 );
	// Woods stand in points: darker between, lighter at the tips.
	float trees = skyNoise( vec2( turn * 420.0, vAt.y * 2.2 ) );
	wood *= 0.65 + 0.8 * trees;
	float bare = smoothstep( 0.25, 0.55, vOwn.x + ( grain - 0.5 ) * 0.4 ) * smoothstep( 0.1, 0.5, vOwn.y );
	vec3 color = mix( wood, rock, bare );
	color = mix( color, cold, snow );
	// The air: more of it low down, where evening mist lies on the far shore.
	vec3 haze = skyColor( normalize( vec3( ray.x, 0.03, ray.z ) ) );
	float mist = vOwn.z < 0.0 ? - vOwn.z : vOwn.z + ( 1.0 - vOwn.z ) * exp( - max( vAt.y, 0.0 ) * 0.33 ) * 0.62;
	color = mix( color, haze * 0.86, clamp( mist, 0.0, 1.0 ) );
	if ( uWet.z > 0.0 ) color = mix( color, wetTint( ray ), uWet.z );
	gl_FragColor = vec4( color, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
  });

/** `sky` is the sky they stand against: their haze is its colour at the horizon. */
export const mountains = (simple: boolean, sky: Parameters<typeof skyGlsl>[0] = LAKE_SKY): Group => {
  const group = new Group();
  group.name = 'lake-mountains';
  const look = rangeLook(sky);
  RANGES.forEach((range, i) => {
    const mesh = new Mesh(rangeShape(range, simple ? 150 : 320, simple ? 5 : 9), look);
    mesh.renderOrder = -9 + i * 0.1;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return group;
};
