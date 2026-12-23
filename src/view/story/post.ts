// What happens to the picture after the storybook scene is drawn: soft shade
// where things meet (worked out from how far away each place is), a glow round
// the brightest things, the filmic curve, and the warm-and-cool grade of the
// Caputo Mountain paintings. One drawing of the scene, then a few cheap passes
// at half size or less.

import {
  AdditiveBlending,
  ClampToEdgeWrapping,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  NoToneMapping,
  PerspectiveCamera,
  RedFormat,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const OVER = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`;

const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>): ShaderMaterial =>
  new ShaderMaterial({ vertexShader: OVER, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

/** Halvings of the picture that the glow is gathered over. */
const GLOW_STEPS = 5;

export interface PostSettings {
  /** Samples a pixel, for smooth edges. */
  samples: number;
  /** Soft shade where things meet. */
  shade: boolean;
}

export class StoryPost {
  private readonly main: WebGLRenderTarget;
  private readonly glow: WebGLRenderTarget[] = [];
  private readonly shades: [WebGLRenderTarget, WebGLRenderTarget] | null;
  private readonly quad = new FullScreenQuad();
  private readonly down: ShaderMaterial;
  private readonly up: ShaderMaterial;
  private readonly gather: ShaderMaterial;
  private readonly soften: ShaderMaterial;
  private readonly finish: ShaderMaterial;

  constructor(
    private readonly renderer: WebGLRenderer,
    settings: PostSettings,
  ) {
    const depth = new DepthTexture(1, 1, UnsignedIntType);
    depth.minFilter = NearestFilter;
    depth.magFilter = NearestFilter;
    this.main = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: settings.samples, depthTexture: depth });
    for (let i = 0; i < GLOW_STEPS; i += 1) {
      this.glow.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping }));
    }
    const half = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: UnsignedByteType, format: RedFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.shades = settings.shade ? [half(), half()] : null;

    this.down = pass(
      /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFirst;
varying vec2 vUv;
vec3 take( vec2 at ) {
	vec3 c = min( texture2D( uFrom, vUv + at * uTexel ).rgb, vec3( 24.0 ) );
	// Only what is brighter than lit grass glows, and one bright speck cannot flash on its own.
	if ( uFirst > 0.5 ) {
		float bright = max( c.r, max( c.g, c.b ) );
		c *= smoothstep( 0.85, 2.0, bright ) / ( 1.0 + bright * 0.35 );
	}
	return c;
}
void main() {
	vec3 c = take( vec2( 0.0 ) ) * 4.0;
	c += take( vec2( -1.0, -1.0 ) ) + take( vec2( 1.0, -1.0 ) ) + take( vec2( -1.0, 1.0 ) ) + take( vec2( 1.0, 1.0 ) );
	gl_FragColor = vec4( c / 8.0, 1.0 );
}`,
      { uFrom: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } },
    );
    this.up = pass(
      /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 take( vec2 at ) { return texture2D( uFrom, vUv + at * uTexel ).rgb; }
void main() {
	vec3 c = ( take( vec2( -1.0, 0.0 ) ) + take( vec2( 1.0, 0.0 ) ) + take( vec2( 0.0, -1.0 ) ) + take( vec2( 0.0, 1.0 ) ) ) * 2.0;
	c += take( vec2( -0.7, -0.7 ) ) + take( vec2( 0.7, -0.7 ) ) + take( vec2( -0.7, 0.7 ) ) + take( vec2( 0.7, 0.7 ) );
	gl_FragColor = vec4( c / 12.0 * 0.85, 1.0 );
}`,
      { uFrom: { value: null }, uTexel: { value: new Vector2() } },
    );
    this.up.blending = AdditiveBlending;
    this.up.transparent = true;
    const DEPTH = /* glsl */ `
uniform highp sampler2D uDepth;
uniform vec4 uLens; // near, far, half the view's width and height at one metre
varying vec2 vUv;
float awayAt( vec2 uv ) {
	float d = texture2D( uDepth, uv ).x * 2.0 - 1.0;
	return 2.0 * uLens.x * uLens.y / ( uLens.y + uLens.x - d * ( uLens.y - uLens.x ) );
}`;
    this.gather = pass(
      /* glsl */ `
${DEPTH}
uniform vec2 uTexel;
vec3 placeAt( vec2 uv ) { float away = awayAt( uv ); return vec3( ( uv * 2.0 - 1.0 ) * uLens.zw * away, - away ); }
void main() {
	vec3 here = placeAt( vUv );
	if ( here.z < -75.0 ) { gl_FragColor = vec4( 1.0 ); return; }
	// Which way the surface faces, from the nearer neighbour on each side.
	vec3 l = here - placeAt( vUv - vec2( uTexel.x, 0.0 ) );
	vec3 r = placeAt( vUv + vec2( uTexel.x, 0.0 ) ) - here;
	vec3 b = here - placeAt( vUv - vec2( 0.0, uTexel.y ) );
	vec3 t = placeAt( vUv + vec2( 0.0, uTexel.y ) ) - here;
	vec3 facing = normalize( cross( abs( l.z ) < abs( r.z ) ? l : r, abs( b.z ) < abs( t.z ) ? b : t ) );
	float reach = 0.85;
	float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
	vec2 span = min( reach / ( uLens.zw * - here.z ) * 0.5, vec2( 0.09 ) );
	float hidden = 0.0;
	for ( int i = 0; i < 12; i ++ ) {
		float share = ( float( i ) + 0.6 ) / 12.0;
		float a = float( i ) * 2.39996 + turn;
		vec3 to = placeAt( vUv + vec2( cos( a ), sin( a ) ) * span * share ) - here;
		float away = length( to );
		hidden += max( 0.0, dot( to, facing ) / max( away, 0.001 ) - 0.12 ) * smoothstep( reach * 1.7, reach * 0.3, away );
	}
	float open = 1.0 - clamp( hidden / 12.0 * 2.3, 0.0, 1.0 );
	gl_FragColor = vec4( mix( open, 1.0, smoothstep( 40.0, 75.0, - here.z ) ) );
}`,
      { uDepth: { value: depth }, uLens: { value: [0.1, 500, 1, 1] }, uTexel: { value: new Vector2() } },
    );
    this.soften = pass(
      /* glsl */ `
${DEPTH}
uniform sampler2D uFrom;
uniform vec2 uTexel;
void main() {
	float here = awayAt( vUv );
	float sum = 0.0;
	float weight = 0.0;
	for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) {
		vec2 at = vUv + ( vec2( float( x ), float( y ) ) + 0.5 ) * uTexel;
		float w = 1.0 / ( 0.04 + abs( awayAt( at ) - here ) / here * 8.0 );
		sum += texture2D( uFrom, at ).r * w;
		weight += w;
	}
	gl_FragColor = vec4( sum / weight );
}`,
      { uDepth: { value: depth }, uLens: { value: [0.1, 500, 1, 1] }, uFrom: { value: null }, uTexel: { value: new Vector2() } },
    );
    this.finish = pass(
      /* glsl */ `
