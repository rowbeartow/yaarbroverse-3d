// The monster pike drawn (the rules are src/game/pike.ts). Looks only. It is
// the lake's own pike model (assets/fish/pike.glb), much bigger and darker,
// as the owner asked: one more fish's worth of triangles at the dock, the
// lake's heaviest place. It casts no shadow.
//
// What shows what the rules are doing:
//   circling     a long dark shape under the water, going round its log.
//   on the line  glowing gold while reeling counts (it tires, and has no
//                line still to be won back), and its own
//                dark self while it does not (never red: the owner's word;
//                the bar on the line says that): thrashing at the surface at the end of the line,
//                and through a long thrash leaping clear of the water
//                (pike-leap.ts).
//   a charge     its back and fin out of the water, a wake ahead of it, and
//                on Easy a line along the way it will come.
//   beside the   its head up out of the water with its jaws open (the tell),
//   log          the snap, then lying still at the surface: the opening. On
//                Easy a ring shows where the jaws are aimed.
//   the opening  while a hit would count it glows gold, pulsing, with a gold
//                ring on the water round it and an arrow bobbing over it.
//   a hit        it flashes white, the gold goes at once, and it dives away (on
//                Easy it thrashes where it is).
//   a hit that   it flashes a cold steel blue and a pale ring bursts off it:
//   bounces off  nothing got through.
//   beaten       it rolls belly up and sinks.

