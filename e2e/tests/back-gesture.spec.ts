import { expect, test } from './fixtures.ts';

test.describe('back gesture', () => {
  test('a hash link in the open page does not close it; two Backs close it', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Anchors page');
    const base = await nav.entryIndex;

    await page.getByRole('link', { name: 'Go one' }).click();
    await expect.poll(() => nav.href).toContain('#one');
    expect(await nav.entryIndex).toBe(base + 1);
    await nav.expectOpen(true);

    await page.goBack(); // back onto the page's own entry: it stays
    await expect.poll(() => nav.entryIndex).toBe(base);
    await nav.expectOpen(true);

    await page.goBack(); // the real back gesture
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
  });

  test('an inner level closes before the page', async ({ nav, page }) => {
    await nav.goto('start=b/b3');
    await nav.expectOpen(true);
    await page.getByRole('button', { name: 'Open detail' }).click();
    await expect(page.getByTestId('detail')).toBeVisible();

    await nav.entryReady();
    await page.goBack();
    await expect(page.getByTestId('detail')).toBeHidden();
    await nav.expectOpen(true); // the page stays
    await expect(nav.sheet).toContainText('Details page');

    await nav.entryReady(); // the entry the gesture popped is back
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('opening and closing the inner view twice keeps exactly one page entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3');
    const base = await nav.entryIndex;
    await page.getByRole('button', { name: 'Open detail' }).click();
    await expect(page.getByTestId('detail')).toBeVisible();
    await nav.entryReady();
    await page.goBack();
    await expect(page.getByTestId('detail')).toBeHidden();
    // the page's entry is back in place: still exactly one above the wheel
    await expect.poll(() => nav.entryIndex).toBe(base);
    await page.getByRole('button', { name: 'Open detail' }).click();
    await expect(page.getByTestId('detail')).toBeVisible();
    await nav.entryReady();
    await page.goBack();
    await expect(page.getByTestId('detail')).toBeHidden();
    await nav.expectOpen(true);
  });

  test('reload with rememberKey reopens the same page and adds no history entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('remember=1');
    await nav.tapCurrent(); // Avocado
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    const length = await nav.historyLength;
    const index = await nav.entryIndex;

    await page.reload();
    await nav.sheet.waitFor();
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady(); // the reused entry is listened to only after the first effects
    expect(await nav.historyLength).toBe(length);
    expect(await nav.entryIndex).toBe(index);

    await page.goBack(); // one gesture closes it, not a dead one first
    await nav.expectOpen(false);
  });

  test('reload with a page open and no rememberKey: the wheel shows, the old entry is reused, one dead Back (known limitation)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.tapCurrent();
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(1);

    await page.reload(); // the page is gone, the browser keeps its history entry (state and all)
    await nav.frame.waitFor();
    await nav.expectOpen(false);
    expect(await nav.entryIndex).toBe(1);
    expect(await page.evaluate(() => history.state?.radNavi)).toBe('page');

    // opening again reuses that entry (no push), closing by the app goes one entry back: consistent
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(1);
    await page.goBack(); // the back gesture closes it, as ever
    await nav.expectOpen(false);
    expect(await nav.entryIndex).toBe(0);

    await page.goForward(); // the stale entry again: the wheel, nothing open
    await nav.expectOpen(false);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(1);
  });

  test('Forward after closing in the app lands on the stale entry: the wheel shows, one dead Back (known limitation)', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.tapCurrent();
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(1);
    await page.keyboard.press('Escape'); // closed in the app: the entry goes (one step back)
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(0);

    await page.goForward(); // the entry is still in the browser's forward history
    await expect.poll(() => nav.entryIndex).toBe(1);
    await nav.expectOpen(false); // no page: nothing in the app reacts, the wheel stays
    expect(await page.evaluate(() => history.state?.radNavi)).toBe('page');
    await page.goBack(); // the dead Back: it only moves back to the app's entry
    await expect.poll(() => nav.entryIndex).toBe(0);
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
  });

  test('reload after closing: the remembered page opens again (the wheel itself is not stored)', async ({
    nav,
    page,
  }) => {
    await nav.goto('remember=1');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await page.reload();
    await nav.sheet.waitFor();
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });
});
