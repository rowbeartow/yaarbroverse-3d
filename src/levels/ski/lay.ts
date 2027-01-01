// What a hill to ride is laid out with: gates, rows of rocks, logs, ice and
// ramps along a trail, woods beside it, and berries. The practice slope and
// the Selkirks are both made with these; how big and how many come from each
// level's own `difficulty.ts`. Seeded, so a hill is the same on every visit.

import { berryTrail, type Pickup } from '../../game/collect';
import type { Gate, Ice, Log, SledSpot } from '../../game/course';
import type { Hill, HillTree, Ramp, Side } from '../../game/hill';

/** What a difficulty changes about what stands on a trail. */
export interface TrailNumbers {
  /** How wide each trail is. */
  wide: number;
  /** Gates: metres from one to the next, half the way between the poles, and how far to each side of the trail they swing, as a share of its half. */
  gates: { apart: number; half: number; swing: number };
  /** Rows of rocks: metres from one row to the next, how many rocks in a row, and the least way through, metres. */
  rocks: { apart: number; many: number; gap: number };
  /** How much of the trail a log lies across: 1 is all of it, and has to be jumped. */
  log: number;
  /** How much of the trail's width the ice covers. */
  ice: number;
}

/** The same numbers every time for the same seed. */
export const seeded = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
};

export const ease = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Lays things on a hill's trails. Rocks go in with the trees, since a hero runs into both alike. */
export class Layer {
  readonly gates: Gate[] = [];
  readonly logs: Log[] = [];
  readonly iced: Ice[] = [];
  readonly ramps: Ramp[] = [];
  private readonly random = seeded(4711);
  private readonly half: number;

  constructor(
    private readonly numbers: TrailNumbers,
    private readonly trees: HillTree[],
  ) {
    this.half = numbers.wide / 2;
  }

  /** Gates from one place to another, swinging from side to side. */
  gate(side: Side, from: number, to: number, hand: number): void {
    const { apart, swing, half } = this.numbers.gates;
    const count = Math.floor((to - from) / apart) + 1;
    for (let i = 0; i < count; i += 1) {
      const s = from + i * apart;
      this.gates.push({ id: `${side.name}-${Math.round(s)}`, s, x: side.middle(s) + (i % 2 ? -hand : hand) * swing * this.half, half });
    }
  }

  /** Rows of rocks with a way through each, never twice running in the same place. */
  rocks(side: Side, from: number, to: number): void {
    const { apart: next, many, gap } = this.numbers.rocks;
    const { half, random } = this;
    let last = 0;
    for (let s = from; s <= to; s += next) {
      const room = half - gap / 2 - 0.2;
      let way = (random() * 2 - 1) * room;
      if (Math.abs(way - last) < room * 0.7) way = last > 0 ? way - room : way + room;
      // Never further from the last one than a hero at speed can get across.
      if (s > from) way = Math.max(last - 2.9, Math.min(last + 2.9, way));
      way = Math.max(-room, Math.min(room, way));
      last = way;
      // The nearest rocks stand at the edges of the way through, the rest beyond them.
      for (let i = 0; i < many; i += 1) {
        const hand = (i % 2 ? 1 : -1) * (way >= 0 ? 1 : -1);
        const across = way + hand * (gap / 2 + 0.75 + Math.floor(i / 2) * 2.1);
        if (Math.abs(across) > half - 0.3) continue;
        const at = s + (random() - 0.5) * 1.6;
        this.rock(side.middle(at) + across, at);
      }
    }
  }

  rock(x: number, s: number): void {
    this.trees.push({ x, z: -s, tall: 0.85 + 0.25 * this.random(), radius: 0.62 + 0.2 * this.random(), rock: true });
  }

  /** A log, from one edge of the trail toward the other. */
  log(side: Side, s: number, hand: number): void {
    const { numbers, half } = this;
    const middle = side.middle(s);
    const reach = numbers.wide * numbers.log;
    const from = hand < 0 ? middle - half - 0.5 : middle + half + 0.5 - reach;
    this.logs.push({ id: `${side.name}-log-${s}`, s, from: numbers.log >= 1 ? middle - half - 0.8 : from, to: numbers.log >= 1 ? middle + half + 0.8 : from + reach });
  }

