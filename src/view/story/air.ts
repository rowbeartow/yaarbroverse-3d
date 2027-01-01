// The air of a storybook level: haze that thickens with distance (blue, deeper
// where a valley falls away, gold toward the sun), as in the Caputo Mountain
// paintings. Every material reads it, so a tree, a rock and a drifting leaf at
// the same place fade the same way. Where a level has a lake, the same lines
// light whatever is under the water: its colours go blue-green with depth, and
// threads of sunlight move over it; and when the camera is under too, the water
// closes in instead of the haze.
//
// A level in the first look keeps the plain mist: one colour, by distance and
// below a height. `AIR.uniforms` holds which.

import { Color, Material, ShaderChunk, Vector3, Vector4 } from 'three';
import { WIND } from '../materials';

/** Which way the grove's sun is, seen from the ground: ahead, up and to the left. */
export const STORY_SUN = new Vector3(-0.6, 0.62, -0.5).normalize();

/** One level's air and sun. */
export interface AirLook {
  /** Toward the sun in the picture: where the sky blazes and the haze goes gold. */
  sun: Vector3;
  /** Toward the light that lands on things: the same way round, but it may stand higher, so tops are not left dim. */
  light: Vector3;
  gold: Color;
  blue: Color;
  deep: Color;
  /** How thick the haze is per metre, how far from the camera it begins, and where a valley's haze begins and how fast it thickens going down. */
  thick: number;
  near: number;
  valley: number;
  falling: number;
  /** The height of a lake's surface, or null. */
  water: number | null;
}

export const GROVE_AIR: AirLook = {
  sun: STORY_SUN,
  light: STORY_SUN,
  gold: new Color(0xffc062).multiplyScalar(1.25),
  blue: new Color(0x5f9cc0),
  deep: new Color(0x1f5f86),
  thick: 0.0092,
  near: 25,
  valley: -5,
  falling: 0.052,
  water: null,
};

/** Evening on the lake: a low sun ahead and to the right, peach near it, clear blue away from it. */
export const LAKE_AIR: AirLook = {
  sun: new Vector3(Math.sin(0.5) * 0.92, 0.36, -Math.cos(0.5) * 0.92).normalize(),
  light: new Vector3(Math.sin(0.62) * 0.8, 0.72, -Math.cos(0.62) * 0.8).normalize(),
  gold: new Color(0xffb878).multiplyScalar(1.2),
  blue: new Color(0x86b4dc),
  deep: new Color(0x3f7fae),
  thick: 0.0036,
  near: 45,
  valley: -900,
  falling: 0,
  water: 0,
};

/** High on a ski slope: thin clear air and a sun ahead and to the left, so the hill's shadows lie across the trail. */
export const SLOPE_AIR: AirLook = {
  sun: new Vector3(-0.62, 0.5, -0.6).normalize(),
  light: new Vector3(-0.66, 0.62, -0.42).normalize(),
  gold: new Color(0xffe3bd).multiplyScalar(1.05),
  blue: new Color(0xa9cdee),
  deep: new Color(0x6f9fcc),
  thick: 0.0016,
  near: 60,
  valley: -9000,
  falling: 0,
  water: null,
};

export const AIR = {
  uniforms: {
    /** Toward the sun. */
    uAirSun: { value: STORY_SUN.clone() },
    /** The haze looking toward the sun, away from it, and down in the valley. */
    uAirGold: { value: GROVE_AIR.gold.clone() },
    uAirBlue: { value: GROVE_AIR.blue.clone() },
    uAirDeep: { value: GROVE_AIR.deep.clone() },
    /** x: 1 for the storybook air, 0 for the plain mist. y: how thick the haze is per metre. z: where the valley's haze begins. w: how fast it thickens going down. */
    uAirShape: { value: new Vector4(0, 0.0092, -5, 0.052) },
    /** How far from the camera the haze begins. */
    uAirNear: { value: 25 },
    /** x: 1 where there is a lake. y: its surface. z: how far under it the camera is looking from, 0 to 1. w: how far a swimmer sees. */
    uWet: { value: new Vector4(0, 0, 0, 20) },
    /** The water a swimmer looks into: toward the light above, and down into the dark. */
    uWetHigh: { value: new Color(0x2f9fa8) },
    uWetLow: { value: new Color(0x0b3a5a) },
    uWetTime: WIND.time,
  },
};

/** The haze as GLSL: `airAmount` is how much of a place is hidden, `airTint` the colour it fades to. */
export const AIR_GLSL = /* glsl */ `
uniform vec3 uAirSun;
uniform vec3 uAirGold;
uniform vec3 uAirBlue;
uniform vec3 uAirDeep;
uniform vec4 uAirShape;
uniform float uAirNear;
float airAmount( vec3 ray, float height ) {
	float far = max( 0.0, length( ray ) - uAirNear ) * uAirShape.y;
	float down = max( 0.0, uAirShape.z - height ) * uAirShape.w;
	return 1.0 - exp( - far * sqrt( far + 0.2 ) - down * ( 1.0 + 0.5 * down ) );
}
vec3 airTint( vec3 ray, float height ) {
	vec3 toward = normalize( ray );
	float sun = clamp( dot( toward, uAirSun ) * 0.5 + 0.5, 0.0, 1.0 );
	float down = clamp( ( uAirShape.z - height ) * 0.035, 0.0, 1.0 );
	vec3 tint = mix( uAirBlue, uAirDeep, down );
	return mix( tint, uAirGold, pow( sun, 4.0 ) * ( 1.0 - 0.75 * down ) );
}`;

/**
 * What water does to the light on something under it, as GLSL. `wetLight` is
 * what is left of each colour `depth` metres down, with the bright threads that
 * sunlight makes through waves; `wetTint` is the water itself, seen along `ray`.
 */
