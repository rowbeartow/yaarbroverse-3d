// An avalanche down a hill (hill.ts), which any stretch of one can have: it
// breaks loose behind a hero who rides past its start, comes down the trail
// after them, and stops at its end. Its front reaching a hero is a fall, back
// to the flags above it, where it is waiting again. `game.ts` steps this after
// the ride. No browser or 3D code here.
//
// As on the hill, `s` is metres down it (s = -z).

/** Where it runs: breaks loose as a hero passes `from`, and has spent itself by `to`. */
export interface SlideSpot {
  from: number;
  to: number;
}

/** What a difficulty changes about it. */
export interface SlideNumbers {
  /** How far behind the hero it breaks loose, metres. */
  behind: number;
  /** How fast it comes, as a share of the hero's top speed: at once, and by the end. */
  speed: number;
  ends: number;
  /** The furthest it is ever left behind: it puts on speed to keep this near, so it is always on a good rider's heels. */
  keeps: number;
  /** The nearest it ever comes. Above 0, it never catches anyone: that is Easy. */
  spares: number;
}

export type SlidePhase = 'waiting' | 'running' | 'spent';

export interface SlideState {
  phase: SlidePhase;
  /** How far down its front is, and how fast it is going. */
  s: number;
  speed: number;
  /** Seconds since it broke loose, or since it stopped. */
  clock: number;
}

export type SlideEvent = { what: 'breaks' } | { what: 'near' } | { what: 'caught' } | { what: 'spent' };

/** Its front is on a hero this far ahead of it, and is frightening from this far. */
export const SLIDE = { reaches: 0.8, near: 9 } as const;

export const newSlide = (): SlideState => ({ phase: 'waiting', s: 0, speed: 0, clock: 0 });

/** As it is for a hero sent back to `s`: waiting above, or long gone. */
export const resetSlide = (state: SlideState, spot: SlideSpot, s: number): void => {
  Object.assign(state, newSlide(), s >= spot.to ? { phase: 'spent', s: spot.to, clock: 99 } : {});
};

/** How far behind a hero its front is, metres, or null while there is none to fear. */
export const slideGap = (state: SlideState, heroS: number): number | null => (state.phase === 'running' ? heroS - state.s : null);

export const stepSlide = (state: SlideState, spot: SlideSpot, numbers: SlideNumbers, top: number, heroS: number, frozen: boolean, dt: number): SlideEvent[] => {
  state.clock += dt;
  if (state.phase === 'waiting') {
    if (heroS < spot.from || heroS >= spot.to) return [];
    Object.assign(state, { phase: 'running', s: heroS - numbers.behind, speed: top * numbers.speed * 0.6, clock: 0 });
    return [{ what: 'breaks' }];
  }
  if (state.phase === 'spent') return [];
  const before = heroS - state.s;
  const along = Math.min(1, Math.max(0, (heroS - spot.from) / (spot.to - spot.from)));
  let wants = top * (numbers.speed + (numbers.ends - numbers.speed) * along);
  // Left well behind, it comes on faster; never so fast that it cannot be outrun.
  if (before > numbers.keeps) wants = Math.max(wants, top * 0.6 + (before - numbers.keeps) * 1.5);
  state.speed += (wants - state.speed) * (1 - Math.exp(-1.6 * dt));
  state.s += state.speed * dt;
  if (numbers.spares > 0) state.s = Math.min(state.s, heroS - numbers.spares);
  if (state.s >= spot.to) {
    Object.assign(state, { phase: 'spent', s: spot.to, clock: 0 });
    return [{ what: 'spent' }];
  }
  const gap = heroS - state.s;
  // Past its end a hero is out of its reach.
  if (!frozen && heroS < spot.to && gap <= SLIDE.reaches) return [{ what: 'caught' }];
  return gap < SLIDE.near && before >= SLIDE.near ? [{ what: 'near' }] : [];
};
