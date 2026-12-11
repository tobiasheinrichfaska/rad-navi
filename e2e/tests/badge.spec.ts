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
    await expect(pills.filter({ hasText: '-12' })).toHaveCount(1);
    await expect(pills.filter({ hasText: 'a\u0301\u0301\u0301\u0301' })).toHaveCount(1);
    await expect(pills.filter({ hasText: /^x$/ })).toHaveCount(1);
    await expect(nav.piece('Apricot')).toHaveAttribute('aria-label', 'Apricot · Alpha, -12');
    await expect(pills.filter({ hasText: '\u0600\u0661\u0662\u0663' })).toHaveCount(1);
    await expect(nav.piece('Beta')).toHaveAttribute('aria-label', 'Beta, x');
    await expect(nav.piece('Apple')).toHaveAttribute('aria-label', 'Apple · Alpha');
    await expect(nav.piece('Almond')).toHaveAttribute(
      'aria-label',
      'Almond · Alpha, \u0600\u0661\u0662\u0663',
    );
  });
});
