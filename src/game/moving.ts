// Pieces that move: solids that tip, crumble, sway or sink, and carry a hero standing
// on them. Game rules only: nothing here draws anything. Any level can use
// them: give a solid a `motion` (see `Motion` below) and the rules do the rest.
//
//   tip       A log balanced on a snag at its middle, running along the route.
//             A moment after a hero lands it wobbles (the tell), then the end
//             the hero stands on sinks, further the further out the hero
//             stands, up to `dip` metres at the very end. With nobody on it,
//             it settles back level.
//   crumble   Moss that gives way. The moment a hero lands it shivers and
//             sheds crumbs (the tell), and `tell` seconds later it either
//             falls into the mist (`falls`) and grows back `back` seconds
//             after that, or (`falls: false`, Easy) only sags `sag` metres and
//             holds, rising back once the hero has left.
//   sway      A bough that rises and sinks in the wind on a fixed rhythm: it
//             rests low, rises `rise` metres, rests high, sinks back. The last
//             `tell` seconds of each rest are the tell (a gust, its needles
//             shiver). `start` is how far into its rhythm it is when a run
//             begins, so boughs in a row can take turns.
//
//   float     A crocodile stepping stone: a crocodile's back, one of a row.
//             It lies under the water, not there to stand on, until a hero
//             comes within `wake` metres of the row's first crocodile (`from`);
//             that starts the row's clock. Then, `delay` seconds into the
//             row's clock, this one comes up (`rise` seconds, a splash), so a
//             wave of crocodiles surfaces along the row. It stays up for `up`
//             seconds from the start of its rise, the last `tell` of them its
//             warning, then goes under, and comes up again `period` seconds
//             after it last did: the row keeps its rhythm, and a player reads
//             it and times each step. With `period` at Infinity (Easy) the
//             wave runs once and they stay up. A back dips `dip` metres while
//             a hero stands on it. With `snap` (Hard), a hero who stays on one
//             that long is snapped at: a heart. A swimmer cannot climb onto one.
//             With `waitFor` (Normal), the row waits for the hero: when a hero
//             comes near, only its first crocodile (the one `waitFor` names)
//             comes up, and it stays up until a hero steps onto it. That step
//             starts the row's clock, so the rest of the wave runs from the
//             first jump, which is always a fair one. A hero back on the bank
//             before the row (after a swim, say) finds it waiting again: the
//             others go under and the first comes up and waits.
//
//   sink      A log or a post standing in water that goes under. The moment a
//             hero lands it settles `bob` metres and rocks (the tell), and
//             `tell` seconds later it either sinks (`sinks`), `depth` metres
//             in `down` seconds, taking a hero who is still on it down into
//             the water, and comes back up `back` seconds after it went
//             under; or (`sinks: false`, Easy) it only bobs under the hero's
//             weight and holds. It is not there to stand on while it is under.
//             Only for pieces with deep water under them: a hero who goes
//             down with one swims.
//
//   lower     Steps folded up against the side of a deck, out of a swimmer's
//             reach. The first time a hero stands on one of the solids named in
//             `by` (the deck itself), they swing down in `time` seconds and
//             stay down for good: a way back up that is won by getting there
//             once. Folded up, or on their way down, they are not there.
//
// Where a hero can stand is always where the piece is now: its top moves, or
// tilts, and `topAt` in level.ts gives the height at any point. The drawing
// reads the same numbers every frame, so its edge and the rules' edge agree.
//
// When a hero is sent back to a safe bank, tipping and crumbling pieces are
// put back as they started. Swaying ones keep their rhythm, which is the wind's,
// and lowered steps stay down.

import type { Solid } from './level';

export type Motion =
  | { kind: 'tip'; tell: number; dip: number; rate: number }
  | { kind: 'crumble'; tell: number; falls: boolean; sag: number; back: number }
  | { kind: 'sway'; rise: number; rest: number; move: number; tell: number; start: number }
  | { kind: 'sink'; tell: number; sinks: boolean; bob: number; depth: number; down: number; back: number }
  | { kind: 'lower'; by: string[]; time: number }
  | {
      kind: 'float';
      wake: number;
      from: { x: number; z: number };
      delay: number;
      rise: number;
      up: number;
      period: number;
      tell: number;
      dip: number;
      snap: number;
      /** The row's first crocodile, which waits for a hero's first step before the row's clock starts. Left out, the clock starts when a hero comes near. */
      waitFor?: string;
    };

