// Wheel geometry, the coupled friction wheels, the gear train between them, the swipe and the
// choice wheel. The core was ported from the original suite (names and the test tree changed); tests added
// in the package since then stand among it.
import { describe, expect, it } from 'vitest';
import {
  angleDiff,
  fieldWedge,
  fieldWidth,
  gearPath,
  momentum,
  smooth,
  throwOff,
  unfold,
  wedgePath,
  wheelAngle,
  type Wedge,
} from '../../src/logic/wheel.ts';
import {
  TOOTH_COUNTS,
  backgroundGearAt,
  gearTrain,
  overallRatio,
  ratioOf,
  tipRadius,
  turns,
  type Gear,
} from '../../src/logic/gears.ts';
import {
  TOP,
  frictionSizes,
  fontSizeForRay,
  groupMiddle,
  groupUnder,
  groupWedge,
  layoutOf,
  pageAtPointer,
  pageUnder,
  pageWedge,
  pageWidth,
  positionForTurn,
  rayTextRotation,
  snapToGroup,
  snapToPage,
  swipe,
  toGroup,
  type Placement,
} from '../../src/logic/ring.ts';
import { textWidthEm } from '../../src/logic/text.ts';
import { topIndex, turnFor } from '../../src/logic/picker.ts';
import { distributor, type NavNode } from '../../src/logic/tree.ts';
import { evenTree } from './fixtures.ts';

