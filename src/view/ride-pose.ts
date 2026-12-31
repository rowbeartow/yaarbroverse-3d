// How a hero is drawn riding a hill: Yaarbro on his skis, Caputo with a paw at
// each corner of his snowboard. There is no clip for either. The hero stands as
// in his idle, and this bends him: the legs (or all four) are reached down to
// the skis or the board, so when the body sinks, leans or is thrown up the
// knees take it, and his back, his arms and his head are put where a rider has
// them. The skis, the poles and the board are shapes made here, not files.
//
// Yaarbro holds a pole in each hand, his fingers closed round it (the owner's
// rule of 2026-11-20 is gripping hands before poles: tools/grip-hands.mjs gave
// him the finger bones). Each arm reaches for a place and the pole points from
// the hand to the snow: trailing as he runs, planted on the inside as a turn
// begins, both pushing when he is slow, tucked under his arms in a tuck.

import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeroName } from '../game/hero';

/** What a rider is doing this frame. Shares go from 0 to 1. */
export interface RideLook {
  /** Leaning into a turn: 1 is hard over to the right, -1 to the left. */
  lean: number;
  brake: number;
  tuck: number;
  air: number;
  /** Speed into the snow at the last landing, metres a second, fading. */
  landed: number;
  /** The tilt of the snow along the way he heads and across it, radians: nose down and right side down are above 0. */
  nose: number;
  side: number;
  /** A trick, or a tumble in the snow: degrees round, over his head (`flip`, forward above 0) or about the upright (`spin`, to the right above 0). */
  flip: number;
  spin: number;
  /** How far down in the snow he is, in a tumble. */
  down: number;
  /** Pushing along with the poles, 0 or 1. */
  push: number;
  /** Caputo's pounce: crouching for it, and in it, 0 or 1. */
  gather: number;
  leap: number;
}

/** Everything about the two poses that is judged by eye. Metres are the game's. */
export const RIDE_LOOK = {
  Yaarbro: {
    /** How far the hips sink: riding, tucked, braking, in the air, and for each metre a second of a landing. */
    sink: { ride: 0.17, tuck: 0.4, brake: 0.26, air: 0.24, landing: 0.026, most: 0.5 },
    /** How far his body bends forward, radians. */
    bend: { ride: 0.42, tuck: 1.0, brake: 0.3, air: 0.55 },
    /** How far he leans at most, radians, and how far the hips go back. */
    lean: 0.46,
    back: 0.07,
    /** Half the way between his skis, riding and braking, and how far the tips turn in for a snowplough. */
    stance: 0.17,
    plough: { stance: 0.27, turn: 0.3 },
    /** How high over his feet he turns over. */
    pivot: 0.95,
  },
  Caputo: {
    sink: { ride: 0.08, tuck: 0.08, brake: 0.15, air: 0.12, landing: 0.014, most: 0.2 },
    bend: { ride: 0, tuck: 0, brake: 0, air: 0 },
    lean: 0.4,
    back: 0,
    stance: 0.17,
    plough: { stance: 0.17, turn: 0 },
    pivot: 0.62,
  },
} as const;

/** An arm's place: where the wrist is, for the left hand (x is out from him, y up, z ahead, metres), and which way the pole runs down from the fist. */
interface Hold {
  wrist: readonly [number, number, number];
  pole: readonly [number, number, number];
}
export const POLES = {
  /** Metres of pole under the fist and over it. */
  under: 1.12,
  over: 0.13,
  /** The middle of the closed fist, in the left hand bone's own space, and how far each joint closes, degrees. */
  fist: [8.8, 26.5, -3],
  closes: { first: 75, second: 95, thumb: 45 },
  ride: { wrist: [0.62, 1.04, 0.4], pole: [0.3, -0.62, -0.72] },
  tuck: { wrist: [0.26, 1.0, 0.56], pole: [0.36, -0.1, -0.93] },
  brake: { wrist: [0.68, 1.02, 0.34], pole: [0.42, -0.62, -0.66] },
  air: { wrist: [0.76, 1.32, 0.18], pole: [0.42, -0.72, -0.55] },
  /** A plant: the hand goes forward and the tip into the snow this far ahead and out, and he goes past it. Seconds it lasts. */
  plant: { wrist: [0.56, 1.14, 0.58], tip: [0.78, 0.95], past: [0.84, -0.55], lasts: 0.42 },
  /** A push with both: the reach, the end of the pull, how far ahead the tips go in, and seconds for one. */
  push: { reach: [0.44, 1.26, 0.62], end: [0.58, 0.88, -0.2], tip: [0.62, 0.62], leaves: -1.0, lasts: 0.95, pulls: 0.55 },
} as const;

