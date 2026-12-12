// Gaps found by the mutation test of audit wave 66: every test passes on the original and fails on a
// hand-applied mutant of the rule named in its title (the mutant is named in a comment). No clocks,
// no randomness.
import { describe, expect, it } from 'vitest';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import {
  groupMiddle,
  groupUnder,
  layoutOf,
  pageAtPointer,
  pageUnder,
  pageWidth,
  toGroup,
} from '../../src/logic/ring.ts';
import { backgroundGearAt, gearTrain, tipRadius, type Gear } from '../../src/logic/gears.ts';
import { dropTarget, hubRadius, zoneAt, type ZoneGeometry } from '../../src/logic/zones.ts';
import { wheelSteps } from '../../src/logic/scroll.ts';

describe('shortcuts.ts fitLabel: the cut at the last letter', () => {
  it('all letters but the last fit with the ellipsis: they are kept (`length - 1` not `- 2`)', () => {
    // 3 letters of 0.58 em + the ellipsis (1.02 em) = 2.76 em fit 22.5 px at 8 px (2.8125 em); the
    // emoji (1.25 em) as the fourth does not, and the whole name (2.99 em) does not either
    expect(fitLabel('abc😀', 22.5, 14)).toEqual({ text: 'abc…', size: 8 });
    // control: a wide last letter that does not fit with the others cut off as well
    expect(fitLabel('abc字', 20, 14)).toEqual({ text: 'ab…', size: 8 });
  });

  it('a name of two characters is cut to the first one when only it fits (`letters.length <= 1`, not `<= 2`)', () => {
    expect(fitLabel('ab', 1, 14)).toEqual({ text: 'a…', size: 8 });
    expect(fitLabel('a😀', 13.5, 14)).toEqual({ text: 'a…', size: 8 });
    // two graphemes made of several code points are two letters, not one
    expect(fitLabel('🇩🇪🇩🇪', 1, 14)).toEqual({ text: '🇩🇪…', size: 8 });
  });
});

describe('ring.ts: layouts with no and with one page', () => {
  const empty = layoutOf({ id: 'r', name: 'R' });
  const single = layoutOf({ id: 'r', name: 'R', children: [{ id: 'a', name: 'A', page: 'a' }] });
  it('the fixtures are what the titles say', () => {
    expect(empty.pages).toHaveLength(0);
    expect(single.pages).toHaveLength(1);
  });

  it('pageWidth: one page and no page take the whole circle (`Math.max(1, ...)`)', () => {
    expect(pageWidth(single)).toBe(2 * Math.PI);
    expect(pageWidth(empty)).toBe(2 * Math.PI);
  });

  it('toGroup: the way round counts whole pages, at least one (`Math.max(1, n)`)', () => {
    // one page: every whole turn is 1 page; with n = 2 the same call would give 4
    expect(toGroup(single, 0, 3.4)).toBe(3);
    expect(toGroup(single, 0, -3.4)).toBe(-3);
    // no page: the divisor is 1, not 0 (NaN) and not more
    expect(toGroup(empty, 0, 3.4)).toBe(3);
    expect(toGroup(empty, 5, -2.6)).toBe(-3);
  });

  it('groupMiddle, groupUnder, pageUnder, pageAtPointer: no area means 0, never a NaN or another area', () => {
    expect(groupMiddle(empty, 0)).toBe(0);
    expect(groupMiddle(single, 3)).toBe(0);
    expect(groupMiddle(single, -1)).toBe(0);
    expect(groupUnder(empty, 0.3, 2.5)).toBe(0);
    expect(groupUnder(single, 1, 4.2)).toBe(0);
    expect(pageUnder(empty, 0.3, 2.5)).toBe(0);
    expect(pageAtPointer(empty, 2.7)).toBe(0);
    expect(pageAtPointer(single, -2.7)).toBe(0);
  });
});

