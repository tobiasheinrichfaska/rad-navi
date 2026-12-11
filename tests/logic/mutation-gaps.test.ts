// Gaps found by the mutation test of audit wave 44: every test passes on the original and fails on
// a hand-applied mutant of the rule named in its title. No clocks, no randomness.
import { describe, expect, it } from 'vitest';
import {
  smooth,
  unfold,
  gearPath,
  fieldWedge,
  fieldWidth,
  angleDiff,
} from '../../src/logic/wheel.ts';
import {
  pageAtPointer,
  pageUnder,
  toGroup,
  layoutOf,
  frictionSizes,
  TOP,
} from '../../src/logic/ring.ts';
import { topIndex, turnFor } from '../../src/logic/picker.ts';
import { DEAD_ZONE, turnAngle, wheelIsTaken } from '../../src/logic/scroll.ts';
import { TAP_SLOP, TURN_SLOP, gesture } from '../../src/logic/zones.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { gearTrain, tipRadius, type Gear } from '../../src/logic/gears.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';
import { evenTree } from './fixtures.ts';

const PINNED = {
  module: 8,
  idlerX: 121.679,
  idlerY: 301.241,
  compoundX: 210.459,
  compoundY: 480.457,
};

const emptyLayout = () => layoutOf(distributor('root', 'Root', []));
const onePageLayout = () =>
  layoutOf(distributor('root', 'Root', [{ id: 'a', name: 'A', page: 'a' }]));

describe('wheel.ts: smooth', () => {
  it('the first half is the cubic 4q^3, the second its mirror, continuous at 0.5', () => {
    expect(smooth(0.25)).toBeCloseTo(0.0625, 12);
    expect(smooth(0.75)).toBeCloseTo(0.9375, 12);
    expect(smooth(0.45)).toBeCloseTo(0.3645, 12);
    expect(smooth(0.55)).toBeCloseTo(0.6355, 12);
    expect(smooth(0.5)).toBeCloseTo(0.5, 12);
    expect(smooth(0.49999999)).toBeCloseTo(0.5, 6);
    expect(smooth(0.50000001)).toBeCloseTo(0.5, 6);
  });
  it('is clamped to 0..1', () => {
    expect(smooth(-3)).toBe(0);
    expect(smooth(7)).toBe(1);
  });
});

describe('wheel.ts: unfold at p = 1', () => {
  it.each([1, 2, 3, 4, 5, 8])('%i field(s) end as the wheel turned by `turn`', (n) => {
    const source = fieldWedge(5, 0.3, 8);
    unfold(source, n, 0.2, 1).forEach((k, j) => {
      const want = fieldWedge(j, 0.2, n);
      expect(Math.abs(angleDiff(k.middle, want.middle))).toBeLessThan(1e-9);
      expect(k.width).toBeCloseTo(fieldWidth(n), 9);
    });
  });
  it('at p = 0 the fields share the source', () => {
    const source = fieldWedge(5, 0.3, 8);
    const fields = unfold(source, 4, 0.2, 0);
    expect(fields[0]?.width).toBeCloseTo(source.width / 4, 9);
    expect((fields[0]?.middle ?? 0) + (fields[3]?.middle ?? 0)).toBeCloseTo(2 * source.middle, 9);
  });
});

describe('wheel.ts: gearPath', () => {
  it('tooth i stands at i * 2pi / teeth (tooth 0 at the top)', () => {
    const teeth = 12;
    const pts = [...gearPath(teeth, 30, 38).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]) as [number, number][];
    expect(pts).toHaveLength(teeth * 4);
    for (let i = 0; i < teeth; i++) {
      const [x1, y1] = pts[i * 4 + 1] as [number, number];
      const [x2, y2] = pts[i * 4 + 2] as [number, number];
      const mid = Math.atan2((x1 + x2) / 2, -(y1 + y2) / 2);
      expect(Math.cos(mid - (i * 2 * Math.PI) / teeth)).toBeCloseTo(1, 3);
      expect(Math.hypot(x1, y1)).toBeCloseTo(38, 2);
    }
  });
});