const RAIL = 0.035;

/** A ski or a board: a plank that narrows, turned up at its ends. `wide` and `lift` are read along it from tail (0) to tip (1). */
const plank = (long: number, wide: (t: number) => number, lift: (t: number) => number, top: (t: number) => number, base: number, middle: number): BufferGeometry => {
  const steps = 26;
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new Color();
  const corner = (t: number, across: number, up: number): [number, number, number] => [across * wide(t) * 0.5, lift(t) + up, (t - middle) * long];
  const quad = (a: number[], b: number[], c: number[], d: number[], color: number): void => {
    for (const p of [a, b, c, b, d, c]) {
      positions.push(...p);
      tint.setHex(color);
      colors.push(tint.r, tint.g, tint.b);
    }
  };
  for (let i = 0; i < steps; i += 1) {
    const t = i / steps;
    const n = (i + 1) / steps;
    quad(corner(t, -1, RAIL), corner(n, -1, RAIL), corner(t, 1, RAIL), corner(n, 1, RAIL), top((t + n) / 2));
    quad(corner(t, 1, 0), corner(n, 1, 0), corner(t, -1, 0), corner(n, -1, 0), base);
    quad(corner(t, 1, RAIL), corner(n, 1, RAIL), corner(t, 1, 0), corner(n, 1, 0), base);
    quad(corner(t, -1, 0), corner(n, -1, 0), corner(t, -1, RAIL), corner(n, -1, RAIL), base);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
  shape.computeVertexNormals();
  return shape;
};

/** Rounded at the ends: how wide a plank is at `t`, as a share, when its ends are rounded over `end` of its length. */
const rounded = (t: number, end: number): number => {
  const from = Math.min(t, 1 - t) / end;
  return from >= 1 ? 1 : Math.sqrt(Math.max(0.02, 1 - (1 - from) ** 2));
};

const ski = (): BufferGeometry =>
  plank(
    2.05,
    (t) => 0.135 * rounded(t, 0.06) * (0.86 + 0.3 * Math.abs(t - 0.48)),
    (t) => (t > 0.86 ? 0.2 * ((t - 0.86) / 0.14) ** 2 : t < 0.04 ? 0.03 * ((0.04 - t) / 0.04) ** 2 : 0),
    (t) => (t > 0.78 ? 0xf2c14e : t > 0.74 || t < 0.12 ? 0xf6efe0 : 0x2f6fb0),
    0x1b2a3c,
    0.46,
  );

const snowboard = (): BufferGeometry =>
  plank(
    2.25,
    (t) => 0.62 * rounded(t, 0.14) * (0.9 + 0.24 * Math.abs(t - 0.5)),
    (t) => (t > 0.86 ? 0.17 * ((t - 0.86) / 0.14) ** 2 : t < 0.12 ? 0.14 * ((0.12 - t) / 0.12) ** 2 : 0),
    (t) => (t > 0.9 || t < 0.1 ? 0xf6efe0 : Math.abs(t - 0.5) < 0.05 ? 0xf6efe0 : t > 0.5 ? 0xe2632b : 0x7a4fa3),
    0x231a2c,
    0.5,
  );

/** A ski pole, its fist at the origin, running down -y: shaft, a dark grip with a rounded top, a basket and a tip. */
const pole = (): BufferGeometry => {
  const { under, over } = POLES;
  const paint = (shape: BufferGeometry, color: number): BufferGeometry => {
    const tint = new Color(color);
    const count = shape.getAttribute('position').count;
    shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count * 3 }, (_, i) => [tint.r, tint.g, tint.b][i % 3]), 3));
    return shape;
  };
  return mergeGeometries([
    paint(new CylinderGeometry(0.016, 0.011, under - 0.12, 8).translate(0, -(under - 0.12) / 2 - 0.08, 0), 0xf2c14e),
    paint(new CylinderGeometry(0.0165, 0.0165, 0.16, 8).translate(0, -0.3, 0), 0x2f6fb0),
    paint(new CylinderGeometry(0.025, 0.021, over + 0.12, 9).translate(0, (over - 0.12) / 2, 0), 0x1b2a3c),
    paint(new SphereGeometry(0.032, 9, 6).translate(0, over, 0), 0x1b2a3c),
    paint(new CylinderGeometry(0.012, 0.055, 0.018, 10).translate(0, -under + 0.1, 0), 0x1b2a3c),
    paint(new ConeGeometry(0.011, 0.1, 6).rotateX(Math.PI).translate(0, -under + 0.05, 0), 0x8f9aa8),
  ])!;
};

