import { expect, test } from './fixtures.ts';

// Environments without a browser API (test DOMs such as jsdom/happy-dom): the navigation must still mount and work.
test.describe('missing browser APIs', () => {
  test('without Element.prototype.animate a page still opens and shows', async ({ nav, page }) => {
    await page.addInitScript(() => {
      // @ts-expect-error: deliberately removed
      delete Element.prototype.animate;
    });
    await nav.goto();
    expect(await page.evaluate(() => typeof Element.prototype.animate)).toBe('undefined');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await expect(nav.sheet).toBeVisible();
  });

  test('without ResizeObserver the wheel mounts at the size read at mount', async ({
    nav,
    page,
  }) => {
    await page.addInitScript(() => {
      // @ts-expect-error: deliberately removed
      delete window.ResizeObserver;
    });
    await nav.goto();
    expect(await page.evaluate(() => typeof ResizeObserver)).toBe('undefined');
    await expect(nav.frame).toBeVisible();
    await expect(nav.wheel).toBeVisible();
    const geometry = await nav.geometry();
    expect(geometry.width).toBeGreaterThan(300);
  });
  test('without ResizeObserver a wheel area as wide as the default but of another height is measured', async ({
    nav,
    page,
  }) => {
    await page.addInitScript(() => {
      // @ts-expect-error: deliberately removed
      delete window.ResizeObserver;
    });
    await page.setViewportSize({ width: 390, height: 560 }); // the default size is 390 x 700
    await nav.goto();
    const m = await nav.wheel.evaluate((svg) => ({
      area: svg.getBoundingClientRect().height,
      contact: Number(svg.getAttribute('data-contact')),
      bottomY: Number(svg.getAttribute('data-bottom-y')),
    }));
    expect(m.area).toBeLessThan(560);
    // the layout follows the measured area (state kept at the default 700 would put the lower gear below it)
    expect(m.bottomY).toBeLessThan(m.area + 1);
    expect(m.contact).toBeLessThan(m.area);
  });
});
