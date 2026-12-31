// The storybook skies, and the light they give. One set of colours makes both: a
// clear blue overhead, soft clouds, haze at the horizon and a blaze of gold
// where the sun is. The same sky, wrapped round with a green valley below,
// lights every solid thing (image-based lighting), so nothing is lit by a
// place it is not in.

import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';
import { AIR, AIR_GLSL, WET_GLSL } from './air';
import { WIND } from '../materials';

const NOISE_GLSL = /* glsl */ `
float skyHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float skyNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( skyHash( i ), skyHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( skyHash( i + vec2( 0.0, 1.0 ) ), skyHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;

/** The grove's sky, seen in gaps between the trees. */
const GROVE_SKY = /* glsl */ `
vec3 skyColor( vec3 ray ) {
	float up = max( ray.y, 0.0 );
	vec3 haze = airTint( ray, uAirShape.z );
	vec3 high = vec3( 0.16, 0.42, 0.78 );
	vec3 color = mix( haze, high, 1.0 - exp( - up * 2.6 ) );
	#ifndef PLAIN_SKY
	vec2 at = ray.xz / ( up + 0.22 ) * 1.6 + uWindTime * 0.004;
	float cloud = skyNoise( at ) * 0.55 + skyNoise( at * 2.1 + 4.0 ) * 0.28 + skyNoise( at * 4.3 ) * 0.17;
	cloud = smoothstep( 0.5, 0.78, cloud ) * smoothstep( 0.02, 0.25, up );
	#endif
	float sun = max( dot( ray, uAirSun ), 0.0 );
	#ifndef PLAIN_SKY
	color = mix( color, mix( vec3( 0.95, 0.93, 0.9 ), vec3( 1.5, 1.15, 0.72 ), sun ), cloud * 0.75 );
	#endif
	color += vec3( 1.5, 1.0, 0.45 ) * ( pow( sun, 6.0 ) * 0.35 + pow( sun, 60.0 ) * 1.2 );
	return color;
}`;

/**
 * The lake's evening sky: deep blue overhead, peach and gold round a low sun,
 * and banks of tall cloud lit pink on the sun's side. The water reads it too
 * (lake-water.ts), for what it mirrors.
 */
export const LAKE_SKY = /* glsl */ `
float cloudAt( vec2 p ) {
	// Rounded heads: noise folded so its lumps bulge upward.
	float n = skyNoise( p ) * 0.5 + ( 1.0 - abs( skyNoise( p * 2.1 + 3.1 ) * 2.0 - 1.0 ) ) * 0.28;
	return n + ( 1.0 - abs( skyNoise( p * 4.4 + 7.7 ) * 2.0 - 1.0 ) ) * 0.14 + skyNoise( p * 9.0 ) * 0.08;
}
vec3 skyColor( vec3 ray ) {
	float up = max( ray.y, 0.0 );
	float sun = max( dot( ray, uAirSun ), 0.0 );
	// How far round toward the sun, whatever the height.
	float round = dot( normalize( ray.xz + 0.0001 ), normalize( uAirSun.xz ) ) * 0.5 + 0.5;
	vec3 low = mix( vec3( 0.50, 0.66, 0.92 ), vec3( 1.35, 0.70, 0.34 ), pow( round, 5.0 ) );
	vec3 mid = mix( vec3( 0.17, 0.42, 0.90 ), vec3( 0.62, 0.62, 0.74 ), pow( round, 9.0 ) );
	vec3 high = vec3( 0.045, 0.19, 0.62 );
	vec3 color = mix( low, mid, smoothstep( 0.0, 0.26, up ) );
	color = mix( color, high, smoothstep( 0.18, 0.85, up ) );
	color += vec3( 1.6, 0.85, 0.32 ) * ( pow( sun, 9.0 ) * 0.42 + pow( sun, 90.0 ) * 1.1 );
	color += vec3( 9.0, 6.2, 3.2 ) * smoothstep( 0.9986, 0.9991, sun );
	#ifndef PLAIN_SKY
	// Banks of cloud, standing on a level foot, the nearer ones higher up.
	float turn = atan( ray.x, - ray.z );
	for ( int i = 0; i < 2; i ++ ) {
		float k = float( i );
		float foot = 0.085 + 0.2 * k;
		float tall = 0.17 + 0.16 * k;
		vec2 p = vec2( turn * ( 5.2 - 1.9 * k ) + 11.0 * k + uWindTime * 0.0025 * ( 1.0 + k ), ( up - foot ) * ( 13.0 - 5.0 * k ) );
		float bank = smoothstep( 0.35, 0.75, skyNoise( vec2( turn * ( 1.7 - 0.4 * k ) + 5.0 * k + 2.0, 1.5 + k ) ) );
		float rise = ( up - foot ) / tall;
		float need = 0.42 + 0.62 * max( rise, 0.0 ) + ( 1.0 - bank ) * 0.6;
		float body = cloudAt( p );
		float here = smoothstep( need, need + 0.09, body ) * smoothstep( -0.05, 0.03, rise );
		// Lit where it falls away toward the sun and upward.
		vec2 toward = normalize( vec2( sin( atan( uAirSun.x, - uAirSun.z ) - turn ) * 1.6, 0.75 ) );
		float lit = clamp( 0.45 + ( body - cloudAt( p + toward * 0.32 ) ) * 3.2 + rise * 0.35, 0.0, 1.0 );
		vec3 shade = mix( vec3( 0.36, 0.44, 0.74 ), vec3( 0.80, 0.52, 0.52 ), round * round );
		vec3 bright = mix( vec3( 1.25, 1.02, 0.95 ), vec3( 1.75, 1.05, 0.58 ), round * round );
		color = mix( color, mix( shade, bright, lit ), here * ( 0.94 - 0.12 * k ) );
	}
	#endif
	return color;
}`;

/** What a shader that draws with a sky needs before it. */
export const skyGlsl = (sky: string): string => `${AIR_GLSL}\nuniform float uWindTime;\n${NOISE_GLSL}\n${sky}`;

/** The sky over the ski slope: clear and high, pale at the horizon, with a few thin streaks of cloud. */
export const SLOPE_SKY = /* glsl */ `
vec3 skyColor( vec3 ray ) {
	float up = max( ray.y, 0.0 );
	float sun = max( dot( ray, uAirSun ), 0.0 );
	vec3 color = mix( airTint( ray, uAirShape.z ), vec3( 0.20, 0.47, 0.90 ), smoothstep( 0.0, 0.32, up ) );
	color = mix( color, vec3( 0.05, 0.20, 0.62 ), smoothstep( 0.2, 0.9, up ) );
	#ifndef PLAIN_SKY
	vec2 at = ray.xz / ( up + 0.3 ) * vec2( 1.1, 3.4 ) + uWindTime * 0.003;
	float streak = skyNoise( at ) * 0.6 + skyNoise( at * 2.3 + 4.0 ) * 0.4;
	color = mix( color, vec3( 1.0, 0.98, 0.96 ), smoothstep( 0.55, 0.85, streak ) * smoothstep( 0.04, 0.3, up ) * 0.55 );
	#endif
	color += vec3( 1.5, 1.15, 0.7 ) * ( pow( sun, 8.0 ) * 0.22 + pow( sun, 90.0 ) * 1.0 );
	color += vec3( 8.0, 6.5, 4.5 ) * smoothstep( 0.9988, 0.9993, sun );
	return color;
}`;

export type SkyName = 'grove' | 'lake' | 'slope';
const SKIES: Record<SkyName, string> = { grove: GROVE_SKY, lake: LAKE_SKY, slope: SLOPE_SKY };
/** What throws light back up from below under each sky: greenery, water, or snow. */
const GROUND: Record<SkyName, number> = { grove: 0x3d6b52, lake: 0x2f6f86, slope: 0xb4c6dc };

const material = (name: SkyName, fragment: string): ShaderMaterial =>
  new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { ...AIR.uniforms, uWindTime: WIND.time },
    vertexShader: /* glsl */ `
