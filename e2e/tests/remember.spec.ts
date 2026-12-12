import { expect, test } from './fixtures.ts';

test.describe('rememberStorage', () => {
  test('a storage object made anew on every render is written when the page changes, not on every render', async ({
    nav,
  }) => {
    await nav.goto('remember=inline&start=a/a2');
    await nav.expectOpen(true);
    await expect.poll(() => nav.storeWrites).toBe(1);
    // the app re-renders (a new object each time) with the page still open: nothing to write
    for (let i = 0; i < 3; i++) await nav.app('setBadges', { 'a/a1': String(i) });
    await nav.quiet(5);
    expect(await nav.storeWrites).toBe(1);
    // another page: one more write
    await nav.page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
    await expect.poll(() => nav.storeWrites).toBe(2);
  });

  test('a startNode on the first page of the level wins over the remembered page', async ({
    nav,
  }) => {
    // Beet is remembered; Apple (a/a1) is index 0 of the level: `k >= 0` must not be `k > 0`
    await nav.goto('remember=1&start=b/b1');
    await expect(nav.sheet).toContainText('Page Beet');
    await expect
      .poll(() => nav.page.evaluate(() => localStorage.getItem('e2e-last')))
      .toContain('b1');
    await nav.goto('remember=1&start=a/a1');
    await expect(nav.sheet).toContainText('Page Apple');
  });
});
