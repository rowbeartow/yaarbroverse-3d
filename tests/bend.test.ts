// How a hill's trail turns over the ground (src/game/bend.ts).
import { describe, expect, it } from 'vitest';
import { Bend } from '../src/game/bend';

describe('a bend', () => {
  it('leaves a straight trail where it is', () => {
    const bend = new Bend([], 200);
    for (const [x, z] of [[0, 0], [5, -40], [-12, -199], [3, 20], [-4, -400]]) {
      const at = bend.to(x, z);
      expect(at.x).toBeCloseTo(x, 6);
      expect(at.z).toBeCloseTo(z, 6);
      expect(at.turn).toBeCloseTo(0, 9);
    }
  });

  it('comes round to each heading, and keeps the trail as long as it was', () => {
    const bend = new Bend([{ s: 50, over: 100, heading: 90 }], 400);
    expect(bend.headingAt(40)).toBe(0);
    expect(bend.headingAt(100)).toBeCloseTo(45, 6);
    expect(bend.headingAt(160)).toBe(90);
    // Past the turn it runs to the right, along +x, and across the trail is then +z.
    const a = bend.to(0, -200);
    const b = bend.to(0, -210);
    expect(b.x - a.x).toBeCloseTo(10, 3);
    expect(b.z - a.z).toBeCloseTo(0, 3);
    const right = bend.to(4, -200);
    expect(right.z - a.z).toBeCloseTo(4, 3);
    let long = 0;
    for (let s = 0; s < 300; s += 1) {
      const [p, q] = [bend.to(0, -s), bend.to(0, -s - 1)];
      long += Math.hypot(q.x - p.x, q.z - p.z);
    }
    expect(long).toBeCloseTo(300, 0);
  });

  it('curves to the right as above 0, and never folds the ground over on the inside of a turn', () => {
    const bend = new Bend([{ s: 20, over: 60, heading: 80 }], 200);
    expect(bend.curve(50)).toBeGreaterThan(0);
    // Far past the middle of the turn's own circle, two places down the trail still lie in the same order.
    const [p, q, on, ahead] = [bend.to(200, -49), bend.to(200, -51), bend.to(0, -49), bend.to(0, -51)];
    expect((q.x - p.x) * (ahead.x - on.x) + (q.z - p.z) * (ahead.z - on.z)).toBeGreaterThan(0);
  });
});
