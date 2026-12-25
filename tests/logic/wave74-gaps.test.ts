// Gaps found by the mutation test of audit wave 74 in the pure functions of `wheel.ts` and
// `gears.ts`: every test passes on the original and fails on a hand-applied mutant of the rule
// named in its title (the mutant is listed in the wave 74 note of docs/audit-history.md). No clocks, no randomness.
import { describe, expect, it } from 'vitest';
import { momentum, throwOff, wedgePath } from '../../src/logic/wheel.ts';
import { gearTrain, type Gear } from '../../src/logic/gears.ts';

describe('momentum: the default stop speed', () => {
  it('keeps a speed of 0.00056 and drops one of 0.000375 (stop is 0.0004 rad/ms)', () => {
    // 0.0006 falls to 0.0006 * exp(-0.004 * 16) = 0.000563 in one step: above the stop, kept
    expect(momentum(1, 0.0006, 16).v).toBeCloseTo(0.0006 * Math.exp(-0.004 * 16), 12);
    // 0.0004 falls to 0.000375: below the stop, 0 (a default of 0.0002 would keep it)
    expect(momentum(1, 0.0004, 16).v).toBe(0);
    // an own stop still wins over the default
    expect(momentum(1, 0.0006, 16, 0.004, 0.0008).v).toBe(0);
    expect(momentum(1, 0.0006, 16, 0.004, 0.0002).v).toBeGreaterThan(0.0005);
  });
});

describe('momentum: a turn that is not a finite number counts as 0', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'turn %s runs on from 0',
    (turn) => {
      const from0 = momentum(0, 0.5, 16);
      const r = momentum(turn, 0.5, 16);
      expect(Number.isFinite(r.turn)).toBe(true);
      expect(r.turn).toBeCloseTo(from0.turn, 12);
      expect(r.v).toBeCloseTo(from0.v, 12);
      // also when the speed is no number either: the turn becomes 0, not NaN
      expect(momentum(turn, Number.NaN, 16)).toEqual({ turn: 0, v: 0 });
      // and without friction (the straight branch)
      expect(momentum(turn, 0.01, 100, 0)).toEqual({ turn: 1, v: 0 });
    },
  );
});

describe('wedgePath: a field is never wider than a full turn', () => {
  it('a width of 3 pi or 10 draws exactly the full ring', () => {
    const full = wedgePath({ middle: 0, width: 2 * Math.PI }, 96, 36);
    expect(full).not.toBe('');
    expect(wedgePath({ middle: 0, width: 3 * Math.PI }, 96, 36)).toBe(full);
    expect(wedgePath({ middle: 0, width: 10 }, 96, 36)).toBe(full);
    // the arcs of the full ring: four per edge, two edges
    expect(full.match(/A/g)).toHaveLength(8);
    // a width just under a full turn is left alone
    expect(wedgePath({ middle: 0, width: 6 }, 96, 36)).not.toBe(full);
  });
});

describe('throwOff: the window, its edge and the smallest time span', () => {
  // samples 100 ms, 50 ms and 10 ms before a release at 100 (or 100.5)
  const samples = [
    { t: 0, turn: 0 },
    { t: 50, turn: 1 },
    { t: 90, turn: 3 },
  ];

  it('the default window is 100 ms, a sample exactly 100 ms old still counts', () => {
    // 100 - 0 = 100: counts (a window of 99 or `<` would drop it): (3 - 0) / 90
    expect(throwOff(samples, 100)).toBeCloseTo(3 / 90, 12);
    // 100.5 - 0 = 100.5: too old (a window of 101 would keep it): (3 - 1) / 40
    expect(throwOff(samples, 100.5)).toBeCloseTo(2 / 40, 12);
    // the same with the window given
    expect(throwOff(samples, 100, 100)).toBeCloseTo(3 / 90, 12);
    expect(throwOff(samples, 100, 99)).toBeCloseTo(2 / 40, 12);
  });

  it('two samples 1 ms apart, and two 0.5 ms apart, already give a speed', () => {
    expect(
      throwOff(
        [
          { t: 10, turn: 0 },
          { t: 11, turn: 0.5 },
        ],
        12,
      ),
    ).toBeCloseTo(0.5, 12);
    expect(
      throwOff(
        [
          { t: 10, turn: 0 },
          { t: 10.5, turn: 0.25 },
        ],
        12,
      ),
    ).toBeCloseTo(0.5, 12);
  });
});

const by = (train: ReturnType<typeof gearTrain>, name: string): Gear =>
  train.gears.find((g) => g.name === name) as Gear;
