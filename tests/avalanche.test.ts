// An avalanche down a hill (src/game/avalanche.ts), on its own.
import { describe, expect, it } from 'vitest';
import { SLIDE, newSlide, resetSlide, slideGap, stepSlide, type SlideEvent, type SlideNumbers, type SlideState } from '../src/game/avalanche';

const spot = { from: 100, to: 260 };
const numbers: SlideNumbers = { behind: 30, speed: 0.75, ends: 0.9, keeps: 20, spares: 0 };
const DT = 1 / 60;

/** Runs it against a hero whose speed is given for each moment. */
const chase = (speed: (s: number) => number, each: SlideNumbers = numbers, seconds = 30): { state: SlideState; s: number; events: SlideEvent['what'][]; widest: number } => {
  const state = newSlide();
  const events: SlideEvent['what'][] = [];
  let s = 90;
  let widest = 0;
  for (let t = 0; t < seconds && !events.includes('caught') && !events.includes('spent'); t += DT) {
    s += speed(s) * DT;
    events.push(...stepSlide(state, spot, each, 13, s, false, DT).map((event) => event.what));
    if (state.clock > 5) widest = Math.max(widest, slideGap(state, s) ?? 0);
  }
  return { state, s, events, widest };
};

describe('an avalanche', () => {
  it('waits until a hero passes, breaks loose behind them, and spends itself at its end', () => {
    const state = newSlide();
    expect(stepSlide(state, spot, numbers, 13, 99, false, DT)).toEqual([]);
    expect(slideGap(state, 99)).toBe(null);
    expect(stepSlide(state, spot, numbers, 13, 101, false, DT)).toEqual([{ what: 'breaks' }]);
    expect(slideGap(state, 101)).toBeCloseTo(30);
    const { events } = chase(() => 14);
    expect(events).toEqual(['breaks', 'spent']);
  });

  it('catches a hero who stops, with a warning first', () => {
    const { events, state, s } = chase((at) => (at < 150 ? 13 : 0));
    expect(events).toEqual(['breaks', 'near', 'caught']);
    expect(slideGap(state, s)!).toBeLessThanOrEqual(SLIDE.reaches);
  });

  it('is never left far behind by a fast one', () => {
    expect(chase(() => 17).widest).toBeLessThan(numbers.keeps + 9);
  });

  it('never comes nearer than it spares, and so never catches', () => {
    const spares = { ...numbers, spares: 7 };
    const { events, state, s } = chase((at) => (at < 150 ? 13 : 0), spares);
    expect(events).not.toContain('caught');
    expect(slideGap(state, s)!).toBeGreaterThanOrEqual(7 - 1e-6);
  });

  it('does not take a hero who is being set down, and waits again above one sent back', () => {
    const state: SlideState = { phase: 'running', s: 149.9, speed: 10, clock: 4 };
    expect(stepSlide(state, spot, numbers, 13, 150, true, DT)).toEqual([]);
    resetSlide(state, spot, 90);
    expect(state.phase).toBe('waiting');
    resetSlide(state, spot, 300);
    expect(state.phase).toBe('spent');
  });
});
