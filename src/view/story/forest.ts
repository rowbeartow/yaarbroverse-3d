// The storybook forest round the route: a deep blue valley with firs below and
// beyond, wooded shoulders thick with golden undergrowth on either side, old
// rope-barked cedars that stand taller than the picture, shafts of sun, drifting
// leaves and motes. It follows the Caputo Mountain forest paintings. Plain
// scenery: none of it can be stood on and the rules never read any of it.

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import type { Level } from '../../game/level';
import type { Forest } from '../forest';
import { WIND } from '../materials';
import { noise, rough, seeded, smooth } from '../noise';
import { glowPicture, rayPicture } from '../pictures';
import { leafShadePicture } from './pictures';
import { STRETCH, inDetail, inView, routeOf } from '../route';
import { AIR, STORY_SUN } from './air';
import { sprig } from './foliage-sheet';
import type { StoryMaterials } from './materials';
import type { Plants } from './plants';
import { sheet } from './sheet';
import { storySky } from './sky';
import { StandIns, type FarTree } from './stand-ins';
import { cedar, firLeaves, firTrunk, type CedarShape } from './trees';

const TAU = Math.PI * 2;

/** The sunlight, warm and low. */
export const STORY_SUNLIGHT = { color: 0xffdfae, strength: 4.2 };

/** How far below the route the valley floor lies. */
const VALLEY = 30;

/**
 * Height of the ground. The route crosses a deep valley: `out` metres to the
 * side of the route's own edges the ground climbs steeply to wooded shoulders
 * that stop short of the route's height, then rolls up into hills.
 */
export const storyGround = (x: number, z: number, route: { centre: number; half: number; base: number; far: number }): number => {
  const hand = x < route.centre ? -1 : 1;
  const out = Math.abs(x - route.centre) - route.half;
  const start = 7.5 + 4 * noise(z * 0.045 + hand * 7, 2.2) + 2 * noise(z * 0.16, hand * 3.1);
  const wall = smooth(start - 3, start + 15, out) ** 0.8;
  const floor = route.base - VALLEY + 3 * rough(x * 0.05, 1.3, z * 0.05);
  const shoulder = route.base - 5.2 + 2.6 * rough(x * 0.07 + hand * 4, 8.1, z * 0.07);
  const hills = Math.max(0, out - start - 14) * (0.2 + 0.12 * noise(z * 0.02, hand * 5));
  const crags = 1.5 * rough(x * 0.2, 4.4, z * 0.2) * wall * (1 - wall) * 4;
  const end = Math.max(0, route.far - 16 - z) * 0.32;
  return floor + (shoulder - floor) * wall + hills + crags + end;
};

interface Fir extends FarTree {
  near: boolean;
}

const FIR_KINDS = 3;