export type PiecePhase =
  /** tip: level or settling back; crumble: whole; sway: resting low. */
  | 'rest'
  /** tip and crumble: the tell after a hero lands. */
  | 'tell'
  /** tip: tipping under the hero. */
  | 'tip'
  /** crumble (Easy): sagging, and holding. */
  | 'sag'
  /** crumble: falling into the mist. */
  | 'fall'
  /** crumble: fallen, not there to stand on, until it grows back. */
  | 'gone'
  /** sway: rising, resting high, sinking. */
  | 'rise'
  | 'high'
  | 'sink';

/** A moving piece as it is now. Each Game keeps its own copy of the level's moving solids. */
export interface Piece {
  phase: PiecePhase;
  /** Seconds in this phase (sway: seconds into its whole rhythm). */
  clock: number;
  /** Where its top was when the level was built. */
  baseTop: number;
  /** Its thickness, top to underside. */
  thickness: number;
  /** tip: how far the far end is below the middle, in metres; negative when the near end is down. */
  dip: number;
  /** crumble: how fast it is falling. float: how far it has dipped under a hero's weight. */
  speed: number;
  /** sway and float: in the tell before its next move. */
  telling: boolean;
  /**
   * float: seconds since its row's clock started (below 0 until it has), and
   * seconds a hero has stood on it without a break. In a row that waits
   * (`waitFor`), `clock` is the seconds since a hero came near (below 0 until one has).
   */
  since?: number;
  onFor?: number;
}

/** Something a moving piece began, for sounds and drawing. */
export interface PieceEvent {
  id: string;
  kind: Motion['kind'];
  /** The tell began; it began to move; it fell away; it came back; a crocodile stood on too long snapped. */
  what: 'tell' | 'move' | 'fall' | 'back' | 'snap';
}

/** A crocodile stepping stone under the water is this far below where its back floats (out of sight), and takes this long to go under. */
export const FLOAT_LOW = 1.7;
export const FLOAT_SINK = 0.6;
/** How fast a back dips under a hero's weight, and comes back up, in metres a second. */
const FLOAT_DIP_RATE = 1.2;
/** A back this far under its floating height is under the water: not there to stand on. */
const FLOAT_UNDER = 0.5;
/** How far below the mist a fallen piece has to go before it is gone. */
const GONE_BELOW = -12;
const FALL_GRAVITY = 20;
/** How fast a tipping log settles back level with nobody on it, and a sagged moss pad rises back. */
const SETTLE_RATE = 0.5;
const SAG_RATE = 0.3;
/** A sinking piece settles under a hero, and bobs back up, this fast, in metres a second; and comes back up from under the water in this many seconds. */
const BOB_RATE = 0.6;
const SINK_UP = 1.2;
/** A sinking piece this far short of its full depth is under the water: not there to stand on. */
const SINK_UNDER = 0.25;

export const newPiece = (s: Solid): Piece => ({
  phase: s.motion?.kind === 'sway' ? swayPhase(s.motion, 0).phase : s.motion?.kind === 'float' || s.motion?.kind === 'lower' ? 'gone' : 'rest',
  clock: s.motion?.kind === 'float' ? -1 : 0,
  baseTop: s.top,
  thickness: s.top - s.bottom,
  dip: s.motion?.kind === 'float' ? FLOAT_LOW : 0,
  speed: 0,
  telling: false,
  ...(s.motion?.kind === 'float' ? { since: -1, onFor: 0 } : {}),
});

/**
 * Where a crocodile stepping stone is in its row's rhythm, `since` seconds
 * after the row's clock started: its phase, how far under it is (0 floating,
 * 1 out of sight), whether it is giving its warning, and how many seconds are
 * left before it goes under (Infinity when it never will). In a row that waits
 * for a hero's first step (`waitFor`), `near` is the seconds since a hero came
 * near: until the first step, the row's first crocodile comes up and stays.
 */