const apart = (a: Gear, b: Gear) => Math.hypot(a.x - b.x, a.y - b.y);

describe('gearTrain: hubs on the same spot', () => {
  it('has no NaN (the circles of two zero distances are not intersected)', () => {
    const train = gearTrain({ x: 50, y: 70 }, { x: 50, y: 70 });
    expect(train.gears).toHaveLength(5);
    expect(train.module).toBe(0);
    for (const g of train.gears) {
      expect(Number.isFinite(g.x)).toBe(true);
      expect(Number.isFinite(g.y)).toBe(true);
      expect(Number.isFinite(g.pitchRadius)).toBe(true);
    }
    // no meeting point: the idler stands between the compound gear and the upper hub
    const c = by(train, 'compoundSmall');
    expect(by(train, 'idler').x).toBeCloseTo((c.x + 50) / 2, 9);
    expect(by(train, 'idler').y).toBeCloseTo((c.y + 70) / 2, 9);
  });
});

describe('gearTrain: the search for the first link and the side of the idler', () => {
  const cases: Array<{
    title: string;
    bottom: { x: number; y: number };
    top: { x: number; y: number };
    zigzag: number;
    idler: [number, number];
    compound: [number, number];
  }> = [
    {
      title: 'upper hub up and to the right',
      bottom: { x: 100, y: 600 },
      top: { x: 330, y: 500 },
      zigzag: 1.12,
      idler: [252.206, 480.276],
      compound: [171.352, 576.128],
    },
    {
      title: 'upper hub up and to the left',
      bottom: { x: 300, y: 600 },
      top: { x: 90, y: 200 },
      zigzag: 1.12,
      idler: [64.831, 342.36],
      compound: [247.698, 474.966],
    },
    {
      title: 'hubs nearly side by side',
      bottom: { x: 100, y: 400 },
      top: { x: 400, y: 380 },
      zigzag: 1.12,
      idler: [320.153, 326.321],
      compound: [190.18, 401.867],
    },
    {
      // no meeting at 5 degrees, the first at 6 (a step of 2 degrees finds it at 7)
      title: 'zigzag 2.35: first meeting at 6 degrees',
      bottom: { x: 195, y: 616 },
      top: { x: 195, y: 91 },
      zigzag: 2.35,
      idler: [89.425, -245.319],
      compound: [229.543, 287.342],
    },
    {
      // first meeting at 36 degrees (a step of 2 degrees from 5 never stands on it)
      title: 'zigzag 3.9: first meeting at 36 degrees',
      bottom: { x: 195, y: 616 },
      top: { x: 195, y: 91 },
      zigzag: 3.9,
      idler: [-388.648, 51.256],
      compound: [517.363, 172.305],
    },
    {
      // first meeting at 37 degrees: the search must reach that far
      title: 'zigzag 4.02: first meeting at 37 degrees',
      bottom: { x: 195, y: 616 },
      top: { x: 195, y: 91 },
      zigzag: 4.02,
      idler: [-406.475, 133.86],
      compound: [535.214, 164.521],
    },
    {
      title: 'tilted hubs with zigzag 2.35',
      bottom: { x: 150, y: 600 },
      top: { x: 260, y: 200 },
      zigzag: 2.35,
      idler: [250.029, -78.363],
      compound: [245.181, 356.831],
    },
  ];

  it.each(cases)('$title: the places are fixed and the gears mesh', (c) => {
    const train = gearTrain(c.bottom, c.top, c.zigzag);
    const idler = by(train, 'idler');
    const compound = by(train, 'compoundSmall');
    expect(idler.x).toBeCloseTo(c.idler[0], 2);
    expect(idler.y).toBeCloseTo(c.idler[1], 2);
    expect(compound.x).toBeCloseTo(c.compound[0], 2);
    expect(compound.y).toBeCloseTo(c.compound[1], 2);
    // whatever the search found, the chain closes: pitch radius + pitch radius between neighbours
    const mesh = (a: Gear, b: Gear) => a.pitchRadius + b.pitchRadius;
    const bottom = by(train, 'bottom');
    const top = by(train, 'top');
    expect(apart(bottom, compound)).toBeCloseTo(mesh(bottom, compound), 6);
    expect(apart(by(train, 'compoundLarge'), idler)).toBeCloseTo(
      mesh(by(train, 'compoundLarge'), idler),
      6,
    );
    expect(apart(idler, top)).toBeCloseTo(mesh(idler, top), 6);
  });
});
