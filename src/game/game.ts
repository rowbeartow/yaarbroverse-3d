// The game rules: one hero in one level. Walk, jump, bounce, fall back to the
// last safe bank, lose a heart to whatever hurts, reach the golden leaf. No browser or drawing code, so the
// tests (and later a server, for two-device play) can run it as is.

import { ABILITY_STRIKE, newAbility, stepAbility, type AbilityEvent, type AbilityState, type AbilityTarget } from './ability';
import { steerJump } from './assist';
import { BOSS, bossFighting, newBoss, resetBoss, stepBoss, strikeBoss, type Boss, type BossAttack, type BossPhase } from './boss';
import { CAT, angleBetween, comeRound, keepBodyClear, paceThroughTurn, turnRate } from './cat';
import { pickupCounts, touchesPickup, type PickupKind } from './collect';
import type { Difficulty } from './difficulty';
import { ENEMY, callSidekick, canBeStruck, dismissSidekick, enemyBody, newEnemy, sendHome, stepEnemy, strikeEnemy, type Enemy, type EnemyPhase, type EnemyTuning } from './enemy';
import { FISHING, MONSTER_ID, dropLine, fishingPoint, monsterOf, newFishing, onSpot, setMonster, stepFishing, type Catch, type FishingEvent, type FishingState, type MonsterNumbers } from './fishing';
import { MOVE, STEP, knockSpeed, type HeroName } from './hero';
import { pushOutside, surfaceBelow, topAt, touchesFromAbove, type Level, type Solid } from './level';
import { ownPieces, resetPieces, stepPieces, type PieceEvent } from './moving';
import { PIKE, dragPike, hookPike, lineNumbers, newPike, pikeFighting, pikeUp, resetPike, stepPike, strikePike, type Pike, type PikePhase, type PikeSees } from './pike';
import { slideRound, wallsAt } from './reef';
import { RESCUE, completeRescue, logAt, newRescue, rescueReady, stepRescue, type Rescue, type RescuePhase } from './rescue';
import { HANG, ROPE, grab, handOf, handSpeed, letGo, newRope, ropeInReach, stepHeld, stepLoose, type RopeState } from './rope';
import { newSlide, resetSlide, stepSlide, type SlideEvent, type SlideState } from './avalanche';
import { newCourse, onIce, resetCourse, stepCourse, type CourseEvent, type CourseState, sledUp, strikeSled } from './course';
import { lost, newRide, offTree, stepRide, tumble, type RideEvent, type RideState } from './ride';
import { SWIM, climbOut, inWater, inWeeds, keepInWater, waterAt, type Water } from './swim';

/** What the player is asking for during one step. */
export interface Input {
  /** Left (-1) to right (+1). */
  moveX: number;
  /** Away from the camera (-1) to toward it (+1). */
  moveZ: number;
  /** True while the Jump button is held. */
  jump: boolean;
  /** True while the move button is held: Yaarbro's roll, Caputo's pounce. */
  move?: boolean;
  /** True while the new button is held: Walblum's kick, Claw Slash (see ability.ts). It does nothing for a hero who has not won it. */
  attack?: boolean;
}

/** How a strike was made: the hero's own move, a landing on top, or the new button. */
export type Strike = 'roll' | 'pounce' | 'stomp' | 'kick' | 'slash';

export const IDLE: Input = { moveX: 0, moveZ: 0, jump: false };

/** Things that happened during the last step, for sounds and animation. */
export type GameEvent =
  | { type: 'jump' }
  /** Came down on something. `heavy`: from a pounce (Caputo). */
  | { type: 'land'; heavy?: true }
  | { type: 'bounce'; solidId: string }
  | { type: 'fall' }
  /** Caputo's pounce began. */
  | { type: 'pounce' }
  /** An enemy began something: woke, warned, attacked, dodged, rested, or was beaten. */
  | { type: 'enemy'; id: string; kind: Enemy['kind']; phase: EnemyPhase }
  /** The hero's move, or a landing, struck an enemy. `left` is how many more strikes it takes. */
  | { type: 'strike'; id: string; kind: Enemy['kind']; how: Strike; left: number }
  /** The hero was sent back to a safe bank, and an enemy it had damaged is at full health again. */
  | { type: 'healed'; id: string; kind: Enemy['kind'] }
  /**
   * The boss: the fight began (`begin`), it began something (`phase`, with the attack it belongs to),
   * a hit landed (`hit`, with the health it has left), a landing bounced off its guard (`blocked`),
   * it moved to a new stage (`stage`), it called its sidekicks (`call`), it was beaten (`beaten`), or
   * the hero was sent back and the fight starts over (`reset`; `healed` when it had been damaged).
   */
  | { type: 'boss'; id: string; what: 'begin' | 'blocked' | 'call' | 'beaten' }
  | { type: 'boss'; id: string; what: 'phase'; phase: BossPhase; attack: BossAttack | null }
  | { type: 'boss'; id: string; what: 'hit'; how: Strike; left: number }
  | { type: 'boss'; id: string; what: 'stage'; stage: number }
  | { type: 'boss'; id: string; what: 'reset'; healed: boolean }
  /**
   * The monster pike (see pike.ts): it took the lure (`hooked`), got off the line (`away`), dragged the hero
   * in (`dragged`), began something (`phase`), lost a pip (`hit`: on the line, or to a strike), shrugged a landing off (`blocked`), was beaten
   * (`beaten`), or the hero was sent back and the fight starts over (`reset`; `healed` when it had been damaged).
   */
  | { type: 'pike'; id: string; what: 'hooked' | 'dragged' | 'blocked' | 'glanced' | 'beaten' }
  /** It got off the line. `told`: the fishing has just reported how (the line snapped, or it shook the hook). */
  | { type: 'pike'; id: string; what: 'away'; told: boolean }
  | { type: 'pike'; id: string; what: 'phase'; phase: PikePhase }
  | { type: 'pike'; id: string; what: 'hit'; how: Strike | 'line'; left: number }
  | { type: 'pike'; id: string; what: 'reset'; healed: boolean }
  /** The level's rescue (see rescue.ts): the one stranded began something (`phase`), or was reached at the goal (`rescued`). */
  | { type: 'rescue'; what: 'phase'; phase: RescuePhase }
  | { type: 'rescue'; what: 'rescued'; name: string }
  /** The new button (see ability.ts): sent, reached its target, missed, or came back. */
  | ({ type: 'ability' } & AbilityEvent)
  /** Lost a heart. `left` is how many remain. */
  | { type: 'hurt'; left: number }
  /** Went back to the last safe bank with every heart again, after losing the last one. */
  | { type: 'restored' }
  | { type: 'safe'; solidId: string }
  /** Went into deep water, this fast (metres a second, downward). */
  | { type: 'splash'; waterId: string; speed: number }
  /** The swimmer's head went under, or came back up. */
  | { type: 'dive' }
  | { type: 'surface' }
  /** Began climbing out of the water onto a solid. */
  | { type: 'climb'; solidId: string }
  /** Ran out of breath underwater: a moment down, then back to the last safe bank. */
  | { type: 'breathless' }
  /** Took hold of a rope, or let go of it (see rope.ts). */
  | { type: 'rope'; id: string; what: 'grab' | 'release' }
  /** A moving piece (see moving.ts) began its tell, began to move, fell away or came back. */
  | ({ type: 'piece' } & PieceEvent)
  /** Picked up a huckleberry or a hidden leaf (see collect.ts). `found` is how many of that kind this run has now. */
  | { type: 'pickup'; id: string; kind: PickupKind; found: number }
  /** Riding a hill (see ride.ts): a trick landed, a trick that did not come round, or a tree. Jumps and landings are reported as on foot. */
  | ({ type: 'ride' } & Extract<RideEvent, { what: 'trick' | 'crash' | 'tree' }>)
  /** On the way down a hill (see course.ts): a gate, a log, a marmot on a sled or a snowball. */
  | ({ type: 'course' } & CourseEvent)
  /** The avalanche (see avalanche.ts): broke loose, is right behind, caught the hero, or has spent itself. */
  | ({ type: 'slide' } & SlideEvent)
  /** Something happened at the fishing spot (see fishing.ts). */
  | ({ type: 'fishing' } & FishingEvent)
  | { type: 'goal' };

/** The record of a run, shown on the end card. */
export interface Summary {
  level: string;
  difficulty: Difficulty;
  hero: HeroName;
  /** Play time in seconds. Paused time is never counted. */
  seconds: number;
  falls: number;
  /** Hearts lost over the whole run. */
  heartsLost: number;
  /** Enemies beaten. */
  beaten: number;
  complete: boolean;
  /** Huckleberries picked up this run, and how many the level has. */
  berries: number;
  berriesIn: number;
  /** The ids of the hidden leaves found this run, and how many the level has. */
  leaves: string[];
  leavesIn: number;
  /** True when this run ended with the level's rescue (Walblum, at the lake). */
  rescued: boolean;
  /** Who: the name the level gives. */
  rescuedName?: string;
  /** The fish landed this run, in the order they were caught, and whether the level has anywhere to fish. */
  fish: Catch[];
  fishing: boolean;
}

const EPSILON = 1e-4;
/** How far down a hero walking on a tilted surface keeps to it in one step. */
const STICK_DOWN = 0.3;

/** How much of its hold on the snow an edge keeps on ice. */
const ICE_HOLDS = 0.1;

export class Game {
  readonly level: Level;
  readonly difficulty: Difficulty;
  readonly hero: HeroName;

