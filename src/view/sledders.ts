// The marmots on sleds (src/game/course.ts), drawn from the scout's own model:
// sitting up on a red sled, facing the hero coming down behind them, winding up
// for a throw, out of breath, and tumbling off. And their snowballs, on Easy with a
// ring on the snow where each will come down, closing in as it falls.

import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  Vector3,
  type AnimationAction,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CourseState, Sledder, SledNumbers } from '../game/course';
import type { Hill } from '../game/hill';
import { laid } from './story/bent';
import { skyLit } from './story/snow-light';

const CLIPS = { idle: 'idle', winds: 'warning', throws: 'throw', tired: 'winded', beaten: 'defeated' } as const;
type Clip = keyof typeof CLIPS;
/** How long he is, nose to tail, metres, and how high the sled's seat is. */
const LONG = 2.1;
const SEAT = 0.34;
const BALLS = 6;
/** Seconds of his throw to show after he lets go. */
const THROWN = 0.45;

const part = (shape: BufferGeometry, color: number): BufferGeometry => {
  const plain = shape.toNonIndexed();
  const tint = new Color(color);
  plain.deleteAttribute('uv');
  plain.setAttribute('color', new Float32BufferAttribute(Array.from({ length: plain.getAttribute('position').count }, () => tint.toArray()).flat(), 3));
  return plain;
};
/** A wooden sled on two runners turned up at the front, which is +z here: down the hill. */
const sled = (): BufferGeometry =>
  mergeGeometries([
    ...[-0.36, -0.12, 0.12, 0.36].map((x) => part(new BoxGeometry(0.2, 0.05, 1.5).translate(x, SEAT - 0.03, 0), 0xd23b30)),
    ...[-0.5, 0, 0.5].map((z) => part(new BoxGeometry(0.94, 0.05, 0.09).translate(0, SEAT - 0.08, z), 0x8a5a34)),
    ...[-0.38, 0.38].flatMap((x) => [
      part(new BoxGeometry(0.06, 0.06, 1.6).translate(x, 0.05, 0), 0x5a3a22),
      part(new BoxGeometry(0.06, 0.06, 0.42).rotateX(-0.95).translate(x, 0.21, 0.92), 0x5a3a22),
      ...[-0.5, 0.5].map((z) => part(new CylinderGeometry(0.03, 0.03, SEAT - 0.1, 5).translate(x, SEAT / 2, z), 0x8a5a34)),
    ]),
  ])!;

interface Drawn {
  root: Group;
  marmot: Group;
  sled: Mesh;
  mixer: AnimationMixer;
  actions: Partial<Record<Clip, AnimationAction>>;
  weights: Partial<Record<Clip, number>>;
  showing: Clip;
  left: number;
  thrown: number;
  gone: number;
  ball: Mesh;
}

export class SleddersView {
  readonly group = new Group();
  private readonly drawn: Drawn[] = [];
  private readonly balls: { ball: Mesh; ring: Mesh }[] = [];
  private readonly looks: (MeshLambertMaterial | MeshBasicMaterial)[] = [];
  private readonly shapes: BufferGeometry[] = [];
  private readonly ringLook = new MeshBasicMaterial({ color: 0xff4a1f, transparent: true, opacity: 0.85, depthWrite: false, fog: false });

  constructor(count: number, source: GLTF, simple: boolean) {
    const wood = skyLit(new MeshLambertMaterial({ vertexColors: true }), simple);
    const snow = skyLit(new MeshLambertMaterial({ color: 0xffffff }), simple);
    this.looks.push(wood, snow, this.ringLook);
    const sledShape = sled();
    const ballShape = new IcosahedronGeometry(0.3, 2);
    const ringShape = new RingGeometry(0.78, 1, 28);
    this.shapes.push(sledShape, ballShape, ringShape);
    for (let i = 0; i < count; i += 1) {
      const model = cloneRigged(source.scene);
      model.traverse((node) => {
        const mesh = node as Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        const full = mesh.material as MeshStandardMaterial;
        const own = skyLit(new MeshLambertMaterial({ map: full.map, color: full.color, transparent: full.transparent, opacity: full.opacity, side: full.side }), simple);
        this.looks.push(own);
        mesh.material = own;
        mesh.castShadow = !full.transparent;
      });
      const box = new Box3().setFromObject(model);
      const size = box.getSize(new Vector3());
      const middle = box.getCenter(new Vector3());
      const scale = LONG / Math.max(size.z, 0.001);
      model.scale.multiplyScalar(scale);
      model.position.set(-middle.x * scale, -box.min.y * scale, -middle.z * scale);
      const marmot = new Group();
      marmot.add(model);
      marmot.position.y = SEAT;
      const board = new Mesh(sledShape, wood);
      board.castShadow = true;
      const ball = new Mesh(ballShape, snow);
      ball.scale.setScalar(0.8);
      const root = new Group();
      root.rotation.order = 'YXZ';
      root.visible = false;
      root.add(marmot, board, ball);
      this.group.add(root);
      const mixer = new AnimationMixer(model);
      const actions: Drawn['actions'] = {};
      for (const [key, name] of Object.entries(CLIPS) as [Clip, string][]) {
        const clip = source.animations.find((each) => each.name === name);
        if (!clip) continue;
        const action = mixer.clipAction(clip);
        const loops = key === 'idle' || key === 'tired';
        action.setLoop(loops ? LoopRepeat : LoopOnce, loops ? Infinity : 1);
        action.clampWhenFinished = true;
        action.setEffectiveWeight(key === 'idle' ? 1 : 0).play();
        actions[key] = action;
      }
      this.drawn.push({ root, marmot, sled: board, mixer, actions, weights: { idle: 1 }, showing: 'idle', left: Infinity, thrown: 0, gone: 0, ball });
    }
    for (let i = 0; i < BALLS; i += 1) {
      const ball = new Mesh(ballShape, snow);
      ball.castShadow = true;
      const ring = new Mesh(ringShape, this.ringLook);
      ring.renderOrder = 4;
      ball.visible = false;
      ring.visible = false;
      this.balls.push({ ball, ring });
      this.group.add(ball, ring);
    }
  }

