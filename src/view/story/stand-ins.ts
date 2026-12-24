// Far trees. A tree the size of a thumbnail does not need a thousand leaves:
// each kind of fir is drawn once, in the storybook light, onto one picture,
// and the far ones are that picture stood up to face the camera.

import {
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  Scene,
  WebGLRenderTarget,
  Color,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import { WIND, patched, type Lit } from '../materials';
import { STORY_SUN } from './air';

/** How far each tree reaches past its trunk, as a share of its height, on its picture. */
const REACH = 0.3;
const TILE = { wide: 384, high: 640 };

export interface FarTree {
  x: number;
  y: number;
  z: number;
  tall: number;
  kind: number;
  tint: number;
}

export class StandIns {
  private readonly target: WebGLRenderTarget;
  private readonly material: MeshBasicMaterial;
  private distant: MeshBasicMaterial | null = null;
  private readonly shape: BufferGeometry;
  private readonly count: number;

  /** `trees` are the shapes to picture, each standing at the origin and one unit tall. `size` below 1 makes smaller pictures. */
  constructor(renderer: WebGLRenderer, trees: Group[], sunColor: number, sunStrength: number, sunFrom: Vector3 = STORY_SUN, size = 1) {
    this.count = trees.length;
    const wide = Math.round(TILE.wide * size);
    const high = Math.round(TILE.high * size);
    this.target = new WebGLRenderTarget(wide * trees.length, high, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    const scene = new Scene();
    const sun = new DirectionalLight(sunColor, sunStrength);
    sun.position.copy(sunFrom);
    scene.add(sun, new AmbientLight(0x8fb4c4, 0.9));
    // Seen from a little above, as the game's camera sees them.
    const camera = new OrthographicCamera(-REACH, REACH, 0.55, -0.55, 0.01, 10);
    camera.position.set(0, 0.5 + 3 * Math.sin(0.28), 3 * Math.cos(0.28));
    camera.lookAt(0, 0.5, 0);
    const before = { target: renderer.getRenderTarget(), shadows: renderer.shadowMap.enabled, alpha: renderer.getClearAlpha(), color: renderer.getClearColor(new Color()) };
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x16301f, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    trees.forEach((tree, i) => {
      scene.add(tree);
      this.target.viewport.set(i * wide, 0, wide, high);
      this.target.scissor.set(i * wide, 0, wide, high);
      this.target.scissorTest = true;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, camera);
      scene.remove(tree);
    });
    this.target.scissorTest = false;
    this.target.viewport.set(0, 0, this.target.width, this.target.height);
    renderer.setRenderTarget(before.target);
    renderer.shadowMap.enabled = before.shadows;
    renderer.setClearColor(before.color, before.alpha);

    // One upright card, its foot at the origin.
    this.shape = new BufferGeometry();
    this.shape.setAttribute('position', new Float32BufferAttribute([-REACH, -0.05, 0, REACH, -0.05, 0, -REACH, 1.05, 0, REACH, 1.05, 0], 3));
    this.shape.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    this.shape.setIndex([0, 1, 2, 1, 3, 2]);
    this.material = new MeshBasicMaterial({ map: this.target.texture, alphaTest: 0.4 });
    patched(this.material as unknown as Lit, `stand-in:${this.count}`, (shader) => {
      shader.uniforms.uWindTime = WIND.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind;\nuniform float uWindTime;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n\tvMapUv = vec2( ( uv.x * 0.98 + 0.01 + kind ) / ${this.count.toFixed(1)}, uv.y );`)
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
	vec3 home = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
	float tall = length( instanceMatrix[ 1 ].xyz );
	// Turned to face the camera, but always upright.
	vec3 across = normalize( cross( vec3( 0.0, 1.0, 0.0 ), cameraPosition - home ) );
	float lean = sin( uWindTime * 0.9 + home.x * 0.2 + home.z * 0.15 ) * 0.008 * position.y * position.y;
	vec3 at = home + ( across * ( position.x + lean ) + vec3( 0.0, position.y, 0.0 ) ) * tall;
	vec4 mvPosition = viewMatrix * vec4( at, 1.0 );
	gl_Position = projectionMatrix * mvPosition;`,
        );
      shader.fragmentShader = shader.fragmentShader
        // Thinned by distance, the picture's edge is brought back to where the boughs are.
        .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb /= max( diffuseColor.a, 0.05 );\n\tdiffuseColor.a *= 1.25;');
    });
  }

  /** The far trees of one stretch, drawn together. `across` is for those on the far side of a lake. */
  plant(trees: FarTree[], across = false): InstancedMesh {
    const shape = this.shape.clone();
    if (across && !this.distant) {
      this.distant = this.material.clone();
      this.distant.onBeforeCompile = this.material.onBeforeCompile;
      this.distant.customProgramCacheKey = this.material.customProgramCacheKey;
      this.distant.defines = { AIR_FAR: '' };
    }
    const mesh = new InstancedMesh(shape, across ? this.distant! : this.material, Math.max(1, trees.length));
    const place = new Object3D();
    const tint = new Color();
    const kinds = new Float32Array(Math.max(1, trees.length));
    trees.forEach((tree, i) => {
      place.position.set(tree.x, tree.y, tree.z);
      place.scale.setScalar(tree.tall);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, tint.setHex(tree.tint));
      kinds[i] = tree.kind;
    });
    shape.setAttribute('kind', new InstancedBufferAttribute(kinds, 1));
    mesh.count = trees.length;
    mesh.frustumCulled = false;
    return mesh;
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.distant?.dispose();
    this.shape.dispose();
  }
}