  /** Position of the hero's feet. */
  x: number;
  y: number;
  z: number;
  /** Speed along each direction. */
  vx = 0;
  vy = 0;
  vz = 0;
  /** Which way the hero faces, as an angle seen from above (0 faces the camera). */
  facing = Math.PI;
  grounded = true;
  /** Id of the solid under the hero's feet, when standing. */
  groundId: string | null = null;
  /** Seconds played, falls so far, and whether the leaf has been reached. */
  seconds = 0;
  falls = 0;
  complete = false;
  /** Counts down while the hero stands still after a fall. */
  returning = 0;
  /** Yaarbro is tucked into his roll. */
  rolling = false;
  /** Seconds left of Caputo's pounce. */
  pouncing = 0;
  /** Seconds since Caputo's pounce began, for as long as he is in the air from it, or null. For drawing the leap: the rules go by `pouncing`. */
  leapClock: number | null = null;
  /** How many times the hero's own move has been used: rolls begun and pounces made. */
  movesUsed = 0;
  /** The level's enemies, as they are now. */
  readonly enemies: Enemy[];
  /** Enemies beaten so far. */
  beaten = 0;
  /** The level's boss, as it is now, or null when the level has none. */
  readonly boss: Boss | null;
  /** The level's monster pike, as it is now (see pike.ts), or null when the level has none. */
  readonly pike: Pike | null;
  /** The level's rescue, as it is now (see rescue.ts), or null when the level has none. */
  readonly rescue: Rescue | null;
  /** The new button, for a hero who has won it (see ability.ts), or null. */
  readonly ability: AbilityState | null;
  /** How the hero is riding (see ride.ts), on a level with a hill to ride, or null. */
  readonly ride: RideState | null;
  /** What there is on the way down the hill and how it stands (see course.ts), on a level with a course, or null. */
  readonly course: CourseState | null;
  /** The hill's avalanche and how it stands (see avalanche.ts), on a level with one, or null. */
  readonly slide: SlideState | null;
  /** Hearts left, and hearts lost over the whole run. */
  hearts: number;
  heartsLost = 0;
  /** Seconds for which nothing can hurt the hero: after a hit, and after going back to a safe bank. */
  protectedFor = 0;
  /** Seconds for which a hit has taken the controls away. */
  stunned = 0;
  /** Out of hearts: counts down to going back to the last safe bank. */
  fainting = 0;
  /** Under the avalanche: back to the flags at the end of this step. */
  private buried = false;
  /** The level's fishing spot as it is now (see fishing.ts), or null when the level has none. */
  readonly fishing: FishingState | null;
  /** Whether Jump was held on the last step, so that one press of it stops fishing once. */
  private fishingJumpHeld = false;
  /** The fish landed this run. A fall takes none away. */
  readonly catches: Catch[] = [];
  /** The ids of what has been collected this run (see collect.ts). A fall takes nothing away. */
  readonly collected = new Set<string>();
  /** How many huckleberries and hidden leaves this run has picked up. */
  berries = 0;
  leaves = 0;
  /** What happened during the most recent step. */
  events: GameEvent[] = [];
  /** In deep water (see swim.ts), and which pool. */
  swimming = false;
  waterId: string | null = null;
  /** Swimming with the head underwater. */
  under = false;
  /** Seconds the head has been under this time, and whether the player asked for it (see `diving`). */
  private sunk = 0;
  private dived = false;
  /** Seconds of breath left underwater. Infinite where the level's breath never runs out. */
  breath: number;
  /** Seconds left of climbing out of the water, and where from and to. */
  climbing = 0;
  private climb: { fromX: number; fromY: number; fromZ: number; solidId: string; x: number; y: number; z: number } | null = null;
  /** Ran out of breath: going back to the last safe bank counts as running out of hearts. */
  private breathOut = false;
  /** The level's ropes, as they are now, and the one the hero is swinging on (see rope.ts). */
  readonly ropes: RopeState[];
  swinging: RopeState | null = null;
  /** The rope last let go of: it cannot be grabbed again until the hero has landed or gone into the water. */
  lastRope: string | null = null;
  /** Thrown from a rope with help, and still in the air: the stick cannot spoil the throw. */
  private thrown = false;
  /** How far the hero was from the rope's end when it took hold: it slides to the end over a moment, never jumps there. */
  private ropeSlip = { x: 0, y: 0, z: 0 };
  /** In the air after a jump or a rope, where the jump assist can help (see assist.ts); and what it is steering onto, a solid's or a rope's id. */
  private assisting = false;
  assistTarget: string | null = null;

  private safeSpot: { x: number; y: number; z: number; id: string | null };
  private pending: GameEvent[] = [];
  private readonly tuning: EnemyTuning;
  private moveWasHeld = false;
  /** Thrown by a hit and still in the air: the throw carries until the hero lands or steers. */
  private knocked = false;
  private pounceReady = true;
  private pounceRest = 0;
  /** Still flying on the speed of a pounce (see `pounceSlowing` in hero.ts). */
  private leaping = false;
  private coyote = 0;
  private buffer = 0;
  private jumpWasHeld = false;
  private canCutJump = false;

  /** `options.ability`: the player has won the new button (Walblum's kick, Claw Slash), so this hero has it from the start. */
  constructor(level: Level, difficulty: Difficulty, hero: HeroName, options: { ability?: boolean } = {}) {
    // Pieces that move are this game's own, so two games of one level never share them.
    this.level = level.solids.some((s) => s.motion) ? { ...level, solids: ownPieces(level.solids) } : level;
    level = this.level;
    this.difficulty = difficulty;
    this.hero = hero;
    this.x = level.spawn.x;
    this.y = level.spawn.y;
    this.z = level.spawn.z;
    this.hearts = level.hearts;
    this.breath = this.maxBreath;
    this.tuning = level.enemyTuning ?? { warning: 1, speed: 1, rest: 1 };
    this.enemies = (level.enemies ?? []).map((spot) => newEnemy(spot, this.tuning));
    this.boss = level.boss ? newBoss(level.boss) : null;
    this.ropes = (level.ropes ?? []).map(newRope);
    this.fishing = level.fishing ? newFishing(level.fishing) : null;
    this.pike = level.pike ? newPike(level.pike) : null;
    this.rescue = level.rescue ? newRescue(level.rescue) : null;
    this.ability = options.ability ? newAbility() : null;
    this.ride = level.hill && level.ride ? newRide(level.ride) : null;
    this.course = level.course ? newCourse(level.course) : null;
    this.slide = level.slide ? newSlide() : null;
    const under = surfaceBelow(level, this.x, this.z, this.y, MOVE.footRadius);
    this.groundId = under ? under.id : null;
    this.safeSpot = { ...level.spawn, id: under?.safe ? under.id : null };
  }

  /** How tall the hero is right now: shorter while rolling, and while swimming underwater. */
  get bodyHeight(): number {
    if (this.swimming && this.under) return SWIM.underHeight;
    return this.rolling ? MOVE.rollHeight : MOVE.bodyHeight;
  }

  /** Seconds of breath when full: the level's, or never running out. */
  get maxBreath(): number {
    return this.level.breath ?? Infinity;
  }

  /** The id of the rope the hero is swinging on, or null. */
  get ropeId(): string | null {
    return this.swinging ? this.swinging.rope.id : null;
  }

  /**
   * Stands the hero on the solid `id`, in its middle, before the run starts,
   * as if the level began there: for a preview page that shows one part of a
   * level (see `__grovePreview` in src/main.ts). Unknown ids are ignored.
   */
  startOn(id: string): void {
    const s = this.level.solids.find((each) => each.id === id);
    if (!s) return;
    const x = s.safeAt?.x ?? s.x;
    const z = s.safeAt?.z ?? s.z;
    Object.assign(this, { x, y: s.top, z, vx: 0, vy: 0, vz: 0, grounded: true, groundId: s.id });
    this.safeSpot = { x, y: s.top, z, id: s.id };
  }

  /** Starts the run `s` metres down the hill at `x` across it, as if the level began there: for a preview page. Does nothing on a level with no hill. */
  startDown(s: number, x: number): void {
    const { hill } = this.level;
    if (!hill || !this.ride) return;
    const z = -Math.max(0, Math.min(hill.plan.finish - 10, s));
    Object.assign(this, { x, y: hill.ground(x, z), z });
    this.ride.flag = hill.plan.flags.filter((flag) => flag < -z).length - 1;
    this.safeSpot = { x, y: this.y, z, id: null };
    if (this.course && this.level.course) resetCourse(this.course, this.level.course, -z);
    if (this.slide && this.level.slide) resetSlide(this.slide, this.level.slide.spot, -z);
  }

  /** The pool the hero is swimming in, if any. */
  get water(): Water | null {
    return this.swimming ? this.level.water?.find((w) => w.id === this.waterId) ?? null : null;
  }

  /** True while the hero's move would beat an enemy it touches: rolling faster than a walk, or in a pounce. */
  get striking(): boolean {
    if (this.pouncing > 0) return true;
    return this.rolling && Math.hypot(this.vx, this.vz) > MOVE.walkSpeed * 1.02;
  }

  /** Where the hero's move strikes from when that is not its middle: Caputo pounces with his head and his front paws. */
  get strikesAt(): { x: number; z: number } | null {
    if (this.pouncing <= 0) return null;
    return { x: this.x + Math.sin(this.facing) * CAT.strikeAhead, z: this.z + Math.cos(this.facing) * CAT.strikeAhead };
  }

  /** True when the goal can be taken: always, but for a level whose boss is not yet beaten. */
  get goalOpen(): boolean {
    if (this.pike && this.pike.phase !== 'beaten') return false;
    // The rescue is the last thing in the level: the leaf waits until whoever is rescued waits beside it.
    if (this.rescue && !rescueReady(this.rescue)) return false;
    return !this.boss || this.boss.phase === 'defeated';
  }

