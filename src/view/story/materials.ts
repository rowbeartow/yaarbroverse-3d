// The storybook look's surfaces. Solid things (bark, moss, rock, roots, earth)
// share one kind of material, with moss that settles on whatever faces the
// sky; leafy things share another, lit softly from all sides and glowing when
// the sun is behind them. Everything reads the storybook air (air.ts).
//
// Looks only. Nothing here affects the game rules.

import {
  Color,
  DoubleSide,
  FrontSide,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  type Texture,
} from 'three';
import type { Assets, SetName } from '../assets';
import { WIND, patched, type Lit } from '../materials';
import { gillsPicture, ringsPicture } from '../pictures';
import { capPicture } from './pictures';

/** Where the hero is, for grass that bends away from its feet. */
export const FEET = { value: new Vector3(0, -999, 0) };

interface SolidLook {
  color?: number;
  bump?: number;
  roughness?: number;
  /** How readily moss settles on what faces the sky, 0 to 1. */
  moss?: number;
  /** A second picture, shown where a shape's `blend` says so. */
  second?: SetName;
  /** How the second picture is laid: its tiles for each of the first's. */
  secondScale?: number;
  doubleSided?: boolean;
}

/** Moss seen from too far off to make out: its picture's own average, as GLSL. */
const MOSS_TONE = 'vec3( 0.248, 0.344, 0.034 )';
/** Tiles of moss a metre. */
const MOSS_SCALE = 0.42;

