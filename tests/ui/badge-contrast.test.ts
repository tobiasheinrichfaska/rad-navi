// WCAG contrast of the badge pill (`Ring.tsx`: fill = text colour, 1.5 px outline and digits = ground
// colour). The digits on the fill, 4.5:1; and the pill's edge against the piece it lies on: for every
// area/field colour the fill or the outline reaches 3:1 (the way `focus-contrast.test.ts` pairs the two
// focus lines), light and dark. Pure colour logic.
import { describe, expect, it } from 'vitest';
import { areaColor, surfaces } from '../../src/ui/colors.ts';

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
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

describe('badge pill contrast', () => {
  it.each([false, true])('text on the pill is at least 4.5:1 (dark=%s)', (dark) => {
    const s = surfaces(dark);
    expect(contrast(s.ground, s.text)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([false, true])(
    'the pill stands out from every piece colour: its fill or its outline is at least 3:1 (dark=%s)',
    (dark) => {
      const s = surfaces(dark);
      for (const piece of pieces) {
        const edge = Math.max(contrast(s.text, piece), contrast(s.ground, piece));
        expect(edge, piece).toBeGreaterThanOrEqual(3);
      }
    },
  );
});