  /** The monster's numbers on the line, from the pike's own. */
  private get monsterNumbers(): MonsterNumbers | null {
    if (!this.pike) return null;
    return lineNumbers(this.pike.spot.numbers);
  }

  /** Where a fall would return the hero right now. */
  get safe(): { x: number; y: number; z: number; id: string | null } {
    return this.safeSpot;
  }

  summary(): Summary {
    const counts = pickupCounts(this.level.pickups);
    return {
      level: this.level.name,
      difficulty: this.difficulty,
      hero: this.hero,
      seconds: this.seconds,
      falls: this.falls,
      heartsLost: this.heartsLost,
      beaten: this.beaten,
      complete: this.complete,
      berries: this.berries,
      berriesIn: counts.berry,
      leaves: (this.level.pickups ?? []).filter((pickup) => pickup.kind === 'leaf' && this.collected.has(pickup.id)).map((pickup) => pickup.id),
      leavesIn: counts.leaf,
      rescued: this.rescue?.phase === 'rescued',
      ...(this.rescue?.phase === 'rescued' ? { rescuedName: this.rescue.spot.name } : {}),
      fish: [...this.catches],
      fishing: Boolean(this.level.fishing),
    };
  }

  /**
   * Something at (fromX, fromZ) hurts the hero: one heart is lost, the hero is
   * knocked away from it and loses the controls for a moment, and is then
   * protected for a while. Returns false, and does nothing, while the hero is
   * protected, already out of hearts, or has finished.
   */
  hurt(fromX: number, fromZ: number): boolean {
    if (this.complete || this.protectedFor > 0 || this.hearts <= 0) return false;
    // Hurt while fishing: the line is dropped, and a hooked fish gets away.
    if (this.fishing) for (const event of dropLine(this.fishing)) this.pending.push({ type: 'fishing', ...event });
    this.hearts -= 1;
    this.heartsLost += 1;
    let awayX = this.x - fromX;
    let awayZ = this.z - fromZ;
    const distance = Math.hypot(awayX, awayZ);
    if (distance < EPSILON) {
      // Hurt from right where it stands: knocked back the way it came.
      awayX = Math.sin(this.facing + Math.PI);
      awayZ = Math.cos(this.facing + Math.PI);
    } else {
      awayX /= distance;
      awayZ /= distance;
    }
    const thrown = knockSpeed(this.level.knockback);
    this.vx = awayX * thrown;
    this.vz = awayZ * thrown;
    // In the water a hit pushes the swimmer away along the surface, not up out of it.
    this.vy = this.swimming ? 0 : MOVE.hurtKnockUp;
    this.grounded = false;
    this.groundId = null;
    this.coyote = 0;
    this.buffer = 0;
    this.canCutJump = false;
    this.stunned = MOVE.hurtLock;
    this.knocked = true;
    this.assisting = false;
    this.assistTarget = null;
    this.rolling = false;
    this.pouncing = 0;
    // A hit knocks a hero off a rope.
    if (this.swinging) this.lastRope = this.swinging.rope.id;
    this.swinging = null;
    this.thrown = false;
    this.protectedFor = MOVE.hurtProtection * this.level.protection;
    if (this.hearts <= 0) this.fainting = MOVE.faintPause;
    this.pending.push({ type: 'hurt', left: this.hearts });
    return true;
  }

  /** Puts the hero on the last safe bank, standing still. */
  private toSafeSpot(): void {
    this.x = this.safeSpot.x;
    this.y = this.safeSpot.y;
    this.z = this.safeSpot.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = true;
    this.groundId = this.safeSpot.id;
    this.returning = MOVE.returnPause;
    this.buffer = 0;
    this.coyote = 0;
    this.stunned = 0;
    this.rolling = false;
    this.pouncing = 0;
    this.swimming = false;
    this.waterId = null;
    this.under = false;
    this.breath = this.maxBreath;
    this.climbing = 0;
    this.climb = null;
    this.swinging = null;
    this.lastRope = null;
    this.thrown = false;
    if (this.ride) {
      Object.assign(this.ride, newRide(this.ride.numbers), { flag: this.ride.flag, tricks: this.ride.tricks, fastest: this.ride.fastest });
      this.groundId = null;
      if (this.course && this.level.course) resetCourse(this.course, this.level.course, -this.z);
      if (this.slide && this.level.slide) resetSlide(this.slide, this.level.slide.spot, -this.z);
    }
    for (const rope of this.ropes) Object.assign(rope, newRope(rope.rope));
    // Tipping logs and crumbling moss are as they were at the start.
    resetPieces(this.level.solids);
    // The older player's rule: every enemy that is not beaten starts over at
    // full health. Strikes landed before the hero was sent back are undone.
    for (const enemy of this.enemies) {
      if (sendHome(enemy)) this.events.push({ type: 'healed', id: enemy.spot.id, kind: enemy.kind });
    }
    // The same rule for a boss: home, full health, and the fight starts over.
    if (this.boss && bossFighting(this.boss)) {
      const healed = resetBoss(this.boss);
      this.events.push({ type: 'boss', id: this.boss.spot.id, what: 'reset', healed });
    }
    // And for the monster pike: back circling its log at full health, to be fished for again.
    if (this.pike && pikeFighting(this.pike)) {
      const healed = resetPike(this.pike);
      this.events.push({ type: 'pike', id: this.pike.spot.id, what: 'reset', healed });
    }
    if (this.ability) Object.assign(this.ability, newAbility(), { used: this.ability.used });
    // No hearts left: start again from here with all of them, protected for a moment.
    if (this.hearts <= 0 || this.breathOut) {
      this.breathOut = false;
      this.hearts = this.level.hearts;
      this.fainting = 0;
      this.protectedFor = MOVE.returnProtection * this.level.protection;
      this.events.push({ type: 'restored' });
    }
  }

