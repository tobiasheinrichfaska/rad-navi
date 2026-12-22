// Pure functions without DOM: colours, field shades, point on a circle, field middle, gear meshing, hub minimum.
import { describe, expect, it } from 'vitest';
import { areaColor, colorOf, fieldColor, gearColors } from '../../src/ui/colors.ts';
import { pointAt } from '../../src/ui/wheelDrawing.ts';
import { fieldMiddle, fieldWidth, wheelAngle, angleDiff } from '../../src/logic/wheel.ts';
import { gearTrain, mesh, type Gear } from '../../src/logic/gears.ts';
import { hubRadius, MIN_HUB_RADIUS } from '../../src/logic/zones.ts';
import { areaOf, distributor, type NavNode } from '../../src/logic/tree.ts';
import { evenTree, smallTree } from './fixtures.ts';

const TAU = 2 * Math.PI;

describe('colorOf', () => {
  const tree = evenTree();
  const areas = tree.children!;

  it('gives an area its own colour from the palette, neighbours differ', () => {
    areas.forEach((a, i) => expect(colorOf(tree, a)).toBe(areaColor(i)));
    for (let i = 0; i < areas.length; i++) {
      expect(colorOf(tree, areas[i]!)).not.toBe(colorOf(tree, areas[(i + 1) % areas.length]!));
    }
  });

  it('keeps pages directly below an area in that area, fields further down get darker', () => {
    const deep: NavNode = distributor('r', 'R', [
      {
        id: 'ar',
        name: 'A',
        children: [
          {
            id: 'x1',
            name: 'X1',
            children: [
              { id: 'y1', name: 'Y1' },
              { id: 'y2', name: 'Y2' },
            ],
          },
        ],
      },
    ]);
    const area = deep.children![0]!;
    const base = colorOf(deep, area);
    const x1 = area.children![0]!;
    expect(areaOf(deep, x1.id)).toBe(area);
    expect(colorOf(deep, x1)).toBe(base);
    const [y1, y2] = x1.children!;
    expect(colorOf(deep, y1!)).toBe(base);
    expect(colorOf(deep, y2!)).toContain('color-mix');
    expect(colorOf(deep, y2!)).toContain(base);
  });

  it('colours the same page in each area by the area it is shown in', () => {
    const t = smallTree();
    const one = t.children![0]!.children![1]!; // beta in One
    const two = t.children![1]!.children![0]!; // beta in Two
    expect(colorOf(t, one)).not.toBe(colorOf(t, two));
  });
});

describe('fieldColor', () => {
  it('shades the fields 100, 84 and 70 % and starts over after three', () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => fieldColor('#123456', i))).toEqual([
      '#123456',
      'color-mix(in srgb, #123456 84%, black)',
      'color-mix(in srgb, #123456 70%, black)',
      '#123456',
      'color-mix(in srgb, #123456 84%, black)',
      'color-mix(in srgb, #123456 70%, black)',
    ]);
  });
});

describe('gearColors', () => {
  it('returns hex steel greys, light > middle > dark in the same order in light and dark mode, the two palettes differ', () => {
    const lum = (hex: string) => parseInt(hex.slice(1, 3), 16);
    for (const dark of [false, true]) {
      const g = gearColors(dark, '#123456');
      for (const c of [g.light, g.middle, g.dark]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(g.mist).toBe('#123456');
    }
    const l = gearColors(false, '#fff');
    const d = gearColors(true, '#000');
    expect(lum(l.light)).toBeGreaterThan(lum(l.middle));
    expect(lum(l.middle)).toBeGreaterThan(lum(l.dark));
    expect(lum(d.light)).toBeGreaterThan(lum(d.middle));
    expect(lum(d.middle)).toBeGreaterThan(lum(d.dark));
    expect(l.light).not.toBe(d.light);
  });

  it('gives the light palette to light mode and the dark palette to dark mode (wave 112)', () => {
    // the ternary `dark ? … : …` swapped survived: both palettes were only checked for their own order
    expect(gearColors(false, '#fff')).toEqual({
      light: '#eef1f4',
      middle: '#a3acb6',
      dark: '#57606a',
      mist: '#fff',
    });
    expect(gearColors(true, '#000')).toEqual({
      light: '#8b949e',
      middle: '#484f58',
      dark: '#21262d',
      mist: '#000',
    });
    // as relations, so that a retuned colour fails with a readable message: in light mode every
    // grey is lighter than its dark-mode counterpart
    const lum = (hex: string) => parseInt(hex.slice(1, 3), 16);
    const l = gearColors(false, '#fff');
    const d = gearColors(true, '#000');
    for (const key of ['light', 'middle', 'dark'] as const) {
      expect(lum(l[key])).toBeGreaterThan(lum(d[key]));
    }
  });
});

describe('pointAt', () => {
  it('puts angle 0 at the top and goes clockwise', () => {
    const top = pointAt(0, 10);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-10);
    const right = pointAt(Math.PI / 2, 10);
    expect(right.x).toBeCloseTo(10);
    expect(right.y).toBeCloseTo(0);
    const bottom = pointAt(Math.PI, 10);
    expect(bottom.y).toBeCloseTo(10);
    expect(pointAt(-Math.PI / 2, 10).x).toBeCloseTo(-10);
  });

  it('keeps the radius, is periodic and round-trips with wheelAngle', () => {
    for (let k = -8; k <= 8; k++) {
      const a = (k * Math.PI) / 5;
      const p = pointAt(a, 7);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(7);
      const q = pointAt(a + TAU, 7);
      expect(q.x).toBeCloseTo(p.x);
      expect(q.y).toBeCloseTo(p.y);
      expect(angleDiff(a, wheelAngle(p.x, p.y, 0, 0))).toBeCloseTo(0);
    }
  });
});

