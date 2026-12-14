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

  test('an open page can scroll its last line clear of the small wheel', async ({ nav, page }) => {
    // wave 81: the sheet has 112 px of room at the bottom (`padding: '12px 12px 112px'` in `WheelNav`); with 12 px the
    // last line of the page stays under the small wheel when the page is scrolled to its end
    await nav.goto('start=b/b2');
    await expect(nav.sheet).toContainText('Anchors page');
    await page.locator('[data-page-scroll]').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() =>
        page
          .locator('[data-page-scroll]')
          .evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop),
      )
      .toBeLessThan(1);
    const last = await page.locator('#two').boundingBox();
    const button = await page
      .getByRole('button', { name: /^Back to / })
      .first()
      .boundingBox();
    expect(last).not.toBeNull();
    expect(button).not.toBeNull();
    // measured: the last line ends at y 572, the small wheel's button starts at y 602 (without the room: y 672)
    expect(last!.y + last!.height).toBeLessThanOrEqual(button!.y);
  });

  test('the light sheet and the neighbour row of an open page are 680 px wide, centred, and the sheet counts its padding in', async ({
    nav,
    page,
  }) => {
    // wave 81: `maxWidth: 680`, `margin: '0 auto'` and `boxSizing: 'border-box'` of the sheet in `WheelNav`
    await page.setViewportSize({ width: 1200, height: 800 });
    await nav.goto('start=b/b2');
    await expect(nav.sheet).toContainText('Anchors page');
    const box = await nav.sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBe(680); // not 6800 (viewport width), not 680 + 24 (content-box adds the padding)
    expect(box!.x).toBe(260); // (1200 - 680) / 2: centred, not at the left edge
    // wave 82: the row of the two neighbour buttons has its own `maxWidth: 680` and `margin: '0 auto'` (`Neighbours`)
    const row = await page
      .getByRole('button', { name: /^Next page: / })
      .locator('xpath=..')
      .boundingBox();
    expect(row).not.toBeNull();
    expect(row!.width).toBe(680);
    expect(row!.x).toBe(260);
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