#include <common>
uniform sampler2D uPicture;
uniform sampler2D uGlow;
uniform sampler2D uShade;
uniform float uShadeOn;
uniform float toneMappingExposure;
varying vec2 vUv;
vec3 curve( vec3 x ) {
	// A filmic curve that keeps colours full where they are bright.
	x *= toneMappingExposure;
	float peak = max( x.r, max( x.g, x.b ) );
	float mapped = ( peak * ( 2.35 * peak + 0.06 ) ) / ( peak * ( 2.2 * peak + 0.72 ) + 0.16 );
	vec3 c = x / max( peak, 0.0001 ) * mapped;
	// The very brightest go toward white, as on film.
	return mix( c, vec3( mapped ), smoothstep( 1.4, 9.0, peak ) * 0.7 );
}
void main() {
	vec3 c = texture2D( uPicture, vUv ).rgb;
	if ( uShadeOn > 0.5 ) {
		float open = texture2D( uShade, vUv ).r;
		// Shade is cool, never black.
		c *= mix( vec3( 0.2, 0.25, 0.36 ), vec3( 1.0 ), open );
	}
	c += texture2D( uGlow, vUv ).rgb * 0.16;
	c = curve( c );
	float grey = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	// Warm lights, cool darks, and fuller colour.
	c = mix( vec3( grey ), c, 1.06 );
	c *= mix( vec3( 0.93, 1.0, 1.08 ), vec3( 1.04, 1.0, 0.94 ), smoothstep( 0.05, 0.7, grey ) );
	vec2 off = ( vUv - 0.5 ) * vec2( 1.0, 0.85 );
	c *= 1.0 - dot( off, off ) * 0.42;
	c = saturate( c );
	// Deeper darks and clearer lights.
	c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.38 );
	c = mix( pow( c, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
	// A grain too fine to see, so the haze never shows in bands.
	c += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
	gl_FragColor = vec4( c, 1.0 );
}`,
      { uPicture: { value: this.main.texture }, uGlow: { value: this.glow[0].texture }, uShade: { value: this.shades?.[1].texture ?? null }, uShadeOn: { value: this.shades ? 1 : 0 }, toneMappingExposure: { value: 1 } },
    );
  }

  /** `width` and `height` are in screen pixels. */
  setSize(width: number, height: number): void {
    this.main.setSize(width, height);
    let w = width;
    let h = height;
    for (const target of this.glow) {
      w = Math.max(1, Math.floor(w / 2));
      h = Math.max(1, Math.floor(h / 2));
      target.setSize(w, h);
    }
    const halfW = Math.max(1, Math.floor(width / 2));
    const halfH = Math.max(1, Math.floor(height / 2));
    this.shades?.forEach((target) => target.setSize(halfW, halfH));
    (this.gather.uniforms.uTexel.value as Vector2).set(1 / halfW, 1 / halfH);
    (this.soften.uniforms.uTexel.value as Vector2).set(1 / halfW, 1 / halfH);
  }

  private draw(material: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.autoClear = false;
    this.quad.render(this.renderer);
    this.renderer.autoClear = true;
  }

  render(scene: Scene, camera: PerspectiveCamera, exposure = 1): void {
    const { renderer } = this;
    const before = renderer.toneMapping;
    renderer.toneMapping = NoToneMapping;
    renderer.setRenderTarget(this.main);
    renderer.render(scene, camera);

    if (this.shades) {
      const high = Math.tan((camera.fov * Math.PI) / 360);
      const lens = [camera.near, camera.far, high * camera.aspect, high];
      this.gather.uniforms.uLens.value = lens;
      this.soften.uniforms.uLens.value = lens;
      this.draw(this.gather, this.shades[0]);
      this.soften.uniforms.uFrom.value = this.shades[0].texture;
      this.draw(this.soften, this.shades[1]);
    }

    let from: Texture = this.main.texture;
    let size = { w: this.main.width, h: this.main.height };
    this.glow.forEach((target, i) => {
      this.down.uniforms.uFrom.value = from;
      this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      (this.down.uniforms.uTexel.value as Vector2).set(1 / size.w, 1 / size.h);
      this.draw(this.down, target);
      from = target.texture;
      size = { w: target.width, h: target.height };
    });
    // Back up again, each size laid over the next larger one.
    for (let i = this.glow.length - 2; i >= 0; i -= 1) {
      const small = this.glow[i + 1];
      this.addUp(small, this.glow[i]);
    }

    this.finish.uniforms.toneMappingExposure.value = exposure;
    this.draw(this.finish, null);
    renderer.toneMapping = before;
  }

  /** Lays a smaller glow over a larger one, blending on the card, so neither needs a copy. */
  private addUp(small: WebGLRenderTarget, large: WebGLRenderTarget): void {
    this.up.uniforms.uFrom.value = small.texture;
    (this.up.uniforms.uTexel.value as Vector2).set(1.4 / small.width, 1.4 / small.height);
    this.draw(this.up, large);
  }

  dispose(): void {
    this.main.depthTexture?.dispose();
    this.main.dispose();
    this.glow.forEach((target) => target.dispose());
    this.shades?.forEach((target) => target.dispose());
    for (const material of [this.down, this.up, this.gather, this.soften, this.finish]) material.dispose();
    this.quad.dispose();
  }
}
