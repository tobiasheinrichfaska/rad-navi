// WCAG contrast of the focus contour: the inner line against every area/field colour, the outer line
// against every ground of the sheet (light and dark). Pure colour logic, no DOM.
import { describe, expect, it } from 'vitest';
import { areaColor, focusColors, surfaces } from '../../src/ui/colors.ts';

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// fieldColor mixes with black (share 100, 84, 70 %): in sRGB that is a plain scaling
const scaled = (hex: string, share: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round((parseInt(hex.slice(i, i + 2), 16) * share) / 100)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const pieces = Array.from({ length: 9 }, (_, i) => areaColor(i)).flatMap((c) =>
  [100, 84, 70].map((share) => scaled(c, share)),
);

describe('contrast helper', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});

describe('focus contour contrast (WCAG 1.4.11, at least 3:1)', () => {
  it.each([false, true])('inner line on every area and field colour (dark=%s)', (dark) => {
    for (const piece of pieces)
      expect(contrast(focusColors(dark).inner, piece)).toBeGreaterThanOrEqual(3);
  });

  it.each([false, true])('outer line on every ground of the sheet (dark=%s)', (dark) => {
    const s = surfaces(dark);
    for (const ground of [s.ground, s.empty, s.back])
      expect(contrast(focusColors(dark).outer, ground)).toBeGreaterThanOrEqual(3);
  });

  it('the two lines differ, so one of them always shows', () => {
    for (const dark of [false, true]) {
      const f = focusColors(dark);
      expect(f.inner).not.toBe(f.outer);
    }
  });
});