/** Adds moss, crowded-in shade and an optional second picture to a lit material. Shapes carry them as `wear`. */
const worn = (material: Lit, simple: boolean, mossMap: Texture, look: SolidLook, second: { color: Texture; normal: Texture } | null): Lit => {
  const settle = look.moss ?? 0;
  const scale = (look.secondScale ?? 1).toFixed(3);
  patched(material, `worn:${settle}:${second ? scale : 0}`, (shader) => {
    shader.uniforms.uMossMap = { value: mossMap };
    if (second) {
      shader.uniforms.uSecondMap = { value: second.color };
      shader.uniforms.uSecondNormal = { value: second.normal };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 wear;\nvarying vec3 vWear;\nvarying vec3 vMossAt;\nvarying vec3 vSolidUp;')
      .replace(
        '#include <fog_vertex>',
        /* glsl */ `#include <fog_vertex>
	vWear = wear;
	vMossAt = cameraPosition + mvPosition.xyz * mat3( viewMatrix );
	vSolidUp = normalize( transformedNormal * mat3( viewMatrix ) );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uMossMap;
varying vec3 vWear;
varying vec3 vMossAt;
varying vec3 vSolidUp;
float mossAmount = 0.0;
${second ? 'uniform sampler2D uSecondMap;\nuniform sampler2D uSecondNormal;\nfloat secondAmount = 0.0;' : ''}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
	{
		${
          second
            ? `vec3 secondColor = texture2D( uSecondMap, vMapUv * ${scale} ).rgb;
		// The second picture shows through the first's dark places before its light ones.
		secondAmount = smoothstep( 0.35, 0.65, vWear.z + ( 0.25 - dot( diffuseColor.rgb, vec3( 0.7 ) ) ) * 0.7 * step( 0.01, vWear.z ) * step( vWear.z, 0.99 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, secondColor, secondAmount );`
            : ''
        }
		vec3 up = normalize( vSolidUp );
		${
          simple
            ? `// The slowest machines get moss of one colour: reading its picture for every point costs them more than it shows.
		vec3 mossColor = ${MOSS_TONE};
		float settled = ${settle.toFixed(2)} * smoothstep( 0.25, 0.8, up.y );
		mossAmount = smoothstep( 0.42, 0.64, max( vWear.x, settled ) ) * 0.85;`
            : `// Moss lies flat on what faces the sky, and hangs down what does not.
		vec3 flatMoss = texture2D( uMossMap, vMossAt.xz * ${MOSS_SCALE} ).rgb;
		vec3 sideMoss = texture2D( uMossMap, vMapUv * 0.9 ).rgb;
		vec3 mossColor = mix( sideMoss, flatMoss, smoothstep( 0.45, 0.75, up.y ) );
		// Where moss has taken hold: big soft patches, the same picture read very large.
		float patches = dot( texture2D( uMossMap, vec2( vMossAt.x + vMossAt.z, vMossAt.y ) * 0.031 ).rgb, vec3( 0.5, 0.6, 0.3 ) );
		float settled = ${settle.toFixed(2)} * smoothstep( 0.25, 0.8, up.y );
		float grain = mossColor.g * 0.9 - dot( diffuseColor.rgb, vec3( 0.55 ) );
		mossAmount = smoothstep( 0.4, 0.62, max( vWear.x * ( 0.55 + patches ), settled ) + grain * 0.35 ) * step( 0.02, vWear.x + settled );`
        }
		diffuseColor.rgb = mix( diffuseColor.rgb, mossColor, mossAmount );
	}`,
      );
    if (!simple) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.95, mossAmount );')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
	{
		vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
		${second ? `mapN = mix( mapN, texture2D( uSecondNormal, vNormalMapUv * ${scale} ).xyz * 2.0 - 1.0, secondAmount );` : ''}
		mapN.xy *= normalScale * ( 1.0 - 0.6 * mossAmount );
		normal = normalize( tbn * mapN );
	}`,
        );
    }
    // Light that cannot find its way in: all of the soft light, and some of the sun's.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `#include <aomap_fragment>
	{
		vec3 crowded = mix( vec3( 0.30, 0.36, 0.5 ) * vWear.y, vec3( 1.0 ), vWear.y );
		reflectedLight.indirectDiffuse *= crowded * vWear.y;
		reflectedLight.indirectSpecular *= vWear.y * vWear.y;
		reflectedLight.directDiffuse *= mix( 0.45, 1.0, vWear.y );
	}`,
    );
  });
  return material;
};

interface LeafLook {
  map?: Texture;
  /** How far the wind moves a tip, in metres, and how fast. */
  sway: number;
  speed?: number;
  /** Bends away from the hero's feet. */
  parts?: boolean;
  /** How strongly it glows with the sun behind it. */
  glow?: number;
  /** Colours its points say, on top of the picture's. */
  painted?: boolean;
  tone?: number;
  /** How much fuller the picture is made for each halving in the distance. */
  fill?: number;
  /** How much snow lies on what faces the sky, 0 to 1. */
  snow?: number;
}

/** The soft light on leaves: from the sky, from the sunny side, and thrown up from the ground. */
const LEAF_LIGHT = {
  sky: { value: new Color(0x8fb8d4).multiplyScalar(0.8) },
  sunny: { value: new Color(0xffd890).multiplyScalar(0.8) },
  ground: { value: new Color(0x2f4f48).multiplyScalar(0.8) },
};

/**
 * A leafy material: a picture cut out of the air, soft at its edges where the
 * picture is drawn with several samples a pixel. Its points carry `sway`
 * (0 at a root, 1 at a tip) and `light` (how deep in the shade they sit).
 */
const leafy = (simple: boolean, look: LeafLook): MeshLambertMaterial => {
  const material = new MeshLambertMaterial({ map: look.map ?? null, color: look.tone ?? 0xffffff, side: DoubleSide, vertexColors: look.painted ?? false, alphaTest: look.map ? 0.45 : 0 });
  patched(material, `leafy:${simple}:${JSON.stringify([look.sway, look.speed, look.parts, look.glow, look.fill, look.snow])}`, (shader) => {
    shader.uniforms.uWindTime = WIND.time;
    shader.uniforms.uFeet = FEET;
    shader.uniforms.uLeafSky = LEAF_LIGHT.sky;
    shader.uniforms.uLeafSunny = LEAF_LIGHT.sunny;
    shader.uniforms.uLeafGround = LEAF_LIGHT.ground;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nattribute float light;\nuniform float uWindTime;\nuniform vec3 uFeet;\nvarying float vLight;')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
	vLight = light;
	vec4 leafAt = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		leafAt = instanceMatrix * leafAt;
	#endif
	leafAt = modelMatrix * leafAt;
	{
		// Slow gusts that cross the grove, and a quick flutter at the tips.
		float t = uWindTime * ${(look.speed ?? 1).toFixed(2)};
		float gust = 0.6 + 0.4 * sin( t * 0.7 - leafAt.x * 0.09 - leafAt.z * 0.06 );
		float a = sin( t * 1.5 + leafAt.x * 0.45 + leafAt.z * 0.37 );
		float b = sin( t * 4.1 + leafAt.x * 2.3 + leafAt.y * 1.9 + leafAt.z * 1.7 );
		leafAt.xyz += vec3( a * gust + b * 0.22, b * 0.16, a * 0.45 - b * 0.18 ) * sway * ${look.sway.toFixed(3)};
		${
          look.parts
            ? `vec2 away = leafAt.xz - uFeet.xz;
		float near = length( away );
		float press = smoothstep( 0.95, 0.15, near ) * smoothstep( 1.1, 0.0, abs( leafAt.y - uFeet.y ) ) * sway;
		leafAt.xz += away / max( near, 0.05 ) * press * 0.42;
		leafAt.y -= press * 0.2;`
            : ''
        }
	}
	vec4 mvPosition = viewMatrix * leafAt;
	gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLeafSky;\nuniform vec3 uLeafSunny;\nuniform vec3 uLeafGround;\nvarying float vLight;')
      .replace(
        '#include <lights_lambert_pars_fragment>',
        /* glsl */ `#include <lights_lambert_pars_fragment>
void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	// Light wraps round a leaf, and comes through it when the sun is behind.
	float facing = dot( geometryNormal, directLight.direction ) * 0.5 + 0.5;
	float behind = pow( saturate( dot( - geometryViewDir, directLight.direction ) * 0.5 + 0.5 ), 3.0 );
	vec3 through = material.diffuseColor * vec3( 1.25, 1.15, 0.45 ) * behind * ${(look.glow ?? 0.7).toFixed(2)};
	reflectedLight.directDiffuse += ( facing * facing * material.diffuseColor + through ) * directLight.color * RECIPROCAL_PI * mix( 0.35, 1.0, vLight );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf`,
      )
      // The picture thins out in the distance; this keeps a bough as full there as it is close by.
      .replace(
        '#include <alphatest_fragment>',
        simple
          ? '#include <alphatest_fragment>'
          : /* glsl */ `
	#ifdef USE_ALPHATEST
		vec2 texel = vMapUv * vec2( textureSize( map, 0 ) );
		float level = max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) );
		diffuseColor.a *= 1.0 + level * ${(look.fill ?? 0.2).toFixed(2)};
		#ifdef ALPHA_TO_COVERAGE
			diffuseColor.a = clamp( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 0.0001 ) + 0.5, 0.0, 1.0 );
			if ( diffuseColor.a < 0.05 ) discard;
		#else
			if ( diffuseColor.a < alphaTest ) discard;
			diffuseColor.a = 1.0;
		#endif
	#endif`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        /* glsl */ `#include <lights_fragment_maps>
	{
		vec3 up = inverseTransformDirection( normal, viewMatrix );
		vec3 soft = mix( uLeafGround, uLeafSky, up.y * 0.5 + 0.5 );
		soft += uLeafSunny * saturate( dot( up, vec3( -0.75, 0.35, -0.55 ) ) * 0.6 + 0.3 );
		irradiance += soft * PI * 0.62 * mix( 0.32, 1.0, vLight );
	}`,
      )
      // Both faces of a leaf are lit as the shape says, not turned round for the back.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n\tnormal *= faceDirection;\n#endif${
        look.snow
          ? `\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.74, 0.80, 0.90 ), ${look.snow.toFixed(2)} * smoothstep( 0.45, 0.8, inverseTransformDirection( normal, viewMatrix ).y + ( vLight - 0.6 ) * 0.5 ) );`
          : ''
      }`);
  });
  return material;
};