export const floatPhase = (m: Extract<Motion, { kind: 'float' }>, since: number, near = -1): { phase: PiecePhase; under: number; telling: boolean; left: number } => {
  const first = m.waitFor !== undefined && m.delay === 0;
  if (first && since < 0) {
    // Waiting for the first step: up once a hero is near, and staying up.
    if (near < 0) return { phase: 'gone', under: 1, telling: false, left: 0 };
    if (near < m.rise) return { phase: 'rise', under: 1 - smooth(near / m.rise), telling: false, left: 0 };
    return { phase: 'rest', under: 0, telling: false, left: Infinity };
  }
  const c = since - m.delay;
  if (since < 0 || c < 0) return { phase: 'gone', under: 1, telling: false, left: 0 };
  const rhythm = Number.isFinite(m.period);
  const k = rhythm ? c % m.period : c;
  // The first crocodile of a row that waited is already up when its clock starts: the step on it started it.
  if (k < m.rise && first && c < m.period) return rhythm ? { phase: 'rest', under: 0, telling: false, left: m.up - k } : { phase: 'rest', under: 0, telling: false, left: Infinity };
  if (k < m.rise) return { phase: 'rise', under: 1 - smooth(k / m.rise), telling: false, left: 0 };
  // Without a rhythm (Easy) it stays up from here on.
  if (!rhythm) return { phase: 'rest', under: 0, telling: false, left: Infinity };
  if (k < m.up) {
    const telling = k >= m.up - m.tell;
    return { phase: telling ? 'tell' : 'rest', under: 0, telling, left: m.up - k };
  }
  if (k < m.up + FLOAT_SINK) return { phase: 'sink', under: smooth((k - m.up) / FLOAT_SINK), telling: false, left: 0 };
  return { phase: 'gone', under: 1, telling: false, left: 0 };
};

/** A copy of the level's solids in which every moving one is this game's own, at rest. */
export const ownPieces = (solids: Solid[]): Solid[] =>
  solids.map((s) => {
    if (!s.motion) return s;
    const own: Solid = { ...s, slopeZ: 0, gone: false };
    own.piece = newPiece(own);
    place(own);
    return own;
  });

const smooth = (s: number): number => s * s * (3 - 2 * s);

/** Where a swaying piece is in its rhythm after `seconds`: its phase, how high it is (0 to 1), and whether it is telling. */
export const swayPhase = (m: Extract<Motion, { kind: 'sway' }>, seconds: number): { phase: PiecePhase; lift: number; telling: boolean; left: number } => {
  const period = 2 * (m.rest + m.move);
  const c = ((((seconds + m.start) % period) + period) % period);
  if (c < m.rest) return { phase: 'rest', lift: 0, telling: c > m.rest - m.tell, left: m.rest - c };
  if (c < m.rest + m.move) return { phase: 'rise', lift: smooth((c - m.rest) / m.move), telling: false, left: 0 };
  if (c < 2 * m.rest + m.move) {
    const into = c - m.rest - m.move;
    return { phase: 'high', lift: 1, telling: into > m.rest - m.tell, left: m.rest - into };
  }
  return { phase: 'sink', lift: 1 - smooth((c - 2 * m.rest - m.move) / m.move), telling: false, left: 0 };
};

/** Puts a piece's top, underside and tilt where its state says. */
const place = (s: Solid): void => {
  const p = s.piece;
  const m = s.motion;
  if (!p || !m) return;
  let top = p.baseTop;
  if (m.kind === 'tip') {
    // The middle stays put; the far end (forward, which is -z) is `dip` lower.
    s.slopeZ = p.dip / s.halfZ;
  } else if (m.kind === 'crumble' || m.kind === 'float' || m.kind === 'sink') {
    // `dip` is how far it has sagged or fallen, or how far under a crocodile's back is.
    top = p.baseTop - p.dip;
  } else if (m.kind === 'sway') {
    top = p.baseTop + m.rise * swayPhase(m, p.clock).lift;
  }
  s.top = top;
  s.bottom = top - p.thickness;
  s.gone = p.phase === 'gone' || (m.kind === 'lower' && p.phase !== 'rest') || (m.kind === 'float' && p.dip > FLOAT_UNDER) || (m.kind === 'sink' && p.dip > m.depth - SINK_UNDER);
};

/**
 * Moves every moving piece on by `dt` seconds. `standing` is the solid the
 * hero stands on (null in the air), and `forward` how far along that solid
 * from its middle the hero stands, in metres, forward positive. `hero` is where
 * the hero is, seen from above: crocodile stepping stones come up when one is
 * near. Returns what began.
 */