describe('wheel geometry', () => {
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

  it('angles: 0 at the top, clockwise', () => {
    near(wheelAngle(0, -10, 0, 0), 0);
    near(wheelAngle(10, 0, 0, 0), Math.PI / 2);
    near(wheelAngle(-10, 0, 0, 0), -Math.PI / 2);
    near(Math.abs(wheelAngle(0, 10, 0, 0)), Math.PI);
  });

  it('shortest turn across the top', () => {
    near(angleDiff(0.1, -0.1), -0.2);
    near(angleDiff(3, -3), 2 * Math.PI - 6);
    near(angleDiff(0, 7 * Math.PI), Math.PI);
  });

  it('a flick runs on and stops', () => {
    let run = { turn: 0, v: 0.01 };
    let steps = 0;
    while (run.v !== 0 && steps < 1000) {
      run = momentum(run.turn, run.v, 16);
      steps += 1;
    }
    expect(run.v).toBe(0);
    expect(run.turn).toBeGreaterThan(2);
    expect(run.turn).toBeLessThan(0.01 / 0.004);
    expect(momentum(1, 0, 16)).toEqual({ turn: 1, v: 0 });
    // unusable friction or input: no NaN, speed stops so a run-until-0 loop ends
    for (const f of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 1e-10]) {
      const r = momentum(1, 0.5, 16, f);
      expect(Number.isFinite(r.turn)).toBe(true);
      expect(r.v).toBe(0);
    }
    expect(momentum(1, Number.NaN, 16)).toEqual({ turn: 1, v: 0 });
    expect(momentum(1, 0.5, Number.POSITIVE_INFINITY)).toEqual({ turn: 1, v: 0 });
    expect(momentum(1, 0.5, 16, 0.004, Number.NaN)).toEqual({ turn: 1, v: 0 });
  });

  it('momentum: an infinite speed, duration or stop speed gives the turn unchanged and speed 0', () => {
    // wave 180: `!Number.isFinite(v)` as `Number.isNaN(v)` (the turn became infinite), and `!Number.isFinite(stop)` as
    // `!(stop > 0)` (a stop speed of 0 is a finite one: such a wheel slows down and is never stopped)
    for (const x of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      expect(momentum(1, x, 16)).toEqual({ turn: 1, v: 0 });
      expect(momentum(1, 0.5, x)).toEqual({ turn: 1, v: 0 });
      expect(momentum(1, 0.5, 16, 0.004, x)).toEqual({ turn: 1, v: 0 });
    }
    expect(momentum(1, 1e-9, 16, 0.004, 0).v).toBeCloseTo(1e-9 * Math.exp(-0.064), 20);
    expect(momentum(1, 1e-9, 16, 0.004, -1).v).toBeCloseTo(1e-9 * Math.exp(-0.064), 20);
  });

  it('momentum: a negative duration counts as 0, it cannot overflow to Infinity or NaN', () => {
    // exp(-friction * ms) alone overflows for ms below about -177000 (friction 0.004), turning the turn into
    // -Infinity (+Infinity for a negative speed; NaN for a speed of 0: 0 * Infinity); time never runs
    // backwards in a frame loop, so such a step stands still
    const still = momentum(1, 0.01, 0);
    expect(still).toEqual({ turn: 1, v: 0.01 });
    for (const ms of [-1, -16, -1e6, -1e308, -0]) {
      const r = momentum(1, 0.01, ms);
      expect(r).toEqual(still);
      expect(Number.isFinite(r.turn) && Number.isFinite(r.v)).toBe(true);
    }
    // the same on the straight branch (no usable friction) and with a speed below the stop value
    expect(momentum(1, 0.01, -1e6, 0)).toEqual({ turn: 1, v: 0 });
    expect(momentum(1, 0.01, -1e308, Number.NaN)).toEqual({ turn: 1, v: 0 });
    expect(momentum(1, 0.0001, -1e6)).toEqual({ turn: 1, v: 0 });
    // a positive step is unchanged
    expect(momentum(1, 0.01, 16).turn).toBeGreaterThan(1);
  });

  it('morph: the fields unfold out of the field opened, side by side, into the wheel', () => {
    const source = fieldWedge(5, 0.3, 8);
    const start = unfold(source, 3, 0, 0);
    // p = 0: three equal pieces that fill the source field exactly.
    near(start[0]?.middle ?? 0, source.middle - source.width / 3);
    near(start[2]?.middle ?? 0, source.middle + source.width / 3);
    near(
      start.reduce((s, k) => s + k.width, 0),
      source.width,
    );
    // p = 1: the wheel turned by `turn`.
    unfold(source, 3, 0.2, 1).forEach((k, j) => {
      near(angleDiff(k.middle, fieldWedge(j, 0.2, 3).middle), 0);
      near(k.width, fieldWidth(3));
    });
    // In between they touch and keep their order.
    const between = unfold(source, 4, 0, 0.5);
    for (let j = 1; j < 4; j += 1) {
      const a = between[j - 1] as Wedge;
      const b = between[j] as Wedge;
      near(b.middle - a.middle, (a.width + b.width) / 2);
    }
    // A page opening: one field growing over the whole ring around its own centre.
    const full = unfold(source, 1, source.middle, 1)[0] as Wedge;
    near(angleDiff(full.middle, source.middle), 0);
    near(full.width, 2 * Math.PI);
    expect(smooth(0)).toBe(0);
    expect(smooth(1)).toBe(1);
    expect(smooth(0.5)).toBe(0.5);
    expect(smooth(2)).toBe(1);
  });

  it('a field path is drawn in ceil(width / quarter turn) arcs per side (regression: curves flipping)', () => {
    const arcs = (path: string) => path.match(/A[^A-Z]+/g) ?? [];
    for (const width of [0.3, Math.PI / 2, Math.PI, Math.PI + 1e-12, 4, 2 * Math.PI]) {
      const path = wedgePath({ middle: 1.1, width }, 96, 36);
      // every arc: small-arc flag 0, at most a quarter turn
      for (const arc of arcs(path)) expect(arc).toMatch(/^A\d+ \d+ 0 0 [01] /);
      const pieces = Math.ceil(width / (Math.PI / 2) - 1e-9);
      expect(arcs(path)).toHaveLength(2 * pieces);
    }
    // A half circle (wheel with two fields) is drawn as two quarter arcs per side.
    expect(arcs(wedgePath({ middle: 0, width: Math.PI }, 96, 36))).toHaveLength(4);
    expect(wedgePath({ middle: 0, width: 0 }, 96, 36)).toBe('');
    // Ends where it should: outer start at the left edge of the field.
    expect(
      wedgePath({ middle: 0, width: Math.PI / 2 }, 100, 40).startsWith('M-70.711 -70.711'),
    ).toBe(true);
  });

  it('every single arc of a field path sweeps at most a quarter turn', () => {
    const widths = [
      Number.MIN_VALUE,
      1e-9,
      0.01,
      0.3,
      Math.PI / 4,
      Math.PI / 2 - 1e-12,
      Math.PI / 2,
      Math.PI / 2 + 1e-12,
      Math.PI / 2 + 1e-6,
      Math.PI / 2 + 0.01,
      1.6,
      2,
      Math.PI - 1e-12,
      Math.PI,
      Math.PI + 1e-12,
      4,
      3 * (Math.PI / 2),
      5,
      2 * Math.PI - 1e-9,
      2 * Math.PI,
      7, // wider than a full circle: clamped
    ];
    for (let i = 1; i <= 200; i += 1) widths.push((i / 200) * 2 * Math.PI);
    const outer = 96;
    const inner = 36;
    for (const width of widths) {
      for (const middle of [0, 1.1, -2, 5]) {
        const path = wedgePath({ middle, width }, outer, inner);
        // walk the path: M x y, A r r 0 0 1 x y ..., L x y, A ... Z
        const tokens = path.match(/[MLA][^MLAZ]*/g) ?? [];
        let at: [number, number] | undefined;
        let sweptOuter = 0;
        let sweptInner = 0;
        for (const token of tokens) {
          const numbers = token.slice(1).trim().split(/\s+/).map(Number);
          const end: [number, number] = [
            numbers[numbers.length - 2]!,
            numbers[numbers.length - 1]!,
          ];
          if (token[0] === 'A' && at) {
            const r = numbers[0]!;
            const a = Math.atan2(at[0], -at[1]);
            const b = Math.atan2(end[0], -end[1]);
            const sweep = Math.abs(angleDiff(a, b));
            // the arc is the small one: its real sweep is the angle between its ends
            expect(sweep).toBeLessThanOrEqual(Math.PI / 2 + 1e-3);
            if (r === outer) sweptOuter += sweep;
            else sweptInner += sweep;
          }
          at = end;
        }
        const expected = Math.min(width, 2 * Math.PI);
        // pieces add up to the field's width (a full circle ends where it began: 0 or 2π)
        if (expected < 2 * Math.PI - 1e-3) {
          expect(Math.abs(sweptOuter - expected)).toBeLessThan(2e-3);
          expect(Math.abs(sweptInner - expected)).toBeLessThan(2e-3);
        }
      }
    }
  });

  it('letting go after a rest throws nothing (regression: the wheel ran on)', () => {
    // A quarter turn in 480 ms, the last sample at 480 ms.
    const samples = Array.from({ length: 13 }, (_, i) => ({ t: i * 40, turn: (i / 12) * 1.5708 }));
    const moving = samples.filter((p) => p.t >= 400);
    expect(throwOff(moving, 490)).toBeGreaterThan(0.003);
    // The finger rested 150 ms, then let go: no speed.
    expect(throwOff(moving, 630)).toBe(0);
    // The old way (moves counted whenever they were) would have thrown it on.
    expect(throwOff(moving, 630, Infinity)).toBeGreaterThan(0.003);
    expect(throwOff([], 10)).toBe(0);
    expect(throwOff([{ t: 5, turn: 1 }], 10)).toBe(0);
  });
});