export class StoryMaterials {
  /** Ropy cedar bark. One tile is 2 m. */
  readonly bark: Lit;
  /** The moss carpet on a bank, a log or a stump's rim, laid in the world: one tile is about 2.4 m. */
  readonly moss: Lit;
  /** Bare rock: the top of a bank that is not safe, boulders, crags. One tile is 4 m. */
  readonly rock: Lit;
  /** A bank's side: roots and earth above, rock where `blend` says. One tile is 4 m. */
  readonly side: Lit;
  /** The forest floor. One tile is 5 m. */
  readonly floor: Lit;
  /** A lake's shore: forest floor, with rock where `blend` says. One tile is 5 m. */
  readonly shore: Lit;
  /** A lake's bed: sand and pebbles, with rock where `blend` says. One tile is 5 m. */
  readonly bed: Lit;
  /** A lake's boulders: pale worn granite. One tile is 3 m. */
  readonly granite: Lit;
  /** Bark that has lain in a lake: silvered, with little moss. One tile is 2 m. */
  readonly drift: Lit;
  /** Weathered boards, their grain running along the picture's height. One tile is 1.6 m. */
  readonly wood: Lit;
  readonly rings: Lit;
  readonly cap: Lit;
  readonly gills: Lit;
  readonly stem: Lit;
  /** Boughs. */
  readonly boughs: MeshLambertMaterial;
  /** Boughs with snow lying on them. */
  readonly snowBoughs: MeshLambertMaterial;
  /** Ferns, bushes and flowers. */
  readonly plants: MeshLambertMaterial;
  /** Moss that spills over an edge. */
  readonly hanging: MeshLambertMaterial;
  /** Lichen that hangs in strands. */
  readonly beards: MeshLambertMaterial;
  /** Blades of grass, shapes with no picture, that part round the hero's feet. */
  readonly blades: MeshLambertMaterial;

