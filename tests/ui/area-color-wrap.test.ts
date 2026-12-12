import { describe, expect, it } from 'vitest';
import { areaColor, colorOf } from '../../src/ui/colors.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';

// Audit wave 55: with 10, 19, 28 ... areas the last area fell on the first colour again, so the two
// touched where the ring closes (the comment said "neighbours on the wheel differ").

// OKLab distance x100 between two #rrggbb colours (Bjorn Ottosson's matrices).
function oklab(hex: string): [number, number, number] {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [lin(1), lin(3), lin(5)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function deltaE(a: string, b: string): number {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

function treeOf(count: number) {
  const pages: Record<string, { name: string }> = {};
  const areas = Array.from({ length: count }, (_, i) => {
    pages[`p${i}`] = { name: `P${i}` };
    return areaNode(pages, `a${i}`, `A${i}`, [`p${i}`]);
  });
  return distributor('root', 'Root', areas);
}

describe('areaColor: neighbours differ where the ring closes', () => {
  it('for every number of areas from 2 to 60, also around the ring', () => {
    for (let count = 2; count <= 60; count += 1) {
      const tree = treeOf(count);
      const areas = tree.children ?? [];
      areas.forEach((area, i) => {
        const next = areas[(i + 1) % count]!;
        expect(colorOf(tree, area), `${count} areas, ${i} next to ${(i + 1) % count}`).not.toBe(
          colorOf(tree, next),
        );
      });
    }
  });

  it('the last area of 10, 19 and 28 areas gets a colour of the palette, not the first one', () => {
    for (const count of [10, 19, 28]) {
      const last = areaColor(count - 1, count);
      expect(last).not.toBe(areaColor(0));
      expect(last).not.toBe(areaColor(count - 2));
      expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => areaColor(i))).toContain(last);
    }
  });

  it('the wrap colour can be told apart from both neighbours, at least as well as any regular pair', () => {
    // the closest pair of neighbours in the plain cycle (areas 0 to 8; 8 and 0 are far apart)
    let closest = Infinity;
    for (let i = 0; i < 8; i += 1)
      closest = Math.min(closest, deltaE(areaColor(i), areaColor(i + 1)));
    expect(closest).toBeGreaterThan(11); // 11.07
    for (const count of [10, 19, 28]) {
      const last = areaColor(count - 1, count);
      const toFirst = deltaE(last, areaColor(0));
      const toBefore = deltaE(last, areaColor(count - 2));
      expect(toFirst, `${count} areas, to the first`).toBeGreaterThanOrEqual(20);
      expect(toBefore, `${count} areas, to the one before`).toBeGreaterThanOrEqual(20);
      expect(Math.min(toFirst, toBefore)).toBeGreaterThanOrEqual(closest);
    }
  });

  it('every other colour stays what it was (index alone, or any other count)', () => {
    for (let index = -20; index < 60; index += 1) {
      expect(areaColor(index, undefined)).toBe(areaColor(index));
      for (let count = 1; count <= 40; count += 1) {
        const wraps = count > 1 && index === count - 1 && (count - 1) % 9 === 0;
        if (!wraps) expect(areaColor(index, count), `${index} of ${count}`).toBe(areaColor(index));
      }
    }
  });
});
