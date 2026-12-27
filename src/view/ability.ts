// The new button drawn (the rules are src/game/ability.ts). Looks only.
//
//   Yaarbro   Walblum himself, from his own model: he pops out from under
//             Yaarbro's arm, flies feet first in his kick with a streak of
//             light behind him, hangs for a blink where the kick lands, and
//             tumbles back in a ball.
//   Caputo    Claw Slash: three glowing claw marks, side by side, that leave
//             his paw, fly to what they strike, tear across it and are gone.
//             Nothing comes back.
//
// Either way a burst shows where a strike lands: gold when it counted, and
// small and cold when it was shrugged off (a boss on its guard).
//
// The rules send both off from the hero's chest the moment the button is
// pressed. The picture starts at the arm or the paw and catches up on the way
// (`lag`), so what strikes, and when, is always the rules' word.

import { AdditiveBlending, AnimationMixer, Box3, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LoopRepeat, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, Vector3, type AnimationAction, type Material } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AbilityEvent, AbilityState } from '../game/ability';
import type { HeroName } from '../game/hero';
import { WALBLUM_HEIGHT } from './rescue';

/** Seconds, unless it says otherwise. */
export const ABILITY_LOOK = {
  /** How long the burst shows, and how long the claw marks go on tearing across what they struck. */
  burst: 0.32,
  tear: 0.3,
  /** Walblum hangs where his kick lands for this long, so the kick is seen; then he is on his way back. */
  hang: 0.12,
  /** How fast the picture catches up with the rules, a second, and how long he takes to pop out to his full size. */
  catchUp: 13,
  pop: 0.09,
  /** He is drawn this many times his size on the ground, and leans this far back (radians) in his kick: from behind and above, that is what shows it is him, feet first. */
  size: 1.45,
  recline: 0.8,
  /** The claw marks, in metres: how long each is, how wide at its middle, how far apart they fly; and how much they lean. */
  mark: { long: 1.5, wide: 0.24, apart: 0.36, lean: 0.5 },
  /** The streak behind Walblum, in metres. */
  streak: { long: 2.2, wide: 0.55 },
} as const;

const GOLD = new Color(0xffc46b);
const COLD = new Color(0x9fd0ff);

/** A blade: pointed at both ends and widest in the middle, bowed a little, in the x-y plane. */
const blade = (long: number, wide: number): BufferGeometry => {
  const parts = 8;
  const points: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i <= parts; i += 1) {
    const t = i / parts;
    const half = (wide / 2) * Math.sin(Math.PI * t) ** 0.8;
    const bow = 0.12 * long * Math.sin(Math.PI * t);
    points.push(bow - half, (t - 0.5) * long, 0, bow + half, (t - 0.5) * long, 0);
    if (i < parts) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  return shape;
};

/** The burst: a star of light, a metre and a bit across, facing the camera. */
const burstShape = (): BufferGeometry => {
  const points: number[] = [];
  const faces: number[] = [];
  const spikes = 11;
  for (let i = 0; i < spikes; i += 1) {
    const at = (i / spikes) * Math.PI * 2;
    const long = i % 2 ? 0.44 : 0.72;
    const side = 0.055;
    const n = points.length / 3;
    points.push(Math.cos(at) * 0.14 - Math.sin(at) * side, Math.sin(at) * 0.14 + Math.cos(at) * side, 0);
    points.push(Math.cos(at) * 0.14 + Math.sin(at) * side, Math.sin(at) * 0.14 - Math.cos(at) * side, 0);
    points.push(Math.cos(at) * long, Math.sin(at) * long, 0);
    faces.push(n, n + 1, n + 2);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  return shape;
};

/** The streak: from a point behind to full width at him, two leaves crossed so it shows from any side. Runs back along -z. */
const streakShape = (long: number, wide: number): BufferGeometry => {
  const shape = new BufferGeometry();
  const w = wide / 2;
  shape.setAttribute('position', new Float32BufferAttribute([-w, 0, 0, w, 0, 0, 0, 0, -long, 0, -w, 0, 0, w, 0, 0, 0, -long], 3));
  // Bright at him, gone at the point.
  shape.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0], 3));
  return shape;
};

export class AbilityView {
  readonly group = new Group();
  private readonly flyer = new Group();
  private readonly streak: Mesh;
  private readonly marks = new Group();
  private readonly burst: Mesh;
  private readonly burstLook: MeshBasicMaterial;
  private readonly markLook: MeshBasicMaterial;
  private readonly looks: Material[] = [];
  private mixer: AnimationMixer | null = null;
  private readonly actions: Partial<Record<'kick' | 'spin', AnimationAction>> = {};
  private burstFor = 0;
  private counted = true;
  private clock = 0;
  private sinceLaunch = 0;
  private hangFor = 0;
  private tearFor = 0;
  /** Where the last strike landed, and how far the picture is behind the rules. */
  private readonly struckAt = new Vector3();
  private readonly lag = new Vector3();
  private readonly at = new Vector3();
  private showing = 'none';
  /** Frames left of drawing everything far too small to see, so the graphics card has it ready before the first press and does not stop to think then. */
  private warming = 2;

