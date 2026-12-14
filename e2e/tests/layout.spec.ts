import { expect, test } from './fixtures.ts';

declare global {
  interface Window {
    __firstWheel: { w: string | null; h: string | null } | null;
  }
}

test.describe('layout', () => {
  test('the first painted frame already has the real size', async ({ nav, page }) => {
    await page.setViewportSize({ width: 520, height: 820 });
    // A mutation observer runs before the next paint: it records the wheel as first committed.
    await page.addInitScript(() => {
      window.__firstWheel = null;
      new MutationObserver(() => {
        const svg = document.querySelector('svg.rn-wheel');
        if (svg && !window.__firstWheel)
          window.__firstWheel = { w: svg.getAttribute('width'), h: svg.getAttribute('height') };
      }).observe(document, { childList: true, subtree: true });
    });
    await nav.goto();
    await nav.quiet();
    const first = await page.evaluate(() => window.__firstWheel);
    const last = await page.evaluate(() => {
      const svg = document.querySelector('svg.rn-wheel');
      return { w: svg?.getAttribute('width') ?? null, h: svg?.getAttribute('height') ?? null };
    });
    expect(first).toEqual(last);
    // and it is not the default of the first render (390 × 700)
    expect(Number(first?.w)).toBe(520);
  });

  test('a resize after the mount is followed', async ({ nav, page }) => {
    // wave 80: the ResizeObserver of `WheelNav` (`observer.observe(el)`): without the call the size is read
    // once at the mount and the wheel keeps it, whatever the window does afterwards
    await nav.goto();
    const size = () =>
      nav.wheel.evaluate((svg) => [
        Number(svg.getAttribute('width')),
        Number(svg.getAttribute('height')),
      ]);
    const [w0, h0 = 0] = await size();
    expect(w0).toBe(390);
    const bar = 700 - h0; // the path bar above the wheel area
    expect(bar).toBeGreaterThan(0);
    await page.setViewportSize({ width: 500, height: 600 });
    await expect.poll(size).toEqual([500, 600 - bar]);
    await page.setViewportSize({ width: 360, height: 640 });
    await expect.poll(size).toEqual([360, 640 - bar]);
  });

  test('scrolling on an open page does not scroll the app behind', async ({ nav, page }) => {
    await nav.goto('tall=1');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    // the page scrolls itself ...
    const scroller = page.locator('[data-page-scroll]');
    await expect(scroller).toHaveCSS('overscroll-behavior-y', 'contain');
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    // ... and past its end the document behind stays where it is
    await page.mouse.wheel(0, 5000);
    await page.mouse.wheel(0, 5000);
    await nav.quiet();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('the placeholder of a page without app content does not scroll the app behind either', async ({
    nav,
    page,
  }) => {
    await nav.goto('tall=1&noreal=1&start=a/a2');
    // (`nav.isOpen` looks for the light sheet of app content, which the placeholder has not)
    await nav.entryReady();
    await expect(page.locator('[data-page-scroll]')).toHaveCount(0); // the placeholder, not app content
    const placeholder = page.locator('[data-placeholder]');
    await expect(placeholder).toHaveCSS('overscroll-behavior-y', 'contain');
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 600);
    await page.mouse.wheel(0, 5000);
    await nav.quiet();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