  /** Advances the game by one fixed step (STEP seconds). */
  step(input: Input): void {
    const dt = STEP;
    const { level } = this;
    // A hit between steps (see `hurt`) is reported with this step's events.
    this.events = this.pending;
    this.pending = [];
    if (!this.complete) this.seconds += dt;

    // Pieces that move go first, and carry a hero standing on one.
    const standingOn = this.grounded && this.groundId ? level.solids.find((s) => s.id === this.groundId) : undefined;
    const forward = standingOn ? standingOn.z - this.z : 0;
    for (const event of stepPieces(level.solids, standingOn ? standingOn.id : null, forward, dt, this)) {
      this.events.push({ type: 'piece', ...event });
      // A crocodile stood on too long snaps: a heart, and a throw off its back.
      if (event.what === 'snap' && standingOn?.id === event.id && this.hurt(standingOn.x, standingOn.z)) {
        this.events.push(...this.pending);
        this.pending = [];
      }
    }
    if (standingOn?.piece) {
      if (standingOn.gone) {
        this.grounded = false;
        this.groundId = null;
      } else this.y = topAt(standingOn, this.x, this.z);
    }

    // After the leaf, while standing still after a fall, and for a moment
    // after being hurt, the buttons do nothing.
    const frozen = this.complete || this.returning > 0 || this.stunned > 0 || this.fainting > 0;
    // Fishing: on the spot the move button fishes, and while a line is out the hero stands and faces the water.
    if (this.fishing && level.fishing) {
      const spot = level.fishing;
      const standing = !frozen && this.grounded && !this.swimming && this.climbing <= 0 && onSpot(spot, this.groundId, this.x, this.z);
      const busy = this.fishing.phase !== 'off';
      const out = spot.ahead.x * input.moveX + spot.ahead.z * input.moveZ;
      const across = -spot.ahead.z * input.moveX + spot.ahead.x * input.moveZ;
      // Jump is not a fishing button: a hero who jumps has stopped fishing, and jumps. (A landed fish is held up for a moment first.)
      const jumped = standing && input.jump && !this.fishingJumpHeld;
      this.fishingJumpHeld = input.jump;
      const leaves = jumped && busy && (this.fishing.phase !== 'show' || this.fishing.timer >= FISHING.showFirst);
      this.monsterBefore();
      const happened = leaves ? dropLine(this.fishing) : stepFishing(this.fishing, spot, { button: standing && Boolean(input.move), out, across }, standing, dt);
      for (const event of happened) {
        if (event.what === 'landed') this.catches.push({ species: event.species, size: event.size });
        this.events.push({ type: 'fishing', ...event });
      }
      this.monsterAfter();
      if (leaves) input = { ...input, move: false };
      else if (busy || this.fishing.phase !== 'off') {
        input = IDLE;
        this.facing = Math.atan2(spot.ahead.x, spot.ahead.z);
      } else if (standing) input = { ...input, move: false };
    }
    this.returning = Math.max(0, this.returning - dt);
    this.stunned = Math.max(0, this.stunned - dt);
    this.protectedFor = Math.max(0, this.protectedFor - dt);
    let moveX = frozen ? 0 : input.moveX;
    let moveZ = frozen ? 0 : input.moveZ;
    const jumpHeld = frozen ? false : input.jump;
    const length = Math.hypot(moveX, moveZ);
    if (length > 1) {
      moveX /= length;
      moveZ /= length;
    }

    // A fresh press of Jump is remembered for a moment, so pressing just
    // before landing still jumps.
    const jumpWasHeld = this.jumpWasHeld;
    if (jumpHeld && !this.jumpWasHeld) this.buffer = MOVE.jumpBuffer;
    this.jumpWasHeld = input.jump;

    const previousY = this.y;
    // Ropes: one nobody holds swings itself still; a hero in the air within reach of one takes hold.
    for (const rope of this.ropes) if (rope !== this.swinging) stepLoose(rope, dt);
    if (this.grounded || this.swimming) {
      this.lastRope = null;
      this.thrown = false;
    }
    if (this.grounded || this.swimming || this.swinging || frozen) {
      this.assisting = false;
      this.assistTarget = null;
    }
    if (!this.swinging && !this.grounded && !this.swimming && this.climbing <= 0 && !frozen && this.ropes.length > 0) {
      const within = ropeInReach(this.ropes, this.x, this.y, this.z, Boolean(level.ropeHelp), this.lastRope, HANG[this.hero]);
      if (within) {
        grab(within, this.vx, this.vz);
        const end = handOf(within);
        this.ropeSlip = { x: this.x - end.x, y: this.y - (end.y - HANG[this.hero]), z: this.z - end.z };
        this.swinging = within;
        this.rolling = false;
        this.pouncing = 0;
        this.knocked = false;
        this.thrown = false;
        this.buffer = 0;
        this.events.push({ type: 'rope', id: within.rope.id, what: 'grab' });
      }
    }
    if (this.ride) {
      this.rideOn(moveX, moveZ, jumpHeld && !jumpWasHeld, !frozen && Boolean(input.move), frozen, dt);
      this.moveWasHeld = Boolean(input.move);
    } else if (this.swinging) {
      this.swingOn(this.swinging, jumpHeld && !jumpWasHeld, dt);
      this.moveWasHeld = Boolean(input.move);
    } else if (this.swimming || this.climbing > 0) {
      this.swim(moveX, moveZ, jumpHeld, frozen ? false : Boolean(input.move), dt);
      this.moveWasHeld = Boolean(input.move);
    } else {
    // The move button: Yaarbro rolls while it is held, Caputo pounces when it is pressed.
    const moveHeld = frozen ? false : Boolean(input.move);
    const movePressed = moveHeld && !this.moveWasHeld;
    this.moveWasHeld = Boolean(input.move);
    const wasRolling = this.rolling;
    this.rolling = this.hero === 'Yaarbro' && moveHeld;
    if (this.rolling && !wasRolling) this.movesUsed += 1;
    this.pounceRest = Math.max(0, this.pounceRest - dt);
    if (this.grounded) {
      this.pounceReady = true;
      this.knocked = false;
      this.leaping = false;
    }
    const stickLength = Math.hypot(moveX, moveZ);
    if (this.hero === 'Caputo' && movePressed && this.pounceReady && this.pounceRest <= 0) {
      // The way the stick points, or the way he faces.
      const aimX = stickLength > 0.01 ? moveX / stickLength : Math.sin(this.facing);
      const aimZ = stickLength > 0.01 ? moveZ / stickLength : Math.cos(this.facing);
      this.vx = aimX * MOVE.pounceSpeed;
      this.vz = aimZ * MOVE.pounceSpeed;
      this.vy = this.grounded ? MOVE.pounceHop : 0;
      this.facing = Math.atan2(aimX, aimZ);
      this.leaping = true;
      this.leapClock = 0;
      this.grounded = false;
      this.groundId = null;
      this.coyote = 0;
      this.canCutJump = false;
      this.pouncing = MOVE.pounceTime;
      this.pounceRest = MOVE.pounceRest;
      this.pounceReady = false;
      this.movesUsed += 1;
      this.events.push({ type: 'pounce' });
    }

    // Caputo is a long animal on four legs: on the ground he comes round in an arc, and goes the way he faces.
    const cat = this.hero === 'Caputo';
    const pouncing = this.pouncing > 0;
    if (this.leapClock !== null) this.leapClock += dt;
    // A leap loses its extra speed evenly, from the push to the landing.
    const flying = Math.hypot(this.vx, this.vz);
    if (flying <= MOVE.walkSpeed) this.leaping = false;
    const eased = Math.max(MOVE.walkSpeed, flying - MOVE.pounceSlowing * dt);
    if (pouncing) {
      // The burst holds its direction, whatever the stick does.
      this.pouncing = Math.max(0, this.pouncing - dt);
      if (this.leaping) {
        this.vx *= eased / flying;
        this.vz *= eased / flying;
      }
      if (this.pouncing === 0) this.vy = Math.min(this.vy, MOVE.pounceExitRise);
    } else if (!this.grounded && (this.thrown || (this.knocked && stickLength < 0.01))) {
      // Thrown by a hit, with the stick let go: nothing slows the throw until
      // the hero lands, so it carries clear of whatever did the hurting.
    } else {
      // Speed up or slow down toward the speed the stick asks for.
      const speed = Math.hypot(this.vx, this.vz);
      let wantX = moveX * MOVE.walkSpeed;
      let wantZ = moveZ * MOVE.walkSpeed;
      let accel: number = this.grounded ? MOVE.groundAccel : MOVE.airAccel;
      if (this.rolling) {
        // A roll heads the way the stick points; with the stick let go it
        // keeps going the way he is moving, or the way he faces.
        let aimX = Math.sin(this.facing);
        let aimZ = Math.cos(this.facing);
        if (stickLength > 0.01) {
          aimX = moveX / stickLength;
          aimZ = moveZ / stickLength;
        } else if (speed > 0.5) {
          aimX = this.vx / speed;
          aimZ = this.vz / speed;
        }
        wantX = aimX * MOVE.rollSpeed;
        wantZ = aimZ * MOVE.rollSpeed;
        // Up to walking speed he gets going as fast as ever; the extra comes slower.
        if (speed >= MOVE.walkSpeed) accel = this.grounded ? MOVE.rollAccel : MOVE.rollAirAccel;
      }
      // The jump assist (Easy and Normal): a jump aimed roughly at a small piece or a rope steers onto it.
      if (this.assisting && level.jumpAssist && !this.grounded) {
        const steer = steerJump({ x: this.x, y: this.y, z: this.z, vy: this.vy, hang: HANG[this.hero] }, { x: wantX, z: wantZ }, level, this.ropes, this.lastRope, this.assistTarget, level.jumpAssist);
        this.assistTarget = steer.target;
        wantX = steer.want.x;
        wantZ = steer.want.z;
      }
      if (this.leaping && !this.grounded) {
        // Flying on after the burst: the stick steers the leap, and letting go or pulling back gathers him in.
        if (wantX * this.vx + wantZ * this.vz > 0.3 * flying * MOVE.walkSpeed) {
          const wanted = Math.hypot(wantX, wantZ);
          wantX *= eased / wanted;
          wantZ *= eased / wanted;
        } else accel = MOVE.pounceBrake;
      } else if (cat && this.grounded && stickLength > 0.01) {
        const way = Math.atan2(wantX, wantZ);
        this.facing = comeRound(this.facing, way, turnRate(speed, MOVE.walkSpeed) * dt);
        const pace = paceThroughTurn(Math.hypot(wantX, wantZ), angleBetween(this.facing, way));
        wantX = Math.sin(this.facing) * pace;
        wantZ = Math.cos(this.facing) * pace;
      }
      const change = accel * dt;
      const gapX = wantX - this.vx;
      const gapZ = wantZ - this.vz;
      const gap = Math.hypot(gapX, gapZ);
      if (gap <= change) {
        this.vx = wantX;
        this.vz = wantZ;
      } else {
        this.vx += (gapX / gap) * change;
        this.vz += (gapZ / gap) * change;
      }
    }
    if (Math.hypot(this.vx, this.vz) > 0.5) {
      if (!cat) this.facing = Math.atan2(this.vx, this.vz);
      // In the air he comes round to the way he is flying. Thrown by a hit, he goes backward and still faces what hit him.
      else if (!this.grounded && !this.knocked) this.facing = comeRound(this.facing, Math.atan2(this.vx, this.vz), CAT.turnAir * dt);
    }

    // Jump: from the ground, or within a moment of walking off an edge.
    if (this.grounded) this.coyote = level.coyoteTime;
    if (this.buffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vy = MOVE.jumpSpeed;
      this.grounded = false;
      this.groundId = null;
      this.coyote = 0;
      this.buffer = 0;
      this.canCutJump = true;
      this.assisting = true;
      this.events.push({ type: 'jump' });
    }
    this.coyote = Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);

    // Letting go of Jump on the way up makes a shorter hop.
    if (this.canCutJump && !jumpHeld && this.vy > MOVE.jumpCutSpeed) {
      this.vy = MOVE.jumpCutSpeed;
      this.canCutJump = false;
    }
    if (this.vy <= 0) this.canCutJump = false;

    // Nothing pulls a pounce down while the burst lasts.
    if (!pouncing) this.vy = Math.max(this.vy - MOVE.gravity * dt, -MOVE.maxFallSpeed);

    // Move sideways, then get pushed back out of anything solid at body height.
    let nextX = this.x + this.vx * dt;
    let nextZ = this.z + this.vz * dt;
    // His head and rump first; his middle has the last word, so he is never inside anything.
    if (cat) {
      const stance = { y: this.y, bodyHeight: this.bodyHeight, facing: this.facing, grounded: this.grounded, ledgeHelp: level.ledgeHelp, footRadius: MOVE.footRadius };
      ({ x: nextX, z: nextZ } = keepBodyClear(level.solids, stance, nextX, nextZ));
    }
    for (const s of level.solids) {
      if (s.gone) continue;
      // A tilted top is measured at the nearest point of it.
      const top = s.slopeZ ? topAt(s, nextX, nextZ) : s.top;
      const feetWellBelowTop = this.y < top - level.ledgeHelp - EPSILON;
      const headAboveUnderside = this.y + this.bodyHeight > s.bottom + (top - s.top) + EPSILON;
      if (!feetWellBelowTop || !headAboveUnderside) continue;
      const out = pushOutside(s, nextX, nextZ, MOVE.bodyRadius);
      if (out) {
        nextX = out.x;
        nextZ = out.z;
      }
    }
    // A reef is a wall in the air too: nobody jumps over it, or lands on it.
    if (level.pillars) ({ x: nextX, z: nextZ } = slideRound(wallsAt(level.pillars, this.y), this.x, this.z, nextX, nextZ, MOVE.bodyRadius));

    // Move up or down.
    const wasGrounded = this.grounded;
    let nextY = this.y + this.vy * dt;
    this.grounded = false;
    this.groundId = null;
    if (this.vy <= 0) {
      const ground = this.landingSurface(nextX, nextZ, previousY, nextY, wasGrounded ? standingOn?.id ?? null : null);
      if (ground) {
        nextY = topAt(ground, nextX, nextZ);
        if (ground.bounce) {
          this.vy = ground.bounce;
          this.coyote = 0;
          this.canCutJump = false;
          // A bounce is not a jump: the assist does not steer it back onto the mushroom.
          this.assisting = false;
          this.assistTarget = null;
          this.events.push({ type: 'bounce', solidId: ground.id });
        } else {
          this.vy = 0;
          this.grounded = true;
          this.groundId = ground.id;
          if (!wasGrounded) this.events.push(this.leapClock === null ? { type: 'land' } : { type: 'land', heavy: true });
          this.reachSafe(ground);
        }
      }
    } else {
      // Rising: stop at the underside of anything overhead.
      for (const s of level.solids) {
        if (s.gone) continue;
        const bottom = s.bottom + (topAt(s, nextX, nextZ) - s.top);
        const headWasBelow = previousY + this.bodyHeight <= bottom + EPSILON;
        const headNowInside = nextY + this.bodyHeight > bottom;
        if (headWasBelow && headNowInside && touchesFromAbove(s, nextX, nextZ, MOVE.bodyRadius)) {
          nextY = bottom - this.bodyHeight;
          this.vy = 0;
        }
      }
    }
    this.x = nextX;
    this.y = nextY;
    this.z = nextZ;
    this.enterWater();
    }

