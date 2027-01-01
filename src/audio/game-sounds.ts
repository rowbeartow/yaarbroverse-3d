// Turns what the rules report into sounds. No browser code: the rule tests
// run it against a stand-in speaker.
//
// Three kinds of thing make sound:
//   - events from a step of the game (a jump, a hit, an enemy's warning)
//   - footsteps, counted from how far the hero has walked, and strokes, from how far it has swum
//   - sounds that last (Yaarbro's roll, the mosquito's whine, water lapping), set every step
// And underwater the whole mix is muffled, for as long as the hero's head is under.

import { slideGap } from '../game/avalanche';
import type { Enemy } from '../game/enemy';
import type { Game, GameEvent } from '../game/game';
import { MOVE, STEP } from '../game/hero';
import type { SolidKind } from '../game/level';
import { lineTaken } from '../game/fishing';
import type { Water } from '../game/swim';
import { leapOf } from '../view/pike-leap';
import type { Sound } from './mix';
import type { SoundName } from './sounds';

/** Metres within which an enemy is heard at full loudness. */
export const NEAR = 6;
/** Metres past which an enemy is not heard at all. A tell carries well past the edge of the screen. */
export const FAR = 48;

/**
 * How loud something sounds from this many metres away, from 1 (close) to 0
 * (out of earshot). It falls off quickly at first and then slowly, the way
 * real sound does, so a far-off warning is quiet but still there.
 */
export const byDistance = (metres: number): number => {
  if (metres <= NEAR) return 1;
  if (metres >= FAR) return 0;
  const falling = NEAR / metres;
  // Eases to nothing over the last stretch, so a sound never cuts off at the edge.
  const edge = Math.min(1, (FAR - metres) / 12);
  return falling ** 0.8 * edge;
};

/** Seconds the golden leaf tune waits for the chime of a rescue, which fades out over its last third of a second. */
export const RESCUE_RINGS = 1.25;

/** Metres within which a windy bough's gust is heard. Two boughs taking turns gust often, so far-off ones stay quiet. */
const GUST_NEAR = 18;

const STEP_SOUND: Record<SolidKind, SoundName> = {
  bank: 'stepMoss',
  log: 'stepWood',
  stump: 'stepWood',
  shelf: 'stepWood',
  bough: 'stepWood',
  mushroom: 'stepMushroom',
  moss: 'stepMoss',
  arch: 'stepMoss',
  boulder: 'stepMoss',
  crag: 'stepMoss',
  deck: 'stepWood', island: 'stepMoss',
};

/** Kinds that sound soft underfoot: a push-off or landing on them uses the moss steps. */
const soft = (kind: SolidKind | null): boolean => kind !== null && STEP_SOUND[kind] === 'stepMoss';

/** Metres between footsteps. Caputo has four paws and a shorter step. */
const STRIDE = { Yaarbro: 1.25, Caputo: 0.8 } as const;

/** Metres swum at the surface between strokes. Caputo's paddle is quicker. */
export const STROKE = { Yaarbro: 1.4, Caputo: 0.9 } as const;

/** How loud going into the water is, from how fast the hero was dropping: a step in is soft, a drop from high up is full. */
export const splashVolume = (speed: number): number => 0.45 + 0.55 * Math.min(1, speed / 12);

/**
 * How loud the lapping of the water is, 0 to 1, for a hero this many metres
 * from the nearest water seen from above: full by the water and in it, gone
 * 20 m away. A level with no water never laps.
 */
export const lappingAt = (waters: readonly Water[] | undefined, x: number, z: number): number => {
  let nearest = Infinity;
  for (const w of waters ?? []) {
    const dx = Math.max(w.minX - x, 0, x - w.maxX);
    const dz = Math.max(w.minZ - z, 0, z - w.maxZ);
    nearest = Math.min(nearest, Math.hypot(dx, dz));
  }
  if (nearest <= LAPPING.full) return 1;
  if (nearest >= LAPPING.gone) return 0;
  const share = (nearest - LAPPING.full) / (LAPPING.gone - LAPPING.full);
  return (1 - share) ** 2;
};