import {
  AnimationMixer,
  Box3,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  Vector3,
  type AnimationAction,
  type Material,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { lineTaken, type FishingState } from '../game/fishing';
import { PIKE, pikeOpen, pikeUp, type Pike, type PikePhase, type PikeSpot } from '../game/pike';
import type { Leap } from './pike-leap';
import type { WaterView } from './water';

/** How much of its own colour the monster keeps: it is the lake's pike, darker. */
const DARK = new Color(0.42, 0.5, 0.46);
/** The colour it flashes when it is hit: white, because gold means a hit would count. */
const FLASH = new Color(1, 1, 1);
/** The gold it glows while a hit would count, and the cold blue of a hit that bounces off. */
const OPEN = new Color(1, 0.74, 0.16);
const SHRUG = new Color(0.5, 0.74, 1);
/** Seconds a bounce-off shows. */
const SHRUG_TIME = 0.4;
/** It is neither moved nor drawn when the hero is further than this from its log. */
const NEAR = 60;

/** What it is at on the line: tiring, with reeling counting (`calm`); tiring, with line to be won back first (`wind`); gathering itself (`tell`); thrashing; or running with the line (`bolt`). */
export type LineLook = 'calm' | 'wind' | 'tell' | 'thrash' | 'bolt';

export const lineLook = (fishing: FishingState | null): LineLook | null => {
  if (!fishing) return null;
  if (fishing.fight === 'thrash') return fishing.bolting ? 'bolt' : 'thrash';
  if (lineTaken(fishing)) return fishing.fight === 'tell' ? 'thrash' : 'wind';
  return fishing.fight;
};

type Clip = 'idle' | 'swim' | 'thrash' | 'gape' | 'snap' | 'beaten';

/** The clip that shows each thing the rules have it doing. A clip the model lacks falls back to the next best. */
const CLIP_FOR: Record<PikePhase, Clip> = {
  lurking: 'swim',
  hooked: 'thrash',
  dragging: 'swim',
  circling: 'swim',
  'charge-tell': 'swim',
  charge: 'swim',
  rising: 'swim',
  gape: 'gape',
  snap: 'snap',
  rest: 'idle',
  stagger: 'thrash',
  beaten: 'beaten',
};
const FALLBACK: Record<Clip, Clip[]> = { idle: [], swim: ['idle'], thrash: ['swim', 'idle'], gape: ['idle'], snap: ['thrash', 'idle'], beaten: ['idle'] };

export class PikeView {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly mixer: AnimationMixer;
  /** Its mouth: the bone its head hangs on, and where the front of its lips is from that bone. The line ends there while it is hooked. */
  private readonly head: Object3D;
  private readonly lips = new Vector3();
  private readonly actions: Partial<Record<Clip, AnimationAction>> = {};
  private showing: Clip = 'swim';
  private readonly skins: Array<MeshStandardMaterial | MeshLambertMaterial> = [];
  private readonly looks: Material[] = [];
  /** Its dark shape on the water, the line a charge will take and the ring a snap will land in. */
  private readonly shade: Mesh;
  private readonly lane: Line;
  private readonly ring: Mesh;
  /** The opening: a gold ring on the water round it and an arrow over it. A hit that bounces off: a pale ring bursting off it. */
  private readonly halo: Mesh;
  private readonly arrow: Mesh;
  private readonly clang: Mesh;
  /** How far into the opening's look it is (0 to 1), and seconds of a bounce-off left to show. */
  private opened = 0;
  private shrug = 0;
  private flash = 0;
  private clock = 0;
  private lastPhase: PikePhase = 'lurking';
  /** How far it has rolled over, beaten, and how far its head is lifted out of the water. */
  private roll = 0;
  private lift = 0;
  /** In the air on the line: which way it faces through the leap, or null when it is in the water. */
  private leapFacing: number | null = null;
  private airborne = false;

  constructor(private readonly spot: PikeSpot, source: GLTF, simple: boolean, private readonly water: WaterView | null) {
    const model = cloneRigged(source.scene);
    model.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // Its own skin, so darkening it and flashing it leave the lake's ordinary pike alone.
      const full = mesh.material as MeshStandardMaterial;
      const own = simple ? new MeshLambertMaterial({ map: full.map, color: full.color }) : full.clone();
      own.color.multiply(DARK);
      mesh.material = own;
      this.skins.push(own);
    });
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    const middle = box.getCenter(new Vector3());
    model.position.set(-middle.x, -middle.y, -middle.z);
    this.body.add(model);
    // The front of its lips, as its head bone sees it: at the nose end of its length, on its middle line. It then
    // goes wherever a thrash, an open jaw or a leap takes the head.
    this.body.updateWorldMatrix(true, true);
    this.head = model.getObjectByName('head') ?? model;
    const joint = this.head.getWorldPosition(new Vector3());
    const noseEnd = joint.z >= 0 ? size.z / 2 : -size.z / 2;
    this.lips.copy(this.head.worldToLocal(new Vector3(joint.x, joint.y, noseEnd * 0.97)));
    this.body.scale.setScalar(PIKE.length / Math.max(size.z, 0.001));
    this.body.rotation.order = 'YXZ';
    this.group.add(this.body);
    this.mixer = new AnimationMixer(model);
    for (const name of ['idle', 'swim', 'thrash', 'gape', 'snap', 'beaten'] as Clip[]) {
      const clip = source.animations.find((each) => each.name === name);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      const once = name === 'snap' || name === 'beaten';
      action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
      action.clampWhenFinished = once;
      action.setEffectiveWeight(name === 'swim' ? 1 : 0);
      action.play();
      this.actions[name] = action;
    }
    const look = <T extends Material>(material: T): T => {
      this.looks.push(material);
      return material;
    };
    this.shade = new Mesh(new CircleGeometry(0.5, 24), look(new MeshBasicMaterial({ color: 0x06242a, transparent: true, opacity: 0.55, depthWrite: false, fog: false })));
    this.shade.rotation.order = 'YXZ';
    this.shade.renderOrder = 3;
    this.shade.frustumCulled = false;
    this.lane = new Line(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 1], 3)), look(new LineBasicMaterial({ color: 0xffd766, transparent: true, opacity: 0.9, depthWrite: false, fog: false })));
    this.lane.frustumCulled = false;
    this.lane.renderOrder = 4;
    this.ring = new Mesh(new RingGeometry(0.86, 1, 40), look(new MeshBasicMaterial({ color: 0xff8a5c, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false, fog: false })));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 4;
    this.halo = new Mesh(new RingGeometry(0.8, 1, 48), look(new MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, side: DoubleSide, depthWrite: false, fog: false })));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.renderOrder = 4;
    // Point down: an arrow at what to land on.
    this.arrow = new Mesh(new ConeGeometry(0.42, 0.95, 4), look(new MeshBasicMaterial({ color: 0xffd23f, fog: false })));
    this.arrow.rotation.x = Math.PI;
    this.clang = new Mesh(new RingGeometry(0.72, 1, 10), look(new MeshBasicMaterial({ color: 0xdff0ff, transparent: true, opacity: 1, side: DoubleSide, depthWrite: false, fog: false })));
    this.clang.rotation.x = -Math.PI / 2;
    this.clang.renderOrder = 5;
    this.group.add(this.shade, this.lane, this.ring, this.halo, this.arrow, this.clang);
    for (const each of [this.lane, this.ring, this.halo, this.arrow, this.clang]) {
      each.visible = false;
      each.frustumCulled = false;
    }
  }

  private play(clip: Clip, dt: number): void {
    const has = (name: Clip): boolean => this.actions[name] !== undefined;
    const pick = has(clip) ? clip : (FALLBACK[clip].find(has) ?? 'idle');
    if (pick !== this.showing) {
      const action = this.actions[pick];
      // A clip that plays once starts from its beginning each time it is asked for.
      if (action && (pick === 'snap' || pick === 'beaten')) action.reset();
      this.showing = pick;
    }
    for (const name of Object.keys(this.actions) as Clip[]) {
      const action = this.actions[name]!;
      const weight = action.getEffectiveWeight();
      action.setEffectiveWeight(weight + ((name === pick ? 1 : 0) - weight) * (1 - Math.exp(-14 * dt)));
    }
    this.mixer.update(dt);
  }

  /** A hit landed on it: it flashes. */
  strike(): void {
    this.flash = 0.4;
    this.water?.splash(this.body.position.x, this.body.position.z, 0.8);
  }

  /** Where the front of its lips is now, in the level. Ask after `update`. */
  mouth(): Vector3 {
    this.body.updateWorldMatrix(true, true);
    return this.head.localToWorld(this.lips.clone());
  }

  /** Something touched it that did not count (a landing in the wrong moment, a roll, a pounce): a cold flash and a ring bursting off it. */
  shrugOff(): void {
    this.shrug = SHRUG_TIME;
  }

  /** Puts it where the rules have it. `hero` is where the hero is, for leaving it alone when far off; `leap` lifts it out of the water on the line; `line` is what it is doing on the line, or null off it. */
  update(pike: Pike, hero: { x: number; z: number }, dt: number, leap: Leap | null = null, line: LineLook | null = null): void {
    const { spot } = this;
    const n = spot.numbers;
    this.clock += dt;
    const sunk = pike.phase === 'beaten' && pike.timer > PIKE.fade;
    const near = Math.hypot(hero.x - spot.home.x, hero.z - spot.home.z) < NEAR;
    this.group.visible = near && !sunk;
    if (!this.group.visible) return;

    // What it was doing a moment ago, for the splash as it changes.
    if (pike.phase !== this.lastPhase && this.water) {
      if (pike.phase === 'gape') {
        this.water.splash(pike.x, pike.z, 1);
        this.water.ring(pike.x, pike.z, 5, 1.4);
      } else if (pike.phase === 'snap') this.water.splash(pike.x + Math.sin(pike.facing) * 1.6, pike.z + Math.cos(pike.facing) * 1.6, 0.8);
      else if (pike.phase === 'charge') this.water.ring(pike.x, pike.z, 4, 1);
      else if (pike.phase === 'stagger' || pike.phase === 'beaten') this.water.ring(pike.x, pike.z, 6, 1.6);
      else if (pike.phase === 'circling' && pikeUpBefore(this.lastPhase)) this.water.ring(pike.x, pike.z, 4, 1.2);
    }
    this.lastPhase = pike.phase;

    const up = pikeUp(pike);
    const fleeing = pike.phase === 'stagger' && n.flees;
    const thrashing = (pike.phase === 'stagger' && !fleeing) || (pike.phase === 'hooked' && (line === 'tell' || line === 'thrash'));
    this.play(line === 'calm' || line === 'wind' || line === 'bolt' || fleeing ? 'swim' : CLIP_FOR[pike.phase], dt);
    // Beside the log its head comes up out of the water; beaten, it rolls belly up.
    this.lift += ((pike.phase === 'gape' || pike.phase === 'snap' ? 1 : 0) - this.lift) * (1 - Math.exp(-9 * dt));
    this.roll += ((pike.phase === 'beaten' ? 1 : 0) - this.roll) * (1 - Math.exp(-2.5 * dt));
    const wobble = thrashing ? Math.sin(this.clock * 22) * 0.25 : 0;
    this.body.position.set(pike.x, pike.y + this.lift * 0.35, pike.z);
    this.body.rotation.set(-this.lift * 0.42, pike.facing + wobble, this.roll * Math.PI);
    // A leap on the line: out with a burst, over on its side, and back in with a crash.
    if (leap && this.leapFacing === null) {
      // Side on to the hero, whichever way is nearer the way it already faces, so the whole fish is seen.
      const across = Math.atan2(hero.x - pike.x, hero.z - pike.z) + Math.PI / 2;
      this.leapFacing = Math.cos(pike.facing - across) >= 0 ? across : across + Math.PI;
      this.water?.splash(pike.x, pike.z, 1);
      this.water?.ring(pike.x, pike.z, 5, 1.4);
    }
    if (leap && this.leapFacing !== null) {
      this.body.position.y += leap.height;
      this.body.rotation.set(-leap.pitch, this.leapFacing + wobble * 0.5, leap.roll);
    } else if (this.leapFacing !== null) {
      this.body.rotation.y = this.leapFacing;
      this.leapFacing = null;
      if (this.water && pike.phase === 'hooked') {
        // The crash: water thrown up all along its length, and a wide ring.
        const facing = this.body.rotation.y;
        for (const along of [-1.4, -0.5, 0.5, 1.4]) this.water.splash(pike.x + Math.sin(facing) * along, pike.z + Math.cos(facing) * along, 1);
        this.water.ring(pike.x, pike.z, 8, 1.8);
        this.water.bubbles(pike.x, pike.y, pike.z, 6);
      }
    }
    this.airborne = leap !== null;

    // Hit: a flash of white over its dark skin.
    this.flash = Math.max(0, this.flash - dt);
    const lit = this.flash > 0 && Math.floor(this.flash * 20) % 2 === 0;
    // The opening: it glows gold, beating, for as long as a hit would count. A hit that bounces off: cold blue, fading.
    const open = pikeOpen(pike) || line === 'calm' || line === 'tell';
    this.opened += ((open ? 1 : 0) - this.opened) * (1 - Math.exp(-14 * dt));
    // A hit ends the opening, and its gold goes with it at once.
    if (pike.phase === 'stagger' || pike.phase === 'beaten') this.opened = 0;
    this.shrug = Math.max(0, this.shrug - dt);
    const beat = 0.5 + 0.5 * Math.sin(this.clock * 9);
    for (const skin of this.skins) {
      if (lit) skin.emissive.copy(FLASH).multiplyScalar(0.6);
      else if (this.shrug > 0) skin.emissive.copy(SHRUG).multiplyScalar(0.55 * (this.shrug / SHRUG_TIME));
      else skin.emissive.copy(OPEN).multiplyScalar(this.opened * (0.22 + 0.3 * beat));
    }
    this.halo.visible = this.opened > 0.02;
    // The arrow says where to land: on the line there is nothing to land on.
    this.arrow.visible = this.halo.visible && line === null;
    if (this.halo.visible) {
      this.halo.position.set(pike.x, spot.surface + 0.07, pike.z);
      this.halo.scale.setScalar((PIKE.radius + 0.5) * (1 + 0.08 * beat) * this.opened);
      (this.halo.material as MeshBasicMaterial).opacity = 0.55 + 0.4 * beat;
      this.arrow.position.set(pike.x, spot.surface + 2.5 + 0.28 * Math.sin(this.clock * 6), pike.z);
      this.arrow.rotation.y = this.clock * 2.2;
      this.arrow.scale.setScalar(this.opened);
    }
    this.clang.visible = this.shrug > 0;
    if (this.clang.visible) {
      const gone = 1 - this.shrug / SHRUG_TIME;
      this.clang.position.set(pike.x, Math.max(pike.y + PIKE.halfHeight, spot.surface) + 0.12, pike.z);
      this.clang.scale.setScalar(PIKE.radius * (0.7 + 1.5 * gone));
      this.clang.rotation.z = gone * 0.6;
      (this.clang.material as MeshBasicMaterial).opacity = 1 - gone * gone;
    }

    // Its dark shape on the water while it is under: what a player casts at, and what circles the log.
    const depth = spot.surface - pike.y;
    const shaded = pike.phase !== 'beaten' && !up && depth > 0.2;
    this.shade.visible = shaded;
    if (shaded) {
      this.shade.position.set(pike.x, spot.surface + 0.03, pike.z);
      this.shade.rotation.set(-Math.PI / 2, pike.facing, 0);
      this.shade.scale.set(PIKE.length * 0.34, PIKE.length * 1.02, 1);
    }
    if (this.water) {
      // On the line it churns the water; charging, it pushes a wake.
      if (thrashing && !leap && Math.random() < dt * 7) this.water.ring(pike.x, pike.z, 2.6, 0.9);
      // Bolting for open water with the line, it leaves a wake of white water.
      if (line === 'bolt' && Math.random() < dt * 16) this.water.ring(pike.x, pike.z, 1.8, 0.7);
      if (line === 'bolt' && Math.random() < dt * 5) this.water.splash(pike.x, pike.z, 0.5);
      if (pike.phase === 'charge' && Math.random() < dt * 14) this.water.ring(pike.x, pike.z, 1.8, 0.7);
      if (pike.phase === 'charge-tell' && Math.random() < dt * 5) this.water.ring(pike.x, pike.z, 2.2, 0.9);
      if (pike.phase === 'beaten' && pike.timer < PIKE.fade && Math.random() < dt * 6) this.water.bubbles(pike.x, pike.y, pike.z, 2);
    }

    // Easy: where a charge will come, and where the jaws will snap.
    const charging = pike.phase === 'charge-tell' || pike.phase === 'charge';
    this.lane.visible = n.aimLine && charging;
    if (this.lane.visible) {
      const at = this.lane.geometry.getAttribute('position') as Float32BufferAttribute;
      at.setXYZ(0, pike.x, spot.surface + 0.08, pike.z);
      at.setXYZ(1, pike.target.x, spot.surface + 0.08, pike.target.z);
      at.needsUpdate = true;
    }
    this.ring.visible = n.aimLine && pike.phase === 'gape';
    if (this.ring.visible) {
      this.ring.position.set(pike.target.x, pike.target.y + 0.06, pike.target.z);
      this.ring.scale.setScalar(n.snapReach * (1 + 0.06 * Math.sin(this.clock * 10)));
    }
  }

  /** What is on screen, for the browser checks. */
  info(): { visible: boolean; clip: string; shade: boolean; flashing: boolean; aim: boolean; leaping: boolean; mouth: { x: number; y: number; z: number }; open: boolean; tiring: boolean; shrugging: boolean; x: number; y: number; z: number; long: number } {
    const size = new Box3().setFromObject(this.body).getSize(new Vector3());
    return {
      visible: this.group.visible,
      clip: this.showing,
      shade: this.shade.visible,
      flashing: this.flash > 0,
      aim: this.lane.visible || this.ring.visible,
      leaping: this.airborne,
      mouth: (({ x, y, z }) => ({ x, y, z }))(this.mouth()),
      open: this.halo.visible && this.arrow.visible,
      tiring: this.halo.visible && !this.arrow.visible,
      shrugging: this.clang.visible,
      x: this.body.position.x,
      y: this.body.position.y,
      z: this.body.position.z,
      long: Math.max(size.x, size.z),
    };
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const skin of this.skins) skin.dispose();
    for (const material of this.looks) material.dispose();
    this.shade.geometry.dispose();
    this.lane.geometry.dispose();
    this.ring.geometry.dispose();
    this.halo.geometry.dispose();
    this.arrow.geometry.dispose();
    this.clang.geometry.dispose();
  }
}

const pikeUpBefore = (phase: PikePhase): boolean => phase === 'rest' || phase === 'snap' || phase === 'gape';
