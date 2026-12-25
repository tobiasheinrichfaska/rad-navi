import { expect, ORIGIN, test } from './fixtures.ts';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    /** Set by the init script that imitates prerendering: the user visits the document. */
    __visit: () => void;
  }
}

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

  test('reload with a page open and no rememberKey: the wheel shows, the old entry is reused', async ({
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

  test('an entry the app pushes while a page is open, then Esc: the close takes only that entry, one dead Back (known limitation)', async ({
    nav,
    page,
  }) => {
    // wave 182: `history.back()` of the close in the app goes one step, off the entry of the app (or its router)
    await nav.goto('keys=1');
    await nav.tapCurrent();
    await nav.entryReady();
    await page.evaluate(() => history.pushState({ router: 1 }, '', '#details'));
    expect(await nav.entryIndex).toBe(2);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(1);
    expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' }); // the page's entry is still there
    await page.goBack(); // the dead Back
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

  // The race: a page closes in the app (history.back() in flight) and another opens before our own
  // popstate arrives. Reduced motion has no transition lock, so both happen in one task. The
  // invariants after it settles: page open <=> one entry above the wheel, state `radNavi: 'page'`;
  // one Back closes; no growth.
  test('close and open in one task (Esc, then Enter on another piece): the page owns an entry, one Back closes it', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto('keys=1&start=a/a2');
    await nav.entryReady();
    const base = (await nav.entryIndex) - 1;
    const length = await nav.historyLength;
    await page.evaluate(async () => {
      for (const key of ['Escape', 'Enter']) {
        // three microtasks between: the app has re-rendered, our own popstate has not arrived
        for (let i = 0; i < 3; i++) await Promise.resolve();
        const target =
          key === 'Escape'
            ? document.body
            : document.querySelector('svg g[role="button"][aria-label^="Cashew"]');
        if (key === 'Enter' && document.querySelector('[data-sheet="light"]'))
          throw new Error('the page did not close in the same task');
        if (!target) throw new Error(`no target for ${key}`);
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        );
      }
    });
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Cashew');
    await nav.entryReady();
    await expect.poll(() => nav.entryIndex).toBe(base + 1);
    expect(await page.evaluate(() => history.state?.radNavi)).toBe('page');
    expect(await nav.historyLength).toBeLessThanOrEqual(length);
    await page.goBack(); // one Back closes the page and stays in the app
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(base);
    await expect(nav.wheel).toBeVisible();
  });

  test('open, close, open, close in one task leaves the wheel on the base entry', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto('keys=1&start=a/a2');
    await nav.entryReady();
    const base = (await nav.entryIndex) - 1;
    await page.evaluate(async () => {
      const tick = async () => {
        for (let i = 0; i < 3; i++) await Promise.resolve();
      };
      const esc = () =>
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
      const enter = (name: string) =>
        document
          .querySelector(`svg g[role="button"][aria-label^="${name}"]`)
          ?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
          );
      esc();
      await tick();
      enter('Cashew');
      await tick();
      if (!document.querySelector('[data-sheet="light"]')) throw new Error('the page did not open');
      esc();
    });
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(base);
    await nav.quiet(10);
    expect(await nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state?.radNavi)).toBeUndefined();
  });
});