describe('wheel.ts: gearPath guard (audit wave 46)', () => {
  // alone and first: a missing guard loops for ever (or runs out of memory) on Infinity, so the
  // mutant fails here at once and clearly; the short timeout makes it fail instead of waiting
  it('gives an empty path at once for Infinity', { timeout: 2000 }, () => {
    expect(gearPath(Infinity, 30, 38)).toBe('');
    expect(gearPath(-Infinity, 30, 38)).toBe('');
  });
  it('gives an empty path, and returns at once, for a count that is no whole number from 1 to 1000', () => {
    for (const teeth of [0, -1, -12, Number.NaN, 2 ** 53, 1001, 2.5, 12.0000001, Number.MIN_VALUE])
      expect(gearPath(teeth, 30, 38), String(teeth)).toBe('');
  });
  it('keeps drawing every valid count (1 and 1000 included)', () => {
    for (const teeth of [1, 2, 12, 1000]) {
      const path = gearPath(teeth, 30, 38);
      expect(path.startsWith('M'), String(teeth)).toBe(true);
      expect(path.endsWith('Z')).toBe(true);
      expect(path.match(/L/g)).toHaveLength(teeth * 4 - 1);
    }
    expect(gearPath(1001, 30, 38)).toBe('');
  });
});

describe('wheel.ts: gearPath tooth shape', () => {
  it('a tooth runs root -0.27, tip -0.17, tip +0.17, root +0.27 of a pitch around its middle', () => {
    const teeth = 10;
    const pitch = (2 * Math.PI) / teeth;
    const pts = [...gearPath(teeth, 30, 38).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]) as [number, number][];
    const at = ([x, y]: [number, number]) => Math.atan2(x, -y);
    [-0.27, -0.17, 0.17, 0.27].forEach((k, i) => {
      expect(at(pts[i] as [number, number])).toBeCloseTo(k * pitch, 2);
    });
    expect(Math.hypot(...(pts[0] as [number, number]))).toBeCloseTo(30, 2);
    expect(Math.hypot(...(pts[1] as [number, number]))).toBeCloseTo(38, 2);
  });
});

describe('picker.ts', () => {
  const n = 14;
  const w = (2 * Math.PI) / n;
  it('turnFor lands odd multiples of pi on the right field', () => {
    expect(topIndex(turnFor(7, n, 0), n)).toBe(7);
    expect(topIndex(turnFor(7, n, 3 * Math.PI), n)).toBe(7);
    expect(topIndex(turnFor(7, n, -Math.PI), n)).toBe(7);
    expect(turnFor(7, n, 0)).toBeCloseTo(Math.PI, 9);
  });
  it('turnFor takes the nearest turn, no extra round', () => {
    expect(turnFor(0, 1, 4 * Math.PI)).toBeCloseTo(4 * Math.PI, 9);
    expect(turnFor(2, n, 0.1)).toBeCloseTo(-2 * w, 9);
    expect(turnFor(2, n, 2 * Math.PI + 0.1)).toBeCloseTo(-2 * w + 2 * Math.PI, 9);
  });
  it('topIndex rounds to the nearest field', () => {
    expect(topIndex(-0.6 * w, n)).toBe(1);
    expect(topIndex(-0.4 * w, n)).toBe(0);
    expect(topIndex(0.6 * w, n)).toBe(n - 1);
  });
  it('n <= 0 is index 0 and turn 0 (no NaN)', () => {
    expect(topIndex(1, 0)).toBe(0);
    expect(topIndex(1, -2)).toBe(0);
    expect(turnFor(3, 0, 5)).toBe(0);
    expect(turnFor(3, -1, 5)).toBe(0);
  });
});