/** Metres from the water within which the lapping is at full volume, and beyond which it is gone. */
export const LAPPING = { full: 3, gone: 20 } as const;

const distanceTo = (game: Game, enemy: Enemy): number => Math.hypot(enemy.x - game.x, enemy.y - game.y, enemy.z - game.z);

export class GameSounds {
  private walked = 0;
  /** Whether the hooked pike was in the air on the last step. */
  private leaping = false;
  /** What the hero last stood on: a jump pushes off from it. */
  private underfoot: SolidKind = 'bank';

  constructor(private readonly sound: Sound) {}

  /** A new run: forget how far the last hero had walked, and quiet anything that lasts. */
  reset(): void {
    this.walked = 0;
    this.underfoot = 'bank';
    this.sound.stopLoops();
    this.sound.endTune();
    this.sound.setUnderwater(false);
  }

  private kindOf(game: Game): SolidKind | null {
    if (game.groundId === null) return null;
    return game.level.solids.find((solid) => solid.id === game.groundId)?.kind ?? null;
  }

  /** Call once after every step of the game. */
  step(game: Game): void {
    this.events(game, game.events);
    this.underfoot = this.kindOf(game) ?? this.underfoot;
    this.footsteps(game);
    this.lasting(game);
    // The hooked pike's leap (looks only: view/pike-leap.ts): the heavy splash as it crashes back in, still on the line.
    const leaping = leapOf(game.pike, game.fishing) !== null;
    if (this.leaping && !leaping && game.pike?.phase === 'hooked') this.sound.play('crocSplash');
    this.leaping = leaping;
  }

