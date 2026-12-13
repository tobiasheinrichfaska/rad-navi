// Gaps found by the wave-78 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it.
import { describe, expect, it } from 'vitest';
import { wedgePath } from '../../src/logic/wheel.ts';

describe('wedgePath: a coordinate that rounds to nothing is "0", never "-0" (`num`)', () => {
  // A wedge of one radian whose first point (`middle - width / 2`) is at the angle `from` on a circle of
  // radius 1: the first coordinate is `sin(from)`. mutant (`wheel.ts`, `Math.abs(x) < 5e-4` in `num`):
  // `5e-5`. Then -3e-4 and -4.9e-4 (they print as "-0.000") would be "-0".
  const firstPoint = (value: number) => {
    const from = Math.asin(value);
    return wedgePath({ middle: from + 0.5, width: 1 }, 1, 0.5).split(' A')[0]!;
  };

  it('values under half a thousandth print as 0, also the negative ones', () => {
    expect(firstPoint(3e-4)).toBe('M0 -1');
    expect(firstPoint(-3e-4)).toBe('M0 -1');
    expect(firstPoint(-4.9e-4)).toBe('M0 -1');
    expect(firstPoint(4.9e-4)).toBe('M0 -1');
    expect(firstPoint(0)).toBe('M0 -1');
  });

  // mutant `5e-4` as `5e-3` (a coordinate of 0.001 would vanish): the edge is half a thousandth
  it('from half a thousandth on a coordinate is written with its three decimals', () => {
    expect(firstPoint(5.1e-4)).toBe('M0.001 -1');
    expect(firstPoint(-5.1e-4)).toBe('M-0.001 -1');
    expect(firstPoint(1e-3)).toBe('M0.001 -1');
    expect(firstPoint(-1e-3)).toBe('M-0.001 -1');
  });
});

describe('wedgePath: exactly half a thousandth is still written (wave 79, the edge of `num`)', () => {
  // `firstPoint` above goes through `middle - width / 2`, which rounds a little, so it never lands on
  // 5e-4 exactly. Here the wedge is 2^-33 wide and `middle` is `from + 2^-34` (both exact in the same
  // binade), so `middle - width / 2` gives `from` back bit for bit and `Math.sin(from)` is 5e-4 itself.
  // mutant (`wheel.ts`, `Math.abs(x) < 5e-4` in `num`): `<= 5e-4` (the edge would print as "0").
  const width = 2 ** -33;
  const firstPoint = (value: number) => {
    const from = Math.asin(value);
    expect(Math.sin(from)).toBe(value); // the premise, so the test cannot pass by a different value
    const path = wedgePath({ middle: from + width / 2, width }, 1, 0.5);
    return path.split(' A')[0]!;
  };

  it('5e-4 itself keeps its three decimals, positive and negative', () => {
    expect(firstPoint(5e-4)).toBe('M0.001 -1');
    expect(firstPoint(-5e-4)).toBe('M-0.001 -1');
  });
});