const A = new Vector3();
const B = new Vector3();
const C = new Vector3();
const WAY = new Vector3();
const POLE = new Vector3();
const TURN = new Quaternion();
const PARENT = new Quaternion();

/** Turns a bone by a rotation given in the world. */
const turnInWorld = (bone: Object3D, turn: Quaternion): void => {
  bone.parent!.getWorldQuaternion(PARENT);
  // parent⁻¹ · turn · parent · own
  bone.quaternion.premultiply(PARENT).premultiply(turn).premultiply(PARENT.invert());
  bone.updateMatrixWorld(true);
};

/** Points a bone so the one after it lies toward `way` (in the world). `share` below 1 goes part of the way. */
const aim = (bone: Object3D, next: Object3D, way: Vector3, share = 1): void => {
  bone.getWorldPosition(A);
  next.getWorldPosition(B).sub(A).normalize();
  TURN.setFromUnitVectors(B, C.copy(way).normalize());
  if (share < 1) TURN.slerp(new Quaternion(), 1 - share);
  turnInWorld(bone, TURN);
};

/** Bends a leg (or an arm) of two bones so its end reaches `target`, its middle joint toward `pole`. */
const reach = (upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3): void => {
  const from = upper.getWorldPosition(new Vector3());
  const joint = lower.getWorldPosition(new Vector3());
  const tip = end.getWorldPosition(new Vector3());
  const first = joint.distanceTo(from);
  const second = tip.distanceTo(joint);
  WAY.copy(target).sub(from);
  const far = Math.min(Math.max(WAY.length(), Math.abs(first - second) + 1e-3), (first + second) * 0.998);
  WAY.normalize();
  const along = (first * first - second * second + far * far) / (2 * far);
  const out = Math.sqrt(Math.max(0, first * first - along * along));
  POLE.copy(pole).addScaledVector(WAY, -pole.dot(WAY)).normalize();
  const bend = new Vector3().copy(from).addScaledVector(WAY, along).addScaledVector(POLE, out);
  aim(upper, lower, bend.sub(from));
  lower.getWorldPosition(joint);
  aim(lower, end, new Vector3().copy(from).addScaledVector(WAY, far).sub(joint));
};

interface Leg {
  upper: Object3D;
  lower: Object3D;
  foot: Object3D;
  /** How it lies when he stands, in the hero's own space. */
  flat: Quaternion;
  /** Which side: 1 the hero's left (+x in his own space), -1 his right. */
  hand: number;
  /** Where the foot stands at rest, in the hero's own space, and how far round its toe points. */
  rest: Vector3;
  turned: number;
  /** Which way its middle joint bends, along him. */
  bends: number;
}

const BONES: Record<HeroName, { hips: string; back: string[]; head: string; legs: [string, string, string, string | null, number, number][]; arms: [string, string, string, number][] }> = {
  Yaarbro: {
    hips: 'Hips',
    back: ['Spine02', 'Spine01'],
    head: 'Head',
    legs: [
      ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 1, 1],
      ['RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', -1, 1],
    ],
    arms: [
      ['LeftArm', 'LeftForeArm', 'LeftHand', 1],
      ['RightArm', 'RightForeArm', 'RightHand', -1],
    ],
  },
  Caputo: {
    hips: 'hips',
    back: [],
    head: 'head',
    legs: [
      ['front_upper_l', 'front_lower_l', 'front_paw_l', null, 1, -1],
      ['front_upper_r', 'front_lower_r', 'front_paw_r', null, -1, -1],
      ['hind_upper_l', 'hind_lower_l', 'hind_paw_l', null, 1, 1],
      ['hind_upper_r', 'hind_lower_r', 'hind_paw_r', null, -1, 1],
    ],
    arms: [],
  },
};

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;

