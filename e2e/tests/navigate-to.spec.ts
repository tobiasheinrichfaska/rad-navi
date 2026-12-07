import { expect, test } from './fixtures.ts';

test.describe('navigateTo', () => {
  test('a page opens from the wheel like a tap (one history entry)', async ({ nav }) => {
    await nav.goto();
    const base = await nav.entryIndex;
    await nav.app('navigate', 'b/b3');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Details page');
    expect(await nav.entryIndex).toBe(base + 1);
    expect(await nav.log).toContain('open:b/b3');
  });

  test('page to page in another area: no new history entry, one Back closes', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    const base = await nav.entryIndex;
    await nav.app('navigate', 'c/c3');
    await expect(nav.sheet).toContainText('Page Cashew');
    expect(await nav.entryIndex).toBe(base);
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('an area closes the open page and turns the wheel to it', async ({ nav }) => {
    await nav.goto('start=a/a2');
    await nav.app('navigate', 'c');
    await nav.expectOpen(false);
    await expect.poll(() => nav.current()).toMatch(/^(Cherry|Cocoa|Box|Cashew)$/);
    await expect(nav.piece('Cherry')).toBeAttached();
  });

  test('a container opens its ring, a page inside it opens', async ({ nav }) => {
    await nav.goto();
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.app('navigate', 'box/x2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Xylo');
  });

  test('the same node needs a new nonce; the same nonce never acts twice', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.app('request', 'a/a1', 5);
    await expect(nav.sheet).toContainText('Page Apple');
    await page.goBack();
    await nav.expectOpen(false);
    await nav.settled();
    await nav.app('request', 'a/a1', 5); // same nonce: nothing
    await page.waitForTimeout(500);
    await nav.expectOpen(false);
    await nav.app('request', 'a/a1', 6); // new nonce: acts again
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple');
  });

  test('an unknown or empty id is ignored without an error', async ({ nav }) => {
    await nav.goto();
    await nav.app('navigate', 'no/such');
    await nav.app('navigate', '');
    await nav.page.waitForTimeout(400);
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado');
  });

  test('with reduced motion the page is there at once', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto();
    await nav.app('navigate', 'a/a4');
    await expect(nav.sheet).toContainText('Page Almond', { timeout: 500 });
  });
});