  /** `walblum` is his model, for Yaarbro; without it (or for Caputo) the claw marks are drawn. */
  constructor(hero: HeroName, walblum: GLTF | null, simple: boolean) {
    if (hero === 'Yaarbro' && walblum) {
      const model = cloneRigged(walblum.scene);
      model.traverse((node) => {
        const mesh = node as Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        if (simple) {
          const full = mesh.material as MeshStandardMaterial;
          const own = new MeshLambertMaterial({ map: full.map, color: full.color });
          mesh.material = own;
          this.looks.push(own);
        }
      });
      const size = new Box3().setFromObject(model).getSize(new Vector3());
      const scale = WALBLUM_HEIGHT / Math.max(size.y, 0.001);
      // His middle is the place the rules have: half his height up his model.
      model.position.y = -size.y / 2;
      const holder = new Group();
      holder.add(model);
      holder.scale.setScalar(scale);
      this.flyer.add(holder);
      this.mixer = new AnimationMixer(model);
      for (const name of ['kick', 'spin'] as const) {
        const clip = walblum.animations.find((each) => each.name === name);
        if (!clip) continue;
        const action = this.mixer.clipAction(clip);
        action.setLoop(LoopRepeat, Infinity);
        action.setEffectiveWeight(0);
        action.play();
        this.actions[name] = action;
      }
    }
    const glowing = (color: Color | number, opacity: number): MeshBasicMaterial => {
      const look = new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
      this.looks.push(look);
      return look;
    };
    const streakLook = glowing(0xffdf9e, 0.55);
    streakLook.vertexColors = true;
    this.streak = new Mesh(streakShape(ABILITY_LOOK.streak.long, ABILITY_LOOK.streak.wide), streakLook);
    // Three claw marks, glowing: each a long thin blade, leaning, brightest in the middle.
    this.markLook = glowing(GOLD.clone(), 0.95);
    const core = glowing(0xfff3d0, 0.95);
    const { long, wide, apart, lean } = ABILITY_LOOK.mark;
    const outerShape = blade(long, wide);
    const innerShape = blade(long * 0.86, wide * 0.42);
    for (const side of [-1, 0, 1]) {
      const mark = new Group();
      mark.add(new Mesh(outerShape, this.markLook), new Mesh(innerShape, core));
      // Upright blades seen from behind and above, leaning the way a paw swipes; the middle one a little ahead.
      mark.position.set(side * apart, 0, side === 0 ? 0.18 : 0);
      mark.rotation.z = lean;
      this.marks.add(mark);
    }
    this.burstLook = glowing(0xfff0c0, 0.9);
    // Never half sunk in the ground or in what was struck.
    this.burstLook.depthTest = false;
    this.burst = new Mesh(burstShape(), this.burstLook);
    this.burst.renderOrder = 3;
    for (const part of [this.streak, ...this.marks.children.flatMap((mark) => mark.children), this.burst]) part.frustumCulled = false;
    this.group.add(this.flyer, this.streak, this.marks, this.burst);
  }

  /**
   * What the rules reported. `from` is where the arm or the paw is, as drawn
   * now, for a launch; `counted` is whether a strike did any harm.
   */
  event(event: AbilityEvent, state: AbilityState, from: Vector3 | null = null, counted = true): void {
    if (event.what === 'launch') {
      this.sinceLaunch = 0;
      this.hangFor = 0;
      this.tearFor = 0;
      if (from) this.lag.set(from.x - state.x, from.y - state.y, from.z - state.z);
      else this.lag.set(0, 0, 0);
    } else if (event.what === 'reach') {
      this.counted = counted;
      this.burstFor = ABILITY_LOOK.burst;
      this.struckAt.set(state.x, state.y, state.z);
      this.hangFor = ABILITY_LOOK.hang;
      this.tearFor = ABILITY_LOOK.tear;
    }
  }