describe('fieldMiddle', () => {
  it('spaces the fields evenly by one field width from the turn', () => {
    for (const n of [1, 3, 7, 27]) {
      for (let i = 0; i < n; i++) {
        expect(fieldMiddle(i, 0.4, n)).toBeCloseTo(0.4 + (i * TAU) / n);
        expect(fieldMiddle(i + 1, 0.4, n) - fieldMiddle(i, 0.4, n)).toBeCloseTo(fieldWidth(n));
      }
    }
  });

  it('moves every field by exactly the turn, and the n fields close the circle', () => {
    expect(fieldMiddle(2, 1, 5) - fieldMiddle(2, 0, 5)).toBeCloseTo(1);
    expect(fieldMiddle(5, 0, 5)).toBeCloseTo(TAU);
  });
});

describe('mesh', () => {
  const train = gearTrain({ x: 0, y: 100 }, { x: 40, y: -100 });
  const gear = (name: Gear['name']) => train.gears.find((g) => g.name === name)!;
  const pairs: [Gear['name'], Gear['name']][] = [
    ['bottom', 'compoundSmall'],
    ['compoundLarge', 'idler'],
    ['idler', 'top'],
  ];

  it.each(pairs)(
    '%s -> %s: pitch circles roll on each other (arc length equal, opposite sense)',
    (an, bn) => {
      const a = gear(an);
      const b = gear(bn);
      for (const t of [0, 0.3, -1.1, 2.5]) {
        const dA = 0.05;
        const dB = mesh(a, t + dA, b) - mesh(a, t, b);
        // a turns +dA clockwise, b turns the opposite way by dA * rA / rB
        expect(dB).toBeCloseTo((-dA * a.pitchRadius) / b.pitchRadius, 9);
      }
    },
  );

  it.each(pairs)(
    '%s -> %s: a tooth of one stands in a gap of the other at the contact',
    (an, bn) => {
      const a = gear(an);
      const b = gear(bn);
      const dir = wheelAngle(b.x, b.y, a.x, a.y);
      const pitch = (TAU * a.pitchRadius) / a.teeth; // tooth pitch along the pitch circle
      expect(pitch).toBeCloseTo((TAU * b.pitchRadius) / b.teeth); // same module
      const mod = (v: number) => ((v % pitch) + pitch) % pitch;
      for (const t of [0, 0.37, -2, 5.1]) {
        // arc positions of the contact point on each gear, relative to its tooth centre
        const arcA = a.pitchRadius * (dir - t);
        const arcB = b.pitchRadius * (dir + Math.PI - mesh(a, t, b));
        // a tooth centre (arc = 0 mod pitch) of a faces a gap centre (half a pitch) of b
        expect(mod(arcA + arcB)).toBeCloseTo(pitch / 2, 9);
      }
    },
  );

  it('meshes consistently: a gear turned by one tooth turns the other by one tooth the other way', () => {
    const a = gear('bottom');
    const b = gear('compoundSmall');
    const d = mesh(a, TAU / a.teeth, b) - mesh(a, 0, b);
    expect(d).toBeCloseTo(-TAU / b.teeth, 9);
  });
});

describe('MIN_HUB_RADIUS', () => {
  it('is the documented 32 px', () => {
    expect(MIN_HUB_RADIUS).toBe(32);
  });

  it('is the floor of a hub zone, unless 0.95 x the root radius of a small gear is smaller', () => {
    const train = gearTrain({ x: 0, y: 100 }, { x: 0, y: -100 });
    const small: Gear = { ...train.gears[0]!, pitchRadius: 20 };
    const mod = 2;
    // ring (about 0.62 * (20 - 2.2)) is far below 32, root*0.95 = 16.9: root caps it
    expect(hubRadius(small, mod)).toBeCloseTo((20 - mod * 1.1) * 0.95);
    const large: Gear = { ...small, pitchRadius: 60 };
    // large: root 57.8, ring 0.62 * (60 - 2.2) = 35.836 > 32 and below the cap 54.91 => the ring itself
    // (the floor branch is `mid`: ring < 32 < root*0.95)
    const mid: Gear = { ...small, pitchRadius: 50 }; // root 47.8, ring 29.6, cap 45.4 -> floor 32
    expect(hubRadius(mid, mod)).toBe(MIN_HUB_RADIUS);
    expect(hubRadius(large, mod)).toBeCloseTo(0.62 * (60 - mod * 1.1), 5);
  });
});
