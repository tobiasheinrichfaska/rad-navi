import type { Page } from '@playwright/test';
import { expect, test, type Nav } from './fixtures.ts';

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

  // Safari before 17.4 and some test DOMs: nobody can tell whether the navigation is displayed, so its keys count
  test('without Element.prototype.checkVisibility the keys work', async ({ nav, page }) => {
    await page.addInitScript(() => {
      // @ts-expect-error: deliberately removed
      delete Element.prototype.checkVisibility;
    });
    await nav.goto('keys=1');
    expect(await page.evaluate(() => typeof Element.prototype.checkVisibility)).toBe('undefined');
    const before = await nav.current();
    await page.keyboard.press('ArrowRight');
    await nav.settled();
    expect(await nav.current()).not.toBe(before);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  // Without a ResizeObserver the layout effect's one measurement is the only size the wheel ever gets. The
  // wheel area is a little lower than the viewport (the path bar above it: 40 px with Inter, 39 px without,
  // as the CI runner), so the viewport that gives an area of exactly 700 px or 1 px high is measured first.
  const areaSize = (nav: { wheel: import('@playwright/test').Locator }) =>
    nav.wheel.evaluate((svg) => {
      const area = svg.parentElement!.getBoundingClientRect();
      const own = svg.getBoundingClientRect();
      return { areaW: area.width, areaH: area.height, svgW: own.width, svgH: own.height };
    });
  /** Loads the page with a wheel area of exactly `width` x `height` CSS px; the wheel has read it at mount. */
  async function gotoWithArea(nav: Nav, page: Page, width: number, height: number) {
    await page.addInitScript(() => {
      // @ts-expect-error: deliberately removed
      delete window.ResizeObserver;
    });
    await page.setViewportSize({ width, height: height + 40 });
    await nav.goto();
    const probe = await areaSize(nav);
    await page.setViewportSize({ width, height: height + 40 + (height - probe.areaH) });
    await nav.goto();
    expect(await page.evaluate(() => typeof ResizeObserver)).toBe('undefined');
    const m = await areaSize(nav);
    expect([m.areaW, m.areaH]).toEqual([width, height]);
    return m;
  }

  test('without ResizeObserver the wheel mounts at the size measured at mount, also at the default height', async ({
    nav,
    page,
  }) => {
    // 520 x 700 is not the default size 390 x 700: the wheel area is as high as the default but wider
    const m = await gotoWithArea(nav, page, 520, 700);
    await expect(nav.frame).toBeVisible();
    await expect(nav.wheel).toBeVisible();
    expect(m.svgW).toBe(520);
    expect(m.svgH).toBe(700);
  });
  // `box.width > 0 && box.height > 0` in the layout effect: a measured size of 1 px is a size, not "not laid out yet"
  for (const [name, width, height] of [
    ['1 px wide', 1, 700],
    ['1 px high', 520, 1],
  ] as const) {
    test(`without ResizeObserver a wheel area ${name} is measured, not kept at the default size`, async ({
      nav,
      page,
    }) => {
      const m = await gotoWithArea(nav, page, width, height);
      expect([m.svgW, m.svgH]).toEqual([width, height]);
    });
  }
  // ... and an area that has no size at all (hidden, or not laid out) is not a measurement: the wheel keeps its default
  // size 390 x 700 (`>` as `>=`, `&&` as `||` at the guard)
  for (const [name, setup] of [
    [
      'no height (a viewport lower than the path bar)',
      (page: Page) => page.setViewportSize({ width: 520, height: 20 }),
    ],
    [
      'no width',
      (page: Page) =>
        page.addInitScript(() => {
          // the document has no <head> yet when an init script runs: put the rule in as soon as it has one
          new MutationObserver((_records, observer) => {
            if (!document.head) return;
            const style = document.createElement('style');
            style.textContent =
              'div:has(> svg[data-contact]) { width: 0 !important; min-width: 0 !important; }';
            document.head.append(style);
            observer.disconnect();
          }).observe(document, { childList: true, subtree: true });
        }),
    ],
  ] as const) {
    test(`without ResizeObserver a wheel area with ${name} is not measured: the wheel keeps the default size`, async ({
      nav,
      page,
    }) => {
      await page.addInitScript(() => {
        // @ts-expect-error: deliberately removed
        delete window.ResizeObserver;
      });
      await setup(page);
      await nav.goto();
      const m = await areaSize(nav);
      expect(Math.min(m.areaW, m.areaH)).toBe(0);
      expect([m.svgW, m.svgH]).toEqual([390, 700]);
    });
  }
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
  // Wave 98: the stubs that a consumer's own tests put in place of `matchMedia`. Without the guards in `useMedia`
  // the effect throws a TypeError at mount (no `addEventListener`) or the first render does (`undefined.matches`).
  for (const [name, stub] of [
    [
      'a classic Jest stub (addListener/removeListener only)',
      `() => ({ matches: false, media: '', addListener() {}, removeListener() {}, dispatchEvent: () => false })`,
    ],
    ['a bare stub that returns nothing', `() => undefined`],
  ] as const) {
    test(`with ${name} for matchMedia the wheel mounts and a page opens (wave 98)`, async ({
      nav,
      page,
    }) => {
      await page.addInitScript(`window.matchMedia = ${stub};`);
      await nav.goto();
      await expect(nav.wheel).toBeVisible();
      await nav.tapCurrent();
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Avocado');
    });
  }
});