export const WET_GLSL = /* glsl */ `
uniform vec4 uWet;
uniform vec3 uWetHigh;
uniform vec3 uWetLow;
uniform float uWetTime;
float wetThreads( vec2 p, float t ) {
	// Two nets of light sliding over each other: bright only where both are.
	vec2 a = p + vec2( sin( p.y * 1.3 + t ), cos( p.x * 1.1 - t * 0.8 ) ) * 0.42;
	vec2 b = p * 1.31 + vec2( sin( p.y * 1.7 - t * 0.9 ), cos( p.x * 1.5 + t * 1.1 ) ) * 0.4 + 3.7;
	float u = 1.0 - abs( sin( a.x * 1.9 ) * cos( a.y * 1.7 ) );
	float v = 1.0 - abs( sin( b.x * 1.6 + 0.8 ) * cos( b.y * 1.9 ) );
	return pow( u * v, 4.0 );
}
vec3 wetLight( vec3 at, float depth ) {
	vec3 left = exp( - depth * vec3( 0.17, 0.045, 0.035 ) );
	float net = wetThreads( at.xz * 1.15 + at.y * vec2( 0.7, -0.5 ), uWetTime * 0.9 );
	return left * ( 0.84 + 3.6 * net * exp( - depth * 0.12 ) * smoothstep( 0.0, 0.5, depth ) );
}
vec3 wetTint( vec3 ray ) {
	vec3 toward = normalize( ray );
	float sun = clamp( dot( toward, uAirSun ) * 0.5 + 0.5, 0.0, 1.0 );
	return mix( uWetLow, uWetHigh, smoothstep( -0.75, 0.65, toward.y + 0.25 * sun ) ) * ( 0.85 + 0.4 * sun * sun );
}`;

let installed = false;

/** Teaches every material the air. Call once, before anything is drawn. `top` and `bottom` are the plain mist's heights. */
export const installAir = (top: number, bottom: number): void => {
  if (installed) return;
  installed = true;
  // Every built-in material asks its prototype before it compiles, so the
  // shared numbers reach all of them, and a change shows everywhere at once.
  Material.prototype.onBeforeCompile = function onBeforeCompile(shader): void {
    Object.assign(shader.uniforms, AIR.uniforms);
  };
  ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vAirRay;
#endif`;
  ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	// From the camera to the point, in the world: the view turned back.
	vAirRay = mvPosition.xyz * mat3( viewMatrix );
#endif`;
  ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vAirRay;
	uniform float fogNear;
	uniform float fogFar;
	${AIR_GLSL}
	${WET_GLSL}
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	float airHeight = cameraPosition.y + vAirRay.y;
	if ( uAirShape.x > 0.5 ) {
		float amount = airAmount( vAirRay, airHeight );
		vec3 hazeTint = airTint( vAirRay, airHeight );
		#ifdef AIR_FAR
			// Trees across the water stand clear of the haze, their feet in the evening mist.
			amount = amount * 0.22 + 0.62 * exp( - max( airHeight - uWet.y, 0.0 ) * 0.2 );
		#endif
		if ( uWet.x > 0.5 ) {
			#ifndef AIR_GLOW
				float under = uWet.y - airHeight;
				if ( under > 0.0 ) gl_FragColor.rgb *= wetLight( cameraPosition + vAirRay, under );
			#endif
			if ( uWet.z > 0.0 ) {
				float away = length( vAirRay ) / uWet.w;
				amount = mix( amount, 1.0 - exp( - 3.2 * away * sqrt( away ) ), uWet.z );
				hazeTint = mix( hazeTint, wetTint( vAirRay ), uWet.z );
			}
		}
		#ifdef AIR_GLOW
			// Light added to the picture fades out in the haze; it does not turn into it.
			gl_FragColor.rgb *= 1.0 - amount;
		#else
			gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeTint, amount );
		#endif
	} else {
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		float mistFactor = smoothstep( ${top.toFixed(2)}, ${bottom.toFixed(2)}, airHeight );
		fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - mistFactor );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	}
#endif`;
};

const WET_HIGH = AIR.uniforms.uWetHigh.value.clone();
const WET_LOW = AIR.uniforms.uWetLow.value.clone();

/**
 * Sets the air for a level: a storybook one, or (null) the plain mist. `direct`
 * is for the slowest machines, whose picture is not finished afterwards: there
 * the haze is mixed in screen colours, so its colours are turned into those first.
 */
export const setAir = (look: AirLook | null, direct: boolean): void => {
  const { uAirSun, uAirGold, uAirBlue, uAirDeep, uAirShape, uAirNear, uWet, uWetHigh, uWetLow } = AIR.uniforms;
  const air = look ?? GROVE_AIR;
  uAirSun.value.copy(air.sun);
  uAirShape.value.set(look ? 1 : 0, air.thick, air.valley, air.falling);
  uAirNear.value = air.near;
  uWet.value.set(look && air.water !== null ? 1 : 0, air.water ?? 0, 0, uWet.value.w);
  uAirGold.value.copy(air.gold);
  uAirBlue.value.copy(air.blue);
  uAirDeep.value.copy(air.deep);
  uWetHigh.value.copy(WET_HIGH);
  uWetLow.value.copy(WET_LOW);
  if (direct) for (const tint of [uAirGold, uAirBlue, uAirDeep, uWetHigh, uWetLow]) tint.value.convertLinearToSRGB();
};

/** How far into a swimmer's view the picture is, 0 (above the water) to 1. */
export const setUnder = (share: number): void => {
  AIR.uniforms.uWet.value.z = AIR.uniforms.uWet.value.x > 0.5 ? share : 0;
};