describe('friction wheels', () => {
  const layout = layoutOf(evenTree());
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

  it('areas need not have three pages: an area below is as wide as its pages above', () => {
    // an area may hold 2 pages and another 4
    const page = (id: string): NavNode => ({ id, name: id, page: 'p' });
    const uneven = layoutOf(
      distributor('start', 'Start', [
        distributor('a', 'A', [page('a1'), page('a2')]),
        distributor('b', 'B', [page('b1'), page('b2'), page('b3'), page('b4')]),
        distributor('c', 'C', [page('c1'), page('c2'), page('c3')]),
      ]),
    );
    const w = pageWidth(uneven);
    near(w, (2 * Math.PI) / 9);
    expect(uneven.groups.map((g) => [g.start, g.count])).toEqual([
      [0, 2],
      [2, 4],
      [6, 3],
    ]);
    // each area below spans exactly the angle of its pages above
    uneven.groups.forEach((g, i) => {
      const area = groupWedge(uneven, i, 0);
      near(area.width, g.count * w);
      const first = pageWedge(uneven, g.start, 0);
      const last = pageWedge(uneven, g.start + g.count - 1, 0);
      near(first.middle - w / 2, area.middle - area.width / 2);
      near(last.middle + w / 2, area.middle + area.width / 2);
    });
    // settling on the areas still finds each middle (B: between its second and third page)
    expect(toGroup(uneven, 1, 0)).toBe(3.5);
    expect(snapToGroup(uneven, 3.2)).toBe(3.5);
  });

  it('an area covers exactly its pages, at the pointer when t is its middle', () => {
    const t = 4; // the middle of area 1
    const area = groupWedge(layout, 1, t);
    near(area.middle, 0);
    const pages = [3, 4, 5].map((k) => pageWedge(layout, k, t));
    near(pages[0]?.middle ?? 0, -pageWidth(layout));
    near((pages[0]?.middle ?? 0) - pageWidth(layout) / 2, area.middle - area.width / 2);
    near((pages[2]?.middle ?? 0) + pageWidth(layout) / 2, area.middle + area.width / 2);
    expect(pageAtPointer(layout, 4.4)).toBe(4);
    expect(pageAtPointer(layout, -0.6)).toBe(26);
  });

  it('what lies under an angle, on a wheel at the top and on the page wheel', () => {
    const w = pageWidth(layout);
    expect(pageUnder(layout, 0, 7)).toBe(7);
    expect(pageUnder(layout, w * 1.2, 7)).toBe(8);
    expect(groupUnder(layout, -w * 2, 7)).toBe(1);
    // The page wheel: contact at its bottom (π), counting the other way round.
    const top: Placement = { offset: Math.PI, direction: -1 };
    expect(pageUnder(layout, Math.PI, 7, top)).toBe(7);
    expect(pageUnder(layout, Math.PI + w, 7, top)).toBe(6);
    near(pageWedge(layout, 6, 7, top).middle, Math.PI + w);
  });

  it('friction: turning the area wheel turns the page wheel the other way, same angle', () => {
    const top: Placement = { offset: Math.PI, direction: -1 };
    const dt = positionForTurn(layout, 0.3, TOP);
    // the finger turns the lower wheel clockwise by 0.3: its areas follow …
    near(groupWedge(layout, 2, 6 + dt).middle - groupWedge(layout, 2, 6).middle, 0.3);
    // … and the page wheel turns by the same angle the other way
    near(pageWedge(layout, 7, 6 + dt, top).middle - pageWedge(layout, 7, 6, top).middle, -0.3);
    // turning the page wheel directly moves its pages with the finger
    const direct = positionForTurn(layout, 0.2, top);
    near(pageWedge(layout, 7, 6 + direct, top).middle - pageWedge(layout, 7, 6, top).middle, 0.2);
  });

  it('settles on an area middle (area wheel) or a page (page wheel), the shorter way', () => {
    expect(snapToGroup(layout, 5.2)).toBe(4);
    expect(snapToGroup(layout, 5.6)).toBe(7);
    expect(snapToGroup(layout, -1.4)).toBe(-2); // the last area (25) the short way round
    expect(snapToPage(5.6)).toBe(6);
    expect(toGroup(layout, 8, 1)).toBe(-2);
    expect(toGroup(layout, 1, 1)).toBe(4);
    expect(groupMiddle(layout, 8)).toBe(25);
  });

  it('snapToPage settles on the nearest page, in both directions (not always up or down)', () => {
    // wave 85: `Math.round` → `Math.ceil` (or `floor`) in `snapToPage` (`ring.ts`). `+ 0` turns -0 into 0.
    const snap = (t: number) => snapToPage(t) + 0;
    expect(snap(0.4)).toBe(0);
    expect(snap(0.6)).toBe(1);
    expect(snap(-0.4)).toBe(0);
    expect(snap(-0.6)).toBe(-1);
    expect(snap(1.4)).toBe(1);
    expect(snap(2)).toBe(2);
    expect(snap(-2)).toBe(-2);
    // the middle between two pages: Math.round rounds half up (towards +Infinity)
    expect(snap(1.5)).toBe(2);
    expect(snap(-1.5)).toBe(-1);
  });

  it('the area wheel stands whole on the screen, touching the page wheel', () => {
    for (const [b, h] of [
      [390, 792],
      [360, 640],
      [820, 1100],
    ] as const) {
      const m = frictionSizes(b, h);
      expect(m.rBottom).toBeLessThan(m.rTop);
      // whole: inside the width and the height
      expect(2 * m.rBottom).toBeLessThanOrEqual(b);
      expect(m.bottomY + m.rBottom).toBeLessThanOrEqual(h);
      expect(m.bottomY - m.rBottom).toBeGreaterThan(0);
      // the wheels touch: the page wheel's bottom and the area wheel's top are the contact
      expect(m.topY + m.rTop).toBeCloseTo(m.contact, 9);
      expect(m.bottomY - m.rBottom).toBeCloseTo(m.contact, 9);
      expect(m.rTop).toBeLessThanOrEqual(b * 0.92);
    }
  });

  it('a gear: every tooth four corners, root and tip radius, one tooth at the top', () => {
    const path = gearPath(12, 30, 38);
    expect(path.match(/[ML]/g)).toHaveLength(48);
    expect(path.endsWith('Z')).toBe(true);
    const points = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) =>
      Math.hypot(Number(m[1]), Number(m[2])),
    );
    for (const r of points) expect([30, 38].some((x) => Math.abs(r - x) < 0.01)).toBe(true);
    // the tip of the first tooth straddles the top (x of its two tip corners opposite)
    const [, tipLeft, tipRight] = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) =>
      Number(m[1]),
    );
    expect(tipLeft).toBeCloseTo(-(tipRight ?? 0), 3);
  });

  it('gear train: the ratio is right — same angle, the other way', () => {
    expect(overallRatio()).toBeCloseTo(-1, 12);
    // the hub gears differ in size
    expect(TOOTH_COUNTS.bottom).not.toBe(TOOTH_COUNTS.top);
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    const index = (n: string) => train.gears.findIndex((g) => g.name === n);
    for (const input of [0, 0.3, -1.7, 5]) {
      const d = turns(train, input);
      const d0 = turns(train, 0);
      // the upper hub gear turns by exactly the lower one's angle, the other way
      near((d[index('top')] ?? 0) - (d0[index('top')] ?? 0), -input);
      // the compound gear's two wheels turn together
      expect(d[index('compoundSmall')]).toBe(d[index('compoundLarge')]);
    }
  });

  it('gear train: each gear turns by its ratio to the lower hub gear (turning one turns all)', () => {
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    const d0 = turns(train, 0);
    const d1 = turns(train, 0.5);
    train.gears.forEach((gear, i) => {
      near((d1[i] ?? 0) - (d0[i] ?? 0), 0.5 * ratioOf(gear.name));
    });
    expect(ratioOf('top')).toBeCloseTo(overallRatio(), 12);
    expect(ratioOf('compoundSmall')).toBe(-0.5);
  });

  it('gear train: the gear behind under a point, the one drawn last on top', () => {
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    const gear = (n: string) => train.gears.find((g) => g.name === n) as Gear;
    const idler = gear('idler');
    expect(backgroundGearAt(train, idler.x, idler.y)?.name).toBe('idler');
    // on the compound axle the small gear lies in front of the big one
    const small = gear('compoundSmall');
    expect(backgroundGearAt(train, small.x, small.y)?.name).toBe('compoundSmall');
    const outer = tipRadius(gear('compoundLarge'), train.module) - 1;
    expect(backgroundGearAt(train, small.x + outer, small.y)?.name).toBe('compoundLarge');
    // the hub gears are no background gears (behind the lower hub lies the big compound gear)
    expect(backgroundGearAt(train, 195, 616)?.name).toBe('compoundLarge');
    expect(backgroundGearAt(train, -5000, -5000)).toBeUndefined();
  });

  it('gear train: meshing gears stand pitch radius + pitch radius apart, the chain closes', () => {
    const bottom = { x: 195, y: 616 };
    const top = { x: 195, y: 91 };
    const train = gearTrain(bottom, top);
    const r = (n: string) => train.gears.find((x) => x.name === n) as Gear;
    const distance = (a: Gear, b: Gear) => Math.hypot(a.x - b.x, a.y - b.y);
    const pairs = [
      ['bottom', 'compoundSmall'],
      ['compoundLarge', 'idler'],
      ['idler', 'top'],
    ] as const;
    for (const [a, b] of pairs) {
      expect(distance(r(a), r(b))).toBeCloseTo(r(a).pitchRadius + r(b).pitchRadius, 6);
    }
    expect([r('bottom').x, r('bottom').y]).toEqual([195, 616]);
    expect([r('top').x, r('top').y]).toEqual([195, 91]);
    // one tooth size for all: pitch radius / teeth is the same
    for (const gear of train.gears) {
      expect(gear.pitchRadius / gear.teeth).toBeCloseTo(train.module / 2, 9);
    }
    // zigzag: compound gear to the right of the way, idler to the left
    expect(r('compoundSmall').x).toBeGreaterThan(195);
    expect(r('idler').x).toBeLessThan(r('compoundSmall').x);
  });

  it('gear train: where two gears meet, a tooth of one stands in a gap of the other', () => {
    const train = gearTrain({ x: 195, y: 616 }, { x: 195, y: 91 });
    const i = (n: string) => train.gears.findIndex((x) => x.name === n);
    for (const input of [0, 0.41, 2.2]) {
      const d = turns(train, input);
      for (const [a, b] of [
        ['bottom', 'compoundSmall'],
        ['compoundLarge', 'idler'],
        ['idler', 'top'],
      ] as const) {
        const ra = train.gears[i(a)] as Gear;
        const rb = train.gears[i(b)] as Gear;
        const direction = Math.atan2(rb.x - ra.x, ra.y - rb.y);
        const pitch = (2 * Math.PI * ra.pitchRadius) / ra.teeth;
        const sa = ra.pitchRadius * (direction - (d[i(a)] ?? 0));
        const sb = rb.pitchRadius * (direction + Math.PI - (d[i(b)] ?? 0));
        const rest = ((((sa + sb - pitch / 2) % pitch) + pitch) % pitch) / pitch;
        expect(Math.min(rest, 1 - rest)).toBeLessThan(1e-6);
      }
    }
  });

  it('names along a ray read outward, on the left (between 225 and 315 degrees) inward, never on their head', () => {
    expect(rayTextRotation(0)).toBe(-90); // top: reads upward
    expect(rayTextRotation(Math.PI / 2)).toBe(0); // right: reads to the right
    expect(rayTextRotation(Math.PI)).toBe(90); // bottom: reads downward
    expect(rayTextRotation(-0.2)).toBeCloseTo(-101.46, 1); // just left of the top: still upward
    // lower left: turned round to read inward
    expect(rayTextRotation((5 * Math.PI) / 4 + 0.1)).toBeCloseTo(-39.27, 1);
    for (let a = 0; a < 2 * Math.PI; a += 0.05) {
      expect(Math.abs(rayTextRotation(a))).toBeLessThanOrEqual(135);
    }
  });

  it('a short name on a long ray keeps the base size of 16 px', () => {
    expect(fontSizeForRay('QR', 150)).toBe(16);
  });

  it('a name narrower than 0.58 em is sized as if it were 0.58 em wide (floor of the width)', () => {
    // 'i' and the empty name measure 0.58 em or less; the divisor is exactly 0.58 (58 / 100)
    expect(fontSizeForRay('i', 20)).toBeCloseTo(8 / 0.58, 9);
    expect(fontSizeForRay('', 20)).toBeCloseTo(8 / 0.58, 9);
    expect(fontSizeForRay('i', 20, 40)).toBeCloseTo(8 / 0.58, 9);
  });

  it('a name written along a ray fits into the ring for many ring sizes and name lengths', () => {
    // Glyph widths come from the shared estimate (`textWidthEm`: CJK 1.02 em, emoji 1.25, M 0.9, W 1.05,
    // the average letter 0.58 em); the size itself always comes from fontSizeForRay.
    const margin = 12; // the ray keeps this much free
    for (const length of [24, 40, 60, 96, 138, 150, 220, 400]) {
      for (const chars of [0, 1, 2, 5, 10, 15, 25, 40, 80]) {
        for (const base of [12, 16, 24]) {
          for (const unit of ['W', 'M', '日', 'a', 'i']) {
            const name = unit.repeat(chars);
            const size = fontSizeForRay(name, length, base);
            expect(size).toBeGreaterThan(0);
            expect(size).toBeLessThanOrEqual(base);
            expect(size * Math.max(0.58, textWidthEm(name))).toBeLessThanOrEqual(
              length - margin + 1e-9,
            );
            // a longer name gets a size that is not larger (not a proof that the size is no smaller than needed)
            expect(fontSizeForRay(name + unit, length, base)).toBeLessThanOrEqual(size);
          }
        }
      }
    }
  });
});

