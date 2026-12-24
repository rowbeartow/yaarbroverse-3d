// The lake's surface in the storybook look, as in the lake painting: turquoise
// where you look down into it, deep blue further off, mirroring the shore, the
// mountains and the evening sky, with a path of gold toward the sun and a pale
// edge where it laps at the shore.
//
// One sheet of water goes round the camera wherever it is. What it mirrors is
// drawn first, from a camera as far under the surface as the real one is over
// it, onto a small picture: only things on the `MIRROR` layer (the sky, the
// mountains, the shores, trees as flat pictures, the big solids, the hero).
//
// Looks only: where the water is and how a hero swims come from the rules.

import {
  BufferGeometry,
  CustomBlending,
  DataTexture,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NoToneMapping,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  Plane,
  RGFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { seeded } from '../noise';
import { WIND } from '../materials';
import { AIR, WET_GLSL } from './air';
import { LAKE_SKY, skyGlsl } from './sky';
import { wavesGlsl } from '../water';

/** The layer of things the water mirrors. */
export const MIRROR = 1;

/** Puts a thing, and all its parts, among what the water mirrors. */
export const mirrored = <T extends Object3D>(thing: T): T => {
  thing.traverse((part) => part.layers.enable(MIRROR));
  return thing;
};

/** How deep the picture of the lake bed can say the water is, and how far it measures from a solid, in metres. */
const DEEPEST = 4.6;
const NEAREST = 3;

/** Little waves on a square that joins up with itself: how the surface slopes each way. */
const ripplePicture = (): DataTexture => {
  const size = 256;
  const random = seeded(404);
  const waves = Array.from({ length: 46 }, () => {
    // Whole waves to the square, so it joins up; longer along the wind than across it.
    const long = 2 + Math.floor(random() ** 1.6 * 17);
    const turn = Math.PI / 2 + (random() - 0.5) * 2.5;
    const kx = Math.round(Math.cos(turn) * long * 0.8);
    const ky = Math.round(Math.sin(turn) * long) || 1;
    return { kx, ky, phase: random() * Math.PI * 2, high: 1 / Math.hypot(kx, ky) ** 1.05 };
  });
  const sx = new Float32Array(size * size);
  const sy = new Float32Array(size * size);
  let most = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const a = ((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.phase;
        // Crests sharper than troughs.
        const c = Math.cos(a) * (1 + 0.45 * Math.sin(a)) * w.high;
        dx += c * w.kx;
        dy += c * w.ky;
      }
      const i = y * size + x;
      sx[i] = dx;
      sy[i] = dy;
      most = Math.max(most, Math.abs(dx), Math.abs(dy));
    }
  }
  const data = new Uint8Array(size * size * 2);
  for (let i = 0; i < size * size; i += 1) {
    data[i * 2] = Math.round((sx[i] / most) * 127 + 128);
    data[i * 2 + 1] = Math.round((sy[i] / most) * 127 + 128);
  }
  const picture = new DataTexture(data, size, size, RGFormat, UnsignedByteType);
  picture.wrapS = RepeatWrapping;
  picture.wrapT = RepeatWrapping;
  picture.minFilter = LinearMipmapLinearFilter;
  picture.magFilter = LinearFilter;
  picture.generateMipmaps = true;
  picture.anisotropy = 4;
  picture.needsUpdate = true;
  return picture;
};

export interface LakeShape {
  /** The box the bed is pictured in. Past its edge the water is deep. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surface: number;
  /** The height of the ground, under the water or out of it. */
  ground(x: number, z: number): number;
  /** How far a spot is from the nearest thing standing in the water. */
  clear(x: number, z: number): number;
}

/** Seen from above: how deep the water is, and how near something stands in it. */
const bedPicture = (lake: LakeShape): DataTexture => {
  const cell = 0.7;
  const wide = Math.ceil((lake.maxX - lake.minX) / cell);
  const long = Math.ceil((lake.maxZ - lake.minZ) / cell);
  const data = new Uint8Array(wide * long * 2);
  for (let k = 0; k < long; k += 1) {
    for (let i = 0; i < wide; i += 1) {
      const x = lake.minX + (i + 0.5) * cell;
      const z = lake.minZ + (k + 0.5) * cell;
      const at = (k * wide + i) * 2;
      data[at] = Math.round(Math.min(1, Math.max(0, (lake.surface - lake.ground(x, z)) / DEEPEST)) * 255);
      data[at + 1] = Math.round(Math.min(1, Math.max(0, lake.clear(x, z) / NEAREST)) * 255);
    }
  }
  const picture = new DataTexture(data, wide, long, RGFormat, UnsignedByteType);
  picture.minFilter = LinearFilter;
  picture.magFilter = LinearFilter;
  picture.needsUpdate = true;
  return picture;
};

