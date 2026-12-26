// The shoals drawn (where they swim is shoal-spots.ts). Looks only: small
// fish going round in the clear water of every pool a hero can dive in, that
// part to let a swimmer through and close up again.
//
// They are seen from under the water only, so from above there is never a
// small fish or its shadow that looks like one to cast at, and they cost
// nothing up there. Each kind is one draw however many there are: a light
// model with no skeleton (assets/fish/shoal.glb, made by tools/shoal-fish.mjs)
// in the picture of the full one, its tail bent in the graphics card. Fish the
// murk hides are not drawn at all, and lower quality tiers draw fewer.

import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, type Material } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Level } from '../game/level';
import { SHOAL, fishAt, giveWay, shoalsOf, type Shoal, type ShoalFish, type ShoalKind } from './shoal-spots';

export const SHOAL_MODEL = 'shoal.glb';
/** A shoal further than this from the swimmer is lost in the murk: not drawn. */
const SEEN = 21;
/** How much of their own colour shows whatever the light. */
const GLOW = 0.32;
const KINDS: readonly ShoalKind[] = ['perch', 'bass', 'trout'];

/** Bends a fish from side to side along its length, hardest at the tail. `aSwim` is where each is in its beat. */
const bends = <T extends Material>(material: T): T => {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSwim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat aft = clamp(0.32 - position.z, 0.0, 1.0);\ntransformed.x += sin(aSwim + position.z * 5.0) * 0.2 * aft * aft;');
  };
  material.customProgramCacheKey = () => 'shoal-fish';
  return material;
};

interface Swimmer {
  shoal: Shoal;
  fish: ShoalFish;
  /** How far it has been pushed aside, how fast it is going round its shoal's ring, and how far into its beat it is. */
  asideX: number;
  asideZ: number;
  round: number;
  beat: number;
}

export class Shoals {
  readonly group = new Group();
  private readonly shoals: Shoal[];
  private readonly schools = new Map<ShoalKind, { mesh: InstancedMesh; swim: InstancedBufferAttribute; members: Swimmer[] }>();
  private readonly place = new Object3D();
  /** How many of each shoal's fish are drawn, 0 to 1. */
  private share = 1;
  private shown = 0;

  constructor(level: Level, light: GLTF, full: Map<ShoalKind, GLTF>, simple: boolean) {
    this.shoals = shoalsOf(level);
    this.group.name = 'shoals';
    this.place.rotation.order = 'YXZ';
    for (const kind of KINDS) {
      const members = this.shoals.flatMap((shoal) => shoal.fish.filter((fish) => fish.kind === kind).map((fish) => ({ shoal, fish, asideX: 0, asideZ: 0, round: 0, beat: fish.start * 9 })));
      const shape = (light.scene.getObjectByName(kind) as Mesh | undefined)?.geometry;
      if (!members.length || !shape) continue;
      let skin: MeshStandardMaterial | null = null;
      full.get(kind)?.scene.traverse((node) => {
        if ((node as Mesh).isMesh) skin ??= (node as Mesh).material as MeshStandardMaterial;
      });
      const look = simple ? new MeshLambertMaterial({ map: (skin as MeshStandardMaterial | null)?.map ?? null }) : ((skin as MeshStandardMaterial | null)?.clone() ?? new MeshStandardMaterial());
      // A little light of their own, or the murk makes dark shapes of them.
      look.emissive.set(0xffffff);
      look.emissiveMap = look.map;
      look.emissiveIntensity = GLOW;
      const geometry = shape.clone();
      const swim = new InstancedBufferAttribute(new Float32Array(members.length), 1);
      swim.setUsage(DynamicDrawUsage);
      geometry.setAttribute('aSwim', swim);
      const mesh = new InstancedMesh(geometry, bends(look), members.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.name = `shoal-${kind}`;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.schools.set(kind, { mesh, swim, members });
      this.group.add(mesh);
    }
    this.group.visible = false;
  }

  /** Draws this share of the fish: fewer on a slower machine. */
  setDetail(detail: number): void {
    // From every fish on the high tier to two in five on the lowest.
    this.share = Math.min(1, 0.25 + 0.75 * detail);
  }

  /** Moves and draws them. `under` is whether the picture is under the water; `hero` is where the swimmer is. */
  update(hero: { x: number; z: number }, under: boolean, dt: number): void {
    this.group.visible = under;
    this.shown = 0;
    if (!under) return;
    const ease = 1 - Math.exp(-5 * dt);
    for (const { mesh, swim, members } of this.schools.values()) {
      let drawn = 0;
      for (const each of members) {
        const { shoal, fish } = each;
        if (Math.hypot(hero.x - shoal.x, hero.z - shoal.z) > SEEN) continue;
        if (shoal.fish.indexOf(fish) >= Math.round(shoal.fish.length * this.share)) continue;
        const at = fishAt(shoal, fish, each.round);
        const want = giveWay(at, hero);
        const shy = Math.hypot(want.x, want.z) / SHOAL.shy;
        const [wasX, wasZ] = [each.asideX, each.asideZ];
        each.asideX += (want.x - each.asideX) * ease;
        each.asideZ += (want.z - each.asideZ) * ease;
        const pace = shoal.speed * (1 + (SHOAL.hurry - 1) * shy);
        each.round += pace * dt;
        each.beat += dt * (5 + 7 * pace);
        // It faces the way it goes: round the ring, turned by however fast it is being pushed.
        const aside = dt > 0 ? { x: (each.asideX - wasX) / dt, z: (each.asideZ - wasZ) / dt } : { x: 0, z: 0 };
        const facing = Math.atan2(Math.sin(at.facing) * pace + aside.x, Math.cos(at.facing) * pace + aside.z);
        this.place.position.set(at.x + each.asideX, at.y, at.z + each.asideZ);
        this.place.rotation.set(0, facing, 0);
        this.place.scale.setScalar(fish.long);
        this.place.updateMatrix();
        mesh.setMatrixAt(drawn, this.place.matrix);
        swim.setX(drawn, each.beat);
        drawn += 1;
      }
      mesh.count = drawn;
      mesh.visible = drawn > 0;
      mesh.instanceMatrix.needsUpdate = true;
      swim.needsUpdate = true;
      this.shown += drawn;
    }
  }

  /** For the browser checks: how many shoals the level has, and how many fish are drawn now. */
  info(): { shoals: number; fish: number; shown: number } {
    return { shoals: this.shoals.length, fish: this.shoals.reduce((sum, shoal) => sum + shoal.fish.length, 0), shown: this.shown };
  }

  dispose(): void {
    for (const { mesh } of this.schools.values()) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
  }
}
