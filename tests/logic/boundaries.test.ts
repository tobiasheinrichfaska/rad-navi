// Boundary tests: values exactly on the edge of a rule, so a comparison turned the wrong way
// (`<` for `<=`, `0` as "none") fails here. Each was checked by applying the mutant by hand.
import { describe, expect, it } from 'vitest';
import {
  groupMiddle,
  layoutOf,
  neighbour,
  neighbourMove,
  rayTextRotation,
  snapToGroup,
  swipe,
} from '../../src/logic/ring.ts';
import { routeTo } from '../../src/logic/route.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { throwOff } from '../../src/logic/wheel.ts';
import { gearTrain } from '../../src/logic/gears.ts';
import { zoneAt, type ZoneGeometry } from '../../src/logic/zones.ts';
import { distributor, type NavNode } from '../../src/logic/tree.ts';
import { smallTree } from './fixtures.ts';

const leaf = (id: string): NavNode => ({ id, name: id });

describe('throwOff: sign and size of the speed', () => {
  it('is last minus first turn over the time between them, in either direction', () => {
    expect(
      throwOff(
        [
          { t: 0, turn: 0 },
          { t: 50, turn: 1 },
        ],
        60,
      ),
    ).toBeCloseTo(0.02, 12);
    // against the counting direction: negative, same size
    expect(
      throwOff(
        [
          { t: 0, turn: 1 },
          { t: 50, turn: 0 },
        ],
        60,
      ),
    ).toBeCloseTo(-0.02, 12);
    // only the first and the last sample of the window count
    const samples = [
      { t: 0, turn: 0 },
      { t: 20, turn: 5 },
      { t: 40, turn: 0.4 },
    ];
    expect(throwOff(samples, 50)).toBeCloseTo(0.01, 12);
  });

  it('samples at one instant give 0, not a division by zero', () => {
    expect(
      throwOff(
        [
          { t: 7, turn: 0 },
          { t: 7, turn: 1 },
        ],
        8,
      ),
    ).toBe(0);
  });
});

describe('routeTo: the first area of a level', () => {
  it('an area at index 0 is found (not mistaken for "not found")', () => {
    const r = routeTo(smallTree(), 'one');
    expect(r?.kind).toBe('area');
    expect(r?.group).toBe(0);
    expect(r?.path.map((s) => s.node.id)).toEqual(['root']);
  });
});

describe('rayTextRotation: the turn-round threshold and the wrap at 180 degrees', () => {
  // the ray at `degrees` of the text (angle = degrees + 90 from the top, as the function takes it)
  const at = (degrees: number) => rayTextRotation(((degrees + 90) * Math.PI) / 180);

  it('up to 135 degrees the text keeps its direction, beyond it turns inward', () => {
    expect(at(134.9)).toBeCloseTo(134.9, 6);
    expect(at(135.1)).toBeCloseTo(-44.9, 6);
    expect(at(-134.9)).toBeCloseTo(-134.9, 6);
    expect(at(-135.1)).toBeCloseTo(44.9, 6);
  });

  it('exactly 135 degrees either way still keeps its direction', () => {
    expect(rayTextRotation((5 * Math.PI) / 4)).toBe(135); // lower left
    expect(rayTextRotation(-Math.PI / 4)).toBe(-135); // upper left
  });

  it('wraps at +-180: the same ray from either side, and whole turns change nothing', () => {
    expect(at(179)).toBeCloseTo(-1, 6);
    expect(at(181)).toBeCloseTo(1, 6);
    expect(at(-179)).toBeCloseTo(1, 6);
    expect(at(-181)).toBeCloseTo(-1, 6);
    expect(at(190)).toBeCloseTo(10, 6);
    expect(at(-190)).toBeCloseTo(-10, 6);
    expect(at(10 + 720)).toBeCloseTo(at(10), 6);
    expect(at(10 - 720)).toBeCloseTo(at(10), 6);
  });
});

describe('fitLabel: the cut', () => {
  it('cuts to the letters that fit before the ellipsis (1.02 em), at the smallest size', () => {
    // budget = 24 / 8 * 100 = 300: the ellipsis 102 and three letters of 58 make 276, a fourth 334
    expect(fitLabel('abcdeghnop', 24, 14)).toEqual({ text: 'abc…', size: 8 });
    // budget 250: 102 + 2 * 58 = 218 fits, a third letter (276) does not
    expect(fitLabel('abcdeghnop', 20, 14)).toEqual({ text: 'ab…', size: 8 });
    // the exact edge: 218 units at size 8 are 17.44 px
    expect(fitLabel('abcdeghnop', 17.44, 14)).toEqual({ text: 'ab…', size: 8 });
    expect(fitLabel('abcdeghnop', 17.43, 14)).toEqual({ text: 'a…', size: 8 });
  });

  it('a cut that fills the budget exactly is kept (the budget is exact in floating point at these widths)', () => {
    // 22.08 px at size 8 are exactly 276 units: the ellipsis 102 and three letters of 58 fit, no more
    expect(fitLabel('abcdeghnop', 22.08, 14)).toEqual({ text: 'abc…', size: 8 });
    // 12.8 px are exactly 160 units: one letter (160) fits, a second does not
    expect(fitLabel('abcdeghnop', 12.8, 14)).toEqual({ text: 'a…', size: 8 });
    // 26.72 px are exactly 334 units: four letters; 26.71 only three
    expect(fitLabel('abcdeghnop', 26.72, 14)).toEqual({ text: 'abcd…', size: 8 });
    expect(fitLabel('abcdeghnop', 26.71, 14)).toEqual({ text: 'abc…', size: 8 });
  });

  it('keeps one letter however little room there is', () => {
    expect(fitLabel('abcdeghnop', 1, 14)).toEqual({ text: 'a…', size: 8 });
    expect(fitLabel('abcdeghnop', 0, 14)).toEqual({ text: 'a…', size: 8 });
  });

  it('a one-letter name is never cut, however narrow the hub', () => {
    expect(fitLabel('a', 1, 14)).toEqual({ text: 'a', size: 8 });
  });

  it('a name that just fits at the smallest size is kept whole', () => {
    // 4 letters: 0.58 * 8 * 4 = 18.56 px
    expect(fitLabel('abcd', 18.56, 14)).toEqual({ text: 'abcd', size: 8 });
    // a hair less (18.5 px = 231.25 units at size 8): shrunk to the minimum and cut; `abcd` is 232, `ab…` 218 (58 + 58 + 102) fits, `abc…` 276 does not
    expect(fitLabel('abcd', 18.5, 14)).toEqual({ text: 'ab…', size: 8 });
  });
});