/** Rings of points round the middle, close together there and far apart at the edge. */
const waterSheet = (rings: number, spokes: number, reach: number): BufferGeometry => {
  const positions: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r += 1) {
    const radius = 0.35 * r + reach * (r / rings) ** 4;
    for (let s = 0; s < spokes; s += 1) {
      const turn = ((s + (r % 2) * 0.5) / spokes) * Math.PI * 2;
      positions.push(Math.cos(turn) * radius, 0, Math.sin(turn) * radius);
      const here = 1 + (r - 1) * spokes + s;
      const next = 1 + (r - 1) * spokes + ((s + 1) % spokes);
      if (r === 1) index.push(0, next, here);
      else {
        const inner = here - spokes;
        const innerNext = next - spokes;
        // Every other ring is turned half a step, so the pairs lean the other way.
        if (r % 2) index.push(inner, innerNext, here, innerNext, next, here);
        else index.push(inner, innerNext, next, inner, next, here);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
};

export class LakeWater {
  readonly mesh: Mesh;
  private readonly look: ShaderMaterial;
  private readonly picture: WebGLRenderTarget | null;
  private readonly below = new PerspectiveCamera();
  private readonly textures: DataTexture[];
  private readonly surface: number;

  /** `sky` moves with whichever camera is drawing. */
  constructor(lake: LakeShape, private readonly sky: Object3D, simple: boolean) {
    this.surface = lake.surface;
    this.picture = simple ? null : new WebGLRenderTarget(2, 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    this.below.layers.set(MIRROR);
    const ripple = ripplePicture();
    const bed = bedPicture(lake);
    this.textures = [ripple, bed];
    this.look = new ShaderMaterial({
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      fog: false,
      uniforms: {
        ...AIR.uniforms,
        uWindTime: WIND.time,
        uTime: WIND.time,
        uMirror: { value: this.picture?.texture ?? null },
        uMirrorAt: { value: new Matrix4() },
        uRipple: { value: ripple },
        uBed: { value: bed },
        uBedBox: { value: new Vector4(lake.minX, lake.minZ, 1 / (lake.maxX - lake.minX), 1 / (lake.maxZ - lake.minZ)) },
      },
      defines: simple ? { PLAIN_SKY: '' } : { MIRRORED: '' },
      vertexShader: /* glsl */ `
uniform float uTime;
varying vec3 vAt;
varying vec2 vWave;
void main() {
	vec4 world = modelMatrix * vec4( position, 1.0 );
	vec2 p = world.xz;
	float h = 0.0;
	vec2 g = vec2( 0.0 );
	${wavesGlsl()}
	float near = 1.0 - smoothstep( 18.0, 60.0, length( position.xz ) );
	// Its crests come no higher than the still surface, so the shadows of fish, drawn just over that, are never cut by a wave.
	world.y += ( h - 0.069 ) * near;
	vAt = world.xyz;
	vWave = g * near;
	gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
${skyGlsl(LAKE_SKY)}
${WET_GLSL}
uniform sampler2D uMirror;
uniform mat4 uMirrorAt;
uniform sampler2D uRipple;
uniform sampler2D uBed;
uniform vec4 uBedBox;
varying vec3 vAt;
varying vec2 vWave;
vec2 ripple( vec2 at ) { return texture2D( uRipple, at ).rg * 2.0 - 1.0; }
void main() {
	vec3 ray = vAt - cameraPosition;
	float away = length( ray );
	vec3 view = - ray / away;
	vec2 p = vAt.xz;
	float t = uWindTime;
	// How the surface slopes here: the swell, and little waves crossing it.
	vec2 broad = ripple( p * 0.021 + t * vec2( 0.004, 0.006 ) );
	vec2 small = ripple( p * 0.083 + t * vec2( -0.010, 0.017 ) );
	vec2 fine = ripple( p * 0.27 + broad * 0.05 + t * vec2( 0.031, -0.024 ) );
	// Calm in some places and ruffled in others, as evening water is.
	float ruffled = 0.45 + 0.55 * smoothstep( 0.3, 0.7, skyNoise( p * 0.035 + t * 0.02 ) );
	vec2 slope = vWave * 0.8 + ( broad * 0.05 + small * 0.10 + fine * 0.055 ) * ruffled;
	vec3 facing = normalize( vec3( - slope.x, 1.0, - slope.y ) );
	float head = clamp( dot( facing, view ), 0.0, 1.0 );
	float mirror = 0.035 + 0.965 * pow( 1.0 - max( head, view.y * 0.6 ), 3.7 );

	vec2 onBed = ( p - uBedBox.xy ) * uBedBox.zw;
	vec4 bed = texture2D( uBed, clamp( onBed, 0.0, 1.0 ) );
	float inside = smoothstep( 0.0, 0.06, min( min( onBed.x, onBed.y ), min( 1.0 - onBed.x, 1.0 - onBed.y ) ) );
	float deep = mix( ${DEEPEST.toFixed(1)}, bed.r * ${DEEPEST.toFixed(1)}, inside );
	float beside = mix( ${NEAREST.toFixed(1)}, bed.g * ${NEAREST.toFixed(1)}, inside );

	// The water itself: turquoise in the shallows and where you look down into it, deep blue beyond.
	vec3 body = mix( vec3( 0.05, 0.46, 0.46 ), vec3( 0.010, 0.120, 0.285 ), 1.0 - exp( - deep * 0.62 ) );
	body = mix( body, vec3( 0.018, 0.315, 0.42 ), view.y * view.y * 0.9 );
	// Sun through the wave tops.
	body *= 1.0 + 1.3 * clamp( slope.y * 2.2 + slope.x * 1.2, -0.35, 0.8 );
	float net = wetThreads( p * 0.62 + slope * 3.0, t * 0.55 ) * smoothstep( 46.0, 6.0, away );
	body += vec3( 0.10, 0.42, 0.40 ) * net * 0.42;

	// How much of what is under it shows: less with depth, less with distance.
	float cloudy = 1.0 - exp( - deep / max( view.y, 0.22 ) * 0.4 );
	// Past the end of the bed there is nothing under the water to see.
	cloudy = mix( 1.0, cloudy, inside );
	cloudy = min( cloudy, mix( 0.56, 1.0, smoothstep( 22.0, 66.0, away ) ) );

	vec3 back = reflect( - view, normalize( vec3( - slope.x * 0.7, 1.0, - slope.y * 0.7 ) ) );
	back.y = abs( back.y );
	#ifdef MIRRORED
		vec4 at = uMirrorAt * vec4( vAt, 1.0 );
		vec2 seen = at.xy / at.w;
		vec2 push = slope * vec2( 0.30, 0.85 ) / ( 1.0 + away * 0.012 );
		// Drawn out up and down, as waves draw a reflection out.
		vec3 image = texture2D( uMirror, clamp( seen + push, 0.002, 0.998 ) ).rgb * 0.4;
		image += texture2D( uMirror, clamp( seen + push * 1.5 + vec2( 0.0, 0.012 ), 0.002, 0.998 ) ).rgb * 0.3;
		image += texture2D( uMirror, clamp( seen + push * 0.6 - vec2( 0.0, 0.010 ), 0.002, 0.998 ) ).rgb * 0.3;
	#else
		vec3 image = skyColor( back );
	#endif

	// The path of gold: broad and soft, with hard glints in it.
	vec3 glancing = reflect( - view, normalize( vec3( - slope.x * 1.6 - fine.x * 0.08, 1.0, - slope.y * 1.6 - fine.y * 0.08 ) ) );
	float toSun = max( dot( glancing, uAirSun ), 0.0 );
	vec3 glitter = vec3( 1.6, 0.92, 0.38 ) * ( pow( toSun, 60.0 ) * 0.16 + pow( toSun, 420.0 ) * 4.5 );

	// A pale edge where it laps at the shore, and round whatever stands in it.
	float wash = skyNoise( p * 1.7 + t * 0.25 ) * 0.6 + skyNoise( p * 4.3 - t * 0.3 ) * 0.4;
	float lap = 0.10 * sin( t * 0.9 + skyNoise( p * 0.23 ) * 9.0 );
	float edge = smoothstep( 0.42, 0.10, deep + lap + ( wash - 0.5 ) * 0.5 ) * step( 0.002, deep );
	float round = smoothstep( 0.36, 0.06, beside + lap * 0.7 + ( wash - 0.5 ) * 0.42 );
	// A second, thinner line further out, coming and going.
	float line = smoothstep( 0.10, 0.0, abs( deep - 0.75 - lap * 2.0 - ( wash - 0.5 ) * 0.5 ) ) * 0.35;
	float foam = clamp( max( max( edge, round ) * 0.62, line ), 0.0, 1.0 ) * smoothstep( 110.0, 40.0, away );

	// The brightest of what is mirrored is held back, so the gold keeps its colour and what floats in it still shows.
	image = image / ( 1.0 + 0.42 * max( image.r, max( image.g, image.b ) ) ) * 1.12;
	vec3 color = image * mirror + glitter + body * 1.15 * cloudy * ( 1.0 - mirror );
	float cover = mirror + cloudy * ( 1.0 - mirror );
	color = mix( color, vec3( 0.92, 1.02, 1.02 ), foam );
	cover = mix( cover, 1.0, foam );
	float haze = airAmount( ray, uWet.y );
	color = mix( color, airTint( ray, uWet.y ) * 0.92, haze );
	cover = mix( cover, 1.0, haze );
	gl_FragColor = vec4( color, cover );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(waterSheet(simple ? 26 : 60, simple ? 48 : 110, 430), this.look);
    this.mesh.name = 'lake-water';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Draws what the water mirrors, seen from `camera`. Call before the scene itself is drawn. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, width: number, height: number): void {
    this.mesh.position.set(camera.position.x, this.surface, camera.position.z);
    const { picture, below } = this;
    // Under the water nothing is mirrored on this side of it.
    if (!picture || camera.position.y < this.surface + 0.05) return;
    if (picture.width !== width || picture.height !== height) picture.setSize(width, height);
    camera.updateMatrixWorld();
    // The camera turned upside down under the surface.
    const over = (y: number): number => 2 * this.surface - y;
    const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    below.position.set(camera.position.x, over(camera.position.y), camera.position.z);
    below.up.set(up.x, -up.y, up.z);
    below.lookAt(ahead.x, over(ahead.y), ahead.z);
    below.near = camera.near;
    below.far = camera.far;
    below.updateMatrixWorld();
    below.projectionMatrix.copy(camera.projectionMatrix);
    const matrix = this.look.uniforms.uMirrorAt.value as Matrix4;
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(below.projectionMatrix).multiply(below.matrixWorldInverse);
    // Nothing under the surface is mirrored: the near side of the view is laid along it (Lengyel's oblique clipping).
    const plane = new Plane(new Vector3(0, 1, 0), -this.surface + 0.02).applyMatrix4(below.matrixWorldInverse);
    const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = below.projectionMatrix.elements;
    const q = new Vector4((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x;
    m[6] = clip.y;
    m[10] = clip.z + 1;
    m[14] = clip.w;
    below.projectionMatrixInverse.copy(below.projectionMatrix).invert();

    const before = { target: renderer.getRenderTarget(), tone: renderer.toneMapping, shadows: renderer.shadowMap.autoUpdate };
    renderer.toneMapping = NoToneMapping;
    renderer.shadowMap.autoUpdate = false;
    const skyAt = this.sky.position.clone();
    this.sky.position.copy(below.position);
    this.sky.updateMatrixWorld(true);
    renderer.setRenderTarget(picture);
    renderer.clear();
    renderer.render(scene, below);
    this.sky.position.copy(skyAt);
    this.sky.updateMatrixWorld(true);
    renderer.setRenderTarget(before.target);
    renderer.toneMapping = before.tone;
    renderer.shadowMap.autoUpdate = before.shadows;
  }

  dispose(): void {
    this.picture?.dispose();
    this.look.dispose();
    this.mesh.geometry.dispose();
    this.textures.forEach((texture) => texture.dispose());
  }
}