describe('zones.ts: points exactly on a border', () => {
  // The bottom gear stands at x = 0, so a point at (r, y) is exactly r away: no rounding.
  const geometry = (): ZoneGeometry => ({
    train: gearTrain({ x: 0, y: 400 }, { x: 0, y: 100 }),
    cx: 0,
    contact: 250,
    topY: 100,
    bottomY: 400,
    rTop: 120,
    rBottom: 180,
    innerTop: 50,
    innerBottom: 75,
  });
  const gearNamed = (g: ZoneGeometry, name: string) =>
    g.train.gears.find((x) => x.name === name) as Gear;

  it('a point on the hub radius is in the hub (`<=` not `<`), one beyond it is not', () => {
    for (const hub of ['bottom', 'top'] as const) {
      const g = geometry();
      const gear = gearNamed(g, hub);
      const r = hubRadius(gear, g.train.module);
      expect(gear.x).toBe(0); // the premise: the distance is exactly r
      expect(zoneAt(g, gear.x + r, gear.y)).toEqual({ zone: 'hub', hub });
      expect(zoneAt(g, gear.x + r + 0.01, gear.y).zone).not.toBe('hub');
    }
  });

  it('a gear behind is free only beyond a wheel (`>` not `>=` at rBottom and at rTop)', () => {
    const idler = gearNamed(geometry(), 'idler');
    const probe = (g: ZoneGeometry) => {
      expect(backgroundGearAt(g.train, idler.x, idler.y)?.name).toBe('idler'); // the premise
      return zoneAt(g, idler.x, idler.y);
    };
    const dBottom = (g: ZoneGeometry) => Math.hypot(idler.x - g.cx, idler.y - g.bottomY);
    const dTop = (g: ZoneGeometry) => Math.hypot(idler.x - g.cx, idler.y - g.topY);
    // the idler's centre is exactly rBottom from the bottom centre and farther than rTop from the top one
    const base = geometry();
    const onBottom = { ...base, rBottom: dBottom(base), rTop: dTop(base) - 1 };
    expect((probe(onBottom) as { wheel: string }).wheel).not.toBe('behind');
    // and exactly rTop from the top centre, farther than rBottom from the bottom one
    const onTop = { ...base, rTop: dTop(base), rBottom: dBottom(base) - 1 };
    expect((probe(onTop) as { wheel: string }).wheel).not.toBe('behind');
    // control: beyond both wheels the gear behind turns
    const beyond = { ...base, rBottom: dBottom(base) - 1, rTop: dTop(base) - 1 };
    expect(probe(beyond)).toEqual({ zone: 'turn', wheel: 'behind', gear: 'idler' });
  });

  it('dropTarget: a point exactly on the tip radius is on the gear (`s <= 1`)', () => {
    const g = geometry();
    const top = gearNamed(g, 'top');
    const idler = gearNamed(g, 'idler');
    expect(dropTarget(g.train, 'bottom', top.x + tipRadius(top, g.train.module), top.y)).toBe(
      'top',
    );
    expect(
      dropTarget(g.train, 'bottom', top.x + tipRadius(top, g.train.module) + 0.01, top.y),
    ).toBe(undefined);
    expect(dropTarget(g.train, 'bottom', idler.x + tipRadius(idler, g.train.module), idler.y)).toBe(
      'delete',
    );
  });

  it('dropTarget: at a tie the first candidate, the other hub, wins (`s < share`, not `<=`)', () => {
    const g = geometry();
    const top = gearNamed(g, 'top');
    // an idler exactly on the top gear, same size: both are the same share away from the point
    const stacked = {
      ...g.train,
      gears: g.train.gears.map((x) =>
        x.name === 'idler' ? { ...top, name: 'idler' as const } : x,
      ),
    };
    expect(dropTarget(stacked, 'bottom', top.x + 3, top.y)).toBe('top');
  });
});

describe('scroll.ts: a line is 34 px (`LINE_PIXELS`)', () => {
  it('lines add up to the leftover of a page: 34, 68, then 102 px', () => {
    expect(wheelSteps(0, 1, 1)).toEqual({ steps: 0, rest: 34 });
    expect(wheelSteps(0, 2, 1)).toEqual({ steps: 0, rest: 68 });
    const second = wheelSteps(34, 1, 1);
    expect(second).toEqual({ steps: 0, rest: 68 });
    expect(wheelSteps(second.rest, 1, 1)).toEqual({ steps: 1, rest: 2 });
    // backwards the same
    expect(wheelSteps(-68, -1, 1)).toEqual({ steps: -1, rest: -2 });
  });
});
