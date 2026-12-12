// Gaps found by the wave-57 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it.
import { describe, expect, it } from 'vitest';
import { wedgePath } from '../../src/logic/wheel.ts';

describe('wave 57: wedgePath ends where the field ends', () => {
  // mutant (wheel.ts, the outer arcs): `from + s * step` -> `from - s * step`: the far end of the piece
  // swings round to the other side and the piece becomes a loop
  it('exact path of a quarter and of a half turn', () => {
    expect(wedgePath({ middle: 0, width: Math.PI / 2 }, 100, 40)).toBe(
      'M-70.711 -70.711 A100 100 0 0 1 70.711 -70.711 L28.284 -28.284 A40 40 0 0 0 -28.284 -28.284Z',
    );
    expect(wedgePath({ middle: 0, width: Math.PI }, 100, 40)).toBe(
      'M-100 0 A100 100 0 0 1 0 -100 A100 100 0 0 1 100 0 L40 0 A40 40 0 0 0 0 -40 A40 40 0 0 0 -40 0Z',
    );
    expect(wedgePath({ middle: 1, width: 1 }, 100, 40)).toBe(
      'M47.943 -87.758 A100 100 0 0 1 99.749 -7.074 L39.9 -2.829 A40 40 0 0 0 19.177 -35.103Z',
    );
  });

  it('the outer arcs run clockwise to the angle where the L line goes down to the inner ring', () => {
    const angleOf = (x: number, y: number) => Math.atan2(x, -y); // 0 = up, clockwise
    for (const width of [0.4, 1, Math.PI / 2, 2.5, Math.PI, 4, 5.5]) {
      for (const middle of [0, 1.3, -2]) {
        const path = wedgePath({ middle, width }, 100, 40);
        const outerEnds = [...path.matchAll(/A100 100 0 0 1 (\S+) (\S+)/g)].map((m) =>
          angleOf(Number(m[1]), Number(m[2])),
        );
        const line = /L(\S+) (\S+)/.exec(path)!;
        const lineAngle = angleOf(Number(line[1]), Number(line[2]));
        const turn = (a: number, b: number) =>
          (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        // the last outer end is the point above the L target, and each step is clockwise
        expect(
          turn(outerEnds.at(-1)!, lineAngle) < 1e-3 || turn(lineAngle, outerEnds.at(-1)!) < 1e-3,
        ).toBe(true);
        const start = /^M(\S+) (\S+)/.exec(path)!;
        let at = angleOf(Number(start[1]), Number(start[2]));
        let total = 0;
        for (const end of outerEnds) {
          const step = turn(at, end);
          expect(step).toBeLessThanOrEqual(Math.PI / 2 + 1e-2);
          total += step;
          at = end;
        }
        expect(total).toBeCloseTo(width, 2);
      }
    }
  });
});
