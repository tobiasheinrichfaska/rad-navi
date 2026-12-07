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
});