varying vec3 vRay;
void main() {
	vRay = position;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `${skyGlsl(SKIES[name])}\n${WET_GLSL}\nvarying vec3 vRay;\nvoid main() {\n${fragment}\n\t#include <tonemapping_fragment>\n\t#include <colorspace_fragment>\n}`,
  });

/** The sky drawn behind everything. It follows the camera, so it is never reached. `plain` leaves out the clouds, for the slowest machines. */
export const storySky = (name: SkyName = 'grove', plain = false): Mesh => {
  const sky = new Mesh(new SphereGeometry(430, 32, 20), material(name, `
	vec3 ray = normalize( vRay );
	vec3 color = skyColor( ray );
	// From under a lake there is only water to see.
	if ( uWet.z > 0.0 ) color = mix( color, wetTint( ray ), uWet.z );
	gl_FragColor = vec4( color, 1.0 );`));
  if (plain) sky.material.defines = { PLAIN_SKY: '' };
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
};

/** The light the sky and the ground (or the water) give, ready for every solid thing to use. */
export const storyLight = (renderer: WebGLRenderer, name: SkyName = 'grove'): Texture => {
  const scene = new Scene();
  const open = name !== 'grove';
  const ground = new Color(GROUND[name]);
  const dome = new Mesh(
    new SphereGeometry(10, 48, 24),
    material(name, /* glsl */ `
	vec3 ray = normalize( vRay );
	vec3 above = skyColor( vec3( ray.x, max( ray.y, 0.02 ), ray.z ) );
	// Boughs overhead keep some of the sky out, more on the side away from the sun.
	above *= mix( ${open ? '0.95' : '0.62'}, 1.0, smoothstep( -0.4, 0.8, dot( ray, uAirSun ) ) );
	vec3 below = mix( vec3( ${ground.r.toFixed(3)}, ${ground.g.toFixed(3)}, ${ground.b.toFixed(3)} ), airTint( ray, uAirShape.z - 12.0 ), 0.35 ) * 0.62;
	gl_FragColor = vec4( mix( below, above, smoothstep( -0.12, 0.12, ray.y ) ), 1.0 );`),
  );
  scene.add(dome);
  const maker = new PMREMGenerator(renderer);
  const light = maker.fromScene(scene, 0.02).texture;
  maker.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return light;
};
