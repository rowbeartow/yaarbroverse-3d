// The hooked pike's leap (src/view/pike-leap.ts) is looks only. These hold it
// to its timing against the real tug of war: it begins with the thrash and
// never during the "Let go!" warning, it clears the water, it is back in
// before the thrash ends, and the tug of war runs as it did.

import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../src/game/difficulty';
import { newFishing, setMonster, stepFishing, type FishingInput, type FishingState } from '../src/game/fishing';
import { STEP } from '../src/game/hero';
import { PIKE, linePips, newPike, type Pike } from '../src/game/pike';
import { LAKE_DIFFICULTY } from '../src/levels/cocolalla/difficulty';
import { buildLake } from '../src/levels/cocolalla/layout';
import { LEAP, leapOf, leaps, pikeLeap } from '../src/view/pike-leap';

const NOTHING: FishingInput = { button: false, out: 0, across: 0 };
const BUTTON: FishingInput = { ...NOTHING, button: true };

/** The monster hooked on a difficulty, and one whole round of the tug of war played well: what the leap was at every step. */
const round = (difficulty: Difficulty): Array<{ fight: FishingState['fight']; fightFor: number; height: number | null }> => {
  const level = buildLake(difficulty);
  const spot = level.fishing!;
  const n = LAKE_DIFFICULTY[difficulty].pike;
  const state = newFishing(spot);
  setMonster(state, { pips: linePips(n), pull: n.pull, calm: n.calm, thrash: n.thrash, run: n.run, heavy: n.heavy }, 16, 0);
  Object.assign(state, { phase: 'wait', out: 16, across: 0, timer: 0 });
  for (let i = 0; i < 5 / STEP && state.phase !== 'bite'; i += 1) stepFishing(state, spot, NOTHING, true, STEP);
  stepFishing(state, spot, BUTTON, true, STEP);
  expect(state.phase).toBe('hooked');
  const pike: Pike = newPike(level.pike!);
  pike.phase = 'hooked';
  const seen: Array<{ fight: FishingState['fight']; fightFor: number; height: number | null }> = [];
  let thrashed = false;
  for (let i = 0; i < 30 / STEP; i += 1) {
    const events = stepFishing(state, spot, state.fight === 'calm' ? BUTTON : NOTHING, true, STEP);
    seen.push({ fight: state.fight, fightFor: state.fightFor, height: leapOf(pike, state)?.height ?? null });
    if (events.some((event) => event.what === 'thrash')) thrashed = true;
    if (thrashed && events.some((event) => event.what === 'calm')) break;
  }
  expect(thrashed).toBe(true);
  return seen;
};

describe("the hooked pike's leap", () => {
  it.each(DIFFICULTIES)('on %s every thrash of the monster is long enough to leap', (difficulty) => {
    expect(leaps(LAKE_DIFFICULTY[difficulty].pike.thrash)).toBe(true);
  });

  it('a short thrash has no leap in it', () => {
    expect(pikeLeap(0.2, LEAP.shortest - 0.1)).toBeNull();
  });

  it.each(DIFFICULTIES)('on %s it stays in the water through the calm and the whole warning, and leaves it on the first step of the thrash', (difficulty) => {
    const seen = round(difficulty);
    for (const step of seen) if (step.fight !== 'thrash') expect(step.height).toBeNull();
    const first = seen.findIndex((step) => step.fight === 'thrash');
    expect(seen[first - 1].fight).toBe('tell');
    expect(seen[first].height).not.toBeNull();
    // It starts from where it lay: no jump in the picture.
    expect(seen[first].height!).toBeLessThan(0.3);
  });

  it.each(DIFFICULTIES)('on %s it clears the water by more than its own thickness, and is back in before the thrash ends', (difficulty) => {
    const thrash = round(difficulty).filter((step) => step.fight === 'thrash');
    const top = Math.max(...thrash.map((step) => step.height ?? 0));
    // Its middle lies `chargeDepth` under the water while it is on the line.
    expect(top - PIKE.chargeDepth).toBeGreaterThan(4 * PIKE.halfHeight);
    expect(thrash[thrash.length - 1].height).toBeNull();
    const airborne = thrash.filter((step) => step.height !== null).length * STEP;
    expect(airborne).toBeLessThanOrEqual(Math.min(LEAP.lasts, LAKE_DIFFICULTY[difficulty].pike.thrash) + STEP);
  });

  it('goes out nose up, over on its side, and back in nose down', () => {
    const out = pikeLeap(0.05, 1.4)!;
    const top = pikeLeap(LEAP.lasts / 2, 1.4)!;
    const back = pikeLeap(LEAP.lasts - 0.05, 1.4)!;
    expect(out.pitch).toBeGreaterThan(0.9);
    expect(Math.abs(top.pitch)).toBeLessThan(0.01);
    expect(top.height).toBeCloseTo(LEAP.height);
    expect(top.roll).toBeCloseTo(LEAP.roll);
    expect(back.pitch).toBeLessThan(-0.9);
    expect(pikeLeap(LEAP.lasts, 1.4)).toBeNull();
  });

  it('only a pike on the line leaps: not one circling, charging or lying spent', () => {
    const level = buildLake('normal');
    const state = newFishing(level.fishing!);
    const n = LAKE_DIFFICULTY.normal.pike;
    setMonster(state, { pips: linePips(n), pull: n.pull, calm: n.calm, thrash: n.thrash, run: n.run, heavy: n.heavy }, 16, 0);
    Object.assign(state, { phase: 'hooked', fight: 'thrash', fightFor: n.thrash - 0.4 });
    const pike = newPike(level.pike!);
    for (const phase of ['lurking', 'circling', 'charge', 'rest', 'beaten'] as const) {
      pike.phase = phase;
      expect(leapOf(pike, state)).toBeNull();
    }
    pike.phase = 'hooked';
    expect(leapOf(pike, state)).not.toBeNull();
    // An ordinary fish thrashing on the line is not the monster's leap.
    expect(leapOf(pike, { ...state, monster: null })).toBeNull();
  });
});
