import { expect, test } from './fixtures.ts';

test.describe('canLeave', () => {
  test('system back with a veto stays, history as it was; with consent it closes', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    const base = await nav.entryIndex;
    await nav.app('setLeave', 'no');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await expect.poll(() => nav.entryIndex).toBe(base); // the entry was put back
    await nav.app('setLeave', 'yes');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('an async answer: "no" stays, "yes" leaves', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'async-no');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toHaveLength(1);
    await nav.answered(1); // the app has answered
    await nav.quiet(5);
    await nav.expectOpen(true);
    await nav.app('setLeave', 'async-yes');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    expect(await nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>null']);
  });

  test('the neighbour button is asked with the target page', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('setLeave', 'yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('the small wheel (back to the wheel) is asked too', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Back to Test' }).click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.expectOpen(true);
    await nav.app('setLeave', 'async-yes');
    await page.getByRole('button', { name: 'Back to Test' }).click();
    await nav.expectOpen(false);
  });

  test('navigateTo is asked unless it is forced', async ({ nav }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await nav.app('navigate', 'a/a4');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a4']);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('navigate', 'a/a4', true); // force: no question, goes
    await expect(nav.sheet).toContainText('Page Almond');
    expect(await nav.leaveCalls).toEqual(['a/a2>a/a4']);
  });

  test('opening a page from the wheel and turning the wheels are not asked', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1');
    await nav.app('setLeave', 'no');
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await nav.leaveCalls).toEqual([]);
  });

  test('a view inside the page closes without asking', async ({ nav, page }) => {
    await nav.goto('leave=1&start=b/b3');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Open detail' }).click();
    await nav.entryReady();
    await page.goBack();
    await expect(page.getByTestId('detail')).toBeHidden();
    expect(await nav.leaveCalls).toEqual([]);
  });

  test('a late "yes" for a page that was left and opened again changes nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.app('navigate', 'a/a4', true); // forced: no question
    await expect(nav.sheet).toContainText('Page Almond');
    await nav.app('navigate', 'a/a2', true); // the same page is open again
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('resolve'); // now the old "yes" comes
    await nav.answered(1);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a forced navigateTo away from a page with an open question frees the gate for the new page', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&keys=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.app('navigate', 'a/a4', true); // forced: leaves the page, no question
    await expect(nav.sheet).toContainText('Page Almond');
    // a new question on the new page is asked, not silently dropped by the old open one
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3', 'a/a4>null']);
    await nav.app('resolve'); // the OLD question's yes: ignored
    await nav.app('resolve'); // the new one's yes: the page closes
    await nav.answered(2);
    await nav.expectOpen(false);
  });

  // Wave 60 (mutant of the cleanup `return gate.connect()` in WheelNav.tsx): an answer that comes after
  // the component is gone must not reach the app: no callback, no error.
  test('a "yes" that comes after an unmount calls nothing of the app', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    expect(await nav.log).toEqual(['open:a/a2']);
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await page.evaluate(() => window.__unmount());
    await expect(nav.wheel).toHaveCount(0);
    await nav.app('resolve'); // the "yes" comes to a component that is gone
    await nav.answered(1);
    await nav.quiet(30);
    expect(await nav.log).toEqual(['open:a/a2']);
  });
});