  constructor(
    assets: Assets,
    readonly simple = false,
  ) {
    const moss = assets.sets.groveMoss.color;
    const solid = (name: SetName, look: SolidLook = {}): Lit => {
      const set = assets.sets[name];
      const side = look.doubleSided ? DoubleSide : FrontSide;
      const material = simple
        ? new MeshLambertMaterial({ map: set.color, color: look.color ?? 0xffffff, side })
        : new MeshStandardMaterial({
            map: set.color,
            normalMap: set.normal,
            // The pictures are stored top row first, so up on the picture is down for the bumps.
            normalScale: new Vector2(look.bump ?? 1, -(look.bump ?? 1)),
            color: look.color ?? 0xffffff,
            roughness: look.roughness ?? 0.9,
            metalness: 0,
            side,
          });
      return worn(material, simple, moss, look, look.second ? assets.sets[look.second] : null);
    };
    this.bark = solid('groveBark', { bump: 1.2, moss: 0.85 });
    this.moss = solid('groveMoss', { bump: 1, roughness: 0.95, color: 0xd9e6c4 });
    this.rock = solid('groveRock', { bump: 1.1, roughness: 0.85, moss: 0.7 });
    this.side = solid('groveRoots', { bump: 1.2, roughness: 0.92, moss: 0.95, second: 'groveRock', secondScale: 0.56 });
    this.floor = solid('groveFloor', { bump: 1, roughness: 0.95 });
    this.shore = solid('groveFloor', { bump: 1, roughness: 0.93, moss: 0.35, second: 'groveRock', secondScale: 1.1 });
    this.bed = solid('lakeBed', { bump: 1, roughness: 0.95, second: 'groveRock', secondScale: 1.1 });
    this.granite = solid('groveRock', { bump: 1, roughness: 0.8, moss: 0.12, color: 0xfff0e2 });
    this.drift = solid('groveBark', { bump: 1.2, moss: 0.1, color: 0xe9e2d6 });
    this.wood = solid('lakeWood', { bump: 1.1, roughness: 0.82 });

    const plain = (map: Texture, roughness: number, doubleSided = false): Lit =>
      simple
        ? new MeshLambertMaterial({ map, side: doubleSided ? DoubleSide : FrontSide })
        : new MeshStandardMaterial({ map, roughness, metalness: 0, side: doubleSided ? DoubleSide : FrontSide });
    // Cut wood keeps a little warmth of its own, so a log's end in the shade still reads as wood.
    this.rings = plain(ringsPicture(), 0.8);
    this.rings.color.setHex(0xffe8c6);
    this.rings.emissive.setHex(0x46301a);
    this.rings.emissiveMap = ringsPicture();
    this.gills = plain(gillsPicture(), 0.9, true);
    this.stem = simple ? new MeshLambertMaterial({ color: 0xf6e9cf }) : new MeshStandardMaterial({ color: 0xf6e9cf, roughness: 0.8 });
    // The caps have a thin glossy coat, like a wet toadstool in a picture book.
    this.cap = simple
      ? new MeshLambertMaterial({ map: capPicture() })
      : new MeshPhysicalMaterial({ map: capPicture(), roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25 });

    const map = assets.foliage;
    this.boughs = leafy(simple, { map, sway: 0.22, speed: 0.8, glow: 0.7, tone: 0xc4d2c4 });
    this.snowBoughs = leafy(simple, { map, sway: 0.16, speed: 0.8, glow: 0.35, tone: 0xaebcb8, snow: 0.92 });
    this.plants = leafy(simple, { map, sway: 0.13, speed: 1.2, glow: 0.6 });
    this.hanging = leafy(simple, { map, sway: 0.1, speed: 0.9, glow: 0.18, tone: 0xc4cf9c });
    this.beards = leafy(simple, { map, sway: 0.12, speed: 0.9, glow: 0.3, tone: 0xc9d3bd, fill: 0.05 });
    this.blades = leafy(simple, { sway: 0.1, speed: 1.4, parts: true, glow: 0.35, painted: true });
  }

  /** Every material, for settings that apply to all of them. */
  all(): Lit[] {
    return [this.bark, this.moss, this.rock, this.side, this.floor, this.shore, this.bed, this.granite, this.drift, this.wood, this.rings, this.cap, this.gills, this.stem, this.boughs, this.snowBoughs, this.plants, this.hanging, this.beards, this.blades];
  }

  /** Whether leaf edges are blended by the samples of each pixel, or simply cut. */
  setSamples(samples: number): void {
    const soft = samples > 0;
    for (const material of [this.boughs, this.snowBoughs, this.plants, this.hanging, this.beards]) {
      if (material.alphaToCoverage === soft) continue;
      material.alphaToCoverage = soft;
      material.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const material of this.all()) material.dispose();
  }
}
