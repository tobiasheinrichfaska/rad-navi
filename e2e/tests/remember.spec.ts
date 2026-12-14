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

  test('a rememberStorage handed over at run time takes the later writes', async ({
    nav,
    page,
  }) => {
    // wave 80: the ref `storageNow` follows the prop (`storageNow.current = rememberStorage`); an empty
    // block keeps writing into the storage of the first render
    await nav.goto('remember=swap&start=a/a2');
    await nav.expectOpen(true);
    const stored = (i: number) => page.evaluate((n) => window.__stores[n]!['e2e-last'] ?? '', i);
    await expect.poll(() => stored(0)).toContain('a2');
    expect(await stored(1)).toBe('');
    await page.evaluate(() => window.__app.setStore(1));
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
    await expect.poll(() => stored(1)).toContain('a3');
    expect(await stored(0)).toContain('a2'); // the first store did not get the new page
    expect(await stored(0)).not.toContain('a3');
  });

  test('a rememberKey that changes at run time takes the open page into the new key', async ({
    nav,
    page,
  }) => {
    // wave 82: the dependency list `[openNode, rememberKey, isStartPage]` of the remember effect in `WheelNav.tsx`;
    // as `[openNode]` the page that is open stays where it was written and the new key stays empty until the
    // next page change
    await nav.goto('remember=1&start=b/b2');
    await nav.expectOpen(true);
    const stored = (key: string) => page.evaluate((k) => localStorage.getItem(k), key);
    await expect.poll(() => stored('e2e-last')).toBe('b/b2');
    expect(await stored('other-key')).toBeNull();
    await page.evaluate(() => window.__app.setRememberKey('other-key'));
    await expect.poll(() => stored('other-key')).toBe('b/b2');
    expect(await stored('e2e-last')).toBe('b/b2'); // the old key is left alone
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

test.describe('blocked storage', () => {
  test('an accessor of window.localStorage that throws (SecurityError) does not stop the wheel', async ({
    nav,
    page,
  }) => {
    // wave 75: `browserStorage()` in `useShortcuts.ts` reads `window.localStorage` inside a `try`: in a
    // browser that blocks site data the accessor itself throws, before any `getItem`. Without the `try`
    // the first render of `WheelNav` (it asks for the storage with `rememberKey` and with
    // `shortcutsStorageKey`) crashed. The fixture also fails a test with a page error left over.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
    await nav.goto('remember=1&shortcuts=1');
    await expect(nav.piece('Avocado')).toBeAttached();
    // it still works: a page opens and closes, the memory just does not survive
    await nav.piece('Avocado').click();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});
