import { expect, test } from './fixtures.ts';

// KNOWN LIMITATION (CLAUDE.md "Upper hub out of reach on short viewports"): on a short landscape
// screen the upper hub lies above the visible area. These tests state the CURRENT behaviour so that
// a later fix makes them fail on purpose: then flip the expectation in the first test.
// Two landscape sizes of the same phone, both on purpose: 667×375 is the full-screen viewport, 667×335
// the visible one with the browser bars showing. The wheel area is the viewport minus the 40 px path
// bar: 335 px high in the first case, 295 px in the second. These tests name the viewport sizes.
test.describe('landscape phone, full screen: viewport 667×375 (wheel area 667×335)', () => {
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

test.describe('landscape phone 667×335', () => {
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

// KNOWN LIMITATION (wave 79, CLAUDE.md "Contact point above the wheel area at about 400 % browser zoom"): at a browser
// zoom of about 400 % the viewport is 320 x 256 CSS px or less (WCAG 1.4.10 Reflow names 320 x 256). The
// contact point lies `190 px` above the bottom of the wheel area (`frictionSizes`), so below a viewport
// height of about 230 px it lies above the area, the page ring is cut off and no tap opens a page. These
// tests state the CURRENT behaviour (like the landscape ones above): when the owner decides on a fix
// they fail on purpose, then flip them. The two heights are far from the edge (about 230 px), so no pixel
// is pinned; the edge itself is not asserted.
/** The labels of the page pieces (`Name · Area`) that a point of the visible wheel area hits, with all the points that hit them. */
async function pagePiecesInReach(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const svg = document.querySelector('svg[data-contact]')!;
    const b = svg.getBoundingClientRect();
    const found: Record<string, { x: number; y: number }[]> = {};
    for (let y = b.top + 2; y < b.bottom; y += 4)
      for (let x = 2; x < innerWidth; x += 4) {
        const label = document
          .elementFromPoint(x, y)
          ?.closest('[role=button]')
          ?.getAttribute('aria-label');
        if (label?.includes(' · ')) (found[label] ??= []).push({ x, y });
      }
    return found;
  });
}

test.describe('browser zoom 400 %: viewport 320 x 256 (WCAG 1.4.10 Reflow)', () => {
  test.use({ viewport: { width: 320, height: 256 } });

  test('the contact point is in the wheel area and a tap on a page piece opens the page', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const area = await nav.geometry();
    expect(area.contactY).toBeGreaterThan(area.top + 10);
    const reach = await pagePiecesInReach(page);
    // the page at the contact (Avocado) is reachable; tap the middle one of its points (the edges of a sliver
    // can belong to the turn zone, which is not what this test is about)
    const own = reach['Avocado · Alpha'] ?? [];
    expect(own.length).toBeGreaterThan(2);
    const at = own[Math.floor(own.length / 2)]!;
    await page.mouse.click(at.x, at.y);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});

test.describe('browser zoom 400 %: viewport 320 x 200 (known limitation)', () => {
  test.use({ viewport: { width: 320, height: 200 } });

  test('known limitation: the contact point lies above the wheel area, no point of it hits a page piece', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const area = await nav.geometry();
    expect(area.contactY).toBeLessThan(area.top - 10); // above the area (and so under the path bar)
    expect(await pagePiecesInReach(page)).toEqual({});
    // taps over the whole visible area open nothing
    for (const y of [60, 100, 140, 180])
      for (const x of [40, 160, 280]) await page.mouse.click(x, y);
    await nav.quiet(20);
    await nav.expectOpen(false);
  });
});
