// Bots that fish, for the rule tests. Each reads the fishing spot as it is
// and presses what a player would. It goes after one kind of fish: it presses
// the button for the ring, puts the ring over one with the stick, presses to
// cast, hooks the bite, reels while the fish tires and lets the line run
// while it thrashes. With nothing coming it holds the button to wind in, and
// casts again.
//
// `Fisher` sees everything the moment it happens. `HumanFisher` sees what the
// fish and the line do a moment late (0.35 s is a child's reaction time), as
// a player does: it is the check that the windows are long enough to react in.

import { IDLE, type Game, type Input } from '../../src/game/game';
import type { FishMood, FishingPhase, FishingSpot, FishingState, Species } from '../../src/game/fishing';
import { STEP } from '../../src/game/hero';

/** The stick, in the level's own directions, that moves the ring toward a point `out` metres out and `across` to the right. */
export const ringStick = (spot: FishingSpot, state: FishingState, out: number, across: number, slack = 0.15): { moveX: number; moveZ: number; far: number } => {
  const dOut = out - state.out;
  const dAcross = across - state.across;
  // A keyboard's eight directions: each way is pushed fully or not at all.
  const o = Math.abs(dOut) > slack ? Math.sign(dOut) : 0;
  const a = Math.abs(dAcross) > slack ? Math.sign(dAcross) : 0;
  return { moveX: spot.ahead.x * o - spot.ahead.z * a, moveZ: spot.ahead.z * o + spot.ahead.x * a, far: Math.hypot(dOut, dAcross) };
};

/** What a fisher can see of the water at one moment. */
interface Seen {
  phase: FishingPhase;
  fight: FishingState['fight'];
  /** The fish at the lure, if any, and whether it is the kind this fisher is after (the monster never is). */
  taker: { wanted: boolean; mood: FishMood } | null;
  target: { out: number; across: number } | null;
  /** How far the monster is from the target, where there is one. */
  monsterOff: number;
}

export class Fisher {
  /** Seconds the line has waited with no fish coming. */
  private idle = 0;
  /** Presses must be fresh: the button, and Jump, were up on the step before. */
  private up = true;
  private jumpUp = true;
  /** True while it winds the line all the way in. */
  private winding = false;
  /** What it has seen, oldest first, and whether it has pressed for this bite. */
  private readonly past: Seen[] = [];
  private struck = false;
  /** How many casts it has made. */
  casts = 0;

  /** `delay`: how many seconds late it sees what the fish and the line do. `any`: it aims for its own kind but lands whatever takes the lure, as a player would. */
  constructor(
    private readonly want: Species,
    private readonly delay = 0,
    private readonly any = false,
  ) {}

  input(game: Game): Input {
    const state = game.fishing!;
    const spot = game.level.fishing!;
    const press = (): Input => {
      const move = this.up;
      this.up = !move;
      return { ...IDLE, move };
    };
    const hold = (): Input => {
      this.up = false;
      return { ...IDLE, move: true };
    };
    const rest = (extra: Partial<Input> = {}): Input => {
      this.up = true;
      return { ...IDLE, ...extra };
    };
    const taker = state.fish.find((fish) => fish.id === state.taker);
    const target = state.fish.find((fish) => fish.species === this.want && fish.mood === 'idle' && !fish.monster);
    const monster = state.fish.find((fish) => fish.monster && fish.mood === 'idle');
    this.past.push({ phase: state.phase, fight: state.fight, taker: taker ? { wanted: (this.any || taker.species === this.want) && !taker.monster, mood: taker.mood } : null,
      target: target ? { out: target.out, across: target.across } : null,
      monsterOff: target && monster ? Math.hypot(monster.out - target.out, monster.across - target.across) : Infinity,
    });
    const late = Math.round(this.delay / STEP);
    while (this.past.length > late + 1) this.past.shift();
    // What it does itself it knows at once: only the fish and the line are seen late.
    const seen = this.past.length > late ? this.past[0] : null;
    if (state.phase !== 'wait') this.winding = false;
    if (state.phase !== 'bite' && state.phase !== 'hooked') this.struck = false;
    switch (state.phase) {
      case 'off':
        this.idle = 0;
        return press();
      case 'aim': {
        const at = seen?.target;
        if (!at) return rest();
        const stick = ringStick(spot, state, at.out - 0.3, at.across);
        if (stick.far > 0.35) return rest(stick);
        // A lure in the monster's reach is the monster's (and with help, so is any cast near it): wait for its shadow to swim on.
        if (seen.monsterOff < (spot.numbers.castHelp ? 7 : spot.numbers.notice + 2.5)) return rest();
        if (this.up) this.casts += 1;
        return press();
      }
      case 'wait':
      case 'bite': {
        if (this.winding) return hold();
        // Not yet seen to have landed: wait.
        if (!seen || (seen.phase !== 'wait' && seen.phase !== 'bite')) return rest();
        if (seen.phase === 'bite') {
          // The wrong fish, hooked for good (Easy): hop, and the line is dropped.
          if (seen.taker && !seen.taker.wanted && spot.numbers.biteWindow === Infinity) {
            const jump = this.jumpUp;
            this.jumpUp = !jump;
            return rest({ jump });
          }
          if (seen.taker && !seen.taker.wanted) return rest();
          if (this.struck) return hold();
          this.struck = true;
          return press();
        }
        this.idle = seen.taker ? 0 : this.idle + STEP;
        // Nothing is coming, or the wrong fish is on its way: wind in and cast again.
        if (this.idle > 1.5 || (seen.taker && !seen.taker.wanted && seen.taker.mood === 'coming')) {
          this.winding = true;
          this.idle = 0;
          return this.up ? hold() : rest();
        }
        return rest();
      }
      case 'hooked':
        // Reel until the thrash is seen, then let the line run until it is seen to tire.
        return seen?.phase === 'hooked' && seen.fight === 'thrash' ? rest() : hold();
      default:
        return rest();
    }
  }
}

/** Fishes until a fish of the wanted kind is landed, or the seconds run out. Returns its size, or null. */
export const catchOne = (game: Game, want: Species, seconds = 240): number | null => catchWith(game, new Fisher(want), want, seconds);

/** Fishes with a fisher of its own until a fish of the wanted kind is landed, or the seconds run out. Returns its size, or null. */
export const catchWith = (game: Game, fisher: Fisher, want: Species, seconds = 240): number | null => {
  const before = game.catches.length;
  for (let i = 0; i < seconds / STEP; i += 1) {
    game.step(fisher.input(game));
    const landed = game.catches.slice(before).find((each) => each.species === want);
    if (landed) return landed.size;
  }
  return null;
};
