// Gaps found by the wave-77 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it.
import { describe, expect, it } from 'vitest';
import { momentum } from '../../src/logic/wheel.ts';
import { gearTrain, turns } from '../../src/logic/gears.ts';

describe('momentum: a speed exactly at the stop speed is not yet stopped', () => {
  // mutant (`wheel.ts`, `Math.abs(further) < stop`): `<=`. With `ms` 0 nothing brakes, so `further` is
  // exactly `v`: a speed equal to `stop` goes on (`<` is false), it does not end.
  it('momentum(0, stop, 0) keeps the speed and does not move; one step below it ends', () => {
    expect(momentum(0, 0.0004, 0)).toEqual({ turn: 0, v: 0.0004 });
    expect(momentum(0, -0.0004, 0)).toEqual({ turn: 0, v: -0.0004 });
    expect(momentum(0, 0.0004, 0, 0.004, 0.0004).v).toBe(0.0004); // the same with the stop given
    expect(momentum(0, 0.0003999, 0).v).toBe(0);
    // an own stop speed: the edge is the given value, not the default
    expect(momentum(0, 0.01, 0, 0.004, 0.01).v).toBe(0.01);
  });
});

describe('turns: a train without all five gears gives no turn', () => {
  // mutant (`gears.ts`, the guard of `turns`, `||` as `&&`): one missing gear would no longer stop at
  // the guard, and the first `mesh` would read a gear that is not there.
  it('three of the five gears: zeros, one per gear', () => {
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    const short = { ...train, gears: train.gears.slice(0, 3) };
    expect(short.gears).toHaveLength(3);
    expect(turns(short, 1)).toEqual([0, 0, 0]);
  });

  it('each single missing gear gives zeros, the whole train gives the turns', () => {
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    for (const name of ['bottom', 'compoundSmall', 'compoundLarge', 'idler', 'top'] as const) {
      const without = { ...train, gears: train.gears.filter((g) => g.name !== name) };
      expect(turns(without, 1)).toEqual(without.gears.map(() => 0));
    }
    expect(turns(train, 1)[train.gears.findIndex((g) => g.name === 'bottom')]).toBe(1);
  });
});