export const stepPieces = (solids: Solid[], standing: string | null, forward: number, dt: number, hero?: { x: number; z: number }): PieceEvent[] => {
  const events: PieceEvent[] = [];
  for (const s of solids) {
    const p = s.piece;
    const m = s.motion;
    if (!p || !m) continue;
    const on = standing === s.id;
    const say = (what: PieceEvent['what']): void => {
      events.push({ id: s.id, kind: m.kind, what });
    };
    if (m.kind === 'tip') {
      p.clock += dt;
      if (on && p.phase === 'rest') {
        p.phase = 'tell';
        p.clock = 0;
        say('tell');
      }
      if (!on && p.phase !== 'rest') {
        p.phase = 'rest';
        p.clock = 0;
      }
      if (p.phase === 'tell' && p.clock >= m.tell) {
        p.phase = 'tip';
        p.clock = 0;
        say('move');
      }
      const want = p.phase === 'tip' ? m.dip * Math.max(-1, Math.min(1, forward / s.halfZ)) : 0;
      const rate = p.phase === 'tip' ? m.rate : p.phase === 'tell' ? 0 : SETTLE_RATE;
      p.dip += Math.max(-rate * dt, Math.min(rate * dt, want - p.dip));
    } else if (m.kind === 'crumble') {
      p.clock += dt;
      if (p.phase === 'rest') {
        // A sagged pad rises back while nobody is on it. `dip` holds how far down it still is.
        if (p.dip > 0 && !on) p.dip = Math.max(0, p.dip - SAG_RATE * dt);
        if (on && p.dip <= 0) {
          p.phase = 'tell';
          p.clock = 0;
          say('tell');
        }
      } else if (p.phase === 'tell') {
        if (p.clock >= m.tell) {
          p.phase = m.falls ? 'fall' : 'sag';
          p.clock = 0;
          p.speed = 0;
          p.dip = 0;
          say(m.falls ? 'fall' : 'move');
        }
      } else if (p.phase === 'sag') {
        p.dip = Math.min(p.clock * SAG_RATE, m.sag);
        // It holds while anyone is on it; left alone a moment, it rises back.
        if (!on && p.clock > m.sag / SAG_RATE + 0.5) {
          p.phase = 'rest';
          p.clock = 0;
        }
      } else if (p.phase === 'fall') {
        p.speed += FALL_GRAVITY * dt;
        p.dip += p.speed * dt;
        if (p.baseTop - p.dip < GONE_BELOW) {
          p.phase = 'gone';
          p.clock = 0;
        }
      } else if (p.phase === 'gone' && p.clock >= m.back) {
        p.phase = 'rest';
        p.clock = 0;
        p.dip = 0;
        p.speed = 0;
        say('back');
      }
    } else if (m.kind === 'sink') {
      p.clock += dt;
      if (p.phase === 'rest') {
        // Left alone it bobs back up. Stood on again once it is up, it begins again.
        if (!on) p.dip = Math.max(0, p.dip - BOB_RATE * dt);
        else if (p.dip <= 0) {
          p.phase = 'tell';
          p.clock = 0;
          say('tell');
        }
      } else if (p.phase === 'tell') {
        p.dip = Math.min(m.bob, p.dip + BOB_RATE * dt);
        if (p.clock >= m.tell) {
          p.phase = m.sinks ? 'sink' : 'sag';
          p.clock = 0;
          say(m.sinks ? 'fall' : 'move');
        }
      } else if (p.phase === 'sag') {
        // Easy: it holds under the hero for as long as they like, and bobs back up a moment after they leave.
        p.dip = Math.min(m.bob, p.dip + BOB_RATE * dt);
        if (on) p.clock = 0;
        else if (p.clock > 0.5) p.phase = 'rest';
      } else if (p.phase === 'sink') {
        p.dip = Math.min(m.depth, p.dip + ((m.depth - m.bob) / m.down) * dt);
        if (p.dip >= m.depth) {
          p.phase = 'gone';
          p.clock = 0;
        }
      } else if (p.phase === 'gone') {
        if (p.clock >= m.back) {
          p.phase = 'rise';
          p.clock = 0;
          say('back');
        }
      } else if (p.phase === 'rise') {
        p.dip = Math.max(0, p.dip - (m.depth / SINK_UP) * dt);
        if (p.dip <= 0) {
          p.phase = 'rest';
          p.clock = 0;
        }
      }
    } else if (m.kind === 'float') {
      const since = p.since ?? -1;
      const near = hero !== undefined && Math.hypot(hero.x - m.from.x, hero.z - m.from.z) <= m.wake;
      if (m.waitFor === undefined) {
        // The row's clock starts when a hero first comes near its first crocodile; every crocodile in the row has the same.
        if (since < 0 && near) p.since = 0;
        else if (since >= 0) p.since = since + dt;
      } else {
        // A row that waits: its clock starts with a hero's first step onto its first crocodile.
        if (p.clock < 0 && near) p.clock = 0;
        else if (p.clock >= 0) p.clock += dt;
        if (since < 0 && standing === m.waitFor) p.since = 0;
        else if (since >= 0) p.since = since + dt;
        // Back on the bank before the row, the row waits again.
        const bank = standing === null ? undefined : solids.find((each) => each.id === standing);
        const ofRow = bank?.motion?.kind === 'float' && bank.motion.waitFor === m.waitFor;
        if ((p.since ?? -1) >= 0 && bank && !ofRow && near) {
          p.since = -1;
          // The first stays up if it is up, or comes up now.
          if (m.delay === 0) p.clock = p.phase === 'rest' || p.phase === 'tell' ? m.rise : 0;
        }
      }
      const now = floatPhase(m, p.since ?? -1, p.clock);
      if (now.phase !== p.phase) {
        if (now.phase === 'rise') say('back');
        if (now.phase === 'sink' || (now.phase === 'gone' && (p.phase === 'rest' || p.phase === 'tell'))) say('fall');
      }
      if (now.telling && !p.telling) say('tell');
      p.phase = now.phase;
      p.telling = now.telling;
      // Under a hero's weight the back dips a little; it bobs back up when they leave.
      const weight = on ? m.dip : 0;
      p.speed += Math.max(-FLOAT_DIP_RATE * dt, Math.min(FLOAT_DIP_RATE * dt, weight - p.speed));
      // Never faster than its quickest rise or sink, so a row that starts waiting again goes under smoothly.
      const want = p.speed + FLOAT_LOW * now.under;
      const most = (1.6 * FLOAT_LOW * dt) / Math.min(m.rise, FLOAT_SINK) + FLOAT_DIP_RATE * dt;
      p.dip += Math.max(-most, Math.min(most, want - p.dip));
      // Stood on too long, it turns and snaps (Hard). The clock starts again from the next step on it.
      p.onFor = on && p.dip <= FLOAT_UNDER ? (p.onFor ?? 0) + dt : 0;
      if (p.onFor >= m.snap) {
        say('snap');
        p.onFor = 0;
      }
    } else if (m.kind === 'lower') {
      p.clock += dt;
      if (p.phase === 'gone' && standing !== null && m.by.includes(standing)) {
        p.phase = 'sink';
        p.clock = 0;
        say('move');
      } else if (p.phase === 'sink' && p.clock >= m.time) {
        p.phase = 'rest';
        p.clock = 0;
        say('back');
      }
    } else {
      p.clock += dt;
      const now = swayPhase(m, p.clock);
      if (now.telling && !p.telling) say('tell');
      if (now.phase !== p.phase && (now.phase === 'rise' || now.phase === 'sink')) say('move');
      p.phase = now.phase;
      p.telling = now.telling;
    }
    place(s);
  }
  return events;
};