  private events(game: Game, events: GameEvent[]): void {
    const { sound } = this;
    const voice = game.hero === 'Caputo' ? 'caputo' : 'yaarbro';
    for (const event of events) {
      if (event.type === 'jump') {
        // A quiet push-off from whatever the hero was standing on. There is no jump sound of its own.
        sound.play(game.ride || soft(this.underfoot) ? 'pushMoss' : 'pushWood', { voice });
      } else if (event.type === 'land') {
        // A landing sounds like the surface: two soft footsteps with a low thump under them.
        sound.play(game.ride || soft(this.kindOf(game)) ? 'landMoss' : 'landWood', { voice });
        // The landing is the step: the next footstep is a full stride away.
        this.walked = 0;
      } else if (event.type === 'bounce') sound.play('bounce');
      else if (event.type === 'pounce') sound.play('pounce');
      // The new button, as it is sent: Walblum's kick, or Claw Slash. What it strikes sounds as any strike does.
      // Each is the hero's own already, so Caputo's softer voice is not laid over his.
      else if (event.type === 'ability' && event.what === 'launch') sound.play(game.hero === 'Caputo' ? 'clawSlash' : 'kick');
      // Riding: a trick landed rings, and a tree knocks. A hit's own thump comes with the heart it costs.
      else if (event.type === 'ride') {
        if (event.what === 'trick') sound.play('hiddenLeaf');
        else if (event.what === 'tree') sound.play('landWood', { voice });
      }
      // On the way down: a gate rings and every third in a row rings out, a log knocks, and the marmots on sleds sound as the scouts do. A snowball lands softly.
      else if (event.type === 'course') {
        if (event.what === 'gate') sound.play(event.row % 3 === 0 ? 'hiddenLeaf' : 'huckleberry');
        else if (event.what === 'log') sound.play('landWood');
        else if (event.what === 'snowball') sound.play('landMoss', { volume: event.did === 'hit' ? 1 : 0.6 * byDistance(Math.hypot(event.x - game.x, event.z - game.z)) });
        else if (event.what === 'sled') {
          if (event.did === 'winds-up') sound.play('marmotTell');
          else if (event.did === 'throws') sound.play('marmotThrow');
          else if (event.did === 'beaten') sound.play('strike');
          else if (event.did === 'bumped') sound.play('landWood');
        }
      }
      // The avalanche: a rush and a crack as it breaks loose, and a thump when it is at a hero's back.
      else if (event.type === 'slide') {
        if (event.what === 'breaks') {
          sound.play('gust');
          sound.play('landWood');
        }
        else if (event.what === 'near') sound.play('landMoss');
      }
      else if (event.type === 'fall') sound.play('fall');
      else if (event.type === 'splash') {
        sound.play('waterIn', { volume: splashVolume(event.speed) });
        this.walked = 0;
      } else if (event.type === 'surface') sound.play('surfacing');
      else if (event.type === 'rope') sound.play(event.what === 'grab' ? 'ropeGrab' : 'ropeRelease');
      // Out of breath sounds like running out of hearts: it is the same setback.
      else if (event.type === 'breathless') sound.play('heartsOut');
      else if (event.type === 'hurt') sound.play(event.left > 0 ? 'hit' : 'heartsOut');
      else if (event.type === 'safe') sound.play('checkpoint');
      // Collecting: a little drop for each huckleberry, a chime for a hidden leaf.
      else if (event.type === 'pickup') sound.play(event.kind === 'leaf' ? 'hiddenLeaf' : 'huckleberry');
      else if (event.type === 'fishing') {
        // Fishing: the cast, the lure landing (the splash, quietly), the bite, the warning before a thrash (the splash), the thrash itself (the splash, lower) and the catch.
        if (event.what === 'cast') sound.play('fishCast');
        else if (event.what === 'plop') sound.play('fishSplash', { volume: 0.35 });
        else if (event.what === 'bite') sound.play('fishBite');
        else if (event.what === 'tell') sound.play('fishSplash');
        else if (event.what === 'thrash') sound.play('fishSplash', { volume: 0.6 });
        else if (event.what === 'landed') sound.play('fishLanded');
        // A line that breaks, on any fish, and the monster shaking the hook out of a slack one: it is free.
        else if (event.what === 'snapped' || event.what === 'thrown') sound.play('lineSnap');
        else if (event.what === 'bump') sound.play('fishSplash', { volume: 0.3 });
        else if (event.what === 'spooked') sound.play('fishSplash', { volume: 0.7 });
        // The monster on the line has the fight's own two sounds: the chime when reeling begins to count, and the clonk when it does not.
        else if ((event.what === 'taut' || (event.what === 'calm' && game.fishing && !lineTaken(game.fishing))) && game.pike?.phase === 'hooked') sound.play('pikeOpen');
        else if (event.what === 'wasted') sound.play('pikeShrug');
      }
      else if (event.type === 'strike') sound.play(event.kind === 'crocodile' ? 'crocHit' : 'strike');
      else if (event.type === 'pike') {
        // The monster pike. Taking the line, coming up and snapping are its own sounds. For the rest it borrows the
        // crocodile's, which the owner picked for a big thing in the water: the growl as a warning, the heavy splash, the thump.
        if (event.what === 'hooked') sound.play('pikeHooked');
        else if (event.what === 'dragged') sound.play('crocSplash');
        else if (event.what === 'hit') sound.play('crocHit');
        // A hit that does not count clonks off it, whether it was a landing (which bounces the hero) or a roll or pounce (which does nothing).
        else if (event.what === 'blocked' || event.what === 'glanced') sound.play('pikeShrug');
        else if (event.what === 'beaten') sound.play('bossBeaten');
        else if (event.what === 'phase' && event.phase === 'charge-tell') sound.play('crocTell');
        else if (event.what === 'phase' && event.phase === 'gape') {
          sound.play('pikeSurface');
          sound.play('crocTell');
        } else if (event.what === 'phase' && event.phase === 'snap') sound.play('pikeSnap');
        // The chime of the opening: the first moment a hit would count.
        if (event.what === 'phase' && event.phase === (game.level.pike?.numbers.guarded ? 'rest' : 'gape')) sound.play('pikeOpen');
      }
      else if (event.type === 'rescue') {
        if (event.what === 'rescued') sound.play('rescue');
      }
      // Reaching whoever is rescued and the leaf is one moment: their chime first, and the tune when it has rung.
      else if (event.type === 'goal') sound.playTune('leafTune', events.some((each) => each.type === 'rescue' && each.what === 'rescued') ? RESCUE_RINGS : 0);
      else if (event.type === 'boss') {
        // A boss is loud enough to be heard across its arena: no fading with distance.
        // Its warnings, throws and hits are the scout's sounds played lower, so it sounds its size.
        const big = { voice: 'chief' } as const;
        if (event.what === 'hit') sound.play('strike', big);
        else if (event.what === 'blocked') sound.play('bounce');
        else if (event.what === 'beaten') sound.play('bossBeaten');
        else if (event.what === 'phase' && event.phase === 'warning') sound.play('marmotTell', big);
        else if (event.what === 'phase' && event.phase === 'attack' && event.attack === 'throw') sound.play('marmotThrow', big);
        else if (event.what === 'phase' && event.phase === 'attack' && event.attack === 'charge') sound.play('pounce');
        else if (event.what === 'phase' && (event.phase === 'intro' || event.phase === 'roar')) sound.play('marmotTell', big);
      }
      else if (event.type === 'piece') {
        // A moving piece is heard from where it is, like an enemy.
        const piece = game.level.solids.find((solid) => solid.id === event.id);
        const volume = piece ? byDistance(Math.hypot(piece.x - game.x, piece.top - game.y, piece.z - game.z)) : 1;
        if (volume <= 0) continue;
        if (event.kind === 'tip' && event.what === 'tell') sound.play('creak', { volume });
        else if (event.kind === 'tip' && event.what === 'move') sound.play('creak', { volume: volume * 0.7 });
        else if (event.kind === 'crumble' && event.what === 'tell') sound.play('mossRustle', { volume });
        else if (event.kind === 'crumble' && event.what === 'fall') sound.play('mossFall', { volume });
        // A log or post that sinks: the creak of wood as its tell, and a soft splash as it goes under and as it comes back up.
        else if (event.kind === 'sink' && event.what === 'tell') sound.play('creak', { volume });
        else if (event.kind === 'sink' && (event.what === 'fall' || event.what === 'back')) sound.play('surfacing', { volume: volume * 0.8 });
        // Steps swinging down from a deck: the creak of wood, once for the whole flight.
        else if (event.kind === 'lower' && event.what === 'move' && events.find((each) => each.type === 'piece' && each.kind === 'lower') === event) sound.play('creak');
        // A crocodile stepping stone: a quiet splash as it comes up or goes under, its growl as its hold runs out, its bite if it snaps.
        else if (event.kind === 'float' && event.what === 'tell') sound.play('crocTell', { volume: volume * 0.8 });
        else if (event.kind === 'float' && event.what === 'snap') sound.play('crocBite', { volume });
        else if (event.kind === 'float' && (event.what === 'fall' || event.what === 'back')) sound.play('crocSplash', { volume: volume * 0.45 });
        // Windy boughs gust over and over: only the ones close by are heard.
        else if (event.kind === 'sway' && event.what === 'tell' && piece && Math.hypot(piece.x - game.x, piece.z - game.z) < GUST_NEAR) sound.play('gust', { volume });
      }
      else if (event.type === 'enemy') {
        const enemy = game.enemies.find((candidate) => candidate.spot.id === event.id);
        const volume = enemy ? byDistance(distanceTo(game, enemy)) : 1;
        if (event.kind === 'crocodile') {
          // Its tell, the bite as it lunges, and a splash as it comes down after, or goes under beaten.
          if (event.phase === 'warning') sound.play('crocTell', { volume });
          else if (event.phase === 'attack') sound.play('crocBite', { volume });
          else if (event.phase === 'rest' || event.phase === 'defeated') sound.play('crocSplash', { volume });
        } else if (event.phase === 'warning') sound.play(event.kind === 'marmot' ? 'marmotTell' : 'mosquitoTell', { volume });
        else if (event.phase === 'attack') sound.play(event.kind === 'marmot' ? 'marmotThrow' : 'mosquitoDive', { volume });
      }
    }
  }

