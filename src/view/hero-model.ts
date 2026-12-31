// Heroes drawn from a model file: a rigged, textured glTF model whose animation
// clips are mixed from how the hero is moving.
//
// TO GIVE A CHARACTER ITS MODEL:
//   1. If Meshy rigged and animated it, it comes as one file per clip. Put
//      every clip on one model, take the travel out of the clips and clean up
//      the skin with tools/prepare-rigged.py. If Meshy could not rig it, rig
//      and animate it with tools/rig-quadruped.py. (See the top of each.)
//   2. Compress the result with tools/compress-hero.mjs, which saves it in
//      assets/heroes/ (for example assets/heroes/yaarbro.glb) and lists its
//      clips. The build copies it into media/models/.
//   3. Add it to HERO_MODELS below: the file name, how tall it stands, and the
//      names of its clips. A missing clip is fine: the player uses what is
//      there (see `clips` below).

import {
  AnimationMixer,
  Box3,
  Group,
  LoopOnce,
  LoopRepeat,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type AnimationAction,
  AnimationClip,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MOVE, type HeroName } from '../game/hero';
import { airPhase, approach, groundMix, landingWeight, movingShare, nextGait, strideBeat, strideRate, type Gait, type GaitBands } from './hero-motion';
import { CAT_POSE, CURVE_BONES, bendOf, gaitFor, slamWeight } from './cat-pose';
import { CAST, GAME_UNIT, type Grips, type JawGrip } from './held-tackle';
import type { HeroInfo, HeroTackle, HeroView, Pose } from './heroes';
import { RideRig } from './ride-pose';

/** How fast a roll clip turns at full rolling speed, against how it was made. */
const ROLL_RATE = 1.6;

/** Kept for working out a curve, so a frame makes no new ones. */
const UP_AXIS = new Vector3();
const AXIS = new Vector3();
const TURN = new Quaternion();

export type ClipRole = 'idle' | 'walk' | 'trot' | 'run' | 'jump' | 'fall' | 'land' | 'slam' | 'roll' | 'tread' | 'swim' | 'under' | 'climb' | 'shake' | 'strike' | 'reach' | 'catch' | 'hang' | 'release' | 'cast' | 'reel' | 'show';

/** The rope clips, in the order they play: reaching out, catching hold, hanging on, letting go. */
const ROPE_ROLES = ['reach', 'catch', 'hang', 'release'] as const;

/** The fishing clips: casting, reeling a hooked fish in, and showing off a landed one. */
const FISHING_ROLES = ['cast', 'reel', 'show'] as const;

export interface HeroModelSpec {
  /** File name in assets/models/. */
  file: string;
  /** How tall the hero stands in the game, in metres. */
  height: number;
  /** Extra turn, in radians, for a model that does not face forward (+z) in its file. */
  turn: number;
  /**
   * For each kind of movement, the clip names to look for, best first. Capitals
   * do not matter and a name only has to appear somewhere in the clip's name.
   * A kind with no match is done without:
   *   no run     the walk is played faster
   *   no walk    the run is played slower
   *   no trot    walk and run are mixed by pace, with nothing between
   *   no idle    the hero holds the first frame of its walk
   *   no jump    the hero keeps its ground pose in the air, with a stretch
   *   no fall    the late part of the jump is held on the way down
   *   no land    a quick squash instead
   *   no tread   the idle in the water
   *   no swim    the walk in the water
   *   no under   the swim underwater as well
   *   no climb   the jump's push off the ground
   *   no shake   nothing after climbing out
   */
  clips: Partial<Record<ClipRole, string[]>>;
  /**
   * Library jump clips start with a crouch and end with a landing. These are
   * the shares of the clip (0 to 1) where the airborne part starts and ends.
   * In the air that part is held as a pose, moved along by upward speed.
   * A clip already cut to its airborne part uses all of it: 0 to 1.
   */
  airborne: [number, number];
  /**
   * For a jump clip that opens with a crouch and a push off the ground: the
   * share of the clip that takes (the airborne part starts where it ends),
   * and how many seconds to play it over when a jump starts. The rules lift
   * the hero the moment Jump is pressed, so this is a flash of a crouch, not
   * a wind-up.
   */
  pushOff?: { share: number; seconds: number };
  /** Ground speeds, in metres a second, at which the walk and run clips look right. */
  walkSpeed: number;
  runSpeed: number;
  /**
   * For a hero with a trot between its walk and its run: the speed the trot
   * clip looks right at, and the paces (0 to 1 of top speed) at which it
   * changes gait. The three clips must share one clock: a paw is at the same
   * point of its step at the same share of each clip, as near as the gaits allow.
   */
  trotSpeed?: number;
  gaits?: GaitBands;
  /** The shares of the run clip's cycle at which the hind paws and the front paws take the ground: a start begins on the first, and a landing at a run on the second. */
  footfalls?: { hind: number; front: number };
  /** Size of the soft spot on the ground: across and along the body. */
  shadow: { across: number; along: number };
  /** Where a portrait camera should look, and from how far. */
  portrait: { height: number; distance: number };
  /** Goes on four legs, with the bones named in cat-pose.ts to curve him through a turn. */
  fourLegged?: boolean;
  /**
   * Swimming. The rules float a swimmer with its feet `SWIM.float` under the
   * surface; each clip is raised (metres) so the hero sits in the water the
   * way it should: `tread` and `swim` at the surface, `under` underwater.
   * `strokes` is the ground (metres) one cycle of the swim clip covers, for
   * its speed. `climb` is the part of the climb clip (shares, 0 to 1) played
   * over climbing out.
   */
  swim?: { tread: number; swim: number; under: number; strokes: number; climb: [number, number] };
  /**
   * Rope swings. `grip` names the bones a rope is held by: the hero is hung
   * so the middle of them is on the rope (his hands, or Caputo's jaw, whose
   * `gripAhead` puts the hold that many metres along the bone, at the front
   * of the mouth). `tilt` turns the whole body nose up while hanging, in
   * radians, for a four-legged hero who hangs from his teeth.
   */
  rope?: { grip: string[]; gripAhead?: number; tilt: number };
  /**
   * Fishing, for a hero with clips for it (`cast`, `reel` and `show`): the
   * grip point in the middle of each palm that the rod and a landed fish are
   * held at, or for a hero who holds the rod in his jaws, the grip point
   * between his teeth (see held-tackle.ts). The numbers are `grips` in the
   * hero's guide file in tools/, and tests/held-tackle.test.ts holds the two
   * together.
   */
  fishing?: { grips: Grips } | { jaws: JawGrip };
  /**
   * The new button's clip (`strike`). `from` is where Walblum or the claw
   * marks leave the hero: a point in a bone's own space (Yaarbro's is
   * `armpit` in his guide file). `skip` is how many seconds of the clip to
   * leave out at its start, because the rules send the strike off on the
   * press. `over` names the bones that play it while the hero runs, jumps or
   * falls; the rest of the body carries on with that.
   */
  strike?: { from: { bone: string; at: [number, number, number] }; skip: number; over: string[] };
}

