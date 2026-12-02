// Quality tiers: how much detail the picture carries, chosen automatically so
// the game holds its frame rate. Targets: 60 frames a second on the Mac, a
// steady 30 or better on the iPad.
//
// No browser or 3D code here, so the tests can check the choosing rules.

export type TierName = 'high' | 'medium' | 'low' | 'minimal';

export interface Tier {
  name: TierName;
  /** The most screen pixels drawn per page pixel. */
  maxPixelRatio: number;
  /** Real shadows from the sun: the size of the shadow picture, or 0 for none. */
  shadowSize: number;
  /** Whether tree crowns cast shadows of their own, on top of the leaf shade over the route. */
  crownShadows: boolean;
  /** The soft glow around bright things. */
  bloom: boolean;
  /** Smooth edges on the main picture when bloom is on (samples per pixel). */
  samples: number;
  /** How much grass, fern and floating dust to draw, 0 to 1. */
  detail: number;
  /** Sharper textures at a slant. */
  anisotropy: number;
  /**
   * Plain matte shading in place of the full lighting. Only for machines that
   * draw in software, where the full lighting takes over half a second a frame.
   */
  simple: boolean;
}

export const TIERS: Record<TierName, Tier> = {
  high: { name: 'high', maxPixelRatio: 2, shadowSize: 2048, crownShadows: false, bloom: true, samples: 4, detail: 1, anisotropy: 8, simple: false },
  medium: { name: 'medium', maxPixelRatio: 1.5, shadowSize: 1536, crownShadows: false, bloom: true, samples: 0, detail: 0.7, anisotropy: 4, simple: false },
  low: { name: 'low', maxPixelRatio: 1, shadowSize: 1024, crownShadows: false, bloom: false, samples: 0, detail: 0.4, anisotropy: 2, simple: false },
  // For machines with no graphics card at all (and the test browsers): the
  // same world at well under half the pixels, with plain shading, no shadows
  // and sparser trees. Blurry, but it moves.
  minimal: { name: 'minimal', maxPixelRatio: 0.4, shadowSize: 0, crownShadows: false, bloom: false, samples: 0, detail: 0.2, anisotropy: 1, simple: true },
};

const ORDER: readonly TierName[] = ['high', 'medium', 'low', 'minimal'];

export const isTierName = (value: unknown): value is TierName =>
  value === 'high' || value === 'medium' || value === 'low' || value === 'minimal';

export interface Device {
  /** Phones and tablets. */
  touch: boolean;
  /** The name the graphics card gives itself, when the browser tells. */
  renderer: string;
}

/** True when the "graphics card" is really the processor drawing in software. */
export const isSoftwareRenderer = (renderer: string): boolean =>
  /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);

/** Where a device starts, before any frame has been timed. */
export const startingTier = (device: Device): TierName => {
  if (isSoftwareRenderer(device.renderer)) return 'minimal';
  return device.touch ? 'medium' : 'high';
};

/** The frame rate a device should hold, and the rate below which detail is dropped. */
export const frameRateGoal = (touch: boolean): { target: number; floor: number } =>
  touch ? { target: 30, floor: 34 } : { target: 60, floor: 50 };

/** The next tier down, or null at the bottom. */
export const lowerTier = (tier: TierName): TierName | null => {
  const index = ORDER.indexOf(tier);
  return index < ORDER.length - 1 ? ORDER[index + 1] : null;
};

/** The next tier up, or null at the top. */
export const higherTier = (tier: TierName): TierName | null => {
  const index = ORDER.indexOf(tier);
  return index > 0 ? ORDER[index - 1] : null;
};

/** How the chooser makes up its mind. Times are in windows (two seconds each). */
export const CHOOSING = {
  /** Slow windows in a row before a drop: a hitch (a level arriving, a new thing first drawn) is not a slow machine. */
  slowWindows: 4,
  /** Slow windows in a row before going straight to the bottom, when the rate is under a quarter of the floor. */
  farShortWindows: 2,
  /** A drop that does not lift the rate by this share was not the cure: the tier goes back. */
  helped: 1.15,
  /** Windows in a row at the goal before trying the tier above again. */
  steadyWindows: 5,
  /** At the goal means this share of the target rate or better. */
  atGoal: 0.97,
} as const;