  private footsteps(game: Game): void {
    if (game.swimming) {
      this.strokes(game);
      return;
    }
    const walking = game.grounded && !game.rolling && game.groundId !== null && game.returning <= 0 && game.fainting <= 0;
    if (!walking) return;
    const speed = Math.hypot(game.vx, game.vz);
    // Creeping along makes no sound, and neither does standing still.
    if (speed < MOVE.walkSpeed * 0.12) return;
    this.walked += speed * STEP;
    if (this.walked < STRIDE[game.hero]) return;
    this.walked = 0;
    const under = game.level.solids.find((solid) => solid.id === game.groundId);
    if (!under) return;
    this.sound.play(STEP_SOUND[under.kind], {
      voice: game.hero === 'Caputo' ? 'caputo' : 'yaarbro',
      // A gentle walk is quieter than a run.
      volume: 0.55 + 0.45 * Math.min(1, speed / MOVE.walkSpeed),
    });
  }

  /** A stroke for each stretch swum at the surface. Underwater, strokes are not heard. */
  private strokes(game: Game): void {
    const speed = Math.hypot(game.vx, game.vz);
    if (game.under || speed < 0.5) return;
    this.walked += speed * STEP;
    if (this.walked < STROKE[game.hero]) return;
    this.walked = 0;
    this.sound.play('stroke', { voice: game.hero === 'Caputo' ? 'caputo' : 'yaarbro', volume: 0.6 + 0.4 * Math.min(1, speed / 3.6) });
  }

