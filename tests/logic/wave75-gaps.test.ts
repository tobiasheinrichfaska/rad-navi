// Gaps found by the wave-75 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it.
import { describe, expect, it } from 'vitest';
import { momentum } from '../../src/logic/wheel.ts';

describe('momentum: the stop test looks at the size of the speed, not its sign', () => {
  // mutant (`wheel.ts`, `Math.abs(further) < stop`): `further < stop`. Every negative speed (a wheel turned
  // backwards) would count as slower than `stop` and end at once after one step.
  it('a negative speed runs out like a positive one of the same size', () => {
    const slow = momentum(0, -0.0006, 16);
    expect(slow.v).toBeCloseTo(-0.0006 * Math.exp(-0.004 * 16), 12); // about -0.000563: above the stop speed
    expect(slow.v).toBeLessThan(-0.0005);
    expect(momentum(0, 0.0006, 16).v).toBeCloseTo(-slow.v, 12);
    // a negative speed below the stop speed ends it, as a positive one does
    expect(momentum(0, -0.0004, 16).v).toBe(0);
    expect(momentum(0, -0.0004, 16).turn).toBeCloseTo(-momentum(0, 0.0004, 16).turn, 12);
  });
});

describe('momentum: the friction below which the wheel glides straight', () => {
  // mutants (`wheel.ts`, `friction <= 1e-9`): `< 1e-9` (the edge itself would run the exponential), `<= 1e-8`
  // (a friction of 2e-9 would stop at once) and `<= 1e-10` (the edge would run the exponential)
  it('1e-9 glides the straight distance and stops, 2e-9 still brakes and goes on', () => {
    expect(momentum(0, 0.5, 16, 1e-9)).toEqual({ turn: 8, v: 0 });
    const r = momentum(0, 0.5, 16, 2e-9);
    expect(r.v).toBeCloseTo(0.5, 6);
    expect(r.turn).toBeCloseTo(8, 6);
  });
});