    // The leap is over once he is down, thrown, off a mushroom, on a rope or in the water.
    if (this.grounded || this.knocked || this.swinging || this.swimming || this.events.some((event) => event.type === 'bounce')) this.leapClock = null;
    if (this.complete) return;

    this.useAbility(frozen, Boolean(input.attack), dt);

    // The enemies move, and anything they touch is settled.
    for (const enemy of this.enemies) {
      // A crocodile is the one enemy that reaches a swimmer whose head is under.
      const canBeHurt = this.protectedFor <= 0 && this.hearts > 0 && (!this.under || enemy.kind === 'crocodile');
      const outcome = stepEnemy(enemy, this, MOVE.bodyRadius, previousY, this.tuning, canBeHurt, dt);
      for (const phase of outcome.entered) this.events.push({ type: 'enemy', id: enemy.spot.id, kind: enemy.kind, phase });
      if (outcome.struck) {
        if (enemy.phase === 'defeated') this.beaten += 1;
        this.events.push({ type: 'strike', id: enemy.spot.id, kind: enemy.kind, how: outcome.struck, left: enemy.hits });
        // A pounce or a landing bounces the hero up off it, ready to pounce again.
        if (outcome.struck !== 'roll') {
          if (this.pouncing > 0) {
            const speed = Math.hypot(this.vx, this.vz);
            if (speed > MOVE.pounceExitSpeed) {
              this.vx *= MOVE.pounceExitSpeed / speed;
              this.vz *= MOVE.pounceExitSpeed / speed;
            }
          }
          this.vy = ENEMY.rebound;
          this.pouncing = 0;
          this.pounceReady = true;
          this.pounceRest = 0.12;
          this.leapClock = null;
          this.grounded = false;
          this.groundId = null;
          this.coyote = 0;
          this.canCutJump = false;
        }
        this.protectedFor = Math.max(this.protectedFor, ENEMY.strikeProtection);
      } else if (outcome.hurt && this.hurt(enemy.x, enemy.z)) {
        // `hurt` reports itself next step; say it now too, so nothing waits a step.
        this.events.push(...this.pending);
        this.pending = [];
      }
    }

    // The boss moves, and anything it touches is settled.
    const { boss } = this;
    if (boss) {
      const id = boss.spot.id;
      const sidekicks = this.enemies.filter((enemy) => enemy.spot.sidekickOf === id);
      const canBeHurt = this.protectedFor <= 0 && this.hearts > 0 && !this.under;
      const outcome = stepBoss(boss, this, MOVE.bodyRadius, previousY, canBeHurt, level.ledgeHelp, sidekicks, dt);
      if (outcome.began) this.events.push({ type: 'boss', id, what: 'begin' });
      for (const phase of outcome.entered) this.events.push({ type: 'boss', id, what: 'phase', phase, attack: boss.attack });
      if (outcome.called) {
        sidekicks.forEach((sidekick, i) => callSidekick(sidekick, i * 0.7));
        this.events.push({ type: 'boss', id, what: 'call' });
      }
      if (outcome.struck || outcome.blocked) {
        if (outcome.struck) this.events.push({ type: 'boss', id, what: 'hit', how: outcome.struck, left: boss.health });
        else this.events.push({ type: 'boss', id, what: 'blocked' });
        // A pounce or a landing bounces the hero up off it, ready to pounce again.
        if (outcome.struck !== 'roll') {
          if (this.pouncing > 0) {
            const speed = Math.hypot(this.vx, this.vz);
            if (speed > MOVE.pounceExitSpeed) {
              this.vx *= MOVE.pounceExitSpeed / speed;
              this.vz *= MOVE.pounceExitSpeed / speed;
            }
          }
          this.vy = BOSS.rebound;
          if (outcome.blocked) {
            // Bounced off its guard: thrown clear of it, so the hero does not come straight back down on its head.
            const awayX = this.x - boss.x;
            const awayZ = this.z - boss.z;
            const away = Math.hypot(awayX, awayZ);
            const out = away > 0.05 ? { x: awayX / away, z: awayZ / away } : { x: Math.sin(this.facing + Math.PI), z: Math.cos(this.facing + Math.PI) };
            this.vx = out.x * BOSS.bounceOff;
            this.vz = out.z * BOSS.bounceOff;
            this.knocked = true;
          }
          this.pouncing = 0;
          this.pounceReady = true;
          this.pounceRest = 0.12;
          this.leapClock = null;
          this.grounded = false;
          this.groundId = null;
          this.coyote = 0;
          this.canCutJump = false;
        }
        this.protectedFor = Math.max(this.protectedFor, BOSS.strikeProtection);
        if (boss.phase === 'defeated') {
          this.beaten += 1;
          this.protectedFor = Math.max(this.protectedFor, BOSS.victoryProtection);
          for (const sidekick of sidekicks) dismissSidekick(sidekick);
          this.events.push({ type: 'boss', id, what: 'beaten' });
        }
      } else if (outcome.hurt && this.hurt(outcome.hurt.x, outcome.hurt.z)) {
        this.events.push(...this.pending);
        this.pending = [];
      }
      if (outcome.stage !== undefined) this.events.push({ type: 'boss', id, what: 'stage', stage: outcome.stage });
    }

    this.pikeStep(previousY, dt);
    if (this.rescue) {
      const freed = !this.pike || this.pike.phase === 'beaten';
      for (const phase of stepRescue(this.rescue, freed, this, dt)) this.events.push({ type: 'rescue', what: 'phase', phase });
    }

    // The goal: touch the golden leaf. A level with a boss keeps it out of reach until the boss is beaten.
    const { leaf } = level;
    const middleY = this.y + this.bodyHeight / 2;
    // Huckleberries and hidden leaves: touched, they are picked up, and stay so.
    if (level.pickups && this.collected.size < level.pickups.length) {
      for (const pickup of level.pickups) {
        if (this.collected.has(pickup.id) || !touchesPickup(pickup, this.x, middleY, this.z)) continue;
        this.collected.add(pickup.id);
        const found = pickup.kind === 'berry' ? (this.berries += 1) : (this.leaves += 1);
        this.events.push({ type: 'pickup', id: pickup.id, kind: pickup.kind, found });
      }
    }
    const reach = leaf.radius + MOVE.bodyRadius;
    const distanceSquared = (this.x - leaf.x) ** 2 + (middleY - leaf.y) ** 2 + (this.z - leaf.z) ** 2;
    // A ride ends at the finish line, however far to the side of the leaf the hero crosses it.
    const finished = this.ride && level.hill ? -this.z >= level.hill.plan.finish : distanceSquared <= reach * reach;
    if (finished && this.goalOpen) {
      this.complete = true;
      // Reaching the leaf and whoever waits beside it is one moment.
      if (this.rescue) {
        completeRescue(this.rescue);
        this.events.push({ type: 'rescue', what: 'rescued', name: this.rescue.spot.name });
      }
      this.events.push({ type: 'goal' });
      return;
    }

    // A fall: back to the last safe bank, with the hearts the hero had.
    if (this.ride && level.hill ? this.buried || lost(this, level.hill) : this.y < level.fallY) {
      this.falls += 1;
      this.buried = false;
      this.events.push({ type: 'fall' });
      this.toSafeSpot();
      return;
    }

