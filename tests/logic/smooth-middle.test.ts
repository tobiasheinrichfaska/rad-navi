// Wave 117 (finding of the wave 116 audit): `smooth` (wheel.ts) between 0.5 and 0.55. `q < 0.5` as `q < 0.55` survived `npm test`
// and the whole e2e suite: the tests of `mutation-gaps.test.ts` sample 0.25, 0.45, 0.5, 0.55, 0.75 and
// 0.5 +- 1e-8, so the only point near the switch that lies on the wrong side is 0.5 + 1e-8, where both
// cubics are still 0.5 within 6 digits. The mutant puts the first cubic 4q^3 on (0.5, 0.55) and jumps
// there: smooth(0.52) = 0.562432 instead of 0.557632.
import { expect, it } from 'vitest';
import { smooth } from '../../src/logic/wheel.ts';

it('smooth: just after the middle it is already the mirrored cubic, not the first one', () => {
  expect(smooth(0.52)).toBeCloseTo(0.557632, 9);
  expect(smooth(0.52) + smooth(0.48)).toBeCloseTo(1, 12);
});
