import { expect, finger, ORIGIN, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    /** Set by the init script that imitates prerendering: the user visits the document. */
    __visit: () => void;
    /** Set by the init script of `watch`: entries added after a step back that the user had not answered with an input. */
    __unasked: number;
    /** The popstates since a test began to count. */
    __steps: number;
    /** The place in the history, for a test that takes the Navigation API away. */
    __index: () => number;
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

    await nav.entryReady(); // the page's entry is the current one
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('opening and closing the inner view by Back twice: an entry of its own each time, gone with it', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3');
    const base = await nav.entryIndex;
    for (let round = 0; round < 2; round++) {
      await page.getByRole('button', { name: 'Open detail' }).click();
      await expect(page.getByTestId('detail')).toBeVisible();
      await expect.poll(() => nav.entryIndex).toBe(base + 1);
      await page.goBack();
      await expect(page.getByTestId('detail')).toBeHidden();
      // the page's entry is the current one: still exactly one above the wheel
      await expect.poll(() => nav.entryIndex).toBe(base);
    }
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

  test('an entry the app pushes while a page is open, then Esc: the close takes it along with the entry of the page', async ({
    nav,
    page,
  }) => {
    // wave 182: the close in the app went one step, off the entry of the app (or its router), and left a dead Back.
    // Wave 192: down to the entry below that of the page, which the Navigation API finds
    await nav.goto('keys=1');
    const base = await nav.entryIndex;
    await nav.tapCurrent();
    await nav.entryReady();
    await page.evaluate(() => history.pushState({ router: 1 }, '', '#details'));
    expect(await nav.entryIndex).toBe(base + 2);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state as unknown)).toBeNull();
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
    // wave 180: any state of the app counted as the page's own, in the effect that repairs the entry at the show and
    // where an opening page adds its entry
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
    expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page', router: 1 });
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
// prerendering is off when a client of the DevTools protocol such as Playwright is attached to the page, so it is imitated
// here.
test.describe('a page open from the start of a prerendered document', () => {
  /** From now on every document starts as a prerendered one; `visit` is what the browser does when the user comes. */
  async function prerender(page: Page): Promise<void> {
    await page.addInitScript(() => {
      let ahead = true;
      Object.defineProperty(document, 'prerendering', { get: () => ahead });
      const push = history.pushState.bind(history);
      history.pushState = (...args: Parameters<typeof push>) =>
        ahead ? history.replaceState(...args) : push(...args);
      const go = history.go.bind(history);
      history.go = (steps?: number) => {
        if (ahead) throw new Error('history.go() in a prerendered document');
        go(steps);
      };
      const to = navigation.traverseTo.bind(navigation);
      navigation.traverseTo = (...args) => {
        if (ahead) throw new Error('navigation.traverseTo() in a prerendered document');
        return to(...args);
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

  // Wave 192: an app that is never visited replaced the page that the last visit had left.
  test('rememberKey: the page open ahead of the visit is stored when the visit begins, not before', async ({
    nav,
    page,
  }) => {
    await page.goto(`${ORIGIN}/`);
    await page.evaluate(() => localStorage.setItem('e2e-last', 'a/a3'));
    const stored = () => page.evaluate(() => localStorage.getItem('e2e-last'));
    await start(page, 'remember=1&start=b/b2');
    await nav.quiet(5);
    expect(await stored()).toBe('a/a3');
    await page.evaluate(() => window.__visit());
    await expect.poll(stored).toBe('b/b2');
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

// Wave 192: every view open inside the page has an entry of its own, added when it opens. Before, the page's one entry was
// added again in the popstate that had closed a view. Chromium's Back button skips every entry of the document once one
// was added without the user having touched the page since the last step back, so the second Back in a row left the app.
// Neither `page.goBack()` nor `history.back()` skips anything; so these tests watch for such an entry instead. The button
// itself was measured outside the repository; by hand: MT-02.
test.describe('a history entry for every view inside the page', () => {
  /** Counts the entries that make the Back button skip the document (`window.__unasked`). */
  async function watch(page: Page): Promise<void> {
    await page.addInitScript(() => {
      window.__unasked = 0;
      let wentBack = false;
      addEventListener('popstate', () => (wentBack = true), true);
      for (const type of ['pointerdown', 'keydown'])
        addEventListener(
          type,
          (e) => {
            // what Chromium itself counted, as measured with its Back button: any mouse button, no lone modifier, no Esc
            if (e.isTrusted && !['Escape', 'Shift'].includes((e as KeyboardEvent).key))
              wentBack = false;
          },
          true,
        );
      const push = history.pushState.bind(history);
      history.pushState = (...args: Parameters<typeof push>) => {
        if (wentBack) window.__unasked++;
        push(...args);
      };
    });
  }
  const unasked = (page: Page) => page.evaluate(() => window.__unasked);
  const press = (page: Page, name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  const at = (nav: Nav, index: number) => expect.poll(() => nav.entryIndex).toBe(index);
  const views = async (page: Page, ...open: string[]) => {
    for (const name of ['list', 'chat', 'editor', 'question'])
      await expect(page.getByTestId(name)).toBeVisible({ visible: open.includes(name) });
  };

  for (const strict of ['', '&strict=1']) {
    const mode = strict && ' (StrictMode)';

    test(`the page, a list, a chat in it: three Backs in a row close one each and nothing is added on the way${mode}`, async ({
      nav,
      page,
    }) => {
      await watch(page);
      await nav.goto(`start=b/b3&levels=1${strict}`);
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await press(page, 'Open chat');
      await at(nav, base + 3);
      await page.goBack();
      await views(page, 'list');
      await at(nav, base + 2);
      await page.goBack();
      await views(page);
      await nav.expectOpen(true);
      await at(nav, base + 1);
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base);
      expect(await unasked(page)).toBe(0);
      // Forward onto the entries that are left: the wheel stays, nothing opens
      await page.goForward();
      await page.goForward();
      await at(nav, base + 2);
      await nav.quiet(5);
      await nav.expectOpen(false);
      expect(await nav.log).toHaveLength((await nav.log).lastIndexOf('open:null') + 1);
    });

    test(`both open from the start: the page and each of them has an entry${mode}`, async ({
      nav,
      page,
    }) => {
      await page.goto(`${ORIGIN}/`);
      const before = await nav.entryIndex;
      await nav.goto(`start=b/b3&levels=open${strict}`);
      await at(nav, before + 4); // the app's own, the page, the list, the chat
      for (const open of [['list'], []]) {
        await page.goBack();
        await views(page, ...open);
      }
      await nav.expectOpen(true);
      await at(nav, before + 2);
    });
  }

  // Wave 194: until then a view closed in the app took its entry away with a step back of our own, which undid whatever the
  // app or an iframe had added meanwhile.
  test('a view closed by Esc or its own button leaves the history alone; the next one takes its entry, and every Back closes a level', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=b/b3&levels=kept');
    const base = (await nav.entryIndex) - 1;
    await press(page, 'Open list');
    await press(page, 'Open chat');
    await at(nav, base + 3);
    const length = await nav.historyLength;
    await page.evaluate(() => {
      window.__steps = 0;
      addEventListener('popstate', () => window.__steps++);
    });
    for (let round = 0; round < 2; round++) {
      await page.keyboard.press('Escape');
      await views(page, 'list');
      await press(page, 'Open chat');
      await views(page, 'list', 'chat');
      await page.evaluate(() => window.__closeChat());
      await views(page, 'list');
      await press(page, 'Open chat');
      await views(page, 'list', 'chat');
    }
    await page.keyboard.press('Escape');
    await views(page, 'list');
    await nav.quiet(5);
    expect(await page.evaluate(() => window.__steps)).toBe(0);
    expect(await nav.entryIndex).toBe(base + 3);
    expect(await nav.historyLength).toBe(length);
    await page.goBack(); // the entry of the chat is left over: the list closes all the same
    await views(page);
    await nav.expectOpen(true);
    await at(nav, base + 2);
    await page.goBack();
    await nav.expectOpen(false);
    await at(nav, base); // and what is left over goes with the page
  });

  test('a panel closed with the list and the chat in it, and opened again: their three entries stay for them', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3&levels=panel');
    const base = await nav.entryIndex;
    for (const name of ['Open panel', 'Open list', 'Open chat']) await press(page, name);
    await at(nav, base + 3);
    const length = await nav.historyLength;
    await press(page, 'Close panel');
    await views(page);
    await press(page, 'Open panel');
    await views(page, 'list', 'chat');
    await nav.quiet(5);
    expect(await nav.entryIndex).toBe(base + 3);
    expect(await nav.historyLength).toBe(length);
    await page.goBack();
    await views(page, 'list');
    await at(nav, base + 2);
  });

  test.describe('a view closed as the app moves on', () => {
    /** The page with the list open; the list closes by Esc (its own handler) while the app does something in the same key press. */
    async function closeWith(
      nav: Nav,
      page: Page,
      order: 'before' | 'after' | 'later',
      how: 'pushState' | 'replaceState',
    ): Promise<number> {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await page.evaluate(
        ([order, how]) => {
          const go = () => history[how]({ router: 1 }, '', `${location.pathname}?tab=2`);
          const onKey = () => (order === 'later' ? setTimeout(go, 50) : go());
          // the listener of the package stands on the window, without capture
          if (order === 'before') document.addEventListener('keydown', onKey, { once: true });
          else window.addEventListener('keydown', onKey, { once: true });
        },
        [order, how] as const,
      );
      await page.keyboard.press('Escape');
      await views(page);
      await expect.poll(() => nav.href).toContain('?tab=2');
      await nav.quiet(10);
      expect(await nav.href).toContain('?tab=2');
      await nav.expectOpen(true);
      return base;
    }

    for (const [order, when] of [
      ['before', 'first'],
      ['after', 'right after it'],
      ['later', 'a little later, like a router that loads first'],
    ] as const)
      test(`Esc closes the list and the app adds an entry, ${when}: the new address stays; Back undoes it, then closes the page`, async ({
        nav,
        page,
      }) => {
        const base = await closeWith(nav, page, order, 'pushState');
        await at(nav, base + 3);
        await page.goBack();
        await expect.poll(() => nav.href).not.toContain('tab');
        await nav.quiet(5);
        await nav.expectOpen(true);
        await page.goBack();
        await nav.expectOpen(false);
        await at(nav, base);
      });

    for (const order of ['before', 'after'] as const)
      test(`Esc closes the list and the app replaces the address (${order} it): it stays, one Back closes the page`, async ({
        nav,
        page,
      }) => {
        const base = await closeWith(nav, page, order, 'replaceState');
        await at(nav, base + 2);
        await page.goBack();
        await nav.expectOpen(false);
        await at(nav, base);
      });

    test('the entry of the app lies below one left over: one Back undoes it, no Back does nothing', async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await page.evaluate(() => history.pushState({ router: 1 }, '', `${location.pathname}?tab=2`));
      await press(page, 'Open list');
      await press(page, 'Open chat');
      await at(nav, base + 4);
      for (const left of [['list'], []]) {
        await page.keyboard.press('Escape');
        await views(page, ...left);
      }
      await page.goBack();
      await expect.poll(() => nav.href).not.toContain('tab');
      await at(nav, base + 1);
      await nav.quiet(5);
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base);
    });

    /** Puts an iframe into the page and follows a link in it: an entry that only the iframe has. */
    async function iframe(nav: Nav, page: Page): Promise<() => Promise<string>> {
      const length = await nav.historyLength;
      await page.evaluate(async () => {
        const f = document.createElement('iframe');
        f.id = 'inside';
        f.srcdoc = '<a href="about:srcdoc#two">on</a>';
        document.querySelector('[data-sheet="light"]')!.prepend(f);
        await new Promise((r) => (f.onload = r));
      });
      await page.frameLocator('#inside').getByRole('link', { name: 'on' }).click();
      await expect.poll(() => nav.historyLength).toBe(length + 1);
      return () =>
        page.evaluate(
          () => document.querySelector<HTMLIFrameElement>('#inside')!.contentWindow!.location.hash,
        );
    }

    test('an iframe in the page that has moved on stays where it is when a view closes in the app', async ({
      nav,
      page,
    }) => {
      await nav.goto('start=b/b3&levels=panel');
      const base = await nav.entryIndex;
      await press(page, 'Open panel');
      await press(page, 'Open list');
      await at(nav, base + 2);
      const hash = await iframe(nav, page);
      await press(page, 'Close panel');
      await views(page);
      await nav.quiet(10);
      expect(await hash()).toBe('#two');
      await nav.expectOpen(true);
      await page.evaluate(() => history.back()); // the step of the iframe
      await expect.poll(hash).toBe('');
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base - 1);
    });

    // Before wave 194 one step back took only that of the iframe: the wheel stood on the entry of the page, and nothing
    // was added for the next one.
    test('an iframe in the page has moved on and the page is closed in the app: the history is back below the page, the next page closes with one Back', async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await iframe(nav, page);
      await page.getByRole('button', { name: /^Back to/ }).click();
      await nav.expectOpen(false);
      await at(nav, base);
      await nav.tapCurrent();
      await nav.expectOpen(true);
      await at(nav, base + 1);
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base);
    });
  });

  const leave: Array<[string, (nav: Nav, page: Page) => Promise<unknown>, open: boolean]> = [
    ['the small wheel', (_, page) => page.getByRole('button', { name: /^Back to/ }).click(), false],
    [
      'the path bar',
      (_, page) =>
        page
          .getByRole('navigation', { name: 'Path', exact: true })
          .getByRole('button', { name: 'Test', exact: true })
          .click(),
      false,
    ],
    [
      'the neighbour button',
      (_, page) => page.getByRole('button', { name: /^Next page/ }).click(),
      true,
    ],
    ['navigateTo a page', (nav) => nav.app('navigate', 'c/c2'), true],
    ['navigateTo a page with force', (nav) => nav.app('navigate', 'c/c2', true), true],
    ['navigateTo an area', (nav) => nav.app('navigate', 'a'), false],
    ['navigateTo a container', (nav) => nav.app('navigate', 'c/box'), false],
  ];
  for (const [how, go, open] of leave)
    test(`the page left by ${how} with two views open: ${open ? 'their entries stay for its views' : 'all entries go with it'}`, async ({
      nav,
      page,
    }) => {
      await nav.goto('start=b/b3&levels=1&leave=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await press(page, 'Open chat');
      await at(nav, base + 3);
      await go(nav, page);
      await views(page);
      await nav.expectOpen(open);
      await at(nav, base + (open ? 3 : 0));
      if (!open) return;
      await page.goBack(); // one is enough
      await nav.expectOpen(false);
      await at(nav, base);
    });

  test('two steps back at once (the list of the Back button) close two levels, three the page as well', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3&levels=1');
    const base = (await nav.entryIndex) - 1;
    await press(page, 'Open list');
    await press(page, 'Open chat');
    await at(nav, base + 3);
    await page.evaluate(() => history.go(-2));
    await views(page);
    await nav.expectOpen(true);
    await at(nav, base + 1);
    await press(page, 'Open list');
    await at(nav, base + 2);
    await page.evaluate(() => history.go(-2));
    await nav.expectOpen(false);
    await at(nav, base);
  });

  test('canLeave is not asked for a view; two steps back at once close the view and ask about the page', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3&levels=1&leave=1');
    const base = (await nav.entryIndex) - 1;
    await nav.app('setLeave', 'no');
    await press(page, 'Open list');
    await page.goBack();
    await views(page);
    expect(await nav.leaveCalls).toEqual([]);
    await press(page, 'Open list');
    await at(nav, base + 2);
    await page.evaluate(() => history.go(-2));
    await expect.poll(() => nav.leaveCalls).toEqual(['b/b3>null']);
    await views(page);
    await nav.expectOpen(true);
    await at(nav, base + 2); // forward again, to where the page stood
    await nav.app('setLeave', 'yes');
    await page.goBack();
    await nav.expectOpen(false);
    await at(nav, base);
  });

  test('a view that asks before it closes: no entry is added until the user has clicked; Back closes the question', async ({
    nav,
    page,
  }) => {
    await watch(page);
    await nav.goto('start=b/b3&levels=ask');
    const base = await nav.entryIndex;
    await press(page, 'Open editor');
    await at(nav, base + 1);
    await page.goBack();
    await views(page, 'editor', 'question');
    await nav.quiet(5);
    await at(nav, base);
    await press(page, 'Keep');
    await views(page, 'editor');
    await at(nav, base + 2); // that of the question is left over
    await page.goBack();
    await views(page, 'editor', 'question');
    await page.goBack(); // no click in between: the question closes, and the page and the editor stay
    await views(page, 'editor');
    await nav.expectOpen(true);
    await at(nav, base + 1); // forward again to the entry of the editor
    // as often as one likes: once there is none but that of the page, the history goes forward to that one
    for (let i = 0; i < 2; i++) {
      await page.goBack();
      await views(page, 'editor', 'question');
      await nav.expectOpen(true);
      await at(nav, base);
      await page.goBack();
      await views(page, 'editor');
      await nav.expectOpen(true);
      await at(nav, base);
    }
    expect(await unasked(page)).toBe(0); // nothing was added
    await page.goBack();
    await views(page, 'editor', 'question');
    await press(page, 'Discard');
    await views(page);
    await page.goBack();
    await nav.expectOpen(false);
    await at(nav, base - 1);
  });

  // Wave 194. What the browser counts was measured with its own Back button; here it shows by when the entry of a view is
  // added that has opened by a step back.
  test.describe('an entry that waits for an input of the user', () => {
    test.use({ hasTouch: true });

    /** Back has opened the question of the editor: two views, and only the page has an entry. The app keeps every event to itself. */
    async function waiting(nav: Nav, page: Page): Promise<number> {
      await nav.goto('start=b/b3&levels=ask');
      const base = await nav.entryIndex;
      await press(page, 'Open editor');
      await at(nav, base + 1);
      await page.evaluate(() => {
        for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'])
          document.addEventListener(type, (e) => e.stopPropagation(), true);
      });
      await page.goBack();
      await views(page, 'editor', 'question');
      await nav.quiet(5);
      expect(await nav.entryIndex).toBe(base);
      return base;
    }

    for (const [what, input] of [
      ['a click', (page) => page.mouse.click(300, 400)],
      ['a right click', (page) => page.mouse.click(300, 400, { button: 'right' })],
      ['a key', (page) => page.keyboard.press('a')],
      ['a tap', (page) => page.touchscreen.tap(300, 400)],
    ] as Array<[string, (page: Page) => Promise<void>]>)
      test(`${what}: it is added, although the app stops the event`, async ({ nav, page }) => {
        const base = await waiting(nav, page);
        await input(page);
        await at(nav, base + 2);
        await page.goBack();
        await views(page, 'editor');
        await nav.expectOpen(true);
      });

    test('a finger held down: once it is lifted, not before', async ({ nav, page }) => {
      const base = await waiting(nav, page);
      const f = await finger(page);
      await f.down({ x: 300, y: 400 });
      await nav.quiet(10);
      expect(await nav.entryIndex).toBe(base);
      await f.up();
      await at(nav, base + 2);
      await f.done();
    });

    // a key sent by the test makes no step: only what the package does with it is tested here
    test("the keyboard's own Back and Forward keys: it is not added, the step is on its way", async ({
      nav,
      page,
    }) => {
      const base = await waiting(nav, page);
      const cdp = await page.context().newCDPSession(page); // Playwright's keyboard has no such keys
      for (const key of ['BrowserBack', 'BrowserForward'])
        for (const type of ['keyDown', 'keyUp'] as const)
          await cdp.send('Input.dispatchKeyEvent', { type, key, code: key });
      await nav.quiet(10);
      expect(await nav.entryIndex).toBe(base);
      await page.keyboard.press('a');
      await at(nav, base + 2);
    });

    test('Shift, Esc, the mouse moving and its wheel: it is not added', async ({ nav, page }) => {
      const base = await waiting(nav, page);
      await page.keyboard.press('Shift');
      await page.keyboard.press('Escape');
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 100);
      await nav.quiet(10);
      expect(await nav.entryIndex).toBe(base);
    });
  });

  for (const api of [true, false])
    test(`an entry of the app that carries a copy of our state${api ? '' : ', without the Navigation API'}: Back closes the view above it first, then undoes it`, async ({
      nav,
      page,
    }) => {
      await page.addInitScript((api) => {
        const real = navigation;
        window.__index = () => real.currentEntry!.index;
        if (!api) Object.defineProperty(window, 'navigation', { value: undefined });
      }, api);
      const index = (to: number) =>
        expect.poll(() => page.evaluate(() => window.__index())).toBe(to);
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await page.evaluate(() => window.__index())) - 1;
      const openAndClose = async (at: number) => {
        await press(page, 'Open list');
        await index(base + at);
        await page.keyboard.press('Escape');
        await views(page);
      };
      await openAndClose(2);
      await page.evaluate(() =>
        history.pushState({ ...history.state, app: 1 }, '', `${location.pathname}?tab=2`),
      );
      await openAndClose(4);
      await press(page, 'Open list');
      await page.goBack();
      await views(page);
      await index(base + 3);
      expect(await nav.href).toContain('?tab=2');
      await page.goBack();
      await expect.poll(() => nav.href).not.toContain('tab');
      await nav.quiet(5);
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);
      await index(base);
    });

  // Wave 198: until then the entry left over was used again, and the Back that closed the view brought the address back that
  // the page had when that entry was added.
  test.describe('the app changes the address with replaceState while an entry is left over', () => {
    const tab = (page: Page, n: number) =>
      page.evaluate((n) => history.replaceState(history.state, '', `?tab=${n}`), n);

    test('Back closes the next view and leaves the new address alone', async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await page.keyboard.press('Escape');
      await views(page);
      await tab(page, 2);
      await press(page, 'Open list');
      await at(nav, base + 3);
      await page.goBack();
      await views(page);
      await nav.expectOpen(true);
      expect(await nav.href).toContain('?tab=2');
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base);
    });

    test('two views, the address changed between them and after them: the same at every Back', async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      const closeBoth = async () => {
        await page.keyboard.press('Escape');
        await views(page, 'list');
        await page.keyboard.press('Escape');
        await views(page);
      };
      await press(page, 'Open list');
      await tab(page, 2);
      await press(page, 'Open chat');
      await at(nav, base + 3);
      await closeBoth();
      await press(page, 'Open list'); // the entry of the chat: that of the list has the first address below it
      await press(page, 'Open chat');
      await at(nav, base + 4);
      await closeBoth();
      await tab(page, 3);
      await press(page, 'Open list');
      await press(page, 'Open chat');
      await at(nav, base + 6);
      for (const open of [['list'], []]) {
        await page.goBack();
        await views(page, ...open);
        expect(await nav.href).toContain('?tab=3');
      }
      await nav.expectOpen(true);
    });

    // Wave 200, two tests: mutants of `fits` and `balance` that no other one noticed.
    test('an address that differs by its fragment only counts, too', async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await page.keyboard.press('Escape');
      await views(page);
      await page.evaluate(() => history.replaceState(history.state, '', '#two'));
      await press(page, 'Open list');
      await at(nav, base + 3);
      await page.goBack();
      await views(page);
      await nav.expectOpen(true);
      expect(await nav.href).toContain('#two');
      await page.goBack();
      await nav.expectOpen(false);
      await at(nav, base);
    });

    test('after a reload with two entries of different addresses left over: Back leaves the address alone', async ({
      nav,
      page,
    }) => {
      await nav.goto('remember=1&keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await page.evaluate(() =>
        history.replaceState(history.state, '', `${location.search}&tab=2`),
      );
      await press(page, 'Open chat');
      await at(nav, base + 3);
      await page.reload();
      await nav.expectOpen(true);
      await at(nav, base + 3);
      for (let i = 0; i < 2; i++) {
        await press(page, 'Open list');
        await views(page, 'list');
        await nav.quiet(5);
        await page.goBack();
        await views(page);
        await nav.expectOpen(true);
        expect(await nav.href).toContain('&tab=2');
      }
    });

    test('also after a reload', async ({ nav, page }) => {
      await nav.goto('remember=1&keys=1&start=b/b3&levels=1');
      const base = (await nav.entryIndex) - 1;
      await press(page, 'Open list');
      await at(nav, base + 2);
      await page.keyboard.press('Escape');
      await views(page);
      await page.evaluate(() =>
        history.replaceState(history.state, '', `${location.search}&tab=2`),
      );
      await page.reload();
      await nav.expectOpen(true);
      await press(page, 'Open list');
      await at(nav, base + 3);
      await page.goBack();
      await views(page);
      await nav.expectOpen(true);
      expect(await nav.href).toContain('&tab=2');
    });
  });

  // Next.js writes the tree of its route into the object that it is given, and shows that route when the history comes to
  // the entry; React Router looks there for the `key` of the scroll position.
  test("the state of a router: our entries carry that of the route they were added on, not another one's", async ({
    nav,
    page,
  }) => {
    await page.addInitScript(() => {
      const push = history.pushState.bind(history);
      history.pushState = (state, ...rest) => {
        state.route ??= history.state?.route;
        push(state, ...rest);
      };
    });
    const state = () => page.evaluate(() => history.state);
    await nav.goto('keys=1&levels=1');
    await nav.settled();
    await page.evaluate(() => history.replaceState({ route: 1, key: 'a' }, ''));
    await page.locator('svg g[role="button"][aria-label^="Details"]').press('Enter');
    await nav.entryReady();
    expect(await state()).toEqual({ route: 1, key: 'a', radNavi: 'page' });
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expect.poll(state).toEqual({ route: 1, key: 'a' });

    await nav.settled();
    await page.evaluate(() => history.pushState({ route: 2, key: 'b' }, '', '?team=2'));
    const base = await nav.entryIndex;
    await page.locator('svg g[role="button"][aria-label^="Details"]').press('Enter');
    await nav.entryReady();
    await press(page, 'Open list');
    await at(nav, base + 2);
    expect(await state()).toEqual({ route: 2, key: 'b', radNavi: 'page', level: 1 });
    await page.goBack();
    await views(page);
    await nav.expectOpen(true);
    expect(await state()).toEqual({ route: 2, key: 'b', radNavi: 'page' });
    await page.goBack();
    await nav.expectOpen(false);
    expect(await state()).toEqual({ route: 2, key: 'b' });
  });

  test('reload with a view open and rememberKey: the page is open again without the view, one Back closes it', async ({
    nav,
    page,
  }) => {
    await nav.goto('remember=1&start=b/b3&levels=1');
    const base = (await nav.entryIndex) - 1;
    await press(page, 'Open list');
    await at(nav, base + 2);
    await page.reload();
    await nav.expectOpen(true);
    await views(page);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(base + 2);
    await page.goBack();
    await nav.expectOpen(false);
    await at(nav, base);
  });

  test('hidden in an <Activity> with a view open: a Back meanwhile closes nothing, and the entry is there again after the next click', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b3&levels=1&activity=1');
    const base = await nav.entryIndex;
    await press(page, 'Open list');
    await at(nav, base + 1);
    const before = await page.evaluate(() => window.__activityCleanups);
    await page.evaluate(() => window.__app.setHidden(true));
    await expect.poll(() => page.evaluate(() => window.__activityCleanups)).toBe(before + 1);
    await page.evaluate(() => history.back());
    await at(nav, base);
    const setups = await page.evaluate(() => window.__activitySetups);
    await page.evaluate(() => window.__app.setHidden(false));
    await expect.poll(() => page.evaluate(() => window.__activitySetups)).toBeGreaterThan(setups);
    await views(page, 'list');
    await press(page, 'Open list'); // it is open already: only the click counts
    await at(nav, base + 1);
    await page.goBack();
    await views(page);
    await nav.expectOpen(true);
    await at(nav, base);
  });

  test('a browser without the Navigation API: a fragment link, a view, three Backs', async ({
    nav,
    page,
  }) => {
    await page.addInitScript(() => {
      const real = navigation;
      window.__index = () => real.currentEntry!.index;
      Object.defineProperty(window, 'navigation', { value: undefined });
    });
    const index = (to: number) => expect.poll(() => page.evaluate(() => window.__index())).toBe(to);
    await nav.goto('keys=1&start=b/b3&levels=1');
    const base = (await page.evaluate(() => window.__index())) - 1;
    await page.evaluate(() => void (location.hash = 'x'));
    await press(page, 'Open list');
    await press(page, 'Open chat');
    await index(base + 4);
    await page.keyboard.press('Escape');
    await views(page, 'list');
    await page.goBack();
    await views(page);
    await index(base + 3);
    await page.goBack(); // over what is left over and off the link: the page stays
    await index(base + 1);
    await nav.quiet(5);
    await nav.expectOpen(true);
    await page.goBack();
    await nav.expectOpen(false);
    await index(base);
  });
});