test.describe('back gesture, WheelNav hidden in <Activity>', () => {
  test('a Back while hidden: showing it again brings the page entry back, Back closes the page in the app', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1');
    await nav.expectOpen(true);
    const base = (await nav.entryIndex) - 1; // the app's own entry below the page's
    expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' });

    await page.evaluate(() => window.__app.setHidden(true)); // React cleans the effects up
    await expect(nav.sheet).toBeHidden(); // committed; its passive cleanups follow within a frame or two
    await nav.quiet(5);
    await page.evaluate(() => history.back()); // nobody listens: the page's entry goes unnoticed
    await expect.poll(() => nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state)).toBeNull();

    await page.evaluate(() => window.__app.setHidden(false));
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(base + 1); // the entry is back, exactly one
    await nav.expectOpen(true);

    await page.goBack(); // the real back gesture: the page closes, the app stays
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    expect(await nav.entryIndex).toBe(base);
  });

  test("a Back while hidden onto an entry that holds a router's own state: the page entry is brought back all the same", async ({
    nav,
    page,
  }) => {
    // wave 180: `!isEntryState(history.state)` as `!history.state`, here in the effect that repairs the entry at the
    // show and where an opening page pushes its entry: any state of the app would count as the page's own
    await nav.goto('activity=1&keys=1');
    await nav.settled();
    await page.evaluate(() => history.replaceState({ router: 1 }, ''));
    const base = await nav.entryIndex;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(base + 1);

    await page.evaluate(() => window.__app.setHidden(true));
    await expect(nav.sheet).toBeHidden();
    await nav.quiet(5);
    await page.evaluate(() => history.back()); // nobody listens
    await expect.poll(() => nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state)).toEqual({ router: 1 });

    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.sheet).toBeVisible();
    await expect.poll(() => nav.entryIndex).toBe(base + 1);
    expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' });
    await page.goBack(); // the page closes, the app and its router entry stay
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    expect(await nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state)).toEqual({ router: 1 });
  });

  test('two rounds of hide, Back and show: the entry is brought back both times', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1');
    await nav.expectOpen(true);
    const base = (await nav.entryIndex) - 1;
    for (let round = 0; round < 2; round++) {
      await page.evaluate(() => window.__app.setHidden(true));
      await expect(nav.sheet).toBeHidden();
      await nav.quiet(5);
      await page.evaluate(() => history.back()); // the page's entry goes unnoticed
      await expect.poll(() => nav.entryIndex).toBe(base);
      await page.evaluate(() => window.__app.setHidden(false));
      await expect(nav.sheet).toBeVisible();
      // the second round finds the entry pushed by the first (its key was kept)
      await expect.poll(() => nav.entryIndex).toBe(base + 1);
      expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' });
    }
    await page.goBack();
    await nav.expectOpen(false);
    expect(await nav.entryIndex).toBe(base);
  });

  test('hiding and showing without a Back adds no entry', async ({ nav, page }) => {
    await nav.goto('start=b/b1&activity=1');
    const idx = await nav.entryIndex;
    await page.evaluate(() => window.__app.setHidden(true));
    await expect(nav.sheet).toBeHidden();
    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.sheet).toBeVisible();
    await nav.quiet(5);
    expect(await nav.entryIndex).toBe(idx);
    expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' });
  });

  test('the app replaces the entry state (router), hide and show: no second entry, Back closes the page', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1');
    await nav.expectOpen(true);
    const idx = await nav.entryIndex;
    const len = await page.evaluate(() => navigation.entries().length);
    await page.evaluate(() => history.replaceState({ router: 1 }, ''));
    await page.evaluate(() => window.__app.setHidden(true));
    await expect(nav.sheet).toBeHidden();
    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.sheet).toBeVisible();
    await nav.quiet(10);
    expect(await nav.entryIndex).toBe(idx);
    expect(await page.evaluate(() => navigation.entries().length)).toBe(len);
    await page.goBack(); // one Back closes the page, no dead entry is left behind
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    expect(await nav.entryIndex).toBe(idx - 1);
  });

  test('the app replaces state and url of the entry (hash), hide and show: no second entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1');
    await nav.expectOpen(true);
    const idx = await nav.entryIndex;
    await page.evaluate(() => {
      history.replaceState(null, '', location.pathname + location.search + '#r');
    });
    await page.evaluate(() => window.__app.setHidden(true));
    await expect(nav.sheet).toBeHidden();
    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.sheet).toBeVisible();
    await nav.quiet(10);
    expect(await nav.entryIndex).toBe(idx);
  });

  test('a fragment step while hidden, then a Back onto the page entry: nothing is pushed', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1');
    await nav.expectOpen(true);
    const idx = await nav.entryIndex;
    await page.evaluate(() => window.__app.setHidden(true));
    await expect(nav.sheet).toBeHidden();
    await nav.quiet(5);
    await page.evaluate(() => (location.hash = 'x'));
    await expect.poll(() => nav.entryIndex).toBe(idx + 1);
    await page.evaluate(() => history.back());
    await expect.poll(() => nav.entryIndex).toBe(idx);
    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.sheet).toBeVisible();
    await nav.quiet(10);
    expect(await nav.entryIndex).toBe(idx);
  });

  test('the page closed in the app, then hide and show: the index stays on the app entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&activity=1&keys=1');
    await nav.expectOpen(true);
    const base = (await nav.entryIndex) - 1;
    await page.keyboard.press('Escape'); // closes the page in the app: our own history.back()
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(base);
    await page.evaluate(() => window.__app.setHidden(true));
    await nav.quiet(5);
    await page.evaluate(() => window.__app.setHidden(false));
    await nav.quiet(10);
    expect(await nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state?.radNavi)).toBeUndefined();
  });
});

