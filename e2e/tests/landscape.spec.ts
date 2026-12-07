import { expect, test } from './fixtures.ts';

// KNOWN LIMITATION (CLAUDE.md "Upper hub out of reach on short viewports"): on a short landscape
// screen the upper hub lies above the visible area. These tests state the CURRENT behaviour so that
// a later fix makes them fail on purpose: then flip the expectation in the first test.
test.describe('landscape phone 667x335', () => {
  test.use({ viewport: { width: 667, height: 335 } });

  test('known limitation: the upper hub lies completely above the visible area', async ({
    nav,
  }) => {
    await nav.goto();
    const top = await nav.hub('top').boundingBox();
    const bottom = await nav.hub('bottom').boundingBox();
    expect(top).not.toBeNull();
    expect(bottom).not.toBeNull();
    // when this fails the limitation is fixed: the hub must then be inside 0..335 and tappable
    expect(top!.y + top!.height).toBeLessThanOrEqual(0);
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
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    await nav.hub('top').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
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