export const buildStoryForest = (level: Level, materials: StoryMaterials, plants: Plants, renderer: WebGLRenderer): Forest & { dispose(): void } => {
  const group = new Group();
  const random = seeded(20261110);
  const route = routeOf(level);
  const { far } = route;
  const simple = materials.simple;
  const frame = (z: number): { centre: number; half: number; base: number; far: number } => {
    const sides = route.sides(z);
    return { centre: route.centre(z), half: Math.min(9, Math.max(3.5, (sides.right - sides.left) / 2)), base: route.height(z), far };
  };
  const height = (x: number, z: number): number => storyGround(x, z, frame(z));

  // The ground, finer close to the route than out in the hills.
  const nearEdge = 46;
  const farEdge = far - 130;
  const rows = Math.round((nearEdge - farEdge) / (simple ? 6 : 2.6));
  const cols = simple ? 36 : 84;
  // Drawn in lengths, so what is behind or far ahead is left out.
  const lengths = Math.ceil((nearEdge - farEdge) / STRETCH);
  const floors: Array<{ mesh: Mesh; near: number; far: number }> = [];
  for (let i = 0; i < lengths; i += 1) {
    const from = nearEdge - i * STRETCH;
    const to = Math.max(farEdge, from - STRETCH);
    const mesh = new Mesh(
      sheet(Math.max(2, Math.round((rows * (from - to)) / (nearEdge - farEdge))), cols, (across, down, point) => {
        const z = from + (to - from) * down;
        const side = across * 2 - 1;
        const at = frame(z);
        point.x = at.centre + Math.sign(side) * Math.abs(side) ** 1.5 * 125;
        point.z = z;
        point.y = storyGround(point.x, z, at);
        point.s = point.x / 5;
        point.t = point.z / 5;
        const out = Math.abs(point.x - at.centre) - at.half;
        // Bare rock breaks through where it is steep.
        point.moss = 0.35 + 0.65 * smooth(0.3, 0.6, noise(point.x * 0.11 + 5, point.z * 0.11));
        point.light = 0.55 + 0.45 * smooth(6, 22, out);
      }),
      materials.floor,
    );
    mesh.receiveShadow = true;
    group.add(mesh);
    floors.push({ mesh, near: from, far: to });
  }

  // ---- Firs ----
  const firs: Fir[] = [];
  const greens = [0xffffff, 0xe4f2dc, 0xf6f2cc, 0xd6ead8];
  const spreadOf = (tall: number): number => tall * 0.17 + 0.6;
  const fir = (x: number, z: number, tall: number, near: boolean): void => {
    // Trees on the sunny side catch the gold; those across the valley go blue.
    const side = smooth(-10, -45, x - route.centre(z));
    const pick = random();
    const tint = pick < 0.35 * side ? 0xfff0a0 : greens[Math.floor(random() * greens.length)];
    firs.push({ x, y: height(x, z) - 0.6, z, tall, kind: Math.floor(random() * FIR_KINDS), tint, near });
  };
  for (let z = 30; z > far - 70; z -= 1.5) {
    for (const hand of [-1, 1]) {
      const at = frame(z);
      const sides = route.sides(z);
      const edge = hand > 0 ? Math.max(sides.right, at.centre + 3.5) : Math.min(sides.left, at.centre - 3.5);
      // Down in the valley, their tips well below the route.
      if (random() < 0.75) {
        const x = edge + hand * (1 + random() * 11);
        const foot = height(x, z);
        const tip = at.base - 7 - random() * 9;
        if (tip - foot > 6) fir(x, z + random() * 1.5, tip - foot, false);
      }
      // On the shoulders, reaching up past it: kept clear so no bough hides a place to stand.
      if (random() < 0.62) {
        const tall = 9 + random() * 12;
        const x = edge + hand * (6.5 + spreadOf(tall) + random() * random() * 26);
        if (!(z > -4 && Math.abs(x - at.centre) < 15)) fir(x, z + random() * 1.5, tall, true);
      }
      // And back over the hills.
      if (random() < 0.9) fir(edge + hand * (30 + random() * 62), z + random() * 1.5, 12 + random() * 14, false);
    }
  }
  for (let i = 0; i < 90; i += 1) {
    const z = far - 22 - random() * 95;
    fir(route.centre(far) + (random() * 2 - 1) * 80, z, 12 + random() * 16, false);
  }

  const place = new Object3D();
  const tint = new Color();
  const trunkShape = firTrunk(simple ? 5 : 8);
  const crownOf = (kind: number, light: boolean): BufferGeometry => {
    const tall = 14;
    const shape = light
      ? firLeaves(31 + kind, tall, 2.6 + kind * 0.3, 0.16, 9, 7, 'fir', 2)
      : firLeaves(11 + kind * 17, tall, 2.7 + kind * 0.35, 0.14 + kind * 0.03, 19 + kind * 2, 11, kind === 1 ? 'cedarA' : 'fir', 2);
    return shape.scale(1 / tall, 1 / tall, 1 / tall);
  };
  const crownShapes = Array.from({ length: FIR_KINDS }, (_, kind) => crownOf(kind, simple));

  /** One tree, a unit tall, for its picture. */
  const portrait = (kind: number): Group => {
    const tree = new Group();
    const trunk = new Mesh(trunkShape, materials.bark);
    trunk.scale.set(0.022, 1, 0.022);
    tree.add(trunk, new Mesh(crownShapes[kind], materials.boughs));
    return tree;
  };
  const standIns = new StandIns(renderer, Array.from({ length: FIR_KINDS }, (_, kind) => portrait(kind)), STORY_SUNLIGHT.color, STORY_SUNLIGHT.strength, STORY_SUN, simple ? 0.5 : 1);

  interface TreeStretch {
    near: number;
    group: Group;
    /** The near firs in full, and as pictures; and the far ones, always pictures. */
    full: InstancedMesh[];
    flat: InstancedMesh;
    always: InstancedMesh;
  }
  const byStretch = new Map<number, Fir[]>();
  for (const tree of firs) {
    const index = Math.floor(-tree.z / STRETCH);
    byStretch.set(index, [...(byStretch.get(index) ?? []), tree]);
  }
  const stretches: TreeStretch[] = [];
  const crowns: InstancedMesh[] = [];
  for (const [index, list] of byStretch) {
    const stretchGroup = new Group();
    const close = list.filter((tree) => tree.near);
    const full: InstancedMesh[] = [];
    if (!simple) {
      for (let kind = 0; kind < FIR_KINDS; kind += 1) {
        const some = close.filter((tree) => tree.kind === kind);
        if (!some.length) continue;
        const crown = new InstancedMesh(crownShapes[kind], materials.boughs, some.length);
        const trunks = new InstancedMesh(trunkShape, materials.bark, some.length);
        some.forEach((tree, i) => {
          place.position.set(tree.x, tree.y, tree.z);
          place.rotation.set(0, random() * TAU, 0);
          place.scale.setScalar(tree.tall);
          place.updateMatrix();
          crown.setMatrixAt(i, place.matrix);
          crown.setColorAt(i, tint.setHex(tree.tint));
          place.scale.set(tree.tall * 0.02 + 0.06, tree.tall, tree.tall * 0.02 + 0.06);
          place.updateMatrix();
          trunks.setMatrixAt(i, place.matrix);
        });
        trunks.receiveShadow = true;
        crown.computeBoundingSphere();
        trunks.computeBoundingSphere();
        crowns.push(crown);
        full.push(crown, trunks);
        stretchGroup.add(crown, trunks);
      }
    }
    const flat = standIns.plant(close);
    const always = standIns.plant(list.filter((tree) => !tree.near));
    stretchGroup.add(flat, always);
    group.add(stretchGroup);
    stretches.push({ near: -index * STRETCH, group: stretchGroup, full, flat, always });
  }

  // ---- The old cedars ----
  const cedarShapes: CedarShape[] = [
    cedar(3, 1.55, 58, 36, 11, 9, simple ? 0.4 : 1),
    cedar(8, 1.95, 62, 40, 12, 10, simple ? 0.4 : 1),
    cedar(14, 1.25, 52, 33, 11, 8, simple ? 0.4 : 1),
  ];
  const giants: Array<{ near: number; meshes: Mesh[] }> = [];
  let hand = -1;
  for (let z = 14; z > far - 30; z -= 9 + random() * 7) {
    hand = -hand;
    const at = frame(z);
    const sides = route.sides(z);
    const kind = Math.floor(random() * cedarShapes.length);
    const x = hand > 0 ? Math.max(sides.right, at.centre + 3.5) + 10 + random() * 7 : Math.min(sides.left, at.centre - 3.5) - 9 - random() * 7;
    const foot = height(x, z);
    // Its limbs begin well above the camera's view of the route.
    const size = Math.min(1.25, Math.max(0.8, (at.base + 13 - foot) / [36, 40, 33][kind]));
    const shape = cedarShapes[kind];
    const meshes = [new Mesh(shape.trunk, materials.bark), new Mesh(shape.leaves, materials.boughs), new Mesh(shape.hanging, materials.beards)];
    const turn = random() * TAU;
    for (const mesh of meshes) {
      mesh.position.set(x, foot - 0.4, z);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(size);
      group.add(mesh);
    }
    giants.push({ near: z, meshes });
  }

  // ---- Undergrowth on the shoulders ----
  const long = 90 - far;
  for (let i = 0; i < Math.round(long * (simple ? 3 : 24)); i += 1) {
    const z = 32 - random() * long;
    const at = frame(z);
    const side = random() < 0.5 ? -1 : 1;
    const out = 7 + random() * random() * 34;
    const x = at.centre + side * (at.half + out);
    const y = height(x, z);
    // Nothing up near the route's own height close by, or it would look like somewhere to jump to.
    if (y > at.base - 1.2 && out < 14) continue;
    if (y < at.base - 17) continue;
    const patch = noise(x * 0.12 + 9, z * 0.12);
    const pick = random();
    // Gold on the side the sun comes from, green and blue-green on the other.
    const golden = side < 0 ? 0.42 : 0.16;
    if (patch > 0.52 && pick < golden) plants.put('gold', x, y - 0.1, z, 1 + random() * 1.4, random() * TAU);
    else if (pick < 0.5) plants.put('fern', x, y - 0.05, z, 1 + random() * 1.1, random() * TAU, side < 0 ? 0xfff6c8 : 0xdcf0dc);
    else if (pick < 0.78) plants.put('bush', x, y - 0.1, z, 0.7 + random() * 1.1, random() * TAU, side < 0 ? 0xfff2b8 : 0xcfe8d4);
    else if (pick < 0.86) plants.put('berry', x, y - 0.1, z, 1 + random() * 0.8, random() * TAU);
    else if (pick < 0.92) plants.put('umbel', x, y - 0.05, z, 0.9 + random() * 0.6, random() * TAU);
    else if (pick < 0.96) plants.put('reeds', x, y - 0.05, z, 0.9 + random() * 0.7, random() * TAU);
    else plants.put('boulder', x, y + 0.1, z, 0.6 + random() * 1.5, random() * TAU);
  }

  // Leaf shade: a sheet high overhead that is never drawn but shapes the
  // sun's shadows, so light falls on the route in moving patches.
  const top = Math.max(...level.solids.map((s) => s.top));
  const shadePicture = leafShadePicture();
  const shadeLong = 190 - far;
  shadePicture.repeat.set(6, Math.max(4, Math.round(shadeLong / 24)));
  shadePicture.needsUpdate = true;
  const shade = new Mesh(new PlaneGeometry(150, shadeLong), new MeshBasicMaterial({ map: shadePicture, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: DoubleSide }));
  shade.rotation.x = -Math.PI / 2;
  const lift = top + 26;
  shade.position.set((STORY_SUN.x / STORY_SUN.y) * lift, lift, (far - 40) / 2 + (STORY_SUN.z / STORY_SUN.y) * lift);
  shade.castShadow = true;
  shade.frustumCulled = false;
  group.add(shade);

  /** Things left out on the slowest machines. */
  const extras: Object3D[] = [];

  // ---- Shafts of sun ----
  const shafts = new InstancedBufferGeometry();
  shafts.setAttribute('position', new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  shafts.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  shafts.setIndex([0, 1, 2, 1, 3, 2]);
  const shaftCount = Math.max(10, Math.round(-far / 5));
  const shaftAt = new Float32Array(shaftCount * 4);
  const shaftLook = new Float32Array(shaftCount * 2);
  for (let i = 0; i < shaftCount; i += 1) {
    const z = 6 + (far - 30) * ((i + random()) / shaftCount);
    const at = frame(z);
    // Where the shaft lands: mostly off to the left, some across the valley.
    shaftAt.set([at.centre + (random() * 1.5 - 1.1) * 24, at.base - 14, z, 1.2 + random() * 3.4], i * 4);
    shaftLook.set([0.35 + random() * 0.65, random() * 10], i * 2);
  }
  shafts.setAttribute('at', new InstancedBufferAttribute(shaftAt, 4));
  shafts.setAttribute('look', new InstancedBufferAttribute(shaftLook, 2));
  const shaftMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: { uMap: { value: rayPicture() }, uAirSun: AIR.uniforms.uAirSun, uWindTime: WIND.time },
    vertexShader: /* glsl */ `
attribute vec4 at;
attribute vec2 look;
uniform vec3 uAirSun;
uniform float uWindTime;
varying vec2 vUv;
varying float vShow;
void main() {
	vUv = uv;
	vec3 along = uAirSun * 62.0;
	vec3 middle = at.xyz + along * position.y;
	vec3 side = normalize( cross( uAirSun, cameraPosition - middle ) );
	vec3 p = middle + side * position.x * at.w * ( 1.0 + position.y * 0.5 );
	float away = distance( cameraPosition, at.xyz + along * 0.35 );
	vShow = look.x * ( 0.65 + 0.35 * sin( uWindTime * 0.35 + look.y * 6.0 ) ) * smoothstep( 9.0, 24.0, away ) * smoothstep( 125.0, 60.0, away );
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vShow;
void main() {
	float edge = sin( vUv.x * 3.14159 );
	float ends = smoothstep( 0.0, 0.35, vUv.y ) * smoothstep( 1.0, 0.7, vUv.y );
	gl_FragColor = vec4( vec3( 1.0, 0.78, 0.42 ) * edge * edge * ends * vShow * 0.27, 1.0 );
}`,
  });
  const shaftMesh = new Mesh(shafts, shaftMaterial);
  shaftMesh.frustumCulled = false;
  shaftMesh.renderOrder = 6;
  group.add(shaftMesh);
  extras.push(shaftMesh);

  // ---- Motes, and leaves coming down ----
  const moteCount = Math.round(260 * Math.max(1, -far / 66));
  const motePlaces = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i += 1) {
    const z = 10 + random() * (far - 20);
    motePlaces.set([route.centre(z) + (random() * 2 - 1) * 17, route.height(z) - 5 + random() * 13, z], i * 3);
  }
  const moteShape = new BufferGeometry();
  moteShape.setAttribute('position', new Float32BufferAttribute(motePlaces, 3));
  const motes = new Points(
    moteShape,
    new PointsMaterial({
      map: glowPicture('mote', 'rgba(255, 248, 215, 0.9)', 'rgba(255, 240, 190, 0)'),
      color: 0xffe2a0,
      size: 0.13,
      transparent: true,
      opacity: 0.85,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  (motes.material as PointsMaterial).defines = { AIR_GLOW: '' };
  motes.renderOrder = 7;
  group.add(motes);

  const drift = new InstancedBufferGeometry();
  drift.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  const cell = sprig('leaf');
  drift.setAttribute('uv', new Float32BufferAttribute([cell.left, cell.foot, cell.right, cell.foot, cell.left, cell.tip, cell.right, cell.tip], 2));
  drift.setIndex([0, 1, 2, 1, 3, 2]);
  const driftCount = 46;
  const seeds = new Float32Array(driftCount * 4);
  for (let i = 0; i < driftCount * 4; i += 1) seeds[i] = random();
  drift.setAttribute('own', new InstancedBufferAttribute(seeds, 4));
  const driftMiddle = { value: { x: 0, y: 0, z: 0 } };
  const driftMesh = new Mesh(
    drift,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uMap: { value: (materials.plants.map as { isTexture?: boolean } | null) ?? null }, uMiddle: driftMiddle, uWindTime: WIND.time },
      vertexShader: /* glsl */ `
attribute vec4 own;
uniform vec3 uMiddle;
uniform float uWindTime;
varying vec2 vUv;
varying float vTurn;
mat3 spin( float a, float b ) {
	float c = cos( a ), s = sin( a ), d = cos( b ), t = sin( b );
	return mat3( c, 0.0, - s, 0.0, 1.0, 0.0, s, 0.0, c ) * mat3( 1.0, 0.0, 0.0, 0.0, d, t, 0.0, - t, d );
}
void main() {
	vUv = uv;
	// Each leaf falls through a box round the hero, and comes in at the top again.
	vec3 box = vec3( 34.0, 20.0, 44.0 );
	float t = uWindTime * ( 0.55 + 0.35 * own.w );
	vec3 fall = vec3( t * 0.9 + sin( t * 1.3 + own.x * 40.0 ) * 0.9, - t, sin( t * 0.9 + own.y * 40.0 ) * 0.8 );
	vec3 p = own.xyz * box + fall;
	vec3 corner = uMiddle - box * vec3( 0.5, 0.45, 0.72 );
	p = corner + mod( p - corner, box );
	vec3 leaf = spin( t * 2.1 + own.x * 9.0, t * 1.4 + own.y * 9.0 ) * position * ( 0.2 + 0.12 * own.z );
	vTurn = own.w;
	gl_Position = projectionMatrix * viewMatrix * vec4( p + leaf, 1.0 );
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vTurn;
void main() {
	vec4 leaf = texture2D( uMap, vUv );
	if ( leaf.a < 0.5 ) discard;
	gl_FragColor = vec4( leaf.rgb * mix( vec3( 1.5, 1.1, 0.7 ), vec3( 1.3, 0.75, 0.4 ), vTurn ), 1.0 );
}`,
    }),
  );
  driftMesh.frustumCulled = false;
  group.add(driftMesh);
  extras.push(driftMesh);

  const sky = storySky('grove', simple);
  group.add(sky);
  /** True on the slowest machines, where every tree is its picture. */
  let light = simple;

  return {
    group,
    sky,
    crowns,
    update(time, heroZ) {
      for (const stretch of stretches) {
        stretch.group.visible = inView(stretch.near, stretch.near - STRETCH, heroZ);
        const close = !light && stretch.near >= heroZ - 46;
        for (const mesh of stretch.full) mesh.visible = close;
        stretch.flat.visible = !close;
      }
      for (const floor of floors) floor.mesh.visible = inView(floor.near, floor.far, heroZ);
      for (const giant of giants) {
        const seen = inView(giant.near + 8, giant.near - 8, heroZ);
        const detail = inDetail(giant.near, heroZ);
        giant.meshes[0].visible = seen;
        giant.meshes[1].visible = seen;
        giant.meshes[2].visible = seen && detail && !light;
      }
      shadePicture.offset.set(Math.sin(time * 0.23) * 0.012, time * 0.0015 + Math.cos(time * 0.19) * 0.008);
      motes.position.set(Math.sin(time * 0.11) * 0.6, Math.sin(time * 0.17) * 0.5, Math.cos(time * 0.09) * 0.6);
      driftMiddle.value = { x: route.centre(heroZ), y: route.height(heroZ), z: heroZ };
    },
    setDetail(share) {
      moteShape.setDrawRange(0, Math.round(moteCount * share));
      light = simple || share < 0.3;
      extras.forEach((extra) => (extra.visible = !light));
    },
    dispose() {
      standIns.dispose();
      trunkShape.dispose();
      crownShapes.forEach((shape) => shape.dispose());
      cedarShapes.forEach((shape) => {
        shape.trunk.dispose();
        shape.leaves.dispose();
        shape.hanging.dispose();
      });
    },
  };
};