describe('ring.ts: pageAtPointer, pageUnder, toGroup', () => {
  it('pageAtPointer rounds x.5 up and wraps', () => {
    const layout = layoutOf(evenTree()); // 27 pages
    expect(pageAtPointer(layout, 4.5)).toBe(5);
    expect(pageAtPointer(layout, 4.4)).toBe(4);
    expect(pageAtPointer(layout, 4.6)).toBe(5);
    expect(pageAtPointer(layout, -0.6)).toBe(26);
    expect(pageAtPointer(layout, 26.5)).toBe(0);
  });
  it('pageUnder rounds x.5 up (at the pointer angle the page is the position)', () => {
    const layout = layoutOf(evenTree());
    expect(pageUnder(layout, TOP.offset, 4.5)).toBe(5);
    expect(pageUnder(layout, TOP.offset, 4.4)).toBe(4);
    expect(pageUnder(layout, TOP.offset, 4.6)).toBe(5);
  });
  it('an empty layout gives page 0, never NaN', () => {
    const empty = emptyLayout();
    expect(pageAtPointer(empty, 3)).toBe(0);
    expect(pageAtPointer(empty, -3.5)).toBe(0);
    expect(pageUnder(empty, 1, 3)).toBe(0);
  });
  it('a one-page layout gives page 0 whatever the position', () => {
    const one = onePageLayout();
    expect(pageAtPointer(one, 1)).toBe(0);
    expect(pageAtPointer(one, 3.2)).toBe(0);
    expect(pageUnder(one, 0.7, 5.5)).toBe(0);
  });
  it('toGroup: a half turn away goes up, below it stays; whole turns are kept exact', () => {
    const layout = layoutOf(evenTree()); // group 0 stands at 1, 27 positions round
    expect(toGroup(layout, 0, 1)).toBe(1);
    expect(toGroup(layout, 0, 14.5)).toBe(28);
    expect(toGroup(layout, 0, 14.4)).toBe(1);
    expect(toGroup(layout, 0, 14.6)).toBe(28);
    expect(toGroup(layout, 0, 13.9)).toBe(1);
    expect(toGroup(layout, 0, -12.5)).toBe(1);
    expect(toGroup(layout, 0, -12.6)).toBe(-26);
    expect(toGroup(layout, 4, 0)).toBe(13);
  });
  it('toGroup on a one-page layout keeps its whole turn', () => {
    expect(toGroup(onePageLayout(), 0, 3.3)).toBe(3);
  });
  it('a layout of several pages in one area only', () => {
    const pages = { x: { name: 'X' }, y: { name: 'Y' } };
    const layout = layoutOf(distributor('root', 'R', [areaNode(pages, 'a', 'A', ['x', 'y'])]));
    expect(pageAtPointer(layout, 1.5)).toBe(0);
    expect(pageAtPointer(layout, 0.5)).toBe(1);
  });
});

describe('ring.ts: frictionSizes', () => {
  it('a narrow viewport: the bottom wheel is bounded by half the width less the margin', () => {
    const s = frictionSizes(300, 1000);
    expect(s.rBottom).toBe(140);
    expect(s.rTop).toBe(276);
    expect(s.bottomY).toBe(850);
    expect(s.contact).toBe(710);
    expect(s.topY).toBe(434);
  });
  it('a wide viewport: both radii follow the height', () => {
    const s = frictionSizes(1200, 600);
    expect(s.rBottom).toBeCloseTo(126, 9);
    expect(s.rTop).toBeCloseTo(372, 9);
  });
  it('the margin is a parameter', () => {
    expect(frictionSizes(300, 1000, 20).rBottom).toBe(130);
  });
  it('the minimum sizes', () => {
    expect(frictionSizes(100, 100).rBottom).toBe(90);
    expect(frictionSizes(100, 100).rTop).toBe(150);
  });
});

describe('scroll.ts and zones.ts: thresholds', () => {
  it('DEAD_ZONE is 6 px: dx 5 turns nothing and is not taken, dx 6 does', () => {
    expect(DEAD_ZONE).toBe(6);
    expect(turnAngle(1, 5, 0.5)).toBe(0);
    expect(turnAngle(1, -5, 0.5)).toBe(0);
    expect(turnAngle(1, 6, 0.5)).toBe(-0.5);
    expect(turnAngle(1, -6, 0.5)).toBe(0.5);
    expect(wheelIsTaken(100, 5)).toBe(false);
    expect(wheelIsTaken(100, -5)).toBe(false);
    expect(wheelIsTaken(100, 6)).toBe(true);
    expect(wheelIsTaken(100, -6)).toBe(true);
  });
  it('TAP_SLOP is 8 px (a hub or a piece moves from beyond it), TURN_SLOP 2 px (from it)', () => {
    expect(TAP_SLOP).toBe(8);
    expect(TURN_SLOP).toBe(2);
    for (const zone of ['hub', 'piece'] as const) {
      expect(gesture(zone, 8)).toBe('pending');
      expect(gesture(zone, 8.01)).toBe('active');
    }
    expect(gesture('turn', 1.99)).toBe('pending');
    expect(gesture('turn', 2)).toBe('active');
  });
});