// Wave 190: Chromium can render a page ahead of the visit (speculation rules) and takes every `pushState` for a
// `replaceState` until then. A page open from the start had no entry of its own then: Back and Esc left the app. Real
// prerendering is off as soon as DevTools or Playwright is attached, so it is imitated here.
test.describe('a page open from the start of a prerendered document', () => {
  /** From now on every document starts as a prerendered one; `visit` is what the browser does when the user comes. */
  async function prerender(page: Page): Promise<void> {
    await page.addInitScript(() => {
      let ahead = true;
      Object.defineProperty(document, 'prerendering', { get: () => ahead });
      const push = history.pushState.bind(history);
      history.pushState = (...args: Parameters<typeof push>) =>
        ahead ? history.replaceState(...args) : push(...args);
      const back = history.back.bind(history);
      history.back = () => {
        if (ahead) throw new Error('history.back() in a prerendered document');
        back();
      };
      window.__visit = () => {
        ahead = false;
        document.dispatchEvent(new Event('prerenderingchange'));
      };
    });
  }
  const start = async (page: Page, query: string): Promise<number> => {
    await prerender(page);
    await page.goto(`${ORIGIN}/?${query}`);
    await expect(page.locator('[data-sheet="light"]')).toBeVisible();
    return page.evaluate(() => navigation.currentEntry!.index);
  };

  for (const [from, query] of [
    ['startNode', 'start=a/a3'],
    ['rememberKey', 'remember=1'],
  ] as const)
    for (const how of ['Esc', 'Back'] as const)
      for (const strict of ['', '&strict=1'])
        test(`${from}, ${how}${strict && ' (StrictMode)'}: the page closes and the app stays`, async ({
          nav,
          page,
        }) => {
          await page.goto(`${ORIGIN}/`);
          await page.evaluate(() => localStorage.setItem('e2e-last', 'a/a3'));
          const base = await start(page, `keys=1&${query}${strict}`);
          await nav.quiet(5);
          expect(await page.evaluate(() => history.state as unknown)).toBeNull();
          await page.evaluate(() => window.__visit());
          await nav.entryReady();
          expect(await nav.entryIndex).toBe(base + 1);
          if (how === 'Esc') await page.keyboard.press('Escape');
          else await page.goBack();
          await nav.expectOpen(false);
          await expect.poll(() => nav.entryIndex).toBe(base);
          expect(await nav.href).toContain('keys=1'); // still the app, not the page before it
        });

  test('closed by the app before the visit: no step back; the next page gets its entry', async ({
    nav,
    page,
  }) => {
    const base = await start(page, 'keys=1&start=a/a3');
    await nav.app('navigate', 'b'); // an area: the open page closes
    await nav.expectOpen(false);
    await nav.quiet(5);
    await page.evaluate(() => window.__visit());
    await nav.quiet(5);
    expect(await nav.entryIndex).toBe(base);
    await nav.app('navigate', 'a/a2');
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(base + 1);
    await page.goBack();
    await nav.expectOpen(false);
  });
});
