// How characters are lit in the storybook look: a warm edge on the side the sun
// is, a cool one on the other, and a little light of their own, so a hero with
// the sun ahead of him still stands out from the forest. The models and their
// pictures are untouched.

import { Color, type Material, type Mesh, type Object3D } from 'three';
import { patched, type Lit } from '../materials';
import { AIR } from './air';

export const RIM = {
  uniforms: {
    /** How strong the edge is; 0 in a level in the first look. */
    uRim: { value: 0 },
    uRimWarm: { value: new Color(0xffd08a) },
    uRimCool: { value: new Color(0x7fc4e8) },
    /** The character's own colours, given back this much. */
    uRimFill: { value: 0 },
  },
};

const done = new WeakSet<Material>();

/** Gives every lit surface of a character the edge light. Safe to call again. */
export const rimLit = (root: Object3D): void => {
  root.traverse((node) => {
    const found = (node as Mesh).material as Material | Material[] | undefined;
    for (const material of Array.isArray(found) ? found : found ? [found] : []) {
      const lit = material as Lit & { isMeshStandardMaterial?: boolean; isMeshLambertMaterial?: boolean };
      if (done.has(material) || !(lit.isMeshStandardMaterial || lit.isMeshLambertMaterial)) continue;
      done.add(material);
      patched(lit, 'rim', (shader) => {
        Object.assign(shader.uniforms, RIM.uniforms, { uRimSun: AIR.uniforms.uAirSun });
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uRim;\nuniform float uRimFill;\nuniform vec3 uRimWarm;\nuniform vec3 uRimCool;\nuniform vec3 uRimSun;')
          .replace(
            '#include <opaque_fragment>',
            /* glsl */ `
	{
		float edge = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.6 );
		vec3 out_ = inverseTransformDirection( normal, viewMatrix );
		float sunny = saturate( dot( out_, uRimSun ) * 0.7 + 0.45 );
		outgoingLight += uRim * edge * mix( uRimCool * 0.4, uRimWarm * 1.5, sunny ) * ( 0.35 + diffuseColor.rgb );
		outgoingLight += uRimFill * diffuseColor.rgb * ( 0.7 + 0.3 * out_.y );
	}
	#include <opaque_fragment>`,
          );
      });
      material.needsUpdate = true;
    }
  });
};
