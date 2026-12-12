import { describe, expect, it } from 'vitest';
import { areaColor, colorOf } from '../../src/ui/colors.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';

// Audit wave 55: with 10, 19, 28 ... areas the last area fell on the first colour again, so the two
// touched where the ring closes (the comment said "neighbours on the wheel differ").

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
