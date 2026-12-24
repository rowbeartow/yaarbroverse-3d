// The air of a storybook level: blue haze with distance, a deeper blue where
// the valley falls away, and gold where you look toward the sun, as in the
// Caputo Mountain forest paintings. Every material reads it, so a tree, a rock
// and a drifting leaf at the same place fade the same way.
//
// A level in the first look (the lake, until its turn) keeps the plain mist:
// one colour, by distance and below a height. `AIR.uniforms` holds which.

import { Color, Material, ShaderChunk, Vector3, Vector4 } from 'three';

/** Which way the storybook sun is, seen from the ground: ahead, up and to the left. */
export const STORY_SUN = new Vector3(-0.6, 0.62, -0.5).normalize();

export const AIR = {
  uniforms: {
    /** Toward the sun. */
    uAirSun: { value: STORY_SUN.clone() },
    /** The haze looking toward the sun, away from it, and down in the valley. */
    uAirGold: { value: new Color(0xffc062).multiplyScalar(1.25) },
    uAirBlue: { value: new Color(0x5f9cc0) },
    uAirDeep: { value: new Color(0x1f5f86) },
    /** x: 1 for the storybook air, 0 for the plain mist. y: how thick the haze is per metre. z: where the valley's haze begins. w: how fast it thickens going down. */
    uAirShape: { value: new Vector4(0, 0.0092, -5, 0.052) },
    /** How far from the camera the haze begins. */
    uAirNear: { value: 25 },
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
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	float airHeight = cameraPosition.y + vAirRay.y;
	if ( uAirShape.x > 0.5 ) {
		float amount = airAmount( vAirRay, airHeight );
		#ifdef AIR_GLOW
			// Light added to the picture fades out in the haze; it does not turn into it.
			gl_FragColor.rgb *= 1.0 - amount;
		#else
			gl_FragColor.rgb = mix( gl_FragColor.rgb, airTint( vAirRay, airHeight ), amount );
		#endif
	} else {
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		float mistFactor = smoothstep( ${top.toFixed(2)}, ${bottom.toFixed(2)}, airHeight );
		fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - mistFactor );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	}
#endif`;
};

const GOLD = AIR.uniforms.uAirGold.value.clone();
const BLUE = AIR.uniforms.uAirBlue.value.clone();
const DEEP = AIR.uniforms.uAirDeep.value.clone();

/**
 * Sets the air for a level: the storybook's, or the plain mist. `direct` is for
 * the slowest machines, whose picture is not finished afterwards: there the
 * haze is mixed in screen colours, so its colours are turned into those first.
 */
export const setAir = (story: boolean, direct: boolean): void => {
  AIR.uniforms.uAirShape.value.x = story ? 1 : 0;
  const { uAirGold, uAirBlue, uAirDeep } = AIR.uniforms;
  uAirGold.value.copy(GOLD);
  uAirBlue.value.copy(BLUE);
  uAirDeep.value.copy(DEEP);
  if (direct) for (const tint of [uAirGold, uAirBlue, uAirDeep]) tint.value.convertLinearToSRGB();
};
