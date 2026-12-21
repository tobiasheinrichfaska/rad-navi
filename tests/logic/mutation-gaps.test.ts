// Gaps found by the mutation test of audit wave 44: every test passes on the original and fails on
// a hand-applied mutant of the rule named in its title. No clocks, no randomness.
import { describe, expect, it, vi } from 'vitest';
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
import {
  BADGE_FONT,
  BADGE_HEIGHT,
  MIN_NAME_FONT,
  clipBadge,
  cleanBadge,
  fitBadge,
} from '../../src/logic/badge.ts';
import { areaColor, FOCUS_CSS } from '../../src/ui/colors.ts';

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

describe('wheel.ts: gearPath, all four points of a tooth (wave 144)', () => {
  // `xy(middle + pitch * 0.27, root)` as `xy(pitch * 0.27, root)` (the last root point of every tooth but the first
  // on tooth 0's angle) survived: the test above reads only the two tip points of each tooth.
  it('each tooth runs root, tip, tip, root at -0.27, -0.17, +0.17, +0.27 of the pitch around its middle', () => {
    const teeth = 12;
    const root = 30;
    const tip = 38;
    const pitch = (2 * Math.PI) / teeth;
    const pts = [...gearPath(teeth, root, tip).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]) as [number, number][];
    expect(pts).toHaveLength(teeth * 4);
    const radii = [root, tip, tip, root];
    const offsets = [-0.27, -0.17, 0.17, 0.27];
    for (let i = 0; i < teeth; i++) {
      for (let k = 0; k < 4; k++) {
        const [x, y] = pts[i * 4 + k] as [number, number];
        expect(Math.hypot(x, y)).toBeCloseTo(radii[k] as number, 2);
        const want = i * pitch + (offsets[k] as number) * pitch;
        expect(Math.cos(Math.atan2(x, -y) - want)).toBeCloseTo(1, 4);
      }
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
  // wave 89: three digits (|difference| < 0.0005 rad) instead of two: a root width of `pitch * 0.275` or
  // `0.265` (and a tip of 0.175 or 0.165) differs by 0.003 rad and passed at two digits; the path's own
  // rounding (0.01 px at a radius of 30) is 0.0002 rad
  it('a tooth runs root -0.27, tip -0.17, tip +0.17, root +0.27 of a pitch around its middle', () => {
    const teeth = 10;
    const pitch = (2 * Math.PI) / teeth;
    const pts = [...gearPath(teeth, 30, 38).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]) as [number, number][];
    const at = ([x, y]: [number, number]) => Math.atan2(x, -y);
    [-0.27, -0.17, 0.17, 0.27].forEach((k, i) => {
      expect(at(pts[i] as [number, number])).toBeCloseTo(k * pitch, 3);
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
    expect(fitLabel('abcd', 40, 14)).toEqual({ text: 'abcd', size: 14 });
    const shrunk = fitLabel('abcdeghn', 40, 14);
    expect(shrunk.text).toBe('abcdeghn');
    expect(shrunk.size).toBeCloseTo(40 / (0.58 * 8), 9);
    expect(fitLabel('abcdeghnop', 24, 14)).toEqual({ text: 'abc…', size: 8 });
  });
  it('a one-letter name is never cut, however narrow', () => {
    expect(fitLabel('a', 1, 14)).toEqual({ text: 'a', size: 8 });
  });
  // wave 103: `letters.length <= 1` in `fitLabel`; a lone character of two UTF-16 units (the count is of characters, not of `name.length`); the mutant `< 1` fails it as well
  it('a one-character emoji name is never cut either', () => {
    expect(fitLabel('😀', 5, 16).text).toBe('😀');
  });
  // wave 115: `total <= budget` in `fitLabel` (the audit called the equality unreachable; it is not, because zero-width characters count 0: a soft hyphen after a `t` is a name of 0.37 em); the mutant `<` cuts the name to `t…` where the budget is exactly spent
  it('a name that just fits the budget at the minimum size is kept whole (the budget is met exactly)', () => {
    expect(fitLabel('t\u00AD', 3.7, 14, 10)).toEqual({ text: 't\u00AD', size: 10 });
    expect(fitLabel('\u00AD\u00AD', 0, 14)).toEqual({ text: '\u00AD\u00AD', size: 8 });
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

// Wave 99: of the two places where the idler could mesh, it takes the one with the smaller x (the zigzag side), whichever
// way the upper hub lies from the lower one (below, left, right); the places are pinned and the other one is shown to
// be further right.
describe('gears.ts: the idler takes the intersection with the smaller x (wave 99)', () => {
  const cases = [
    {
      name: 'upper hub below the lower one',
      bottom: { x: 100, y: 100 },
      top: { x: 100, y: 500 },
      idler: [14.4, 404.9],
    },
    {
      name: 'upper hub left of the lower one',
      bottom: { x: 500, y: 300 },
      top: { x: 100, y: 300 },
      idler: [195.1, 214.4],
    },
    {
      name: 'upper hub right of the lower one',
      bottom: { x: 100, y: 300 },
      top: { x: 500, y: 300 },
      idler: [398.8, 221.7],
    },
    {
      name: 'upper hub above and left',
      bottom: { x: 300, y: 500 },
      top: { x: 100, y: 100 },
      idler: [72.3, 240.4],
    },
  ];
  it.each(cases)('$name', ({ bottom, top, idler }) => {
    const train = gearTrain(bottom, top);
    const by = (name: string) => train.gears.find((g) => g.name === name) as Gear;
    const i = by('idler');
    const c = by('compoundLarge');
    expect(i.x).toBeCloseTo(idler[0] as number, 1);
    expect(i.y).toBeCloseTo(idler[1] as number, 1);
    // the other place: the mirror image of the idler across the line from the compound gear to the upper hub
    const dx = top.x - c.x;
    const dy = top.y - c.y;
    const k = ((i.x - c.x) * dx + (i.y - c.y) * dy) / (dx * dx + dy * dy);
    const otherX = 2 * (c.x + k * dx) - i.x;
    const otherY = 2 * (c.y + k * dy) - i.y;
    // it meshes with both neighbours as well, so it is the other solution of the same two circles ...
    const d2 = by('compoundLarge').pitchRadius + i.pitchRadius;
    const d3 = i.pitchRadius + by('top').pitchRadius;
    expect(Math.hypot(otherX - c.x, otherY - c.y)).toBeCloseTo(d2, 6);
    expect(Math.hypot(otherX - top.x, otherY - top.y)).toBeCloseTo(d3, 6);
    // ... and it lies further right
    expect(i.x).toBeLessThan(otherX);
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

// ---- audit wave 52 ----

describe('colors.ts: areaColor', () => {
  const NINE = [
    '#e0481f',
    '#2563c9',
    '#7a4fc9',
    '#1a7f37',
    '#b45309',
    '#0e7490',
    '#a21caf',
    '#4d7c0f',
    '#4338ca',
  ];
  it('index to colour, in the order of the tree', () => {
    NINE.forEach((c, i) => expect(areaColor(i)).toBe(c));
  });
  it('wraps after nine', () => {
    expect(areaColor(9)).toBe(NINE[0]);
    expect(areaColor(10)).toBe(NINE[1]);
    expect(areaColor(17)).toBe(NINE[8]);
    expect(areaColor(18)).toBe(NINE[0]);
    expect(areaColor(22)).toBe(NINE[4]);
  });
  it('negative indices count from the end (not a hole, not NaN)', () => {
    expect(areaColor(-1)).toBe(NINE[8]);
    expect(areaColor(-2)).toBe(NINE[7]);
    expect(areaColor(-9)).toBe(NINE[0]);
    expect(areaColor(-10)).toBe(NINE[8]);
    expect(areaColor(-19)).toBe(NINE[8]);
  });
  it('an index that is no whole number (NaN, 1.5) falls back to the first colour (wave 112)', () => {
    // `AREAS[index]` is a hole there; the `?? AREAS[0]` fallback is the only thing between it and `undefined`
    expect(areaColor(Number.NaN)).toBe(NINE[0]);
    expect(areaColor(1.5)).toBe(NINE[0]);
    expect(areaColor(-0.5)).toBe(NINE[0]);
  });
});

describe('colors.ts: FOCUS_CSS', () => {
  const rule = (selector: string): string => {
    const at = FOCUS_CSS.indexOf(`${selector}{`);
    expect(at, selector).toBeGreaterThanOrEqual(0);
    return FOCUS_CSS.slice(at + selector.length + 1, FOCUS_CSS.indexOf('}', at));
  };
  it('the contour is invisible and inert until focus-visible, then fully opaque', () => {
    expect(rule('.rn-wheel .rn-focus')).toBe('stroke-width:2;stroke-opacity:0;pointer-events:none');
    expect(rule('.rn-wheel .rn-focus-on')).toBe('stroke-opacity:1');
    expect(rule('.rn-wheel [role="button"]:focus-visible>.rn-focus')).toBe('stroke-opacity:1');
  });
  it('the outer line is wide and the inner narrow, in the colours the wheel sets', () => {
    expect(rule('.rn-wheel .rn-focus-out')).toBe(
      'stroke:var(--rn-focus-out,#1d232a);stroke-width:6',
    );
    expect(rule('.rn-wheel .rn-focus-in')).toBe('stroke:var(--rn-focus-in,#ffffff)');
  });
  it('the opacity rules come after the base rule (later rule wins at equal weight)', () => {
    const base = FOCUS_CSS.indexOf('.rn-wheel .rn-focus{');
    expect(FOCUS_CSS.indexOf('.rn-wheel .rn-focus-on{')).toBeGreaterThan(base);
    expect(FOCUS_CSS.indexOf(':focus-visible>.rn-focus{')).toBeGreaterThan(base);
    expect(FOCUS_CSS.match(/stroke-opacity/g)).toHaveLength(3);
  });
});

describe('badge.ts: fitBadge values and thresholds', () => {
  const wedge = (middle: number, width = 1) => ({ middle, width });
  // '1': one narrow character, width 0.62 * 11 + 10, the pill is 16 high
  const WIDTH_1 = 0.62 * BADGE_FONT + 10;
  const RESERVE_1 = (WIDTH_1 + BADGE_HEIGHT) / 2 + 4;

  it('width, reserve and font of a pill', () => {
    const box = fitBadge('1', wedge(0), 60, 150)!;
    expect(box.width).toBeCloseTo(16.82, 9);
    expect(box.height).toBe(16);
    expect(box.fontSize).toBe(11);
    expect(box.reserve).toBeCloseTo(20.41, 9);
    const three = fitBadge('999', wedge(0), 60, 150)!;
    expect(three.width).toBeCloseTo(3 * 0.62 * 11 + 10, 9);
    expect(three.reserve).toBeCloseTo((three.width + 16) / 2 + 4, 9);
    const wide = fitBadge('😀', wedge(0), 60, 150)!;
    expect(wide.width).toBeCloseTo(1.15 * 11 + 10, 9);
  });

  it('the centre lies on the middle ray, 2 px inside the rim, by the half extent of the pill', () => {
    const top = fitBadge('1', wedge(0), 60, 150)!;
    expect(top.x).toBeCloseTo(0, 9);
    expect(top.y).toBeCloseTo(-(150 - 2 - BADGE_HEIGHT / 2), 9); // 140, above the centre
    const right = fitBadge('1', wedge(Math.PI / 2), 60, 150)!;
    expect(right.x).toBeCloseTo(150 - 2 - WIDTH_1 / 2, 9);
    expect(right.y).toBeCloseTo(0, 9);
    const bottom = fitBadge('1', wedge(Math.PI), 60, 150)!;
    expect(bottom.y).toBeCloseTo(150 - 2 - BADGE_HEIGHT / 2, 9);
    const m = 0.9;
    const half = (WIDTH_1 * Math.sin(m) + BADGE_HEIGHT * Math.cos(m)) / 2;
    const slant = fitBadge('1', wedge(m), 60, 150)!;
    expect(slant.x).toBeCloseTo((150 - 2 - half) * Math.sin(m), 9);
    expect(slant.y).toBeCloseTo(-(150 - 2 - half) * Math.cos(m), 9);
    // the left and the lower left use the absolute values
    const left = fitBadge('1', wedge(-Math.PI / 2), 60, 150)!;
    expect(left.x).toBeCloseTo(-(150 - 2 - WIDTH_1 / 2), 9);
    const lowerLeft = fitBadge('1', wedge(-2.3), 60, 150)!;
    const halfLL =
      (WIDTH_1 * Math.abs(Math.sin(-2.3)) + BADGE_HEIGHT * Math.abs(Math.cos(-2.3))) / 2;
    expect(lowerLeft.x).toBeCloseTo((150 - 2 - halfLL) * Math.sin(-2.3), 9);
    expect(lowerLeft.y).toBeCloseTo(-(150 - 2 - halfLL) * Math.cos(-2.3), 9);
  });

  it('the ring must leave the name 36 px beside the pill: exactly 36 is enough', () => {
    for (const inner of [0, 60]) {
      const at = inner + 36 + RESERVE_1;
      expect(fitBadge('1', wedge(0), inner, at), `inner ${inner}`).not.toBeUndefined();
      expect(fitBadge('1', wedge(0), inner, at - 1e-6), `inner ${inner}`).toBeUndefined();
      expect(fitBadge('1', wedge(0), inner, at + 1e-6), `inner ${inner}`).not.toBeUndefined();
    }
  });

  it('the wedge must be at least the pill plus 2 px wide at the middle of the pill', () => {
    const outer = 150;
    const rim = outer - RESERVE_1 / 2;
    const need = WIDTH_1 + 2;
    const widthFor = (across: number) => 2 * Math.asin(across / (2 * rim));
    expect(fitBadge('1', wedge(0, widthFor(need + 0.01)), 60, outer)).not.toBeUndefined();
    expect(fitBadge('1', wedge(0, widthFor(need - 0.01)), 60, outer)).toBeUndefined();
    // exactly the needed width: the one double w for which 2 * rim * sin(w / 2) is width + 2 at outer 100
    const rim100 = 100 - RESERVE_1 / 2;
    const exact = 0.20997402646749702;
    expect(2 * rim100 * Math.sin(exact / 2)).toBe(need);
    expect(fitBadge('1', wedge(0, exact), 0, 100)).not.toBeUndefined();
    // a wedge of half a turn or more is as wide as the ring is across, however it is measured
    expect(fitBadge('1', wedge(0, Math.PI + 0.5), 60, outer)).not.toBeUndefined();
  });

  it('a name the pill would push below 9 px takes the pill away, one just above 9 px does not', () => {
    const six = { text: 'xxxxxx', base: 16 };
    // about 63.73 - 20.41 = 43.32 px of ray: (43.32 - 12) / (0.58 * 6) is 9 in exact arithmetic. The
    // name width is 3.48 em (whole hundredths, see `characterUnits`); the double 63.73 falls one
    // rounding step short of 9 (8.999999999999998), the next double up lies one step above it
    // (9.000000000000002). No double near 63.73 gives exactly 9, so this test pins the side of the
    // rule only: it cannot tell `<` from `<=`. That equality is pinned by
    // `badge-name-boundary.test.ts` (wave 119), where the font size is exactly 9.
    expect(fitBadge('1', wedge(0), 0, 63.730000000000004, six)).not.toBeUndefined();
    expect(fitBadge('1', wedge(0), 0, 63.73, six)).toBeUndefined();
    expect(fitBadge('1', wedge(0), 0, 63.72, six)).toBeUndefined();
    expect(MIN_NAME_FONT).toBe(9);
  });

  it('a name that stays at 9 px or more with the pill keeps its pill, though the pill shrinks it', () => {
    const six = { text: 'xxxxxx', base: 16 };
    // ray 74.17 - 20.41 = 53.76 with the pill: font 12; without the pill the ray is 74.17: font 16 (the base)
    expect(fitBadge('1', wedge(0), 0, 74.17, six)).not.toBeUndefined();
  });

  it('a name that is already below 9 px and is not made smaller by the pill keeps its pill', () => {
    // base 8: 8 px with and without the pill
    expect(fitBadge('1', wedge(0), 0, 70, { text: 'xxxxxx', base: 8 })).not.toBeUndefined();
    // small but still pushed down by the pill: no pill
    expect(fitBadge('1', wedge(0), 0, 60, { text: 'xxxxxx', base: 16 })).toBeUndefined();
  });

  it('no name given: only the room and the wedge count', () => {
    expect(fitBadge('1', wedge(0), 0, 60)).not.toBeUndefined();
  });
});

describe('badge.ts: pipeline pass over joined text', () => {
  it('a Hangul pair that only meets once a word joiner is gone counts as one character', () => {
    expect(clipBadge('\u1100\u2060\u1100', 1)).toBe('\u1100\u1100');
    expect(clipBadge('\u1100\u2060\u1100\u2060\u1100', 1)).toBe('\u1100\u1100\u1100');
    expect(clipBadge('x\u1100\u2060\u1100y', 3)).toBe('x\u1100\u1100y');
    expect(clipBadge('x\u1100\u2060\u1100y', 2)).toBe('x…');
  });
});

describe('badge.ts: a character that draws nothing', () => {
  it('marks without a base between two letters leave no space, a space with a mark stays one', () => {
    expect(cleanBadge('a\u200B\u0301\u0302b')).toBe('ab');
    expect(cleanBadge('a \u0301b')).toBe('a b');
    expect(cleanBadge('a\u200B\u0301b')).toBe('ab');
    expect(cleanBadge('\u0301\u0302')).toBeUndefined();
    expect(cleanBadge(' \u0301')).toBeUndefined();
  });
});

describe('badge.ts: what one character keeps when part of it is cut', () => {
  it('after the fourth mark the rest of the character is still read', () => {
    expect(cleanBadge(`a${'\u0301'.repeat(5)}\u200Db`)).toBe(`a${'\u0301'.repeat(4)}\u200Db`);
  });
  it('a second joiner is dropped, what follows it stays', () => {
    expect(cleanBadge('a\u200D\u200D\u0301b')).toBe('a\u200D\u0301b');
  });
});

describe('badge.ts: without Intl.Segmenter, flags and what sticks', () => {
  const RI = (n: number) => String.fromCodePoint(0x1f1e6 + n); // 0 = A, 1 = B ...
  const cases: Array<[string, string, number, string]> = [
    // [title, text, max, what clipBadge gives]
    [
      'a regional indicator after a plain letter is its own character',
      `x${RI(0)}${RI(1)}`,
      1,
      'x…',
    ],
    ['two indicators are one flag', `${RI(0)}${RI(1)}x`, 1, `${RI(0)}${RI(1)}…`],
    ['the third indicator starts a new flag', `${RI(0)}${RI(1)}${RI(2)}`, 1, `${RI(0)}${RI(1)}…`],
    [
      'four are two flags',
      `${RI(0)}${RI(1)}${RI(2)}${RI(3)}`,
      2,
      `${RI(0)}${RI(1)}${RI(2)}${RI(3)}`,
    ],
    [
      'five: two flags and one alone',
      `${RI(0)}${RI(1)}${RI(2)}${RI(3)}${RI(4)}`,
      2,
      `${RI(0)}${RI(1)}…`,
    ],
    [
      'an indicator after a letter with a mark is not its partner',
      `e\u0301${RI(0)}`,
      1,
      'e\u0301…',
    ],
    ['a lone indicator and a letter are two characters', `${RI(0)}x`, 1, `${RI(0)}…`],
    ['an odd count after a letter', `x${RI(0)}${RI(1)}${RI(2)}`, 2, 'x…'],
  ];
  it('an unassigned code point that sticks to a letter goes, what sticks after it stays', async () => {
    vi.resetModules();
    vi.stubGlobal('Intl', {});
    try {
      const fallback = await import('../../src/logic/badge.ts');
      expect(typeof Intl.Segmenter).toBe('undefined');
      // U+D7FF is unassigned and counts as Hangul-extend here: a + U+D7FF + mark is one character
      expect(fallback.cleanBadge('a\uD7FF\u0301')).toBe('a\u0301');
      expect(fallback.clipBadge('a\uD7FF\u0301b', 1)).toBe('a\u0301…');
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
  it('matches Intl.Segmenter on every case', async () => {
    const seg = cases.map(([, text, max]) => clipBadge(text, max));
    vi.resetModules();
    vi.stubGlobal('Intl', {});
    try {
      const fallback = await import('../../src/logic/badge.ts');
      expect(typeof Intl.Segmenter).toBe('undefined');
      cases.forEach(([title, text, max, want], i) => {
        expect(fallback.clipBadge(text, max), title).toBe(want);
        expect(seg[i], `Segmenter: ${title}`).toBe(want);
      });
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
