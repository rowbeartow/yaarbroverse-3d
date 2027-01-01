// The light on things that stand on a snowy hill. Plain matt surfaces are far
// cheaper than ones that reflect the whole sky, but they see only the sun: this
// adds the soft light the sky and the snow give, so their shady sides are blue
// and not black.

import { patched, type Lit } from '../materials';

/** What a surface facing down, and one facing up, gets from round about. */
const BELOW = 'vec3( 0.30, 0.36, 0.44 )';
const ABOVE = 'vec3( 0.22, 0.36, 0.62 )';

export const SKY_LIGHT = /* glsl */ `
	reflectedLight.indirectDiffuse += diffuseColor.rgb * mix( ${BELOW}, ${ABOVE}, dot( normal, viewMatrix[ 1 ].xyz ) * 0.5 + 0.5 );`;

/** Lights a matt material from the sky and the snow as well as the sun. Not for the plainest tier, which has a light of its own for it. */
export const skyLit = <T extends Lit>(material: T, simple: boolean): T => {
  if (!simple) patched(material, 'sky-lit', (shader) => (shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${SKY_LIGHT}`)));
  return material;
};
