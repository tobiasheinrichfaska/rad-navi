import { expect, test } from './fixtures.ts';

test.describe('open and close a page', () => {
  test('a startNode that is a container of the top ring only turns the wheel to it', async ({
    nav,
  }) => {
    await nav.goto('start=c/box');
    await nav.expectOpen(false);
    await nav.expectCurrent('Box');
  });

  test('tap opens the page, system back closes it', async ({ nav, page }) => {
    await nav.goto();
    const before = await nav.historyLength;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    expect(await nav.historyLength).toBe(before + 1);
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    expect(await nav.log).toContain('open:a/a3');
  });

  test('closing in the app (small wheel) takes the history entry away again', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const before = await nav.entryIndex;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(before + 1);
    await page.getByRole('button', { name: 'Back to Test' }).click();
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(before);
    // and the page can be opened again: one entry above the wheel, not two
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(before + 1);
  });

  test('a page opens by keyboard (Enter on a focused piece)', async ({ nav, page }) => {
    await nav.goto();
    await nav.piece('Apricot').focus();
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

test.describe('nested container ring', () => {
  test('a container piece opens its inner ring, a page of it opens, Back goes one level at a time', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.piece('Box').focus();
    await page.keyboard.press('Enter');
    // a ring of pages with no areas above them: every page is its own area piece too
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await expect(nav.piece('Apple')).toHaveCount(0); // the outer ring is replaced
    await nav.expectOpen(false);
    await nav.piece('Xylo').last().focus();
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Xylo');
    await nav.entryReady();
    await page.goBack(); // system back closes the page ...
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2); // ... and stays on the inner ring
  });

  test('the path bar goes back up to the outer ring', async ({ nav, page }) => {
    await nav.goto();
    await nav.piece('Box').focus();
    await page.keyboard.press('Enter');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click();
    await expect(nav.piece('Apple')).toBeAttached();
  });
});