/** Each hero's model. */
export const HERO_MODELS: Record<HeroName, HeroModelSpec> = {
  // Made by the owner in Meshy, and rigged and animated there. Meshy gives one
  // file per clip; tools/prepare-rigged.py puts them on one model, takes the
  // travel out of them and cleans up the skin (see tools/yaarbro.guide.json).
  // He has no falling clip of his own: the one Meshy made is a head-first
  // dive, so the airborne part of his jump is held on the way down too.
  Yaarbro: {
    file: 'yaarbro.glb',
    height: 2.2,
    turn: 0,
    clips: {
      idle: ['idle'],
      walk: ['walk'],
      run: ['run'],
      jump: ['jump'],
      fall: ['falling'],
      land: ['landing'],
      roll: ['roll'],
      // The new button: he lifts his elbow and Walblum shoots out from under his arm (made by tools/prepare-rigged.py).
      strike: ['walblum_launch'],
      // From Meshy's animation library and Text to Motion, on a new rig of his model (tools/yaarbro.swim.json).
      tread: ['tread'],
      swim: ['swim'],
      under: ['underwater'],
      climb: ['climb'],
      // From Meshy's animation library, on the same new rig (tools/yaarbro.rope.json).
      reach: ['rope_reach'],
      catch: ['rope_catch'],
      hang: ['rope_hang'],
      release: ['rope_release'],
      // Made on his own skeleton by tools/prepare-rigged.py, his palms put where the rod and the fish are held.
      cast: ['fish_cast'],
      reel: ['fish_reel'],
      show: ['fish_show'],
    },
    // He has no finger bones: what he holds while fishing is held at a grip point in the middle of each palm.
    // `armpit` in his guide file: under his right arm, where the clip lifts his elbow.
    strike: { from: { bone: 'Spine', at: [-44.16, 1.12, 12.96] }, skip: 0.06, over: ['Spine', 'neck', 'Head', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'] },
    fishing: {
      grips: {
        right: { bone: 'RightHand', at: [-5.89, 28.82, 2.74], palm: [-0.844, 0.161, -0.511], fingers: [0.444, 0.745, -0.498], rod: [0.3, -0.647, -0.7], reel: [-0.283, 0.641, -0.714] },
        left: { bone: 'LeftHand', at: [7.49, 27.89, 2.62], palm: [0.87, 0.182, -0.458], fingers: [-0.403, 0.797, -0.45] },
      },
    },
    // He holds a rope in both hands.
    rope: { grip: ['LeftHand', 'RightHand'], tilt: 0 },
    // Measured in Blender: treading, the water is at his shoulders; crawling, at his back.
    swim: { tread: -0.33, swim: 0.47, under: -0.25, strokes: 2.2, climb: [0.55, 1] },
    // The jump clip is already cut to the part where he is in the air.
    airborne: [0, 1],
    walkSpeed: 1.5,
    runSpeed: 4.6,
    shadow: { across: 1.1, along: 0.95 },
    portrait: { height: 1.52, distance: 2.5 },
  },
  // Made by the owner in Meshy. Meshy could not give him a four-legged
  // skeleton, so tools/rig-quadruped.py rigs him and writes his clips: idle,
  // walk, trot, run, jump, falling and landing, and the rest (swimming, the
  // rope, fishing). The script prints the speed
  // each of the walk, the trot and the run covers ground at, which is where
  // the three speeds below come from (times his height here over his height
  // in the file). He walks up to about a third of top speed, trots to two
  // thirds, and gallops above that.
  Caputo: {
    file: 'caputo.glb',
    height: 1.55,
    turn: 0,
    clips: {
      idle: ['idle'],
      walk: ['walk'],
      trot: ['trot'],
      run: ['run'],
      jump: ['jump'],
      fall: ['falling'],
      land: ['landing'],
      roll: ['pounce'],
      slam: ['pounce_land'],
      tread: ['paddle'],
      swim: ['paddle'],
      under: ['underwater'],
      climb: ['jump'],
      shake: ['shake'],
      reach: ['rope_reach'],
      catch: ['rope_catch'],
      hang: ['rope_hang'],
      release: ['rope_release'],
      // The new button: a swipe of his right forepaw (written by tools/rig-quadruped.py).
      strike: ['claw_slash'],
      // Written by tools/rig-quadruped.py: the rod is in his jaws, so he fishes with his head and his whole body.
      cast: ['fish_cast'],
      reel: ['fish_reel'],
      show: ['fish_show'],
    },
    // He holds the rod in his jaws: one grip point between his teeth, in his head bone's own space ("grips" in tools/caputo.rig.json).
    strike: { from: { bone: 'front_paw_r', at: [0, 0, 0] }, skip: 0.03, over: ['spine1', 'spine2', 'chest', 'neck', 'head', 'jaw', 'ear_l', 'ear_r', 'blade_r', 'front_upper_r', 'front_lower_r', 'front_paw_r'] },
    fishing: { jaws: { bone: 'head', at: [-0.017, 0.3058, -0.1201], rod: [-0.054, 0.998, 0.027], reel: [0.0, -0.081, -0.997] } },
    // He catches a rope in his teeth and hangs nose up (ROPE_TILT in tools/rig-quadruped.py: 70 degrees).
    rope: { grip: ['jaw'], gripAhead: 0.12, tilt: (70 * Math.PI) / 180 },
    // Measured in Blender: paddling, his back is at the water and his head out of it.
    swim: { tread: 0.2, swim: 0.2, under: -0.25, strokes: 1.6, climb: [0, 0.3] },
    // His jump opens with a crouch and a push from the hind legs.
    airborne: [0.2, 1],
    pushOff: { share: 0.2, seconds: 0.1 },
    walkSpeed: 1.36,
    trotSpeed: 3.06,
    runSpeed: 6.11,
    footfalls: { hind: 0.28, front: 0.78 },
    gaits: { trot: { down: 0.3, up: 0.34 }, run: { down: 0.63, up: 0.68 } },
    shadow: { across: 1.1, along: 1.8 },
    portrait: { height: 0.95, distance: 2.45 },
    fourLegged: true,
  },
};

/**
 * A stand-in used to build and check the loader and animation player: a CC0
 * rigged robot (see CREDITS.md). It is only downloaded when the address has
 * ?standin, and then it plays both heroes.
 */
export const STAND_IN: HeroModelSpec = {
  file: 'standin.glb',
  height: 1.7,
  turn: 0,
  clips: { idle: ['Idle'], walk: ['Walking'], run: ['Running'], jump: ['Jump'] },
  airborne: [0.3, 0.62],
  walkSpeed: 2.2,
  runSpeed: 6,
  shadow: { across: 1.1, along: 1.1 },
  portrait: { height: 1.6, distance: 2.7 },
};

/**
 * How fast a hero with three gaits fades from one to the next, as a rate a
 * second: most of the way in a twentieth of a second, all of it in about a
 * tenth. The paws slide a little while two gaits are mixed, so it is kept
 * short (tools/preview/measure.mjs measures the slide).
 */
const GAIT_CHANGE = 24;

export const wantsStandIn = (): boolean => new URLSearchParams(window.location.search).has('standin');

/** Finds the clip for a kind of movement by the names in the spec. */
export const findClip = (clips: AnimationClip[], names: string[] | undefined): AnimationClip | null => {
  for (const name of names ?? []) {
    const wanted = name.toLowerCase();
    const exact = clips.find((clip) => clip.name.toLowerCase() === wanted);
    if (exact) return exact;
    const partial = clips.find((clip) => clip.name.toLowerCase().includes(wanted));
    if (partial) return partial;
  }
  return null;
};

/**
 * Where a model stands in the pose it is in now: the height of its lowest and
 * highest points, and the middle of its footprint (the lowest twentieth of it).
 */
const footprint = (model: Object3D, meshes: Mesh[]): { ground: number; top: number; x: number; z: number } => {
  model.updateMatrixWorld(true);
  const points: number[] = [];
  const point = new Vector3();
  let ground = Infinity;
  let top = -Infinity;
  for (const mesh of meshes) {
    const count = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i += 1) {
      // For a mesh on a skeleton this follows the bones.
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      points.push(point.x, point.y, point.z);
      ground = Math.min(ground, point.y);
      top = Math.max(top, point.y);
    }
  }
  const soles = ground + (top - ground) * 0.05;
  const box = new Box3();
  for (let i = 0; i < points.length; i += 3) {
    if (points[i + 1] <= soles) box.expandByPoint(point.set(points[i], points[i + 1], points[i + 2]));
  }
  const middle = box.getCenter(new Vector3());
  return { ground, top, x: middle.x, z: middle.z };
};

/** A share that rises from 0 at a gentle walk to 1 at a run: how much running cuts a shake short. */
const smoothPace = (pace: number): number => Math.min(1, Math.max(0, (pace - 0.35) / 0.4));

/** How solid a ghost looks: a little under half. */
export const GHOST_OPACITY = 0.42;

export class ModelHero implements HeroView {
  readonly root = new Group();
  readonly shadow: { across: number; along: number };
  readonly portrait: { height: number; distance: number };
  readonly fourLegged: boolean;
  private readonly body = new Group();
  private readonly mixer: AnimationMixer;
  private readonly actions: Partial<Record<ClipRole, AnimationAction>> = {};
  private readonly clipNames: string[];
  /** How much of the air pose is showing, 0 to 1, and of the landing clip. */
  private air = 0;
  private landing = 0;
  private squashed = 0;
  /** How much of the hero's own move (a roll, a pounce) shows, 0 to 1. */
  private moving = 0;
  private mix = { idle: 1, walk: 0, trot: 0, run: 0 };
  /** For a hero with three gaits: the gait it is in, and how much of each is showing (they add up to 1). */
  private gait: Gait = 'walk';
  private gaitShare = { walk: 1, trot: 0, run: 0 };
  /** How fast the hero was dropping when last in the air, for how hard it lands. */
  private dropping = 0;
  /** Seconds left of the push off the ground at the start of a jump. */
  private pushing = 0;
  /** How much of the swimming clips shows, 0 to 1, and of the underwater one among them. */
  private wet = 0;
  private deep = 0;
  /** How much of the shake-off shows (Caputo, after climbing out). */
  private shaking = 0;
  /** How much of the new button's clip shows, how much of that is the whole body, and how many times the button had been sent when last seen (null: not seen yet). */
  private strikeShown = 0;
  private strikeWhole = 1;
  private strikes: number | null = null;
  /** The same clip for the bones in `strike.over` alone, laid over a run or a jump, and the bone the strike leaves from. */
  private strikeOver: AnimationAction | null = null;
  private readonly strikeBone: Object3D | null = null;
  /** The body's tip along a dive or a swim up, in radians. */
  private tip = 0;
  /** How much of each rope clip shows, 0 to 1, and the bones a rope is held by. */
  private reaching = 0;
  private hanging = 0;
  private releasing = 0;
  private readonly gripBones: Object3D[] = [];
  /** How much of each fishing clip shows, 0 to 1, how far through the cast he is in seconds, and what he holds with: his hand bones, or his head bone. */
  private fishingMix = { cast: 0, reel: 0, show: 0 };
  private castClock = 0;
  private hands: { right: Object3D; left: Object3D } | null = null;
  private head: Object3D | null = null;

  /** For a four-legged hero: how bent he is by a turn (-1 to 1), how far he leans into it, and the tilt he has taken up from the ground. */
  private bent = 0;
  private lean = 0;
  private readonly tilt = { nose: 0, side: 0 };
  /** His pace last frame, how long he goes on being in a hurry (above zero starting, below it stopping), and how far he has reared or dipped with it. */
  private lastPace = 0;
  private hurry = 0;
  private hurryLeft = 0;
  private surge = 0;
  /** Seconds since he came down from a pounce, or null; how far through one he is drawn; and how far a log has rocked under him. */
  private slammed: number | null = null;
  private pounceAt = 0;
  private rock = 0;
  /** The bones that curve, with the way his clips left each one: put back before the clips play on. */
  private readonly curve: { bone: Object3D; share: number; from: Quaternion }[] = [];

  /** What bends him onto his skis or his snowboard, made the first time he rides (see ride-pose.ts). Null for a model it does not fit. */
  private rig: RideRig | null | undefined;

  /** Materials made for this hero alone (see `simple` and `ghost`), freed with it. */
  private readonly ownMaterials: Material[] = [];

  /**
   * `simple` gives the model plain matte shading with its own colours and
   * textures, for machines that draw in software (see Materials).
   */
  constructor(
    private readonly spec: HeroModelSpec,
    source: GLTF,
    private readonly simple = false,
    /** A ghost is the same model, see-through: it casts no shadow and hides nothing behind it. */
    ghost = false,
  ) {
    this.shadow = spec.shadow;
    this.portrait = spec.portrait;
    this.fourLegged = Boolean(spec.fourLegged);
    this.clipNames = source.animations.map((clip) => clip.name);

    // Each hero on screen gets its own copy of the skeleton; the meshes and
    // textures are shared with the downloaded file.
    const model = cloneRigged(source.scene);
    const meshes: Mesh[] = [];
    model.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      meshes.push(mesh);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // A moving skeleton can carry the mesh outside the box it was measured in.
      mesh.frustumCulled = false;
      if (simple) {
        const full = mesh.material as MeshStandardMaterial;
        const plain = new MeshLambertMaterial({ map: full.map, color: full.color, vertexColors: full.vertexColors });
        this.ownMaterials.push(plain);
        mesh.material = plain;
      }
      if (ghost) {
        const seeThrough = simple ? (mesh.material as Material) : (mesh.material as Material).clone();
        seeThrough.transparent = true;
        seeThrough.opacity = GHOST_OPACITY;
        seeThrough.depthWrite = false;
        if (!simple) this.ownMaterials.push(seeThrough);
        mesh.material = seeThrough;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        // Drawn after the solid things, so it never hides the player's own hero.
        mesh.renderOrder = 2;
      }
    });
    this.body.add(model);
    this.root.add(this.body);

    this.mixer = new AnimationMixer(model);
    for (const role of ['idle', 'walk', 'trot', 'run', 'jump', 'fall', 'land', 'slam', 'roll', 'tread', 'swim', 'under', 'climb', 'shake', 'strike', ...ROPE_ROLES, ...FISHING_ROLES] as const) {
      const clip = findClip(source.animations, spec.clips[role]);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.setEffectiveWeight(0);
      this.actions[role] = action;
    }
    // Everything that loops plays all the time; the mixing is done by weight.
    for (const role of ['idle', 'walk', 'trot', 'run', 'fall'] as const) this.actions[role]?.setLoop(LoopRepeat, Infinity).play();
    // The jump is never played through: its airborne part is held as a pose.
    const jump = this.actions.jump;
    if (jump) {
      jump.play();
      jump.paused = true;
    }
    for (const role of ['land', 'slam'] as const) {
      const action = this.actions[role];
      if (!action) continue;
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    // Swimming clips loop all the time too, mixed by weight; the climb is held as a pose; the shake plays once.
    for (const role of ['tread', 'swim', 'under'] as const) this.actions[role]?.setLoop(LoopRepeat, Infinity).play();
    if (this.actions.climb && this.actions.climb !== this.actions.jump) {
      this.actions.climb.play();
      this.actions.climb.paused = true;
    }
    // The new button's own clip (Yaarbro's launch, Caputo's swipe) plays once each time it is sent.
    if (this.actions.strike) {
      this.actions.strike.setLoop(LoopOnce, 1);
      this.actions.strike.clampWhenFinished = true;
      if (spec.strike) {
        const { over, from } = spec.strike;
        const whole = this.actions.strike.getClip();
        const some = new AnimationClip(`${whole.name}_over`, whole.duration, whole.tracks.filter((track) => over.includes(track.name.split('.')[0])));
        this.strikeOver = this.mixer.clipAction(some);
        this.strikeOver.setLoop(LoopOnce, 1);
        this.strikeOver.clampWhenFinished = true;
        this.strikeBone = model.getObjectByName(from.bone) ?? null;
      }
    }
    if (this.actions.shake) {
      this.actions.shake.setLoop(LoopOnce, 1);
      this.actions.shake.clampWhenFinished = true;
    }
    // The hero's own move: a roll loops for as long as it is held, and a
    // pounce is held as a pose that follows how far through the burst he is.
    this.actions.roll?.setLoop(LoopRepeat, Infinity).play();
    // On a rope: reaching, catching and letting go play once and hold their last pose; hanging loops.
    for (const role of ['reach', 'catch', 'release'] as const) {
      const action = this.actions[role];
      if (!action) continue;
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    this.actions.hang?.setLoop(LoopRepeat, Infinity).play();
    for (const name of spec.rope?.grip ?? []) {
      const bone = model.getObjectByName(name);
      if (bone) this.gripBones.push(bone);
    }
    if (spec.fourLegged) {
      for (const { bone: name, share } of CURVE_BONES) {
        const bone = model.getObjectByName(name);
        if (bone) this.curve.push({ bone, share, from: bone.quaternion.clone() });
      }
    }
    // Fishing: the cast and the landed fish are held as poses that follow the rules' clock; reeling loops.
    for (const role of ['cast', 'show'] as const) {
      const action = this.actions[role];
      if (!action) continue;
      action.play();
      action.paused = true;
    }
    this.actions.reel?.setLoop(LoopRepeat, Infinity).play();
    if (spec.fishing && 'jaws' in spec.fishing) this.head = model.getObjectByName(spec.fishing.jaws.bone) ?? null;
    else if (spec.fishing) {
      const right = model.getObjectByName(spec.fishing.grips.right.bone);
      const left = model.getObjectByName(spec.fishing.grips.left.bone);
      if (right && left) this.hands = { right, left };
    }
    this.animate({ pace: 0, grounded: true, rise: 0 }, 0);

    // Stand the model on the spot the rules use, as it stands at rest: scaled
    // to its height, soles on the ground, and the middle of its footprint
    // over the spot. Then an edge it can stand on looks like one, and the
    // soft spot sits under its feet.
    const stance = footprint(model, meshes);
    const scale = spec.height / Math.max(stance.top - stance.ground, 0.001);
    model.scale.multiplyScalar(scale);
    model.position.set(-stance.x * scale, -stance.ground * scale, -stance.z * scale);
    this.body.rotation.y = spec.turn;
  }

  react(event: 'jump' | 'land' | 'slam' | 'bounce' | 'out' | 'catch' | 'letgo'): void {
    if (event === 'slam' && this.actions.slam) {
      // Down from a pounce: the leap ends in the very pose this begins in, so there is nothing to fade.
      this.actions.slam.reset().play();
      this.slammed = 0;
      this.moving = 0;
      return;
    }
    this.slammed = null;
    if (event === 'catch') {
      // Taking hold: the catch plays once into the hang.
      this.actions.catch?.reset().play();
      this.hanging = Math.max(this.hanging, 0.6);
      return;
    }
    if (event === 'letgo') {
      this.actions.release?.reset().play();
      this.releasing = 1;
      return;
    }
    if (event === 'out') {
      // Out of the water: shake it off, if this hero does.
      const shake = this.actions.shake;
      if (shake) {
        shake.reset().play();
        this.shaking = 1;
      }
      return;
    }
    if (event === 'land' || event === 'slam') {
      // Running straight on from a jump, the front paws take the ground first, as in the run itself.
      if (this.lastPace > 0.6 && this.spec.footfalls) this.stepOff(this.spec.footfalls.front);
      const land = this.actions.land;
      if (land) {
        land.reset().play();
        // A hop lands lightly and a long drop lands hard.
        this.landing = landingWeight(this.dropping, MOVE.jumpSpeed);
      } else this.squashed = 0.18;
    } else {
      this.squashed = event === 'bounce' ? -0.2 : -0.12;
      this.pushing = this.spec.pushOff?.seconds ?? 0;
    }
  }

  animate(pose: Pose, dt: number): void {
    const { actions, spec } = this;
    const walk = actions.walk ?? actions.run;
    const run = actions.run ?? actions.walk;

    // On the ground: standing, walking and running, mixed by pace.
    const trot = spec.gaits && spec.trotSpeed ? actions.trot : undefined;
    const target = groundMix(pose.pace);
    if (trot && spec.gaits) {
      // A hero with a trot is in one gait at a time, chosen by pace, and
      // fades quickly from one to the next when it changes.
      this.feelHurry(pose, dt);
      const was = this.gait;
      this.gait = this.fourLegged ? gaitFor(was, pose.pace, this.hurry, spec.gaits) : nextGait(was, pose.pace, spec.gaits);
      if (was === 'walk' && this.gait === 'run' && this.mix.idle > 0.3 && spec.footfalls) {
        // Off from standing: straight into the run, on the push of the hind legs.
        this.gaitShare = { walk: 0, trot: 0, run: 1 };
        this.stepOff(spec.footfalls.hind);
      }
      for (const gait of ['walk', 'trot', 'run'] as const) {
        this.gaitShare[gait] = approach(this.gaitShare[gait], gait === this.gait ? 1 : 0, GAIT_CHANGE, dt);
      }
      this.mix.idle = approach(this.mix.idle, 1 - movingShare(pose.pace), 12, dt);
      this.mix.walk = (1 - this.mix.idle) * this.gaitShare.walk;
      this.mix.trot = (1 - this.mix.idle) * this.gaitShare.trot;
      this.mix.run = (1 - this.mix.idle) * this.gaitShare.run;
      target.run = this.gait === 'run' ? 1 - target.idle : 0;
    } else {
      this.mix.idle = approach(this.mix.idle, target.idle, 12, dt);
      this.mix.walk = approach(this.mix.walk, target.walk, 12, dt);
      this.mix.run = approach(this.mix.run, target.run, 12, dt);
    }
    const total = this.mix.idle + this.mix.walk + this.mix.trot + this.mix.run || 1;

    // In the air: the airborne part of the jump, held and moved along by
    // upward speed. A falling clip, when there is one, takes over on the way down.
    if (!pose.grounded) this.dropping = Math.max(0, -pose.rise);
    const hasAirPose = Boolean(actions.jump ?? actions.fall);
    // A push off the ground has to show at once, or it is over before it is seen.
    this.air = approach(this.air, pose.grounded || !hasAirPose ? 0 : 1, pose.grounded ? 16 : this.pushing > 0 ? 70 : 22, dt);
    const phase = airPhase(pose.rise, MOVE.jumpSpeed);
    const falling = actions.fall ? Math.min(1, Math.max(0, (phase - 0.5) * 2.2)) : 0;
    if (actions.jump) {
      const clip = actions.jump.getClip();
      let share = spec.airborne[0] + (spec.airborne[1] - spec.airborne[0]) * phase;
      if (spec.pushOff && this.pushing > 0) {
        // The crouch and push play through once, then upward speed takes over.
        share = Math.min(share, spec.pushOff.share * (1 - this.pushing / spec.pushOff.seconds));
        this.pushing = Math.max(0, this.pushing - dt);
      }
      actions.jump.time = clip.duration * share;
      actions.jump.setEffectiveWeight(this.air * (1 - falling));
    }
    actions.fall?.setEffectiveWeight(this.air * (actions.jump ? falling : 1));

    // A landing clip plays once over the top, fading as it finishes.
    const land = actions.land;
    if (land && this.landing > 0) {
      const left = 1 - land.time / Math.max(land.getClip().duration, 0.001);
      this.landing = pose.grounded ? Math.min(this.landing, Math.max(0, left * 1.6)) : 0;
      // Running straight on cuts the landing short.
      this.landing *= 1 - 0.75 * target.run;
      land.setEffectiveWeight(this.landing);
    } else land?.setEffectiveWeight(0);

    const ground = (1 - this.air) * (1 - this.landing);
    const speed = pose.pace * MOVE.walkSpeed;
    const rate = strideRate(speed, target, spec.walkSpeed, spec.runSpeed);
    if (actions.idle) actions.idle.setEffectiveWeight((ground * this.mix.idle) / total);
    if (walk && trot && run && spec.trotSpeed) {
      // Three gaits on one clock: every clip is played at the speed that gets
      // it through one cycle in the same time, so each is always at the same
      // share of its cycle and a change of gait carries on in mid stride.
      walk.setEffectiveWeight((ground * (this.mix.walk + (actions.idle ? 0 : this.mix.idle))) / total);
      trot.setEffectiveWeight((ground * this.mix.trot) / total);
      run.setEffectiveWeight((ground * this.mix.run) / total);
      const gaits = [
        { clip: walk, share: this.mix.walk, pace: spec.walkSpeed },
        { clip: trot, share: this.mix.trot, pace: spec.trotSpeed },
        { clip: run, share: this.mix.run, pace: spec.runSpeed },
      ].map(({ clip, share, pace }) => ({ clip, share, seconds: clip.getClip().duration, ground: pace * clip.getClip().duration }));
      const beat = strideBeat(speed, gaits);
      for (const gait of gaits) gait.clip.setEffectiveTimeScale(gait.seconds * beat);
    } else if (walk && run && walk !== run) {
      walk.setEffectiveWeight((ground * (this.mix.walk + (actions.idle ? 0 : this.mix.idle))) / total);
      run.setEffectiveWeight((ground * this.mix.run) / total);
      // Keep the two strides in step, so a mix of them does not shuffle.
      const walkLength = walk.getClip().duration;
      const runLength = run.getClip().duration;
      const share = this.mix.run / Math.max(this.mix.walk + this.mix.run, 0.001);
      const stride = walkLength + (runLength - walkLength) * share;
      walk.setEffectiveTimeScale((walkLength / stride) * rate);
      run.setEffectiveTimeScale((runLength / stride) * rate);
    } else if (walk) {
      // Only one moving clip: play it slower or faster to match the ground.
      walk.setEffectiveWeight((ground * (this.mix.walk + this.mix.run + (actions.idle ? 0 : this.mix.idle))) / total);
      const natural = actions.walk ? spec.walkSpeed : spec.runSpeed;
      walk.setEffectiveTimeScale(speed > 0.05 ? Math.min(2.6, Math.max(0.4, speed / natural)) : actions.idle ? 1 : 0);
    }
    // The hero's own move takes over from everything else while it lasts.
    const move = actions.roll;
    if (move) {
      const pouncing = pose.pounce !== null && pose.pounce !== undefined;
      const on = Boolean(pose.rolling) || pouncing;
      if (pouncing) {
        const share = Math.min(1, Math.max(0, pose.pounce ?? 0));
        // A new leap starts from its crouch; through one, a jump in how far he is gets there smoothly.
        this.pounceAt = this.moving < 0.05 || share < this.pounceAt ? share : approach(this.pounceAt, share, 26, dt);
      }
      this.moving = approach(this.moving, on ? 1 : 0, on ? (pouncing ? 65 : 40) : 12, dt);
      if (pouncing) {
        move.paused = true;
        move.time = move.getClip().duration * this.pounceAt;
      } else if (pose.rolling) {
        move.paused = false;
        // One turn of the roll for each stretch of ground it looks right over.
        move.setEffectiveTimeScale(Math.max(0.5, (pose.pace * MOVE.walkSpeed) / MOVE.rollSpeed) * ROLL_RATE);
      }
      if (this.moving > 0.001) {
        for (const other of Object.values(actions)) {
          if (other && other !== move) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - this.moving));
        }
      }
      move.setEffectiveWeight(this.moving);
    }
    this.slamDown(pose, dt);
    // In the water: treading, swimming at the surface, or swimming underwater, by pace and depth.
    // Climbing out is a held pose that follows how far through the climb the hero is.
    const climbing = pose.climbing !== null && pose.climbing !== undefined;
    this.wet = approach(this.wet, pose.water || climbing ? 1 : 0, pose.water ? 10 : 14, dt);
    this.deep = approach(this.deep, pose.water === 'under' ? 1 : 0, 6, dt);
    const tread = actions.tread ?? actions.idle;
    const stroke = actions.swim ?? actions.walk;
    const under = actions.under ?? stroke;
    const swimSpec = spec.swim ?? { tread: 0, swim: 0, under: 0, strokes: 2, climb: [0, 1] as [number, number] };
    if (this.wet > 0.001 && tread && stroke && under) {
      for (const other of Object.values(actions)) {
        if (other && other !== tread && other !== stroke && other !== under && other !== actions.climb) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - this.wet));
      }
      const moving = movingShare(pose.pace);
      const climb = actions.climb;
      const climbShare = climbing ? 1 : 0;
      const swimming = this.wet * (1 - climbShare);
      const weights = new Map<AnimationAction, number>();
      const add = (action: AnimationAction, weight: number): void => {
        weights.set(action, (weights.get(action) ?? 0) + weight);
      };
      add(tread, swimming * (1 - this.deep) * (1 - moving));
      add(stroke, swimming * (1 - this.deep) * moving);
      add(under, swimming * this.deep);
      for (const [action, weight] of weights) action.setEffectiveWeight(weight);
      // Strokes keep pace with the water going by; treading keeps its own time.
      const cycle = stroke.getClip().duration;
      stroke.setEffectiveTimeScale(Math.min(2, Math.max(0.6, (pose.pace * MOVE.walkSpeed) / (swimSpec.strokes / cycle))));
      if (under !== stroke) under.setEffectiveTimeScale(0.8 + 0.6 * moving);
      if (climb) {
        if (climbing) {
          climb.paused = true;
          const [from, to] = swimSpec.climb;
          climb.time = climb.getClip().duration * (from + (to - from) * (pose.climbing ?? 0));
        }
        climb.setEffectiveWeight(this.wet * climbShare);
      }
    }
    // Shaking off the water: once through, and cut short by running.
    const shake = actions.shake;
    if (shake) {
      if (this.shaking > 0) {
        const left = 1 - shake.time / Math.max(shake.getClip().duration, 0.001);
        this.shaking = Math.min(this.shaking, Math.max(0, left * 4), pose.water || !pose.grounded ? 0 : 1, 1 - smoothPace(pose.pace));
      }
      if (this.shaking > 0.001) {
        for (const other of Object.values(actions)) {
          if (other && other !== shake) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - this.shaking));
        }
      }
      shake.setEffectiveWeight(this.shaking);
    }
    this.strikeClips(pose, dt);
    // On a rope: reaching for it, catching it, hanging on, and letting go take over from everything else.
    const ropeTilt = this.ropeClips(pose, dt);
    this.fishingClips(pose, dt);
    // Underwater the body tips along its way up or down.
    const wantTip = pose.water === 'under' ? Math.max(-0.3, Math.min(0.3, 0.5 * Math.atan2(pose.rise, Math.max(1.5, pose.pace * MOVE.walkSpeed)))) : 0;
    this.tip = approach(this.tip, wantTip, 6, dt);
    this.followGround(pose, dt);
    this.body.rotation.x = -this.tip - ropeTilt - this.tilt.nose - this.surge;
    this.body.rotation.z = this.tilt.side + this.lean;
    // Each clip sits at its own depth in the water.
    const lift = this.wet * ((1 - this.deep) * (swimSpec.tread + (swimSpec.swim - swimSpec.tread) * movingShare(pose.pace)) + this.deep * swimSpec.under);
    this.body.position.y = climbing ? 0 : lift;
    for (const { bone, from } of this.curve) bone.quaternion.copy(from);
    this.rig?.restore();
    this.mixer.update(dt);
    this.curveThrough();
    if (pose.ride) {
      if (this.rig === undefined) this.rig = this.riding();
      this.rig?.apply(pose.ride, dt);
    }

    this.squashed *= Math.exp(-dt * 10);
    this.body.scale.set(1 + this.squashed * 0.5, 1 - this.squashed, 1 + this.squashed * 0.5);
  }

  /** The rig he rides with, made while he stands at rest on level ground. */
  private riding(): RideRig | null {
    const name = (Object.keys(HERO_MODELS) as HeroName[]).find((each) => HERO_MODELS[each] === this.spec);
    const model = this.body.children[0];
    if (!name || !model) return null;
    this.body.rotation.set(0, this.spec.turn, 0);
    this.body.position.set(0, 0, 0);
    this.body.scale.setScalar(1);
    return RideRig.of(name, this.body, model, this.simple);
  }

  /**
   * The new button's clip, each time it is sent: the whole body's while the
   * hero stands, and over a run or a jump only the arm (or the paw) and what
   * swings with it, so his legs never stop under him.
   */
  private strikeClips(pose: Pose, dt: number): void {
    const { strike } = this.actions;
    if (!strike) return;
    const over = this.strikeOver;
    const sent = pose.strikes ?? 0;
    if (this.strikes !== null && sent > this.strikes) {
      for (const action of [strike, over]) {
        if (!action) continue;
        action.reset().play();
        action.time = this.spec.strike?.skip ?? 0;
      }
      this.strikeShown = 0.01;
      this.strikeWhole = pose.grounded && pose.pace < 0.2 ? 1 : 0;
    }
    this.strikes = sent;
    if (this.strikeShown > 0) {
      const left = 1 - strike.time / Math.max(strike.getClip().duration, 0.001);
      // In at once, out over its last fifth.
      this.strikeShown = left <= 0.001 || pose.water ? 0 : Math.min(approach(this.strikeShown, 1, 45, dt), left * 5);
      this.strikeWhole = over ? approach(this.strikeWhole, pose.grounded && pose.pace < 0.2 ? 1 : 0, 16, dt) : 1;
      const whole = this.strikeShown * this.strikeWhole;
      for (const other of Object.values(this.actions)) {
        if (other && other !== strike) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - whole));
      }
    }
    strike.setEffectiveWeight(this.strikeShown * this.strikeWhole);
    // Every bone is a weighted mix of the clips that move it. The other clips always come to one between them, so a
    // share `s` of a bone is a weight of s / (1 - s) beside them.
    const share = Math.min(0.96, this.strikeShown * (1 - this.strikeWhole));
    over?.setEffectiveWeight(share / (1 - share));
  }

  strikeFrom(into: Vector3): boolean {
    const from = this.spec.strike?.from;
    if (!from || !this.strikeBone) return false;
    this.strikeBone.updateWorldMatrix(true, false);
    this.strikeBone.localToWorld(into.set(...from.at));
    return true;
  }

  /** Puts all three gaits at one share of their cycle: they run on one clock. */
  private stepOff(share: number): void {
    for (const role of ['walk', 'trot', 'run'] as const) {
      const action = this.actions[role];
      if (action) action.time = action.getClip().duration * share;
    }
  }

  /** Whether a four-legged hero is starting or stopping, and the rear or the dip that goes with it. */
  private feelHurry(pose: Pose, dt: number): void {
    if (!this.fourLegged || dt <= 0) return;
    const change = (pose.pace - this.lastPace) / dt;
    this.lastPace = pose.pace;
    if (pose.grounded && Math.abs(change) > CAT_POSE.hurry) {
      this.hurry = Math.sign(change);
      this.hurryLeft = 0.1;
    } else {
      this.hurryLeft -= dt;
      if (this.hurryLeft <= 0 || !pose.grounded) this.hurry = 0;
    }
    this.surge = approach(this.surge, this.hurry * CAT_POSE.surge, CAT_POSE.surgeEase, dt);
  }

  /** The landing from a pounce, over the top of everything on the ground while it lasts. */
  private slamDown(pose: Pose, dt: number): void {
    const { slam } = this.actions;
    if (!slam) return;
    let weight = 0;
    if (this.slammed !== null) {
      this.slammed += dt;
      const running = pose.pace > 0.3;
      weight = pose.grounded && !pose.water ? slamWeight(this.slammed, running) : 0;
      // As it lets him go he drives off his hind legs, back into the run.
      if (weight >= 1 && running && this.spec.footfalls) this.stepOff(this.spec.footfalls.hind);
      if (weight <= 0) this.slammed = null;
    }
    if (weight > 0) {
      for (const other of Object.values(this.actions)) {
        if (other && other !== slam) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - weight));
      }
    }
    slam.setEffectiveWeight(weight);
  }

  /** Takes up the tilt of what a four-legged hero stands on, and the lean and curve of the turn he is in. */
  private followGround(pose: Pose, dt: number): void {
    if (!this.fourLegged) return;
    const rate = pose.grounded ? CAT_POSE.settle : CAT_POSE.level;
    this.tilt.nose = approach(this.tilt.nose, pose.tilt?.nose ?? 0, rate, dt);
    this.tilt.side = approach(this.tilt.side, pose.tilt?.side ?? 0, rate, dt);
    this.rock = approach(this.rock, pose.rock ?? 0, CAT_POSE.ease, dt);
    const bend = bendOf(pose.turning ?? 0);
    this.bent = approach(this.bent, bend, CAT_POSE.ease, dt);
    // He leans only as hard as he is running: a slow turn is all curve. Leaning to his left lowers his left side.
    this.lean = approach(this.lean, pose.grounded ? -bend * pose.pace * CAT_POSE.lean : 0, CAT_POSE.ease, dt);
  }

  /** Curves a four-legged hero through his turn, each bone about the upright, on top of whatever his clips did. */
  private curveThrough(): void {
    if (this.curve.length === 0) return;
    for (const each of this.curve) each.from.copy(each.bone.quaternion);
    if (Math.abs(this.bent) < 0.005 && Math.abs(this.rock) < 0.005) return;
    this.body.updateWorldMatrix(true, true);
    const up = UP_AXIS.set(0, 1, 0).transformDirection(this.body.matrixWorld);
    for (const { bone, share } of this.curve) {
      if (!bone.parent) continue;
      // The upright, as this bone's own parent sees it.
      const axis = AXIS.copy(up).applyQuaternion(bone.parent.getWorldQuaternion(TURN).invert());
      // His tail swings against the rock of a log, as a cat's does along a fence.
      const balance = share < 0 ? this.rock * share * -4 : 0;
      bone.quaternion.premultiply(TURN.setFromAxisAngle(axis, this.bent * share * CAT_POSE.curve + balance));
    }
  }

  /**
   * Weighs the rope clips against everything else for this frame, and returns
   * how far the body is turned nose up for hanging (a hero who hangs from his
   * teeth). Reaching shows while `pose.rope` is 'reach'; the catch, then the
   * hang, while it is 'hang'; letting go plays once after, fading as the hero
   * flies on and gone by the time they land.
   */
  private ropeClips(pose: Pose, dt: number): number {
    const { actions } = this;
    const reach = actions.reach;
    const catching = actions.catch;
    const hang = actions.hang;
    const release = actions.release;
    if (!hang) return 0;
    const reachWanted = pose.rope === 'reach' ? 1 : 0;
    // A reach starts from its first frame each time a rope comes near.
    if (reach && reachWanted && this.reaching < 0.02) reach.reset().play();
    this.reaching = approach(this.reaching, reachWanted, reachWanted ? 16 : 10, dt);
    this.hanging = approach(this.hanging, pose.rope === 'hang' ? 1 : 0, pose.rope === 'hang' ? 20 : 14, dt);
    if (release && this.releasing > 0) {
      const left = 1 - release.time / Math.max(release.getClip().duration, 0.001);
      // Fades out over its last part, and at once on landing or in the water.
      this.releasing = pose.grounded || pose.water ? Math.min(this.releasing, 0) : Math.min(this.releasing, Math.max(0, left * 2.5));
    }
    const total = Math.min(1, this.reaching * (1 - this.hanging) + this.hanging + this.releasing * (1 - this.hanging));
    if (total < 0.001) {
      for (const role of ROPE_ROLES) actions[role]?.setEffectiveWeight(0);
      return 0;
    }
    for (const role of Object.keys(actions) as ClipRole[]) {
      if ((ROPE_ROLES as readonly string[]).includes(role)) continue;
      const other = actions[role];
      if (other) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - total));
    }
    // While hanging, the catch shows over its own length, then the hang.
    const caught = catching && catching.isRunning() ? 1 - catching.time / Math.max(catching.getClip().duration, 0.001) : 0;
    const catchShare = catching ? Math.min(1, caught * 1.4) : 0;
    reach?.setEffectiveWeight(this.reaching * (1 - this.hanging) * (1 - this.releasing));
    catching?.setEffectiveWeight(this.hanging * catchShare);
    hang.setEffectiveWeight(this.hanging * (1 - catchShare));
    release?.setEffectiveWeight(this.releasing * (1 - this.hanging));
    const tilt = this.spec.rope?.tilt ?? 0;
    // Nose up for as long as he hangs, and easing level again as he lets go.
    const letGo = release ? Math.min(1, release.time / Math.max(release.getClip().duration * 0.7, 0.001)) : 1;
    return tilt * Math.max(this.hanging, this.releasing * (1 - letGo));
  }

  /**
   * Weighs the fishing clips against everything else for this frame. The cast
   * winds back while a cast is aimed and holds there, whips forward as the
   * lure flies, and holds its last pose while he waits for a bite; reeling
   * loops while a fish is on; the landed fish is shown by the rules' clock.
   */
  private fishingClips(pose: Pose, dt: number): void {
    const { cast, reel, show } = this.actions;
    if (!cast || !reel || !show) return;
    const now = pose.fishing ?? null;
    const mix = this.fishingMix;
    mix.cast = approach(mix.cast, now && (now.phase === 'aim' || now.phase === 'cast' || now.phase === 'wait') ? 1 : 0, 12, dt);
    mix.reel = approach(mix.reel, now?.phase === 'hooked' ? 1 : 0, 10, dt);
    mix.show = approach(mix.show, now?.phase === 'show' ? 1 : 0, 14, dt);
    const long = cast.getClip().duration;
    const back = long * CAST.back;
    if (!now) this.castClock = 0;
    else if (now.phase === 'aim') this.castClock = Math.min(back, this.castClock + dt);
    // A quick cast catches up with its wind-back, then the whip forward plays through.
    else if (now.phase === 'cast' || now.phase === 'wait') this.castClock = Math.min(long - 1e-3, this.castClock + dt * (this.castClock < back ? 4 : 1));
    cast.time = this.castClock;
    if (now?.phase === 'show') show.time = Math.min(show.getClip().duration - 1e-3, now.timer);
    reel.setEffectiveTimeScale(now?.reeling ? 1 : 0.5);
    const total = Math.min(1, mix.cast + mix.reel + mix.show);
    if (total < 0.001) {
      for (const role of FISHING_ROLES) this.actions[role]?.setEffectiveWeight(0);
      return;
    }
    for (const role of Object.keys(this.actions) as ClipRole[]) {
      if ((FISHING_ROLES as readonly string[]).includes(role)) continue;
      const other = this.actions[role];
      if (other) other.setEffectiveWeight(other.getEffectiveWeight() * (1 - total));
    }
    const sum = Math.max(mix.cast + mix.reel + mix.show, 1);
    cast.setEffectiveWeight(mix.cast / sum);
    reel.setEffectiveWeight(mix.reel / sum);
    show.setEffectiveWeight(mix.show / sum);
  }

  /**
   * His palms or his jaws, for drawing what he holds while fishing (see
   * held-tackle.ts), and how far through showing off a landed fish he is.
   * Null for a hero with no fishing clips. Call after `animate`.
   */
  tackle(): HeroTackle | null {
    const { show, cast, reel } = this.actions;
    const fishing = this.spec.fishing;
    if (!fishing || !show || !cast || !reel) return null;
    const shared = { unit: GAME_UNIT, show: this.fishingMix.show > 0.5 ? show.time / show.getClip().duration : null };
    if ('jaws' in fishing) return this.head ? { ...shared, jaws: fishing.jaws, head: this.head } : null;
    return this.hands ? { ...shared, grips: fishing.grips, right: this.hands.right, left: this.hands.left } : null;
  }

  /**
   * Where the hero holds a rope, in the world, as drawn now: the middle of its
   * grip bones (and for a jaw, out at the front of the mouth). Call after
   * `animate` and after the root has been placed. False for a hero with none.
   */
  grip(into: Vector3): boolean {
    if (this.gripBones.length === 0) return false;
    this.root.updateMatrixWorld(true);
    into.set(0, 0, 0);
    const point = new Vector3();
    for (const bone of this.gripBones) {
      point.set(0, this.spec.rope?.gripAhead ? this.spec.rope.gripAhead / Math.max(bone.getWorldScale(new Vector3()).y, 1e-6) : 0, 0);
      into.add(bone.localToWorld(point));
    }
    into.multiplyScalar(1 / this.gripBones.length);
    return true;
  }

  /** How much the hero is held by a rope right now, 0 to 1: the share of its drawing the grip decides. */
  get held(): number {
    return this.hanging;
  }

  /** Makes a ghost fainter or fuller: 0 is gone, 1 is as see-through as a ghost gets. */
  fade(share: number): void {
    for (const material of this.ownMaterials) material.opacity = GHOST_OPACITY * Math.min(Math.max(share, 0), 1);
  }

  info(): HeroInfo {
    return { model: this.spec.file, clips: this.clipNames, clock: this.mixer.time };
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    for (const material of this.ownMaterials) material.dispose();
    this.rig?.dispose();
  }
}
