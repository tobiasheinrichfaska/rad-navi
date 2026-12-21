// `tree` is a start value only: an app that builds a new tree object on every render (the harness
// does) sees no change in the colours and no repeated writes of the remembered page. `texts` is not a
// start value (wave 80): a new `texts` prop at run time takes effect.
import { expect, test } from './fixtures.ts';

test.describe('texts are not a start value', () => {
  test('a texts prop that changes at run time takes effect', async ({ nav, page }) => {
    // wave 80: `useMemo(() => mergeTexts(textOverrides), [textOverrides])` with no dependency keeps the
    // first texts for ever (the label of the region stays "Navigation")
    await nav.goto('dyntexts=1');
    await expect(page.getByRole('region', { name: 'Navigation', exact: true })).toBeVisible();
    await page.evaluate(() => window.__app.setNavLabel('Navigation-DE'));
    await expect(page.getByRole('region', { name: 'Navigation-DE', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Navigation', exact: true })).toHaveCount(0);
  });
});

test.describe('a new tree object on every render', () => {
  test('the colours of the pieces stay as they were', async ({ nav, page }) => {
    await nav.goto();
    const fills = () =>
      page
        .locator('svg g[role="button"]:not([data-hub]) > path')
        .evaluateAll((paths) => paths.map((p) => p.getAttribute('fill')));
    const before = await fills();
    expect(before.length).toBeGreaterThan(10);
    expect(new Set(before).size).toBeGreaterThan(3);
    for (let i = 0; i < 3; i++) await nav.app('setBadges', {}); // each one renders the app again
    await nav.quiet(5);
    expect(await fills()).toEqual(before);
  });

  test('the remembered page is written once, not on every render', async ({ nav, page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __writes: number };
      w.__writes = 0;
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'e2e-last') w.__writes++;
        return set.call(this, key, value);
      };
    });
    await nav.goto('remember=1&start=a/a2');
    const writes = () => page.evaluate(() => (window as unknown as { __writes: number }).__writes);
    await expect.poll(writes).toBe(1); // wave 142: exactly one write at mount
    await nav.quiet(5);
    expect(await writes()).toBe(1);
    for (let i = 0; i < 3; i++) await nav.app('setBadges', {});
    await nav.quiet(5);
    expect(await writes()).toBe(1);
  });
});