describe('swipe: the edges of its limits', () => {
  it('a swipe of 0 ms still counts, 800 ms is the last that does', () => {
    expect(swipe(-120, 0, 0)).toBe(1);
    expect(swipe(120, 0, 800)).toBe(-1);
    expect(swipe(120, 0, 801)).toBe(0);
  });

  it('60 px sideways is the shortest swipe', () => {
    expect(swipe(-60, 0, 100)).toBe(1);
    expect(swipe(-59.9, 0, 100)).toBe(0);
  });

  it('sideways must be at least twice the vertical move', () => {
    expect(swipe(-120, 60, 100)).toBe(1); // exactly twice
    expect(swipe(-120, -60, 100)).toBe(1);
    expect(swipe(-120, 60.1, 100)).toBe(0);
    expect(swipe(-120, -60.1, 100)).toBe(0);
  });
});

describe('snapToGroup and the neighbours: ties and the first index', () => {
  it('equally near areas: the first one wins', () => {
    // two areas of two pages: middles 0.5 and 2.5 on a ring of 4; 1.5 is 1 from each
    const layout = layoutOf(
      distributor('root', 'Root', [
        distributor('a', 'A', [leaf('a1'), leaf('a2')]),
        distributor('b', 'B', [leaf('b1'), leaf('b2')]),
      ]),
    );
    expect(groupMiddle(layout, 0)).toBe(0.5);
    expect(groupMiddle(layout, 1)).toBe(2.5);
    expect(snapToGroup(layout, 1.5)).toBe(0.5);
    expect(snapToGroup(layout, 1.6)).toBe(2.5);
    expect(snapToGroup(layout, 1.4)).toBe(0.5);
  });

  it('the first page of a level is on it (index 0 is not "not found")', () => {
    const first = leaf('p1');
    const area = distributor('area', 'Area', [first, leaf('p2'), leaf('p3')]);
    const layout = layoutOf(distributor('root', 'Root', [area]));
    expect(neighbourMove(layout, first)).toEqual({ k: 0, move: 'swap' });
    expect(neighbour(area, first, 1)?.id).toBe('p2');
    expect(neighbour(area, first, -1)).toBeUndefined(); // the area's start: no wrap around
    expect(neighbour(area, leaf('elsewhere'), 1)).toBeUndefined();
  });
});

describe('zoneAt: the screen edge and the ring edges', () => {
  const width = 400;
  const g: ZoneGeometry = {
    train: gearTrain({ x: 200, y: 640 }, { x: 200, y: 300 }),
    cx: 200,
    contact: 540,
    topY: 300,
    bottomY: 640,
    rTop: 256,
    rBottom: 100,
    innerTop: 128,
    innerBottom: 42,
    width,
    height: 800,
  };

  it('the screen border itself belongs to the screen, one step beyond does not', () => {
    expect(zoneAt(g, 0, 400).zone).not.toBe('none');
    expect(zoneAt(g, width, 400).zone).not.toBe('none');
    expect(zoneAt(g, 200, 0).zone).not.toBe('none');
    expect(zoneAt(g, 200, 800).zone).not.toBe('none');
    expect(zoneAt(g, -0.01, 400).zone).toBe('none');
    expect(zoneAt(g, width + 0.01, 400).zone).toBe('none');
    expect(zoneAt(g, 200, -0.01).zone).toBe('none');
    expect(zoneAt(g, 200, 800.01).zone).toBe('none');
  });

  it('a piece reaches from the inner to the outer edge of the ring, both included', () => {
    expect(zoneAt(g, 200, 300 - 128)).toEqual({ zone: 'piece', wheel: 'top' });
    expect(zoneAt(g, 200, 300 - 127.99).zone).toBe('turn');
    expect(zoneAt(g, 200, 300 - 256)).toEqual({ zone: 'piece', wheel: 'top' });
    expect(zoneAt(g, 200, 300 - 256.01).zone).toBe('turn');
  });
});
