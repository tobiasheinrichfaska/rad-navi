// WCAG contrast of the badge pill: its text (ground colour) on its fill (text colour), 4.5:1, and
// the fill against the ground around it (the pill's edge), 3:1, light and dark. Pure colour logic.
import { describe, expect, it } from 'vitest';
import { surfaces } from '../../src/ui/colors.ts';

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

describe('badge pill contrast', () => {
  it.each([false, true])('text on the pill is at least 4.5:1 (dark=%s)', (dark) => {
    const s = surfaces(dark);
    expect(contrast(s.ground, s.text)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([false, true])('the pill stands out from its outline ground (dark=%s)', (dark) => {
    const s = surfaces(dark);
    expect(contrast(s.text, s.ground)).toBeGreaterThanOrEqual(3);
  });
});