/** Puts tipping and crumbling pieces back as they started. Swaying ones keep the wind's rhythm, and steps once let down stay down. */
export const resetPieces = (solids: Solid[]): void => {
  for (const s of solids) {
    if (!s.piece || !s.motion || s.motion.kind === 'sway' || s.motion.kind === 'lower') continue;
    const float = s.motion.kind === 'float';
    s.piece.phase = float ? 'gone' : 'rest';
    s.piece.clock = float ? -1 : 0;
    s.piece.dip = float ? FLOAT_LOW : 0;
    s.piece.speed = 0;
    s.piece.telling = false;
    if (float) {
      // The row sleeps again until a hero comes near.
      s.piece.since = -1;
      s.piece.onFor = 0;
    }
    place(s);
  }
};

/** How far down steps that swing down are: 0 folded up, 1 all the way. */
export const loweredBy = (s: Solid): number => (s.motion?.kind !== 'lower' || !s.piece ? 1 : s.piece.phase === 'rest' ? 1 : s.piece.phase === 'sink' ? smooth(Math.min(1, s.piece.clock / s.motion.time)) : 0);

/**
 * How many seconds a piece will stay at the height it is now: as long as
 * the rest it is in for a swaying piece (0 while it moves), and for any other
 * kind as long as nobody stands on it (Infinity).
 */
export const steadyFor = (s: Solid): number => {
  const m = s.motion;
  if (!m || !s.piece) return Infinity;
  if (m.kind === 'float') {
    // A crocodile's back: steady for what is left of its time up, and not at all while it rises or sinks.
    const now = floatPhase(m, s.piece.since ?? -1, s.piece.clock);
    return now.phase === 'rest' || now.phase === 'tell' ? now.left : 0;
  }
  if (m.kind !== 'sway') return Infinity;
  const now = swayPhase(m, s.piece.clock);
  return now.phase === 'rest' || now.phase === 'high' ? now.left : 0;
};