  update(state: CourseState, hill: Hill, numbers: SledNumbers, dt: number): void {
    state.sledders.forEach((each, i) => this.show(this.drawn[i], each, hill, numbers, dt));
    this.balls.forEach(({ ball, ring }, i) => {
      const flying = state.balls[i];
      ball.visible = flying !== undefined;
      ring.visible = flying !== undefined && numbers.marks;
      if (!flying) return;
      const on = laid(hill.plan.bend, flying.x, flying.z);
      ball.position.set(on.x, flying.y, on.z);
      ball.rotation.x += dt * 9;
      const { x, z } = flying.to;
      const slope = hill.slope(x, z);
      const lands = laid(hill.plan.bend, x, z);
      ring.position.set(lands.x, hill.ground(x, z) + 0.09, lands.z);
      ring.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(-slope.x, 1, -slope.z).normalize().applyAxisAngle(new Vector3(0, 1, 0), lands.turn));
      ring.scale.setScalar(0.95 + 1.1 * Math.max(0, flying.left / numbers.flies));
    });
  }

  private show(drawn: Drawn, on: Sledder, hill: Hill, numbers: SledNumbers, dt: number): void {
    const { root, marmot } = drawn;
    root.visible = on.phase !== 'gone';
    if (!root.visible) return;
    const slope = hill.slope(on.x, on.z);
    // The sled runs down the hill, turned the way it slides across; he sits on it facing back up at the hero.
    const heads = on.phase === 'waiting' ? -on.spot.hand * 0.9 : on.speed > 1 ? Math.atan2(on.vx, on.speed) : 0;
    const at = laid(hill.plan.bend, on.x, on.z);
    root.position.set(at.x, on.y + 0.04, at.z);
    root.rotation.set(Math.atan(slope.z), Math.PI - heads + at.turn, on.vx * 0.035 - Math.atan(slope.x));

    if (on.left < drawn.left && drawn.left !== Infinity) drawn.thrown = THROWN;
    drawn.left = on.left;
    drawn.thrown = Math.max(0, drawn.thrown - dt);
    const beaten = on.phase === 'beaten';
    drawn.gone = beaten ? drawn.gone + dt : 0;
    const next: Clip = beaten ? 'beaten' : on.phase === 'winding' ? 'winds' : drawn.thrown > 0 ? 'throws' : on.phase === 'tired' ? 'tired' : 'idle';
    if (next !== drawn.showing) {
      drawn.showing = next;
      if (next !== 'idle' && next !== 'tired') drawn.actions[next]?.reset().play();
    }
    for (const key of Object.keys(CLIPS) as Clip[]) {
      const action = drawn.actions[key];
      if (!action) continue;
      const weight = (drawn.weights[key] ?? 0) + ((key === next ? 1 : 0) - (drawn.weights[key] ?? 0)) * (1 - Math.exp(-16 * dt));
      drawn.weights[key] = weight;
      action.setEffectiveWeight(weight);
      if (key === 'winds') {
        // His wind-up lasts as long as the rules' does.
        action.paused = true;
        if (on.phase === 'winding') action.time = action.getClip().duration * Math.min(1, 1 - on.timer / numbers.winds);
      }
    }
    drawn.mixer.update(dt);
    // Facing up the hill, though the sled points down it; turning head over heels in the air when he is knocked off.
    marmot.rotation.set(0, Math.PI, 0);
    marmot.position.set(0, SEAT, 0);
    if (beaten) {
      const t = drawn.gone;
      marmot.position.set(on.thrown * -2.2 * t, SEAT + Math.max(0, 5 * t - 5.5 * t * t), -1.5 * t);
      marmot.rotation.set(-t * 9, Math.PI, t * 5);
    }
    root.scale.setScalar(beaten || on.phase === 'leaving' ? Math.min(1, Math.max(0.01, on.timer / 0.3)) : 1);
    // The snowball in his raised paws.
    drawn.ball.visible = on.phase === 'winding';
    drawn.ball.position.set(0, SEAT + 1.3, -0.42);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const { mixer } of this.drawn) mixer.stopAllAction();
    this.looks.forEach((each) => each.dispose());
    this.shapes.forEach((each) => each.dispose());
  }
}
