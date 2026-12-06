import { describe, expect, it } from 'vitest';
import { restAfter, wheelSteps } from '../../src/logic/scroll.ts';

function run(count: number, delta: number, gap: number, start = 10_000) {
  const state = { rest: 0, seen: start - gap };
  let steps = 0;
  for (let i = 0; i < count; i++) {
    const t = start + i * gap;
    const turn = wheelSteps(restAfter(state, t), delta, 0);
    state.rest = turn.rest;
    state.seen = t;
    steps += turn.steps;
  }
  return steps;
}

describe('restAfter', () => {
  it('60 touchpad events of 4 px every 16 ms add up to at least two pages', () => {
    expect(run(60, 4, 16)).toBeGreaterThanOrEqual(2);
  });

  it('keeps the rest within 400 ms and drops it after a longer pause', () => {
    expect(restAfter({ rest: 40, seen: 1000 }, 1400)).toBe(40);
    expect(restAfter({ rest: 40, seen: 1000 }, 1401)).toBe(0);
    expect(restAfter({ rest: -40, seen: 1000 }, 1500)).toBe(0);
  });

  it('a pause over 400 ms discards the rest before the next event', () => {
    const first = wheelSteps(restAfter({ rest: 0, seen: 0 }, 5000), 60, 0);
    expect(first).toEqual({ steps: 0, rest: 60 });
    const later = wheelSteps(restAfter({ rest: first.rest, seen: 5000 }, 5500), 60, 0);
    expect(later.steps).toBe(0);
    expect(later.rest).toBe(60);
  });
});