interface Arm {
  upper: Object3D;
  lower: Object3D;
  hand: Object3D;
  /** 1 his left, -1 his right. */
  side: number;
  /** Each finger joint and how far it closes, radians. */
  fingers: { bone: Object3D; closes: number }[];
  pole: Mesh | null;
  /** Seconds since this pole was planted for a turn, or null. */
  plant: number | null;
}

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export class RideRig {
  private readonly hips: Object3D;
  private readonly back: Object3D[] = [];
  private readonly head: Object3D | null;
  private readonly legs: Leg[] = [];
  private readonly arms: Arm[] = [];
  /** Everything this bends, as the clips left it: put back before they play on. */
  private readonly touched: { bone: Object3D; turn: Quaternion; at: Vector3 }[] = [];
  private bent = false;
  /** One thing for each foot for skis, or one for them all. */
  private readonly gear: Mesh[] = [];
  private readonly look: Material;
  private readonly unturn = new Quaternion();
  private readonly poleShape: BufferGeometry | null = null;
  private readonly shown = { sink: 0, bend: 0, lean: 0, plough: 0, air: 0, tuck: 0, push: 0, gather: 0, leap: 0 };
  /** Which way the last pole was planted for, and seconds through a push with both. */
  private planted = 0;
  private pushed = 0;

  private constructor(
    private readonly name: HeroName,
    /** What tilts and turns over: the hero's own space, forward +z, his feet at its origin. */
    private readonly body: Group,
    bones: { hips: Object3D; legs: Leg[] },
    model: Object3D,
    simple: boolean,
  ) {
    const names = BONES[name];
    this.hips = bones.hips;
    this.legs = bones.legs;
    this.head = model.getObjectByName(names.head) ?? null;
    for (const each of names.back) {
      const bone = model.getObjectByName(each);
      if (bone) this.back.push(bone);
    }
    for (const [upper, lower, hand, side] of names.arms) {
      const all = [upper, lower, hand].map((each) => model.getObjectByName(each));
      if (!all[0] || !all[1] || !all[2]) continue;
      const which = hand.replace('Hand', '');
      const { first, second, thumb } = POLES.closes;
      const joints: [string, number][] = [...FINGERS.flatMap((each): [string, number][] => [[`${which}${each}1`, first], [`${which}${each}2`, second]]), [`${which}Thumb1`, thumb]];
      const fingers = joints.flatMap(([each, closes]) => {
        const bone = model.getObjectByName(each);
        return bone ? [{ bone, closes: (closes * Math.PI) / 180 }] : [];
      });
      this.arms.push({ upper: all[0], lower: all[1], hand: all[2], side, fingers, pole: null, plant: null });
    }
    for (const bone of [this.hips, ...this.back, this.head, ...this.legs.flatMap((leg) => [leg.upper, leg.lower, leg.foot]), ...this.arms.flatMap((arm) => [arm.upper, arm.lower, arm.hand, ...arm.fingers.map((finger) => finger.bone)])]) {
      if (bone) this.touched.push({ bone, turn: new Quaternion(), at: new Vector3() });
    }
    this.look = simple ? new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }) : new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide });
    const shape = name === 'Yaarbro' ? ski() : snowboard();
    for (let i = 0; i < (name === 'Yaarbro' ? 2 : 1); i += 1) {
      const mesh = new Mesh(shape, this.look);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.gear.push(mesh);
      body.add(mesh);
    }
    // A pole for each hand that can close round one.
    if (this.arms.some((arm) => arm.fingers.length > 0)) this.poleShape = pole();
    for (const arm of this.arms) {
      if (!this.poleShape || arm.fingers.length === 0) continue;
      arm.pole = new Mesh(this.poleShape, this.look);
      arm.pole.castShadow = true;
      arm.pole.frustumCulled = false;
      body.add(arm.pole);
    }
  }

  /** Builds the rig for a hero standing at rest in `body`, or gives null for a model without the bones it bends (the stand-in). */
  static of(name: HeroName, body: Group, model: Object3D, simple: boolean): RideRig | null {
    const names = BONES[name];
    const hips = model.getObjectByName(names.hips);
    if (!hips) return null;
    body.updateWorldMatrix(true, true);
    const legs: Leg[] = [];
    const level = body.getWorldQuaternion(new Quaternion()).invert();
    for (const [upper, lower, foot, toe, hand, bends] of names.legs) {
      const found = [upper, lower, foot].map((each) => model.getObjectByName(each));
      if (!found[0] || !found[1] || !found[2]) return null;
      const tip = toe ? (model.getObjectByName(toe) ?? null) : null;
      const rest = body.worldToLocal(found[2].getWorldPosition(new Vector3()));
      const ahead = tip ? body.worldToLocal(tip.getWorldPosition(new Vector3())).sub(rest) : null;
      legs.push({ upper: found[0], lower: found[1], foot: found[2], flat: level.clone().multiply(found[2].getWorldQuaternion(new Quaternion())), hand, rest, turned: ahead ? Math.atan2(ahead.x, ahead.z) : 0, bends });
    }
    return new RideRig(name, body, { hips, legs }, model, simple);
  }

  /** Puts the bones back the way the clips left them, before the clips play on. */
  restore(): void {
    if (!this.bent) return;
    for (const { bone, turn, at } of this.touched) {
      bone.quaternion.copy(turn);
      bone.position.copy(at);
    }
    this.bent = false;
  }

  /** Tilts the hero to the snow and turns him over, and bends him onto his skis or his board. Call after the clips. */
  apply(ride: RideLook, dt: number): void {
    const look = RIDE_LOOK[this.name];
    const { body, shown } = this;
    for (const each of this.touched) {
      each.turn.copy(each.bone.quaternion);
      each.at.copy(each.bone.position);
    }
    this.bent = true;

    const settle = dt > 0 ? (rate: number): number => 1 - Math.exp(-rate * dt) : (): number => 1;
    shown.air += (ride.air - shown.air) * settle(12);
    shown.tuck += (ride.tuck - shown.tuck) * settle(9);
    shown.plough += (ride.brake * (1 - ride.air) - shown.plough) * settle(10);
    shown.lean += (ride.lean * (1 - 0.6 * ride.air) - shown.lean) * settle(9);
    shown.push += (ride.push - shown.push) * settle(6);
    shown.gather += (ride.gather - shown.gather) * settle(30);
    shown.leap += (ride.leap - shown.leap) * settle(ride.leap > 0 ? 18 : 12);
    const by = (from: { ride: number; tuck: number; brake: number; air: number }): number =>
      mix(mix(mix(from.ride, from.tuck, shown.tuck), from.brake, shown.plough), from.air, shown.air);
    const turning = Math.min(1, Math.abs(ride.flip) + Math.abs(ride.spin));
    const sink = Math.min(look.sink.most, by(look.sink) + look.sink.landing * ride.landed + 0.1 * Math.abs(shown.lean) + 0.12 * turning + 0.2 * ride.down + 0.16 * shown.gather - 0.1 * shown.leap);
    shown.sink += (sink - shown.sink) * settle(16);
    shown.bend += (by(look.bend) + 0.3 * turning + 0.5 * ride.down - shown.bend) * settle(10);

    // The snow's tilt about his feet, then the trick about his middle. A snowboard rolls onto its edge with him; skis stay flatter.
    const cat = this.name === 'Caputo';
    const roll = shown.lean * look.lean;
    const tilt = new Quaternion().setFromAxisAngle(A.set(1, 0, 0), ride.nose).multiply(new Quaternion().setFromAxisAngle(A.set(0, 0, 1), ride.side + roll * (cat ? 0.75 : 0.3)));
    const over = new Quaternion().setFromAxisAngle(A.set(0, 1, 0), (-ride.spin * Math.PI) / 180).multiply(new Quaternion().setFromAxisAngle(A.set(1, 0, 0), (ride.flip * Math.PI) / 180));
    const middle = new Vector3(0, look.pivot * (1 - 0.4 * ride.down), 0);
    body.quaternion.copy(tilt).multiply(over);
    body.position.copy(middle).sub(B.copy(middle).applyQuaternion(over)).applyQuaternion(tilt);
    // On its edge, a board's other side would sink into the snow: it is lifted by as much.
    if (cat) body.position.y += Math.abs(Math.sin(roll * 0.75)) * 0.2;
    body.updateWorldMatrix(true, true);
    const world = body.getWorldQuaternion(new Quaternion());
    const own = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyQuaternion(world);

    // The hips: down, a little back, and over to the inside of the turn, with the upper body bent forward from them.
    const { hips } = this;
    const at = body.worldToLocal(hips.getWorldPosition(new Vector3()));
    const high = at.y - shown.sink;
    const over_ = roll * (cat ? 0.25 : 0.7);
    const to = new Vector3(at.x * 0.4 - Math.sin(over_) * high, high * Math.cos(over_), at.z - look.back * (1 + shown.sink * 2));
    // In a pounce he is stretched out ahead of his back paws, chest up.
    to.z += 0.2 * shown.leap - 0.12 * shown.gather;
    to.y += 0.14 * shown.leap;
    hips.parent!.worldToLocal(body.localToWorld(to));
    hips.position.copy(to);
    hips.updateMatrixWorld(true);
    turnInWorld(hips, new Quaternion().setFromAxisAngle(own(0, 0, 1), over_ * 0.8).multiply(new Quaternion().setFromAxisAngle(own(1, 0, 0), shown.bend * (cat ? 1 : 0.5) - (cat ? 0.42 * shown.leap - 0.16 * shown.gather : 0))));
    for (const bone of this.back) turnInWorld(bone, TURN.setFromAxisAngle(own(1, 0, 0), (shown.bend * 0.5) / this.back.length));
    // His head stays up, looking down the hill.
    if (this.head) turnInWorld(this.head, new Quaternion().setFromAxisAngle(own(1, 0, 0), cat ? -0.35 * Math.max(0, ride.nose) * (1 - turning) : -shown.bend * 0.85));

    // The feet: on the skis or the board, whatever the hips have done.
    const stance = mix(look.stance, look.plough.stance, shown.plough);
    const turnIn = look.plough.turn * shown.plough;
    this.legs.forEach((leg) => {
      const x = leg.hand * stance;
      // The skis run straight ahead, tips together under braking; the inside one a little ahead in a turn.
      const ahead = cat ? leg.rest.z : 0.02 - leg.hand * shown.lean * 0.12;
      // In a pounce the front paws leave the board and reach out ahead, one a little before the other.
      const paws = cat && leg.bends < 0 ? shown.leap : 0;
      const target = body.localToWorld(new Vector3(x * (1 + 0.5 * paws), leg.rest.y + RAIL + (0.62 + leg.hand * 0.07) * paws, ahead + (0.62 + leg.hand * 0.08) * paws));
      reach(leg.upper, leg.lower, leg.foot, target, own(cat ? 0 : leg.hand * 0.16, 0, leg.bends));
      // Flat on the ski or the board, and pointing along it: as at rest, but turned straight.
      const straight = new Quaternion().setFromAxisAngle(own(0, 1, 0), -leg.hand * turnIn - leg.turned);
      leg.foot.quaternion.copy(leg.foot.parent!.getWorldQuaternion(this.unturn).invert().multiply(straight).multiply(world).multiply(leg.flat));
      leg.foot.updateMatrixWorld(true);
    });
    if (cat) this.gear[0].position.set(0, 0, 0.04);
    else {
      this.legs.forEach((leg, i) => {
        this.gear[i].position.set(leg.hand * stance, 0, 0.02 - leg.hand * shown.lean * 0.12 + 0.06);
        this.gear[i].rotation.y = -leg.hand * turnIn;
      });
    }

    if (this.arms.length > 0) this.reachArms(ride, own, dt);
  }

  /** Puts his hands where a skier has them, closes them round his poles, and points the poles. */
  private reachArms(ride: RideLook, own: (x: number, y: number, z: number) => Vector3, dt: number): void {
    const { body, shown } = this;
    // A plant on the inside of each new turn.
    const into = Math.abs(ride.lean) > 0.4 && ride.air < 0.5 && ride.tuck < 0.5 && ride.brake < 0.3 ? Math.sign(ride.lean) : 0;
    if (into !== 0 && into !== this.planted) {
      this.planted = into;
      const inside = this.arms.find((arm) => arm.side === -into);
      if (inside) inside.plant = 0;
    } else if (Math.abs(ride.lean) < 0.12) this.planted = 0;
    const { plant, push } = POLES;
    this.pushed = shown.push > 0.02 ? (this.pushed + dt) % push.lasts : 0;
    const spin = Math.min(1, Math.abs(ride.flip) + Math.abs(ride.spin));

    const wrist = new Vector3();
    const way = new Vector3();
    const other = new Vector3();
    const place = (hold: Hold, share: number): void => {
      wrist.lerp(other.fromArray(hold.wrist), share);
      way.lerp(other.fromArray(hold.pole), share).normalize();
    };
    for (const arm of this.arms) {
      const { side } = arm;
      wrist.fromArray(POLES.ride.wrist);
      way.fromArray(POLES.ride.pole);
      place(POLES.tuck, shown.tuck);
      place(POLES.brake, shown.plough);
      // The hips have sunk and the back is bent: the hands go with them. The outside arm comes up through a turn.
      wrist.y -= (shown.sink - RIDE_LOOK.Yaarbro.sink.ride) * 0.8;
      wrist.y += side * shown.lean * 0.12;

      // The tip in the snow: where it is, across and along, from him.
      let tip: { x: number; z: number } | null = null;
      let held = 0;
      if (shown.push > 0.02) {
        const t = this.pushed / push.lasts;
        const pulls = push.pulls;
        const reached = t < pulls ? smooth(t / pulls) : 1 - smooth((t - pulls) / (1 - pulls));
        const hand = new Vector3().fromArray(push.reach).lerp(other.fromArray(push.end), reached);
        wrist.lerp(hand, shown.push);
        // Pulling, the tips stay in the snow and he goes past them; coming forward again they swing clear of it.
        if (t < pulls) {
          tip = { x: push.tip[0], z: mix(push.tip[1], push.leaves, t / pulls) };
          held = shown.push;
        } else way.lerp(other.set(0.12, -0.72, mix(-0.7, 0.1, smooth((t - pulls) / (1 - pulls)))), shown.push).normalize();
      }
      if (arm.plant !== null) {
        arm.plant += dt;
        const t = arm.plant / plant.lasts;
        if (t >= 1 || ride.air > 0.5) arm.plant = null;
        else {
          const share = Math.min(1, t / 0.18, (1 - t) / 0.3);
          wrist.lerp(other.fromArray(plant.wrist), share);
          tip = { x: mix(plant.tip[0], plant.past[0], t), z: mix(plant.tip[1], plant.past[1], t) };
          held = share;
        }
      }
      place(POLES.air, shown.air * (1 - 0.35 * spin));
      held *= 1 - shown.air;

      const target = body.localToWorld(new Vector3(wrist.x * side, wrist.y, wrist.z));
      reach(arm.upper, arm.lower, arm.hand, target, own(side * 0.8, -0.75, -0.35));
      if (arm.fingers.length === 0) continue;

      // Which way the pole runs, from the fist.
      const fist = body.worldToLocal(arm.hand.getWorldPosition(new Vector3())).add(other.set(0, 0, 0.2));
      const down = new Vector3(way.x * side, way.y, way.z);
      if (tip && held > 0) down.lerp(new Vector3(tip.x * side - fist.x, -fist.y, tip.z - fist.z).normalize(), held).normalize();
      // Never through the snow: a tip that would be is laid back until it runs along the top.
      const lowest = held > 0.6 ? -0.06 : 0.05;
      const drops = (fist.y - lowest) / POLES.under;
      if (-down.y > drops && drops < 1) {
        const level = Math.hypot(down.x, down.z) || 1;
        const out = Math.sqrt(1 - Math.max(0, drops) ** 2) / level;
        down.set(down.x * out, -Math.max(0, drops), down.z * out);
      }

      // The fist: its thumb side up the pole, its knuckles as near the way the arm points as that allows, so the wrist bends least.
      const up = own(-down.x, -down.y, -down.z);
      const arms = arm.hand.getWorldPosition(new Vector3()).sub(arm.lower.getWorldPosition(new Vector3())).normalize();
      arms.addScaledVector(own(-side * 0.35, 0.2, 0), 1);
      const along = arms.addScaledVector(up, -arms.dot(up)).normalize();
      const palm = new Vector3().crossVectors(along, up);
      const turned = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(palm, along, up));
      arm.hand.quaternion.copy(arm.hand.parent!.getWorldQuaternion(PARENT).invert().multiply(turned));
      for (const { bone, closes } of arm.fingers) bone.quaternion.multiply(TURN.setFromAxisAngle(A.set(1, 0, 0), closes));
      arm.hand.updateMatrixWorld(true);
      if (arm.pole) {
        const [x, y, z] = POLES.fist;
        arm.pole.position.copy(body.worldToLocal(arm.hand.localToWorld(new Vector3(x * side, y, z))));
        arm.pole.quaternion.setFromUnitVectors(A.set(0, -1, 0), B.copy(down));
      }
    }
  }

  dispose(): void {
    for (const mesh of this.gear) mesh.removeFromParent();
    for (const arm of this.arms) arm.pole?.removeFromParent();
    this.poleShape?.dispose();
    this.gear[0]?.geometry.dispose();
    this.look.dispose();
  }
}
