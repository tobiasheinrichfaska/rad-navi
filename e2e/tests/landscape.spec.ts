import { expect, test } from './fixtures.ts';

// KNOWN LIMITATION (CLAUDE.md "Upper hub out of reach on short viewports"): on a short landscape
// screen the upper hub lies above the visible area. These tests state the CURRENT behaviour so that
// a later fix makes them fail on purpose: then flip the expectation in the first test.
// Two landscape sizes of the same phone, both on purpose: 667x375 is the full-screen viewport, 667x335
// the visible one with the browser bars showing. The wheel area is the viewport minus the 40 px path
// bar (295 resp. 335 px high): CLAUDE.md names the sizes of the wheel area ("667x335" there is the
// area of the 667x375 viewport, `data-top-y` -62.7), these tests name the viewport.
test.describe('landscape phone, full screen: viewport 667x375 (wheel area 667x335)', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test('known limitation: the upper hub lies above the visible area (centre -62.7)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const topY = Number(await nav.wheel.getAttribute('data-top-y'));
    // within 2 px: the geometry depends slightly on the machine (CI measured -62.32 where -62.70 was seen locally)
    expect(Math.abs(topY - -62.7)).toBeLessThan(2);
    const top = await nav.hub('top').boundingBox();
    expect(top).not.toBeNull();
    // above the wheel area (its top is the bottom of the path bar (about 40 px; 39 in CI)), not just above the viewport
    const area = await nav.geometry();
    expect(top!.y + top!.height).toBeLessThanOrEqual(area.top);
    // the path bar is about 40 px (39 in CI: the font differs)
    expect(Math.abs(area.top - 40)).toBeLessThanOrEqual(2);
    expect(area.height).toBeCloseTo(375 - area.top, 0);
    expect(await page.evaluate(() => innerHeight)).toBe(375);
  });
});

test.describe('landscape phone 667x335', () => {
  test.use({ viewport: { width: 667, height: 335 } });

  test('known limitation: the upper hub lies completely above the visible area', async ({
    nav,
  }) => {
    await nav.goto();
    // the wheel area is the viewport minus the path bar (about 40 px; 39 in CI) (295 px); the hub's centre is at -77.9
    // within 2 px: the geometry depends slightly on the machine (CI -77.52, locally -77.90)
    expect(Math.abs(Number(await nav.wheel.getAttribute('data-top-y')) - -77.9)).toBeLessThan(2);
    const top = await nav.hub('top').boundingBox();
    const bottom = await nav.hub('bottom').boundingBox();
    expect(top).not.toBeNull();
    expect(bottom).not.toBeNull();
    // when this fails the limitation is fixed: the hub must then be inside 0..335 and tappable
    expect(top!.y + top!.height).toBeLessThanOrEqual((await nav.geometry()).top);
    expect(bottom!.y).toBeGreaterThanOrEqual(0);
    expect(bottom!.y + bottom!.height).toBeLessThanOrEqual(335);
    await nav.expectOpen(false);
  });

  test('the lower hub works by touch/mouse, the upper one by keyboard only', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await nav.hub('top').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
  });

  test('pages can still be opened and closed in landscape', async ({ nav, page }) => {
    await nav.goto();
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });
});
