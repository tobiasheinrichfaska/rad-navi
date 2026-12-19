// Wave 117 (finding of the wave 116 audit): the search of `gearTrain` turns the first link from 5 to 85 degrees away from the straight
// way (`degrees <= 85` in `gears.ts`). `85` as `84`, `86` or `93.5` survived `npm test` and the whole e2e
// suite: the test of a chain that does not close (`mutation-gaps.test.ts`, zigzag 1 or less) only checks
// that the idler sits in the middle of compound gear and top, not where the compound gear stands, and
// with the harness' zigzag 1.12 the search ends long before 85. With no zigzag nothing meets, the loop
// runs to its last degree and the compound gear stays at the last place tried: exactly 85 degrees.
import { describe, expect, it } from 'vitest';
import { gearTrain, TOOTH_COUNTS } from '../../src/logic/gears.ts';

describe('gears.ts: where the compound gear stands when no idler place is found', () => {
  it.each([0.5, 0.8, 1])(
    'zigzag %s: the first link ends 85 degrees away from the straight way, one link long',
    (z) => {
      const bottom = { x: 150, y: 600 };
      const top = { x: 260, y: 200 };
      const train = gearTrain(bottom, top, z);
      const c = train.gears.find((g) => g.name === 'compoundSmall')!;
      const d1 = (train.module * (TOOTH_COUNTS.bottom + TOOTH_COUNTS.compoundSmall)) / 2;
      const a = { x: c.x - bottom.x, y: c.y - bottom.y };
      const b = { x: top.x - bottom.x, y: top.y - bottom.y };
      expect(Math.hypot(a.x, a.y)).toBeCloseTo(d1, 9);
      const degrees =
        (Math.acos((a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y))) * 180) /
        Math.PI;
      expect(degrees).toBeCloseTo(85, 6);
    },
  );
});