describe('swiping between the pages of an area', () => {
  it('a swipe with non-finite or negative dx, dy or ms is no swipe', () => {
    expect(swipe(-120, Number.NaN, 250)).toBe(0);
    expect(swipe(-120, 0, Number.NaN)).toBe(0);
    expect(swipe(-120, 0, Number.POSITIVE_INFINITY)).toBe(0);
    expect(swipe(-120, 0, -5)).toBe(0);
    // just under zero: a clock that went back by half a millisecond is already no swipe
    expect(swipe(-120, 0, -0.5)).toBe(0);
    expect(swipe(120, 0, -0.5)).toBe(0);
    expect(swipe(Number.NaN, 0, 100)).toBe(0);
  });

  it('a quick sideways swipe goes on; short, slow or up/down ones do not', () => {
    expect(swipe(-120, 10, 250)).toBe(1);
    expect(swipe(120, -20, 250)).toBe(-1);
    expect(swipe(-40, 0, 200)).toBe(0);
    expect(swipe(-120, 0, 900)).toBe(0);
    expect(swipe(-100, 70, 200)).toBe(0);
  });
});

describe('wheel to choose from a list', () => {
  const w = (2 * Math.PI) / 14;

  it('the field at the top is chosen, also after many turns either way', () => {
    expect(topIndex(0, 14)).toBe(0);
    expect(topIndex(-w, 14)).toBe(1);
    expect(topIndex(w, 14)).toBe(13);
    expect(topIndex(-3 * w - 0.4 * w, 14)).toBe(3);
    expect(topIndex(-5 * 2 * Math.PI - 2 * w, 14)).toBe(2);
    expect(topIndex(0, 0)).toBe(0);
  });

  it('turnFor with no fields is 0, never NaN', () => {
    expect(turnFor(0, 0, 0)).toBe(0);
    expect(turnFor(2, 0, 1)).toBe(0);
    expect(turnFor(1, -3, 5)).toBe(0);
  });

  it('turning to a field takes the short way and lands exactly on it', () => {
    for (const [i, from] of [
      [3, 0],
      [13, 0],
      [2, -4 * Math.PI],
      [7, 10],
    ] as const) {
      const target = turnFor(i, 14, from);
      expect(topIndex(target, 14)).toBe(i);
      expect(Math.abs(target - from)).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
  });
});

describe('momentum without friction', () => {
  it('glides straight, stops and never divides by zero', () => {
    expect(momentum(1, 0.01, 100, 0)).toEqual({ turn: 2, v: 0 });
    expect(momentum(1, 0.01, 100, -1)).toEqual({ turn: 2, v: 0 });
  });

  it('a friction that is not a finite number glides the same straight distance', () => {
    // wave 180: `!Number.isFinite(friction)` as `Number.isNaN(friction)`: an infinite friction stopped at once (turn 1)
    for (const friction of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN])
      expect(momentum(1, 0.01, 100, friction)).toEqual({ turn: 2, v: 0 });
  });
});