/**
 * Watches the frame rate and chooses the tier. It is slow to give detail up
 * and gives it back:
 *
 * - It drops a tier only after several slow windows in a row, so a moment's
 *   stutter never costs the picture.
 * - A drop that does not make the frames come faster was not the cure (the
 *   browser is holding the rate down, as Safari does to save power): it goes
 *   back to the tier it left and stays there.
 * - Below where it started, once the rate has held the goal for a while it
 *   tries the tier above again. If that tier proves too much a second time it
 *   is not tried again, so the picture cannot keep changing its mind.
 * - The lowest tier (blurry, plain shading) is for machines that cannot hold
 *   half the floor on the one above. A machine a little short stays on low.
 */
export class TierChooser {
  tier: TierName;
  /** Frames a second, averaged over the last window. */
  rate = 0;
  private frames = 0;
  private time = 0;
  private settle: number;
  private lastWasSlow = false;
  /** Slow windows in a row, and windows at the goal in a row. */
  private slow = 0;
  private steady = 0;
  /** The tier it began on: it never climbs above it. */
  private readonly start: TierName;
  /** Tiers it has climbed back to once already. None gets a third go. */
  private readonly retried = new Set<TierName>();
  /** After a drop: the tier it left and the rate there, until the first window says whether the drop helped. */
  private dropped: { from: TierName; rate: number } | null = null;
  /** True once it has settled for good (a drop that did not help). */
  private held = false;

  constructor(
    start: TierName,
    private readonly floor: number,
    /** When false the tier is fixed (chosen in the address bar). */
    private readonly automatic = true,
    private readonly window = 2,
    /** Seconds ignored after a change, while shaders compile and textures upload. */
    private readonly settleTime = 2.5,
    /** The rate the device should hold. Climbing back waits for it. */
    private readonly target = floor * 1.2,
  ) {
    this.tier = start;
    this.start = start;
    this.settle = settleTime;
  }

  /**
   * Call once per drawn frame with the seconds since the last one. Returns the
   * new tier when it is time to change, otherwise null.
   */
  frame(dt: number): TierName | null {
    if (dt <= 0) return null;
    // One long gap is a hidden tab or a pause, not a slow frame. Two slow
    // frames in a row is a slow machine.
    const afterSlow = this.lastWasSlow;
    this.lastWasSlow = dt > 0.25;
    if (dt > 1 && !afterSlow) return null;
    if (this.settle > 0) {
      this.settle -= dt;
      return null;
    }
    this.frames += 1;
    this.time += dt;
    if (this.time < this.window) return null;
    this.rate = this.frames / this.time;
    this.frames = 0;
    this.time = 0;
    if (!this.automatic || this.held) return null;
    return this.choose(this.rate);
  }

  /** One window's verdict. */
  private choose(rate: number): TierName | null {
    // The first window after a drop: did it help?
    const dropped = this.dropped;
    this.dropped = null;
    if (dropped && rate < this.floor && rate < dropped.rate * CHOOSING.helped) {
      this.held = true;
      return this.change(dropped.from);
    }

    if (rate < this.floor) {
      this.steady = 0;
      this.slow += 1;
      const farShort = rate < this.floor / 4;
      if (this.slow < (farShort ? CHOOSING.farShortWindows : CHOOSING.slowWindows)) return null;
      const next = farShort ? 'minimal' : lowerTier(this.tier);
      if (!next || next === this.tier) return null;
      // The blurry bottom tier only for a machine well short on the one above.
      if (next === 'minimal' && rate >= this.floor / 2) return null;
      this.dropped = { from: this.tier, rate };
      return this.change(next);
    }

    this.slow = 0;
    const goal = Math.max(this.target * CHOOSING.atGoal, this.floor * 1.1);
    this.steady = rate >= goal ? this.steady + 1 : 0;
    if (this.steady < CHOOSING.steadyWindows) return null;
    const up = higherTier(this.tier);
    if (!up || ORDER.indexOf(up) < ORDER.indexOf(this.start) || this.retried.has(up)) return null;
    this.retried.add(up);
    return this.change(up);
  }

  private change(to: TierName): TierName {
    this.tier = to;
    this.slow = 0;
    this.steady = 0;
    this.settle = this.settleTime;
    return to;
  }
}
