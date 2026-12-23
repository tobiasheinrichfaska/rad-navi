import { expect, test } from './fixtures.ts';

test.describe('badge', () => {
  test('the pill is drawn on the piece, long text is cut, the label has the cleaned text', async ({
    nav,
  }) => {
    await nav.goto('badge=1');
    const pills = nav.page.locator('[data-badge]');
    await expect(pills.filter({ hasText: '7' })).toHaveCount(1);
    // 12345 shows at most 3 characters ending with an ellipsis; the label has the cleaned text
    await expect(pills.filter({ hasText: '…' })).toHaveCount(1);
    await expect(nav.piece('Apricot')).toHaveAttribute('aria-label', 'Apricot · Alpha, 7');
    await expect(nav.piece('Almond')).toHaveAttribute('aria-label', 'Almond · Alpha, 12345');
    await expect(nav.piece('Beta')).toHaveAttribute('aria-label', 'Beta, 3');
    await expect(nav.piece('Apple')).toHaveAttribute('aria-label', 'Apple · Alpha');
  });

  // The ground colour is read from the background of the frame (`Frame.tsx`, `f.ground`), a place of its own, not from the
  // text of the pill, which `Ring.tsx` paints in `surfaces.ground` too: a change of only one of the two places in `Ring.tsx`
  // (the border, the text) must not be matched by the other (wave 170). Both colour schemes (`colorScheme`), because the
  // ground is one half of the light/dark pair.
  for (const scheme of ['light', 'dark'] as const) {
    test(`the pill has a 1.5 px border in the ground colour of the frame, the colour of its text, and not in its fill colour (${scheme}, wave 93)`, async ({
      nav,
      page,
    }) => {
      // `strokeWidth={1.5}` of the pill in `Ring.tsx`: the border separates the pill from the piece it lies on. Read from the
      // computed style, not from a measured text, so the check does not depend on the font
      await page.emulateMedia({ colorScheme: scheme });
      await nav.goto('badge=1');
      const pill = page.locator('[data-badge] rect').first();
      await expect(pill).toHaveCSS('stroke-width', '1.5px');
      const [fill, stroke] = await pill.evaluate((el) => [
        getComputedStyle(el).fill,
        getComputedStyle(el).stroke,
      ]);
      const textFill = await page
        .locator('[data-badge] text')
        .first()
        .evaluate((el) => getComputedStyle(el).fill);
      const ground = await nav.frame.evaluate((el) => getComputedStyle(el).backgroundColor);
      // #0d1117 / #f6f8fa: the colour of the frame itself, so the check cannot be satisfied by the pill alone
      expect(ground).toBe(scheme === 'dark' ? 'rgb(13, 17, 23)' : 'rgb(246, 248, 250)');
      expect(stroke).not.toBe('none');
      expect(stroke).not.toBe(fill); // the border is the other colour of the light/dark pair
      expect(stroke).toBe(ground); // and that other colour is the ground colour of the frame
      expect(textFill).toBe(ground); // the text of the pill is in the ground colour too
    });
  }

  test('a tap on the pill goes through to the piece and opens the page', async ({ nav, page }) => {
    await nav.goto('badge=1');
    const box = await page.locator('[data-badge]').filter({ hasText: '7' }).boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('changing the badges at run time redraws the pills', async ({ nav, page }) => {
    await nav.goto('badge=1');
    const pills = page.locator('[data-badge]');
    await nav.app('setBadges', { 'a/a2': '9', 'a/a3': '1' });
    await expect(pills.filter({ hasText: '9' })).toHaveCount(1);
    await expect(pills.filter({ hasText: '7' })).toHaveCount(0);
    await expect(nav.piece('Avocado')).toHaveAttribute('aria-label', 'Avocado · Alpha, 1');
    await nav.app('setBadges', {});
    await expect(pills).toHaveCount(0);
    await expect(nav.piece('Apricot')).toHaveAttribute('aria-label', 'Apricot · Alpha');
  });

  test('without the prop there are no pills', async ({ nav, page }) => {
    await nav.goto();
    await expect(page.locator('[data-badge]')).toHaveCount(0);
  });

  test('the pill cleans odd texts: sign of a right-to-left number, blank fillers, stacked marks, control characters, Arabic number sign', async ({
    nav,
    page,
  }) => {
    await nav.goto('badge=1');
    await nav.app('setBadges', {
      'a/a2': '\u200E-12',
      'a/a3': `a${'\u0301'.repeat(200)}`,
      b: `${'\u2800'.repeat(100)}x`,
      'a/a1': '\u0000', // draws nothing: no pill, no NUL in the label
      'a/a4': '\u0600\u0661\u0662\u0663', // the Arabic number sign draws: it stays
    });
    const pills = page.locator('[data-badge]');
    await expect(pills).toHaveCount(4);
    // the exact text of every pill (a substring match would also accept 200 marks or a longer text)
    await expect
      .poll(async () => (await pills.allTextContents()).sort())
      .toEqual(['-12', 'a\u0301\u0301\u0301\u0301', 'x', '\u0600\u0661\u0662\u0663'].sort());
    await expect(nav.piece('Apricot')).toHaveAttribute('aria-label', 'Apricot · Alpha, -12');
    await expect(nav.piece('Beta')).toHaveAttribute('aria-label', 'Beta, x');
    await expect(nav.piece('Apple')).toHaveAttribute('aria-label', 'Apple · Alpha');
    await expect(nav.piece('Almond')).toHaveAttribute(
      'aria-label',
      'Almond · Alpha, \u0600\u0661\u0662\u0663',
    );
  });
});