describe('shortcuts.ts: fitLabel', () => {
  it('an empty name counts as one letter (Math.max(1, …)): it still shrinks in a tiny hub', () => {
    expect(fitLabel('', 2, 14)).toEqual({ text: '', size: 8 });
  });
  it('a name that fits keeps its size, a longer one shrinks and is cut only at the minimum', () => {
    expect(fitLabel('ABCD', 40, 14)).toEqual({ text: 'ABCD', size: 14 });
    const shrunk = fitLabel('ABCDEFGH', 40, 14);
    expect(shrunk.text).toBe('ABCDEFGH');
    expect(shrunk.size).toBeCloseTo(40 / (0.58 * 8), 9);
    expect(fitLabel('ABCDEFGHIJ', 20, 14)).toEqual({ text: 'ABC…', size: 8 });
  });
  it('a one-letter name is never cut, however narrow', () => {
    expect(fitLabel('A', 1, 14)).toEqual({ text: 'A', size: 8 });
  });
});

describe('gears.ts: absolute values', () => {
  const gear = (pitchRadius: number): Gear => ({
    name: 'idler',
    x: 0,
    y: 0,
    teeth: 14,
    pitchRadius,
  });
  it('tipRadius is the pitch radius plus 0.9 modules', () => {
    expect(tipRadius(gear(10), 2)).toBeCloseTo(11.8, 12);
    expect(tipRadius(gear(0), 10)).toBeCloseTo(9, 12);
  });
  it('the train between two hubs has fixed places, the idler to the left', () => {
    const train = gearTrain({ x: 200, y: 600 }, { x: 200, y: 200 });
    const by = (name: string) => train.gears.find((g) => g.name === name) as Gear;
    expect(train.module).toBeCloseTo(PINNED.module, 6);
    expect(by('bottom')).toMatchObject({ x: 200, y: 600, teeth: 10 });
    expect(by('top')).toMatchObject({ x: 200, y: 200, teeth: 18 });
    expect(by('idler').teeth).toBe(14);
    expect(by('idler').x).toBeCloseTo(PINNED.idlerX, 3);
    expect(by('idler').y).toBeCloseTo(PINNED.idlerY, 3);
    expect(by('compoundSmall').x).toBeCloseTo(PINNED.compoundX, 3);
    expect(by('compoundSmall').y).toBeCloseTo(PINNED.compoundY, 3);
    expect(by('compoundLarge').x).toBe(by('compoundSmall').x);
    // the meshing distances: pitch radius + pitch radius
    const apart = (a: Gear, b: Gear) => Math.hypot(a.x - b.x, a.y - b.y);
    expect(apart(by('bottom'), by('compoundSmall'))).toBeCloseTo(120, 6);
    expect(apart(by('compoundLarge'), by('idler'))).toBeCloseTo(200, 6);
    expect(apart(by('idler'), by('top'))).toBeCloseTo(128, 6);
    expect(by('idler').x).toBeLessThan(200);
    expect(by('compoundSmall').x).toBeGreaterThan(200);
  });
});

describe('gears.ts: a chain that does not close (zigzag 1 or less)', () => {
  // the search turns the first link from 5 to 85 degrees; with no zigzag nothing meets, and the idler
  // falls back to the middle between the compound gear (last tried place) and the upper hub
  it.each([0.5, 0.8, 1])(
    'zigzag %s: the idler sits in the middle of compound gear and top',
    (z) => {
      const train = gearTrain({ x: 150, y: 600 }, { x: 260, y: 200 }, z);
      const by = (name: string) => train.gears.find((g) => g.name === name) as Gear;
      const c = by('compoundSmall');
      const top = by('top');
      expect(by('idler').x).toBeCloseTo((c.x + top.x) / 2, 9);
      expect(by('idler').y).toBeCloseTo((c.y + top.y) / 2, 9);
      expect(by('idler').x).not.toBeCloseTo((c.x + 150) / 2, 1); // not the middle with the lower hub
    },
  );
});