    // Out of hearts: a moment down, then back to the last safe bank with all of them.
    if (this.fainting > 0) {
      this.fainting = Math.max(0, this.fainting - dt);
      if (this.fainting === 0) this.toSafeSpot();
    }
  }

  /**
   * Before the fishing steps: the monster pike is among the fish while it circles its log, where the
   * pike is, so a cast at its shadow can hook it. Once a lure has its eye, the fishing moves it.
   */
  private monsterBefore(): void {
    const { pike, fishing } = this;
    const spot = this.level.fishing;
    if (!pike || !fishing || !spot) return;
    // While it is fought every other fish hides, on the line and in the water.
    fishing.scatter = pikeFighting(pike);
    const there = monsterOf(fishing);
    const wanted = (pike.phase === 'lurking' && pike.sulk <= 0) || pike.phase === 'hooked';
    if (!wanted) {
      if (there) setMonster(fishing, null);
      return;
    }
    const out = (pike.x - spot.x) * spot.ahead.x + (pike.z - spot.z) * spot.ahead.z;
    const side = (pike.x - spot.x) * -spot.ahead.z + (pike.z - spot.z) * spot.ahead.x;
    if (!there) setMonster(fishing, this.monsterNumbers, out, side);
    else if (there.mood === 'idle') {
      there.out = out;
      there.across = side;
    }
    // Which way it faces, as the fishing sees it: it takes only a lure in front of its nose.
    const fish = monsterOf(fishing);
    if (fish && fish.mood === 'idle') {
      const [sin, cos] = [Math.sin(pike.facing), Math.cos(pike.facing)];
      fish.heading = Math.atan2(sin * -spot.ahead.z + cos * spot.ahead.x, sin * spot.ahead.x + cos * spot.ahead.z);
    }
  }

  /** After the fishing has stepped: what it did with the monster on the line is the pike's doing too. */
  private monsterAfter(): void {
    const { pike, fishing } = this;
    const spot = this.level.fishing;
    if (!pike || !fishing || !spot) return;
    const id = pike.spot.id;
    const fish = monsterOf(fishing);
    const onLine = fishing.phase === 'hooked' && fishing.taker === MONSTER_ID;
    for (const event of this.events) {
      if (event.type !== 'fishing') continue;
      // Frightened off, it goes about its rounds and takes no lure for a moment.
      if (event.what === 'spooked') pike.sulk = PIKE.sulk;
      if (event.what === 'hooked' && onLine && pike.phase === 'lurking') {
        hookPike(pike);
        // Whoever it scares runs off for good: nothing else stacks on the fight, or on the way back from it.
        for (const enemy of this.enemies) if (pike.spot.scares?.includes(enemy.spot.id) && enemy.phase !== 'defeated') dismissSidekick(enemy);
        this.events.push({ type: 'pike', id, what: 'hooked' });
      } else if (event.what === 'pip' && pike.phase === 'hooked') {
        pike.health = Math.max(1, pike.health - 1);
        this.events.push({ type: 'pike', id, what: 'hit', how: 'line', left: pike.health });
      } else if (event.what === 'dragged' && pike.phase === 'hooked') {
        // Off the jetty and out over the water, whatever the stick says.
        dragPike(pike);
        this.vx = pike.spot.ahead.x * PIKE.dragOut;
        this.vz = pike.spot.ahead.z * PIKE.dragOut;
        this.vy = PIKE.dragUp;
        this.grounded = false;
        this.groundId = null;
        this.coyote = 0;
        this.buffer = 0;
        this.canCutJump = false;
        this.rolling = false;
        this.knocked = true;
        this.thrown = true;
        this.events.push({ type: 'pike', id, what: 'dragged' });
      }
    }
    // Off the line any other way (it snapped, it ran out, the hero was hurt or left the spot): it is away, at full health.
    if (pike.phase === 'hooked' && !onLine) {
      const healed = resetPike(pike);
      const told = this.events.some((event) => event.type === 'fishing' && (event.what === 'snapped' || event.what === 'thrown'));
      this.events.push({ type: 'pike', id, what: 'away', told }, { type: 'pike', id, what: 'reset', healed });
    }
    // The fishing moves it while a lure has its eye or it is on the line.
    pike.led = Boolean(fish && fish.mood !== 'idle' && fish.mood !== 'fighting');
    if (pike.led && fish) {
      const at = fishingPoint(spot, fish.out, fish.across);
      pike.x = at.x;
      pike.z = at.z;
      const alongX = spot.ahead.x * Math.cos(fish.heading) - spot.ahead.z * Math.sin(fish.heading);
      const alongZ = spot.ahead.z * Math.cos(fish.heading) + spot.ahead.x * Math.sin(fish.heading);
      pike.facing = Math.atan2(alongX, alongZ);
      if (pike.phase === 'hooked') pike.y = Math.min(pike.spot.surface - PIKE.chargeDepth, pike.y + PIKE.rise * STEP);
    }
  }

  /** The monster pike moves, and anything it touches is settled. */
  private pikeStep(previousY: number, dt: number): void {
    const { pike } = this;
    if (!pike) return;
    const id = pike.spot.id;
    // A level with no fishing step has nothing to hook it with; one hurt on the spot drops the line (see `hurt`).
    if (pike.phase === 'hooked' && !(this.fishing?.phase === 'hooked' && this.fishing.taker === MONSTER_ID)) {
      const healed = resetPike(pike);
      this.events.push({ type: 'pike', id, what: 'away', told: false }, { type: 'pike', id, what: 'reset', healed });
    }
    const log = this.level.solids.find((s) => s.id === pike.spot.log) ?? null;
    const sees: PikeSees = this.swimming && this.waterId === pike.spot.water ? 'water' : this.grounded && this.groundId === pike.spot.log ? 'log' : 'away';
    const canBeHurt = this.protectedFor <= 0 && this.hearts > 0;
    const outcome = stepPike(pike, this, sees, log, MOVE.bodyRadius, previousY, canBeHurt, dt);
    for (const phase of outcome.entered) if (phase !== 'beaten') this.events.push({ type: 'pike', id, what: 'phase', phase });
    if (outcome.struck || outcome.blocked) {
      if (outcome.struck) this.events.push({ type: 'pike', id, what: 'hit', how: outcome.struck, left: pike.health });
      else this.events.push({ type: 'pike', id, what: 'blocked' });
      // A pounce or a landing bounces the hero up off it, ready to pounce again.
      if (outcome.struck !== 'roll') {
        if (this.pouncing > 0) {
          const speed = Math.hypot(this.vx, this.vz);
          if (speed > MOVE.pounceExitSpeed) {
            this.vx *= MOVE.pounceExitSpeed / speed;
            this.vz *= MOVE.pounceExitSpeed / speed;
          }
        }
        this.vy = PIKE.rebound;
        if (outcome.blocked) {
          const awayX = this.x - pike.x;
          const awayZ = this.z - pike.z;
          const away = Math.hypot(awayX, awayZ);
          const out = away > 0.05 ? { x: awayX / away, z: awayZ / away } : { x: Math.sin(this.facing + Math.PI), z: Math.cos(this.facing + Math.PI) };
          this.vx = out.x * PIKE.bounceOff;
          this.vz = out.z * PIKE.bounceOff;
          this.knocked = true;
        }
        this.pouncing = 0;
        this.pounceReady = true;
        this.pounceRest = 0.12;
        this.grounded = false;
        this.groundId = null;
        this.swimming = false;
        this.waterId = null;
        this.under = false;
        this.coyote = 0;
        this.canCutJump = false;
      }
      this.protectedFor = Math.max(this.protectedFor, PIKE.strikeProtection);
      if (pike.phase === 'beaten') this.pikeBeaten();
    } else if (outcome.hurt && this.hurt(outcome.hurt.x, outcome.hurt.z)) {
      this.events.push(...this.pending);
      this.pending = [];
    } else if (outcome.glanced) this.events.push({ type: 'pike', id, what: 'glanced' });
  }

  private pikeBeaten(): void {
    if (!this.pike) return;
    this.beaten += 1;
    this.protectedFor = Math.max(this.protectedFor, PIKE.victoryProtection);
    this.events.push({ type: 'pike', id: this.pike.spot.id, what: 'beaten' });
  }

  /** Everything the new button could be sent at right now: enemies in plain view, a boss in its fight, the pike while it is up. */
  private abilityTargets(): AbilityTarget[] {
    const targets: AbilityTarget[] = [];
    for (const enemy of this.enemies) {
      if (!canBeStruck(enemy)) continue;
      const body = enemyBody(enemy);
      targets.push({ key: `enemy:${enemy.spot.id}`, x: enemy.x, y: (body.bottom + body.top) / 2, z: enemy.z, radius: body.radius });
    }
    const { boss, pike } = this;
    if (boss && bossFighting(boss)) targets.push({ key: 'boss', x: boss.x, y: boss.y + boss.spot.height / 2, z: boss.z, radius: boss.spot.radius });
    if (pike && pikeUp(pike)) targets.push({ key: 'pike', x: pike.x, y: pike.y, z: pike.z, radius: PIKE.radius });
    for (const sled of this.course?.sledders ?? []) if (sledUp(sled)) targets.push({ key: `sled:${sled.spot.id}`, x: sled.x, y: sled.y + 0.8, z: sled.z, radius: 0.7 });
    return targets;
  }

  /** The new button: Walblum's kick, Claw Slash (see ability.ts). What it reaches is struck as a landing on top would strike it. */
  private useAbility(frozen: boolean, held: boolean, dt: number): void {
    const state = this.ability;
    if (!state) return;
    const free = !frozen && !this.swimming && this.climbing <= 0 && !this.swinging && (!this.fishing || this.fishing.phase === 'off');
    const pressed = held && !state.held && free;
    state.held = held;
    const how = ABILITY_STRIKE[this.hero];
    for (const event of stepAbility(state, this, pressed, this.abilityTargets(), dt, this.ride ? { x: this.vx * dt, y: this.vy * dt, z: this.vz * dt } : null)) {
      this.events.push({ type: 'ability', ...event });
      if (event.what !== 'reach') continue;
      const { x: alongX, z: alongZ } = state.heading;
      const { boss, pike } = this;
      if (event.target === 'boss' && boss) {
        const id = boss.spot.id;
        if (strikeBoss(boss, alongX, alongZ) === 'blocked') {
          this.events.push({ type: 'boss', id, what: 'blocked' });
          continue;
        }
        this.events.push({ type: 'boss', id, what: 'hit', how, left: boss.health });
        if (boss.phase === 'defeated') {
          this.beaten += 1;
          this.protectedFor = Math.max(this.protectedFor, BOSS.victoryProtection);
          for (const sidekick of this.enemies) if (sidekick.spot.sidekickOf === id) dismissSidekick(sidekick);
          this.events.push({ type: 'boss', id, what: 'beaten' });
        } else this.events.push({ type: 'boss', id, what: 'phase', phase: boss.phase, attack: boss.attack });
      } else if (event.target === 'pike' && pike) {
        const id = pike.spot.id;
        const phase = strikePike(pike, alongX, alongZ);
        if (!phase) {
          this.events.push({ type: 'pike', id, what: 'blocked' });
          continue;
        }
        this.events.push({ type: 'pike', id, what: 'hit', how, left: pike.health });
        if (phase === 'beaten') this.pikeBeaten();
        else this.events.push({ type: 'pike', id, what: 'phase', phase });
      } else if (event.target.startsWith('sled:')) {
        const sled = this.course?.sledders.find((each) => `sled:${each.spot.id}` === event.target);
        if (!sled || !this.ride) continue;
        strikeSled(sled, this.ride, this);
        this.events.push({ type: 'course', what: 'sled', id: sled.spot.id, did: 'beaten' });
      } else {
        const enemy = this.enemies.find((each) => `enemy:${each.spot.id}` === event.target);
        const phase = enemy ? strikeEnemy(enemy, alongX, alongZ) : null;
        if (!enemy || !phase) continue;
        if (phase === 'defeated') this.beaten += 1;
        this.events.push({ type: 'enemy', id: enemy.spot.id, kind: enemy.kind, phase }, { type: 'strike', id: enemy.spot.id, kind: enemy.kind, how, left: enemy.hits });
      }
    }
  }

  /** One step of riding the level's hill (see ride.ts), and what a tree or a missed trick costs. */
  private rideOn(moveX: number, moveZ: number, jumpPressed: boolean, moveHeld: boolean, frozen: boolean, dt: number): void {
    const { ride } = this;
    const { hill } = this.level;
    if (!ride || !hill) return;
    const input = { steer: moveX, lean: moveZ, jumpPressed, move: moveHeld, movePressed: moveHeld && !this.moveWasHeld };
    const before = -this.z;
    ride.holds = this.level.course && this.grounded && onIce(this.level.course, this.x, this.z) ? ICE_HOLDS : 1;
    // A hit takes a rider's buttons for as long as the tumble lasts, not their speed: only a fall or fainting stops them.
    for (const event of stepRide(ride, this, hill, input, this.returning > 0, this.complete || this.fainting > 0, dt)) {
      if (event.what === 'jump') this.events.push({ type: 'jump' });
      else if (event.what === 'spring') {
        this.movesUsed += 1;
        this.events.push({ type: 'pounce' });
      } else if (event.what === 'land') this.events.push(event.hard > 13 ? { type: 'land', heavy: true } : { type: 'land' });
      else {
        this.events.push({ type: 'ride', ...event });
        if (event.what === 'tree') this.hitTree(event.tree.x, event.tree.z, event);
        // A trick that lands wrong is a tumble; on Hard it costs a heart as well.
        else if (event.what === 'crash') {
          if (ride.numbers.landing === 'line-up') this.crashed(this.x, this.z);
          tumble(ride, this);
        }
      }
    }
    if (this.course && this.level.course) this.meet(this.course, before, frozen, dt);
    if (this.slide && this.level.slide) {
      const { spot, numbers } = this.level.slide;
      const safe = frozen || this.complete || this.fainting > 0 || this.returning > 0;
      for (const event of stepSlide(this.slide, spot, numbers, ride.numbers.top, -this.z, safe, dt)) {
        this.events.push({ type: 'slide', ...event });
        if (event.what === 'caught') this.buried = true;
      }
    }
    this.rolling = false;
    // Riding past a line of flags makes it the place a fall goes back to.
    const { flags } = hill.plan;
    const next = ride.flag + 1;
    if (next < flags.length && -this.z >= flags[next] && this.grounded && !frozen) {
      ride.flag = next;
      const z = -flags[next];
      const x = hill.sideAt(-z, this.x).middle(-z);
      this.safeSpot = { x, y: hill.ground(x, z), z, id: `flag-${next + 1}` };
      this.events.push({ type: 'safe', solidId: `flag-${next + 1}` });
    }
  }

  /** A rider has hit a tree: turned aside on every difficulty, and down with a heart gone on Normal and Hard. */
  private hitTree(x: number, z: number, event: Extract<RideEvent, { what: 'tree' }>): void {
    const { ride } = this;
    if (!ride) return;
    offTree(ride, this, event.tree);
    if (ride.numbers.tree === 'bump' || !this.crashed(x, z)) return;
    tumble(ride, this);
  }

  /** One step of what there is on the way down (see course.ts), and what running into it costs. */
  private meet(course: CourseState, before: number, frozen: boolean, dt: number): void {
    const { ride } = this;
    const { hill } = this.level;
    if (!ride || !hill || !this.level.course) return;
    const rams = ride.tucked || ride.springing;
    for (const event of stepCourse(course, this.level.course, ride, this, hill, before, rams, frozen || this.complete || this.fainting > 0, dt)) {
      this.events.push({ type: 'course', ...event });
      const runsInto = event.what === 'log' || (event.what === 'sled' && event.did === 'bumped');
      if (!runsInto && !(event.what === 'snowball' && event.did === 'hit')) continue;
      const { tree } = ride.numbers;
      // A log or a marmot costs what a tree does, and throws the hero over the top of it. A snowball only slows, short of Hard.
      const keeps = runsInto ? { bump: 0.6, tumble: 0.4, stop: 0.25 }[tree] : { bump: 0.8, tumble: 0.65, stop: 0.4 }[tree];
      this.vx *= keeps;
      this.vz *= keeps;
      if (event.what === 'log') {
        this.vy = Math.max(this.vy, 3.2);
        this.grounded = false;
      }
      if (tree === 'bump' || !this.crashed(this.x, this.z)) continue;
      if (runsInto || tree === 'stop') tumble(ride, this);
    }
  }

  /** Costs a rider a heart without throwing them: the ride says what a crash does to their speed. False while nothing can hurt them. */
  private crashed(x: number, z: number): boolean {
    const { vx, vy, vz, grounded } = this;
    if (!this.hurt(x, z)) return false;
    Object.assign(this, { vx, vy, vz, grounded });
    this.stunned = 0;
    this.knocked = false;
    // `hurt` reports itself next step; say it now, so nothing waits a step.
    this.events.push(...this.pending);
    this.pending = [];
    return true;
  }

  /** Standing on a safe solid makes it the place a fall returns the hero to. */
  private reachSafe(ground: Solid): void {
    if (ground.safe && this.safeSpot.id !== ground.id) {
      this.safeSpot = { x: ground.safeAt?.x ?? ground.x, y: ground.top, z: ground.safeAt?.z ?? ground.z, id: ground.id };
      this.events.push({ type: 'safe', solidId: ground.id });
    }
  }

  /** One step on a rope: the hero hangs from its end as it swings, and Jump lets go (see rope.ts). */
  private swingOn(state: RopeState, letGoNow: boolean, dt: number): void {
    stepHeld(state, dt);
    const hand = handOf(state);
    const speed = handSpeed(state);
    const slip = Math.exp(-ROPE.slide * dt);
    this.ropeSlip = { x: this.ropeSlip.x * slip, y: this.ropeSlip.y * slip, z: this.ropeSlip.z * slip };
    this.x = hand.x + this.ropeSlip.x;
    this.y = hand.y - HANG[this.hero] + this.ropeSlip.y;
    this.z = hand.z + this.ropeSlip.z;
    this.vx = speed.x;
    this.vy = speed.y;
    this.vz = speed.z;
    this.grounded = false;
    this.groundId = null;
    this.coyote = 0;
    this.canCutJump = false;
    this.facing = Math.atan2(state.rope.ahead.x, state.rope.ahead.z);
    if (!letGoNow) return;
    const landing = this.level.solids.find((s) => s.id === state.rope.to);
    const away = letGo(state, this, landing, Boolean(this.level.ropeHelp));
    this.vx = away.x;
    this.vy = away.y;
    this.vz = away.z;
    // The flight carries on its own unless the player steers; a throw with help cannot be steered at all.
    this.knocked = true;
    this.thrown = away.thrown;
    this.buffer = 0;
    this.swinging = null;
    this.lastRope = state.rope.id;
    this.assisting = !away.thrown;
    this.events.push({ type: 'rope', id: state.rope.id, what: 'release' });
  }

  /** Underwater because the player dived, not in the plunge of a jump into the water, which bobs back up by itself. */
  get diving(): boolean {
    return this.swimming && this.under && this.dived;
  }

  /** Dropped into deep water: from now on the hero swims. */
  private enterWater(): void {
    if (this.grounded) return;
    const water = waterAt(this.level.water, this.x, this.z);
    if (!water || !inWater(water, this.y)) return;
    this.swimming = true;
    this.waterId = water.id;
    this.sunk = 0;
    this.dived = false;
    this.rolling = false;
    this.pouncing = 0;
    this.knocked = false;
    this.canCutJump = false;
    this.coyote = 0;
    this.events.push({ type: 'splash', waterId: water.id, speed: Math.max(0, -this.vy) });
  }

  /** One step in the water: swimming, diving, coming up, breath, and climbing out (see swim.ts). */
  private swim(moveX: number, moveZ: number, jumpHeld: boolean, moveHeld: boolean, dt: number): void {
    // Climbing out: up over the edge, then onto it, with the controls taken for the moment it lasts.
    if (this.climbing > 0 && this.climb) {
      const c = this.climb;
      this.climbing = Math.max(0, this.climbing - dt);
      const t = 1 - this.climbing / SWIM.climbTime;
      // Up first, then across.
      const up = Math.min(1, t / 0.6);
      const across = Math.max(0, (t - 0.35) / 0.65);
      this.x = c.fromX + (c.x - c.fromX) * across;
      this.z = c.fromZ + (c.z - c.fromZ) * across;
      this.y = c.fromY + (c.y + 0.25 * Math.sin(Math.PI * Math.min(1, t)) - c.fromY) * up * (2 - up);
      this.vx = 0;
      this.vy = 0;
      this.vz = 0;
      if (this.climbing === 0) {
        const solid = this.level.solids.find((s) => s.id === c.solidId);
        this.x = c.x;
        this.z = c.z;
        this.y = solid ? topAt(solid, c.x, c.z) : c.y;
        this.climb = null;
        this.grounded = true;
        this.groundId = c.solidId;
        this.events.push({ type: 'land' });
        if (solid) this.reachSafe(solid);
      }
      return;
    }
    const water = this.water;
    if (!water) {
      this.swimming = false;
      this.waterId = null;
      this.under = false;
      return;
    }
    const floatY = water.surface - SWIM.float;
    const stick = Math.hypot(moveX, moveZ);

    // Climb out: Jump at the surface, next to something low enough to reach. Holding it while swimming up to the edge does too.
    if (!this.under && (this.buffer > 0 || jumpHeld)) {
      const aim = stick > 0.2 ? { x: moveX / stick, z: moveZ / stick } : null;
      const edge = climbOut(this.level.solids, water, this.x, this.z, aim);
      if (edge) {
        this.buffer = 0;
        this.startClimb(edge.solid, edge.x, edge.z);
        return;
      }
    }
    this.buffer = 0;

    // Across: the way the stick points, slower than on land.
    const top = this.under ? SWIM.underSpeed : SWIM.surfaceSpeed * (inWeeds(water, this.x, this.z) ? SWIM.weedSlow : 1);
    const wantX = moveX * top;
    const wantZ = moveZ * top;
    const change = SWIM.accel * dt;
    const gapX = wantX - this.vx;
    const gapZ = wantZ - this.vz;
    const gap = Math.hypot(gapX, gapZ);
    if (gap <= change) {
      this.vx = wantX;
      this.vz = wantZ;
    } else {
      this.vx += (gapX / gap) * change;
      this.vz += (gapZ / gap) * change;
    }
    if (Math.hypot(this.vx, this.vz) > 0.5) this.facing = Math.atan2(this.vx, this.vz);

    // Up and down: the move button dives, Jump swims up, and with neither the swimmer drifts up to float.
    const atSurface = this.y >= floatY - 0.05;
    let wantVy: number;
    if (moveHeld) wantVy = -SWIM.diveSpeed;
    else if (atSurface) wantVy = Math.max(-2, Math.min(3, (floatY - this.y) * 6));
    else wantVy = jumpHeld ? SWIM.upSpeed : SWIM.driftUp;
    // Water is thick: speed comes to what is asked smoothly, and a plunge from a height is slowed hard.
    const rate = this.vy < wantVy - 4 ? SWIM.plungeDrag : SWIM.verticalAccel / 2;
    this.vy = wantVy + (this.vy - wantVy) * Math.exp(-rate * dt);

    let nextX = this.x + this.vx * dt;
    let nextZ = this.z + this.vz * dt;
    let nextY = this.y + this.vy * dt;
    // Never up out of the water: the swimmer floats at the surface.
    if (nextY > floatY && this.vy > 0) {
      nextY = floatY;
      this.vy = 0;
    }
    if (nextY < water.floor + SWIM.aboveFloor) {
      nextY = water.floor + SWIM.aboveFloor;
      this.vy = Math.max(0, this.vy);
    }
    // The sides of the water hold the swimmer in; from one pool into another lying against it they swim on.
    ({ x: nextX, z: nextZ } = keepInWater(this.level.water ?? [], water, nextX, nextZ, SWIM.radius));

    // Bumping into solids: pushed out sideways from anything at body height, stopped by anything above or below.
    const height = nextY < floatY - 0.3 ? SWIM.underHeight : MOVE.bodyHeight;
    for (const s of this.level.solids) {
      if (s.gone) continue;
      const sTop = topAt(s, nextX, nextZ);
      const sBottom = s.bottom + (sTop - s.top);
      if (!touchesFromAbove(s, nextX, nextZ, SWIM.radius)) continue;
      const overlaps = nextY < sTop - EPSILON && nextY + height > sBottom + EPSILON;
      if (!overlaps) continue;
      const wasBelow = this.y + height <= sBottom + 0.05;
      const wasAbove = this.y >= sTop - 0.05;
      if (wasBelow) {
        nextY = sBottom - height;
        this.vy = Math.min(0, this.vy);
      } else if (wasAbove) {
        nextY = sTop;
        this.vy = Math.max(0, this.vy);
      } else {
        // A shore no higher than the water: swimming into it walks the hero out.
        if (sTop - water.surface <= SWIM.shoreHeight && !s.bounce && stick > 0.2 && !this.under) {
          const edge = climbOut([s], water, this.x, this.z, null, SWIM.shoreHeight);
          if (edge) {
            this.startClimb(s, edge.x, edge.z);
            return;
          }
        }
        const out = pushOutside(s, nextX, nextZ, SWIM.radius);
        if (out) {
          nextX = out.x;
          nextZ = out.z;
        }
      }
    }
    // A reef's rocks and a pier's legs stand from the bed up: a swimmer slides round them at any depth.
    if (this.level.pillars) ({ x: nextX, z: nextZ } = slideRound(this.level.pillars, this.x, this.z, nextX, nextZ, SWIM.radius));
    // So does the log someone is stranded on, for a swimmer near the surface: it floats, so it can be dived under.
    if (this.rescue && this.y > water.surface - RESCUE.logDeep) {
      const log = logAt(this.rescue.spot, this.rescue.clock);
      ({ x: nextX, z: nextZ } = slideRound([{ kind: 'leg', x: log.x, z: log.z, radius: RESCUE.logRadius, top: water.surface }], this.x, this.z, nextX, nextZ, SWIM.radius));
    }
    const kept = keepInWater(this.level.water ?? [], water, nextX, nextZ, SWIM.radius);
    nextX = kept.x;
    nextZ = kept.z;
    this.waterId = kept.pool.id;
    this.x = nextX;
    this.y = nextY;
    this.z = nextZ;

    // Head under, or back up.
    const under = this.y < floatY - 0.3;
    if (under && !this.under) this.events.push({ type: 'dive' });
    if (!under && this.under) this.events.push({ type: 'surface' });
    this.under = under;
    // A dive is asked for: the plunge off a dock is not one, and neither is bobbing up from it.
    this.sunk = under ? this.sunk + dt : 0;
    this.dived = under && (this.dived || moveHeld || this.sunk > SWIM.plunge);

    // Breath: held underwater, filled again at the surface.
    if (this.under) {
      this.breath = Math.max(0, this.breath - dt);
      if (this.breath === 0 && this.fainting === 0 && !this.complete) {
        this.breathOut = true;
        this.fainting = MOVE.faintPause;
        this.events.push({ type: 'breathless' });
      }
    } else this.breath = Math.min(this.maxBreath, this.breath + SWIM.refill * dt);
  }

  private startClimb(solid: Solid, x: number, z: number): void {
    this.climbing = SWIM.climbTime;
    this.climb = { fromX: this.x, fromY: this.y, fromZ: this.z, solidId: solid.id, x, y: topAt(solid, x, z), z };
    this.swimming = false;
    this.waterId = null;
    this.under = false;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.events.push({ type: 'climb', solidId: solid.id });
  }

  /**
   * The surface the hero's feet come to rest on when moving from previousY
   * down to nextY: the highest one they cross, or are within ledge help of.
   */
  private landingSurface(x: number, z: number, previousY: number, nextY: number, stickTo: string | null): Solid | null {
    let best: Solid | null = null;
    let bestTop = -Infinity;
    for (const s of this.level.solids) {
      if (s.gone) continue;
      const top = topAt(s, x, z);
      // Walking down a tilted log, the feet keep to it rather than stepping off into the air.
      const below = s.id === stickTo ? STICK_DOWN : 0;
      if (top < nextY - below - EPSILON) continue;
      if (top > previousY + this.level.ledgeHelp + EPSILON) continue;
      if (!touchesFromAbove(s, x, z, MOVE.footRadius)) continue;
      if (!best || top > bestTop) {
        best = s;
        bestTop = top;
      }
    }
    return best;
  }
}
