// Wave 60: details of `Ring.tsx` that only a browser measures: the focus contour of the piece that has
// keyboard focus, and the badge pill behind its number.
import { expect, test } from './fixtures.ts';

test.describe('ring details', () => {
  test('Tab through the pieces: every focused piece has exactly the two contour paths', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const contour = page.locator('path.rn-focus-on');
    await expect(contour).toHaveCount(0);
    const seen = new Set<string>();
    for (let n = 0; n < 8; n++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement;
        return el instanceof SVGGElement &&
          el.getAttribute('role') === 'button' &&
          !el.hasAttribute('data-hub')
          ? el.getAttribute('aria-label')
          : null;
      });
      if (label === null) continue; // a hub, a button of the page: no ring piece
      seen.add(label);
      await expect(contour, `focus on ${label}`).toHaveCount(2);
      await expect(page.locator('path.rn-focus-out.rn-focus-on')).toHaveCount(1);
      await expect(page.locator('path.rn-focus-in.rn-focus-on')).toHaveCount(1);
    }
    expect(seen.size, 'Tab reached several ring pieces').toBeGreaterThan(2);
  });

  test('the badge pill lies behind its number, centred on it', async ({ nav, page }) => {
    await nav.goto('badge=1');
    const pills = page.locator('[data-badge]');
    await expect(pills).toHaveCount(3);
    const boxes = await pills.evaluateAll((groups) =>
      groups.map((g) => {
        const rect = g.querySelector('rect')!.getBBox();
        const text = g.querySelector('text')!.getBBox();
        return {
          rect: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, h: rect.height },
          text: {
            x: text.x + text.width / 2,
            y: text.y + text.height / 2,
            w: text.width,
            h: text.height,
          },
          rectWidth: rect.width,
        };
      }),
    );
    for (const b of boxes) {
      expect(Math.abs(b.rect.x - b.text.x), 'horizontal middle').toBeLessThan(1);
      expect(Math.abs(b.rect.y - b.text.y), 'vertical middle').toBeLessThan(b.rect.h / 4);
      expect(b.rectWidth, 'the pill is wider than its number').toBeGreaterThan(b.text.w);
      expect(b.rect.h, 'the pill is taller than its number').toBeGreaterThan(b.text.h * 0.8);
      expect(Math.abs(b.rect.x), 'centred on the origin of its group').toBeLessThan(0.5);
    }
  });
});