  private lasting(game: Game): void {
    // Underwater, everything is muffled.
    this.sound.setUnderwater(game.swimming && game.under);

    // The roll rumbles while he is tucked and on the ground, louder the faster he goes.
    const rolling = game.rolling && game.grounded;
    this.sound.setLoop('roll', rolling ? Math.min(1, 0.35 + 0.65 * (Math.hypot(game.vx, game.vz) / MOVE.rollSpeed)) : 0);
    // The reel winds while the button reels a hooked fish in (straining louder through a thrash), and more quietly while it winds an empty line in.
    if (game.fishing) {
      const { phase, reeling, fight } = game.fishing;
      this.sound.setLoop('fishReel', !reeling ? 0 : phase === 'hooked' ? (fight === 'thrash' ? 1 : 0.7) : phase === 'wait' ? 0.5 : 0);
    }

    // Snow under a rider: louder with speed, and more so sliding round a turn or braking. In twentieths, as the whine is.
    if (game.ride) {
      const speed = Math.hypot(game.vx, game.vz);
      const slides = Math.min(1, Math.abs(game.ride.turning) / 120 + game.ride.braking);
      const heard = game.grounded && !game.complete ? Math.min(1, (speed / game.ride.numbers.top) * (0.55 + 0.45 * slides)) : 0;
      this.sound.setLoop('snowSlide', Math.round(heard * 20) / 20);
    }

    // The avalanche roars from the moment it breaks loose, and is at its loudest on a hero's heels; it dies away once it has stopped.
    if (game.slide) {
      const gap = slideGap(game.slide, -game.z);
      const roars = gap === null ? (game.slide.phase === 'spent' ? Math.max(0, 0.5 - game.slide.clock * 0.4) : 0) : Math.min(1, Math.max(0.4, 1.15 - gap / 40));
      this.sound.setLoop('avalanche', game.complete ? 0 : Math.round(roars * 20) / 20);
    }

    // The mosquito's whine: the nearest one that is still about.
    let whine = 0;
    for (const enemy of game.enemies) {
      if (enemy.kind !== 'mosquito' || enemy.phase === 'defeated' || enemy.phase === 'concealed' || enemy.dormant) continue;
      whine = Math.max(whine, byDistance(distanceTo(game, enemy)));
    }
    // In steps of a twentieth, so the speaker is not told about every hair's breadth.
    this.sound.setLoop('mosquitoHover', Math.round(whine * 20) / 20);

    // Water lapping, softly, by and in the water.
    this.sound.setLoop('lapping', Math.round(lappingAt(game.level.water, game.x, game.z) * 20) / 20);
  }
}