  update(state: AbilityState | null, camera: { x: number; y: number; z: number }, dt: number): void {
    this.clock += dt;
    this.sinceLaunch += dt;
    this.burstFor = Math.max(0, this.burstFor - dt);
    this.tearFor = Math.max(0, this.tearFor - dt);
    if (this.warming > 0) {
      this.warming -= 1;
      for (const part of [this.flyer, this.streak, this.marks, this.burst]) {
        part.visible = part !== this.flyer || this.mixer !== null;
        part.scale.setScalar(1e-4);
      }
      return;
    }
    this.burst.visible = this.burstFor > 0;
    if (this.burst.visible) {
      const t = 1 - this.burstFor / ABILITY_LOOK.burst;
      this.burst.position.copy(this.struckAt);
      this.burst.scale.setScalar(this.counted ? 1.2 + 2.2 * Math.sqrt(t) : 0.8 + 0.6 * t);
      this.burstLook.color.setHex(this.counted ? 0xfff0c0 : 0x9fd0ff);
      this.burstLook.opacity = 0.9 * (1 - t);
      this.burst.lookAt(camera.x, camera.y, camera.z);
    }
    const out = state?.phase === 'out';
    const back = state?.phase === 'back';
    const walblum = this.mixer !== null;
    const hanging = this.hangFor > 0 && Boolean(state);
    this.flyer.visible = walblum && Boolean(state) && (out || back);
    // The claw marks fly out, tear across what they land on, and are gone: nothing flies back.
    this.marks.visible = !walblum && Boolean(state) && (out || this.tearFor > 0);
    this.streak.visible = this.flyer.visible && out;
    this.showing = this.flyer.visible ? (out || hanging ? 'kick' : 'spin') : this.marks.visible ? 'marks' : 'none';
    if (!state) return;

    // Where it is drawn: at the strike while it hangs there, and otherwise catching up with the rules.
    if (hanging) {
      this.hangFor -= dt;
      this.at.copy(this.struckAt);
      this.lag.set(this.at.x - state.x, this.at.y - state.y, this.at.z - state.z);
    } else {
      this.lag.multiplyScalar(Math.exp(-ABILITY_LOOK.catchUp * dt));
      this.at.set(state.x + this.lag.x, state.y + this.lag.y, state.z + this.lag.z);
    }
    const flat = Math.hypot(state.heading.x, state.heading.z);
    // Hanging, he still faces what he kicked, though the rules have him turned for home.
    const yaw = Math.atan2(state.heading.x, state.heading.z) + (hanging && back ? Math.PI : 0);
    const climb = Math.atan2(state.heading.y, Math.max(flat, 1e-3));
    const grown = Math.min(1, 0.35 + 0.65 * (this.sinceLaunch / ABILITY_LOOK.pop));
    if (this.flyer.visible && this.mixer) {
      const kicking = out || hanging;
      for (const name of ['kick', 'spin'] as const) this.actions[name]?.setEffectiveWeight(name === (kicking ? 'kick' : 'spin') ? 1 : 0);
      this.mixer.update(dt);
      this.flyer.position.copy(this.at);
      this.flyer.scale.setScalar(grown * ABILITY_LOOK.size);
      // Feet first along the way he flies; coming back he tumbles, facing home.
      this.flyer.rotation.set(kicking ? -climb - ABILITY_LOOK.recline : 0, yaw, 0, 'YXZ');
      this.streak.position.copy(this.at);
      this.streak.rotation.set(-climb, yaw, 0, 'YXZ');
      // It starts where he did: no longer than the way he has come.
      const come = Math.min(1, (this.sinceLaunch * 22) / ABILITY_LOOK.streak.long);
      this.streak.scale.set(1, 1, Math.max(come, 0.05));
    }
    if (this.marks.visible) {
      const tearing = this.tearFor > 0;
      const t = tearing ? 1 - this.tearFor / ABILITY_LOOK.tear : 0;
      if (tearing) this.marks.position.copy(this.struckAt);
      else {
        this.marks.position.copy(this.at);
        this.marks.rotation.set(0, yaw, 0);
      }
      const pulse = 1 + 0.1 * Math.sin(this.clock * 40);
      const size = tearing ? 1 + 0.45 * Math.sqrt(t) : grown * pulse;
      this.marks.scale.set(size, tearing ? size * 1.15 : size, 1);
      this.markLook.color.copy(tearing && !this.counted ? COLD : GOLD);
      for (const mark of this.marks.children) for (const part of mark.children) ((part as Mesh).material as MeshBasicMaterial).opacity = 0.95 * (1 - t * t);
    }
  }

  /** What is on screen, for the browser checks. */
  info(): { showing: string; burst: boolean; counted: boolean; x: number; y: number; z: number } {
    const at = this.flyer.visible ? this.flyer.position : this.marks.position;
    return { showing: this.showing, burst: this.burst.visible, counted: this.counted, x: at.x, y: at.y, z: at.z };
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    for (const material of this.looks) material.dispose();
    this.burst.geometry.dispose();
    this.streak.geometry.dispose();
    this.marks.traverse((node) => (node as Mesh).geometry?.dispose());
  }
}
