// The storybook sky, and the light it gives. One set of colours makes both: a
// clear blue overhead, soft clouds, haze at the horizon and a blaze of gold
// where the sun is. The same sky, wrapped round with a green valley below,
// lights every solid thing (image-based lighting), so nothing is lit by a
// place it is not in.

import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';
import { AIR, AIR_GLSL } from './air';
import { WIND } from '../materials';

const SKY_GLSL = /* glsl */ `
${AIR_GLSL}
uniform float uWindTime;
varying vec3 vRay;
float skyHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float skyNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( skyHash( i ), skyHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( skyHash( i + vec2( 0.0, 1.0 ) ), skyHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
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

const material = (fragment: string): ShaderMaterial =>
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
    fragmentShader: `${SKY_GLSL}\nvoid main() {\n${fragment}\n\t#include <tonemapping_fragment>\n\t#include <colorspace_fragment>\n}`,
  });

/** The sky drawn behind everything. It follows the camera, so it is never reached. `plain` leaves out the clouds, for the slowest machines. */
export const storySky = (plain = false): Mesh => {
  const sky = new Mesh(new SphereGeometry(430, 32, 20), material('\tgl_FragColor = vec4( skyColor( normalize( vRay ) ), 1.0 );'));
  if (plain) sky.material.defines = { PLAIN_SKY: '' };
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
};

/** The light the sky and the valley give, ready for every solid thing to use. */
export const storyLight = (renderer: WebGLRenderer): Texture => {
  const scene = new Scene();
  const ground = new Color(0x3d6b52);
  const dome = new Mesh(
    new SphereGeometry(10, 48, 24),
    material(/* glsl */ `
	vec3 ray = normalize( vRay );
	vec3 above = skyColor( vec3( ray.x, max( ray.y, 0.02 ), ray.z ) );
	// Boughs overhead keep some of the sky out, more on the side away from the sun.
	above *= mix( 0.62, 1.0, smoothstep( -0.4, 0.8, dot( ray, uAirSun ) ) );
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