  ice(side: Side, from: number, to: number, hand: number): void {
    const { numbers, half } = this;
    const reach = numbers.wide * numbers.ice;
    const middle = side.middle((from + to) / 2);
    const left = hand < 0 ? middle - half : middle + half - reach;
    this.iced.push({ s: from, to, left, right: left + reach });
  }

  ramp(side: Side, s: number, high = 1.5, long = 6, half = Math.min(2.4, this.half * 0.55)): Ramp {
    const ramp = { s, long, high, x: side.middle(s + long / 2), half };
    this.ramps.push(ramp);
    return ramp;
  }

  /** Everything laid so far, in order down the hill. */
  laid(): { gates: Gate[]; logs: Log[]; ice: Ice[] } {
    return { gates: [...this.gates].sort((a, b) => a.s - b.s), logs: [...this.logs].sort((a, b) => a.s - b.s), ice: this.iced };
  }
}

/** Marmots waiting with their sleds, by turns on the right and the left. */
export const sledSpots = (at: readonly number[]): SledSpot[] => at.map((s, i) => ({ id: `marmot-${i + 1}`, s, hand: i % 2 ? -1 : 1 }));

/** Plants firs, never nearer a trail than `clear` nor two in one place. */
export const planter = (trees: HillTree[], sides: readonly Side[]): ((x: number, s: number, tall: number, clear: number) => void) => {
  const beside = (x: number, s: number): number => Math.min(...sides.map((side) => Math.abs(x - side.middle(s)) - side.half));
  const rows = new Map<number, HillTree[]>();
  return (x, s, tall, clear) => {
    if (beside(x, s) < clear) return;
    const row = Math.floor(s / 4);
    for (const at of [row - 1, row, row + 1]) if (rows.get(at)?.some((other) => Math.hypot(other.x - x, other.z + s) < 2.1)) return;
    const tree = { x, z: -s, tall, radius: 0.22 + tall * 0.012 };
    trees.push(tree);
    rows.set(row, [...(rows.get(row) ?? []), tree]);
  };
};

/** Berries on a hill. */
export class Berries {
  constructor(
    private readonly hill: Hill,
    private readonly half: number,
  ) {}

  on(side: Side, s: number, across = 0, up = 0.9): { x: number; y: number; z: number } {
    const x = side.middle(s) + across * this.half;
    return { x, y: this.hill.ground(x, -s) + up, z: -s };
  }

  /** A line of them along a trail, from one place across it to another. */
  line(id: string, side: Side, from: number, to: number, count: number, a = 0, b = 0): Pickup[] {
    return Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1);
      return { id: `${id}-${i + 1}`, kind: 'berry' as const, ...this.on(side, from + (to - from) * t, a + (b - a) * ease(0, 1, t)) };
    });
  }

  /** In an arc off an edge, about where a hero at speed flies. */
  arc(id: string, side: Side, s: number, reach: number, up: number): Pickup[] {
    return berryTrail(id, this.on(side, s, 0, 1.2), this.on(side, s + reach, 0, 1.6), 6, up);
  }

  /** In an arc off a ramp. */
  offRamp(id: string, ramp: Ramp, top: number, up = 0.9): Pickup[] {
    const from = ramp.s + ramp.long + 2;
    const to = from + top * 0.75;
    return berryTrail(id, { x: ramp.x, y: this.hill.snow(ramp.x, -from) + 2, z: -from }, { x: ramp.x, y: this.hill.snow(ramp.x, -to) + 1.6, z: -to }, 5, up);
  }

  /** One in the middle of every gate. */
  inGates(gates: readonly Gate[]): Pickup[] {
    return gates.map((gate) => ({ id: `in-${gate.id}`, kind: 'berry' as const, x: gate.x, y: this.hill.ground(gate.x, -gate.s) + 0.9, z: -gate.s }));
  }
}
