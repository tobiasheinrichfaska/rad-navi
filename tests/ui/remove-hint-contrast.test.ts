// WCAG contrast of the idler's "remove shortcut" hint (`WheelNav.tsx`, `highlight()`): the 13 px bold text
// is small text, so at least 4.5:1 against the ground that is also its halo, light and dark. The red cross
// (64 px, large text) keeps its colour and needs 3:1. Pure colour logic plus a source guard on the wiring
// (a regex on the source text only). The colours that are really painted (tint, ring, cross, hint and halo, light
// and dark) are read from the rendered page by `e2e/tests/hubs.spec.ts` (wave 154).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { removeColors, surfaces } from '../../src/ui/colors.ts';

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

describe('remove-shortcut hint contrast', () => {
  it.each([false, true])('the hint text is at least 4.5:1 on the ground (dark=%s)', (dark) => {
    expect(contrast(removeColors(dark).text, surfaces(dark).ground)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([false, true])('the cross keeps 3:1 on the ground (dark=%s)', (dark) => {
    expect(contrast(removeColors(dark).mark, surfaces(dark).ground)).toBeGreaterThanOrEqual(3);
  });
  it('the pure function: the mark is #d1242f in both schemes and the light-mode text equals it', () => {
    expect(removeColors(false)).toEqual({ mark: '#d1242f', text: '#d1242f' });
    expect(removeColors(true).mark).toBe('#d1242f');
  });
  it('source guard (text only): the hint is filled with the label colour, which the idler call takes from remove.text, no hard-coded red', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../../src/ui/WheelNav.tsx', import.meta.url)),
      'utf8',
    );
    expect(src).toMatch(/fill=\{labelColor\}\s+fontSize=\{13\}/);
    expect(src).toMatch(/'×',\s+remove\.text,?\s*\)/);
    expect(src).not.toMatch(/'#d1242f'/);
  });
});
