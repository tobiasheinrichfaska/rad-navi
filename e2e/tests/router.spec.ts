import type { Page } from '@playwright/test';
import { expect, test, type Nav } from './fixtures.ts';

declare global {
  interface Window {
    __popstates: number[];
  }
}

// Waves 202 and 204. The open state of the views belongs to a router; the harness stands in for one (`router=…`). Routers
// hear a step before the wheel or after it and render the entry at once or later; the component of a view is always there
// or mounted whenever it opens (`anew=1`). What is right for one of them has been wrong for another, so all are here.
// Whether a router renders before the wheel's own step forward is over (as the data routers of React Router with a loader
// that is done at once) is up to the browser here; `back-gesture-hook.test.ts` decides it, and has the whole matrix.
const ROUTERS = ['address', 'entry'].flatMap((where) =>
  ['before', 'after'].flatMap((hears) => [0, 1, 50].map((ms) => [where, hears, ms] as const)),
);
ROUTERS.push(['kept', 'before', 0], ['kept', 'after', 1]);
for (const [where, hears, ms] of ROUTERS)
  for (const anew of ['', '1'])
    test(`views in the ${where === 'kept' ? 'entry, which keeps our mark' : where}, ${anew ? 'mounted whenever they open' : 'their components always there'}, a router that hears a step ${hears} the wheel and renders ${ms} ms later: one Back closes one of them`, async ({
      nav,
      page,
    }) => {
      test.slow(); // seven scenes
      const start = async (button?: string, more = '') => {
        await nav.goto(`router=${where}-${hears}-${ms}&anew=${anew}&start=a/a2${more}`);
        if (button) await page.getByRole('button', { name: button }).click();
        return page.evaluate(() => history.length);
      };
      /** What is open: '-' the wheel, else the views of the page. */
      const open = async () => {
        const views = await page
          .locator('[data-view]')
          .evaluateAll((all) => all.map((e) => e.getAttribute('data-view')).join('+'));
        return (await nav.isOpen()) ? views : '-';
      };
      /** A step, and what is open once all that it has set off is over: our step forward, and the router after it. */
      const after = async (step: 'goBack' | 'goForward') => {
        await page[step]();
        const now = async () => JSON.stringify([await open(), await nav.entryIndex, await nav.log]);
        let [before, last] = ['', await now()];
        while (before !== last) {
          await nav.untilElapsed(await nav.now(), 2 * ms);
          await nav.quiet(10);
          [before, last] = [last, await now()];
        }
        return open();
      };

      await start('Open list');
      expect(await after('goBack')).toBe('');
      expect(await after('goForward')).toBe('list');
      expect(await after('goBack')).toBe('');
      expect(await after('goBack')).toBe('-');

      await start('Open list');
      await page.getByRole('button', { name: 'Close list' }).click();
      expect(await after('goBack')).toBe('-');

      await start('Open editor');
      for (let i = 0; i < 2; i++) {
        expect(await after('goBack')).toBe('editor+discard');
        expect(await after('goBack')).toBe('editor');
      }

      const length = await start(undefined, '&leave=router');
      const index = await nav.entryIndex;
      for (let i = 0; i < 2; i++) {
        expect(await after('goBack')).toBe('question');
        expect(await after('goBack')).toBe('');
        expect(await nav.entryIndex).toBe(index);
      }
      expect(await page.evaluate(() => history.length)).toBe(length); // nothing was added

      // the question counts its vanishing as a "no": the next one is still there for a "yes"
      expect(await after('goBack')).toBe('question');
      await page.getByRole('button', { name: 'Stay' }).click();
      expect(await after('goBack')).toBe('question');
      await page.getByRole('button', { name: 'Leave' }).click();
      await nav.expectOpen(false);

      // over the entry of a list closed with its own button, whose state may stand in the entry below
      await start('Open list', '&leave=router&asks=react');
      await page.getByRole('button', { name: 'Close list' }).click();
      for (let i = 0; i < 2; i++) {
        expect(await after('goBack')).toBe('question');
        expect(await after('goBack')).toBe('');
      }
      await start('Open list', '&asks=react');
      await page.getByRole('button', { name: 'Close list' }).click();
      await page.getByRole('button', { name: 'Open editor' }).click();
      for (let i = 0; i < 2; i++) {
        expect(await after('goBack')).toBe('editor+discard');
        expect(await after('goBack')).toBe('editor');
      }
    });

// Wave 206: a view that a link has opened has an entry of its own, and closing it goes back over that one (React Router
// calls it `navigate(-1)`). The wheel and the `back` of the view must not answer each other's steps.
for (const [hears, ms] of [
  ['before', 0],
  ['before', 50],
  ['after', 0],
  ['after', 50],
] as const)
  for (const anew of ['', '1'])
    test(`views with an entry of their own, closed with a step back, ${anew ? 'mounted whenever they open' : 'their components always there'}, a router that hears a step ${hears} the wheel and renders after ${ms} ms`, async ({
      nav,
      page,
    }) => {
      test.slow(); // five scenes
      const start = async (button: string, more = '') => {
        await nav.goto(`router=pushed-${hears}-${ms}&anew=${anew}&start=a/a2${more}`);
        await page.evaluate(() => {
          const w = window as unknown as { __steps: number };
          w.__steps = 0;
          window.addEventListener('popstate', () => w.__steps++);
        });
        await page.getByRole('button', { name: button }).click();
      };
      const steps = () => page.evaluate(() => (window as unknown as { __steps: number }).__steps);
      const open = async (...names: string[]) => {
        await expect
          .poll(() =>
            page
              .locator('[data-view]')
              .evaluateAll((all) => all.map((e) => e.getAttribute('data-view'))),
          )
          .toEqual(names);
        // and it stays so: no step is left on its way
        const n = await steps();
        await nav.untilElapsed(await nav.now(), 3 * ms);
        await nav.quiet(10);
        expect(await steps()).toBe(n);
        expect(n).toBeLessThan(20);
      };

      await start('Open list');
      await open('list');
      await page.goBack();
      await open();
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);

      await start('Open list');
      await page.getByRole('button', { name: 'Close list' }).click();
      await open();
      await page.goBack();
      await nav.expectOpen(false);

      await start('Open editor');
      for (let i = 0; i < 2; i++) {
        await page.goBack();
        await open('editor', 'discard');
        await page.getByRole('button', { name: 'Go on' }).click();
        await open('editor');
      }

      // a view that asks before it closes (wave 208): "Discard" closes it, and does not ask once more
      await start('Open form', '&asks=react');
      await page.goBack();
      await open('form', 'discard');
      await page.getByRole('button', { name: 'Go on' }).click();
      await open('form');
      await page.goBack();
      await open('form', 'discard');
      await page.getByRole('button', { name: 'Discard' }).click();
      await open();
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);

      await start('Open list', '&leave=router');
      await page.goBack();
      await open();
      for (let i = 0; i < 2; i++) {
        await page.goBack();
        await open('question');
        await page.getByRole('button', { name: 'Stay' }).click();
        await open();
        await nav.expectOpen(true);
      }
    });

// Wave 210: after a reload only the state of the current entry tells which of the entries are the wheel's own, and that of
// the list is the app's. Without the Navigation API the page went with the list until wave 212.
for (const nonav of [false, true])
  test(`a list with an entry of its own is open when the document is loaded anew, and the page opens again by itself: one Back closes the list with one step more, the next one the page${nonav ? ' (no Navigation API)' : ''}`, async ({
    nav,
    page,
  }) => {
    if (nonav)
      await page.addInitScript(() =>
        Object.defineProperty(window, 'navigation', { value: undefined }),
      );
    await page.addInitScript(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    await nav.goto('router=pushed-before-0&anew=1&start=a/a2');
    await page.getByRole('button', { name: 'Open list' }).click();
    const list = page.locator('[data-view="list"]');
    await expect(list).toBeVisible();
    await page.reload();
    await nav.expectOpen(true);
    await expect(list).toBeVisible();
    await nav.entryReady();
    await page.evaluate(() => history.back());
    await expect(list).toBeHidden();
    await nav.quiet(30);
    expect(await page.evaluate(() => window.__popstates.length)).toBe(2);
    await nav.expectOpen(true);
    await page.goBack();
    await nav.expectOpen(false);
  });

// Wave 212: the entries of an editor and of its question are still there after a reload that has closed both, with that of the
// form's route above them. The wheel took that one for its own as well, and a later Back closed the form without a question.
for (const nonav of [false, true])
  test(`a form on a route of its own over views that have left their entries, loaded anew: it asks at every Back${nonav ? ' (no Navigation API)' : ''}`, async ({
    nav,
    page,
  }) => {
    if (nonav)
      await page.addInitScript(() =>
        Object.defineProperty(window, 'navigation', { value: undefined }),
      );
    await nav.goto('router=pushed-before-0&asks=react&start=a/a2');
    const [form, discard] = ['form', 'discard'].map((n) => page.locator(`[data-view="${n}"]`));
    const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await press('Open editor');
    await page.goBack();
    await expect(discard!).toBeVisible();
    await press('Go on');
    await expect(discard!).toBeHidden();
    await press('Open form');
    await expect(form!).toBeAttached();
    await page.reload();
    await nav.expectOpen(true);
    await expect(form!).toBeAttached();
    await nav.entryReady();
    for (const byBack of [true, false, true]) {
      await page.goBack();
      await expect(discard!).toBeVisible();
      await expect(form!).toBeAttached();
      await page.keyboard.press('F2'); // an input of the user
      if (byBack) await page.goBack();
      else await press('Go on');
      await expect(discard!).toBeHidden();
      await expect(form!).toBeAttached();
      await page.keyboard.press('F2');
      await nav.quiet();
    }
    await page.goBack();
    await expect(discard!).toBeVisible();
    await press('Discard');
    await expect(form!).not.toBeAttached();
    await nav.expectOpen(true);
    await page.goBack();
    await nav.expectOpen(false);
  });

// Wave 214: the same with a hint in the form that is open whenever the form appears: after the reload its entry was given up
// instead of the editor's, and the second Back closed the form without a question.
for (const nonav of [false, true])
  test(`a form on a route of its own with a view in it that opens with it, over an editor, loaded anew: one Back closes one of them${nonav ? ' (no Navigation API)' : ''}`, async ({
    nav,
    page,
  }) => {
    if (nonav)
      await page.addInitScript(() =>
        Object.defineProperty(window, 'navigation', { value: undefined }),
      );
    await page.addInitScript(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    await nav.goto('router=pushed-before-0&asks=react&hint=1&start=a/a2');
    const [form, hint, discard] = ['form', 'hint', 'discard'].map((n) =>
      page.locator(`[data-view="${n}"]`),
    );
    const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await press('Open editor');
    await press('Open form');
    await expect(hint!).toBeAttached();
    await page.reload();
    await nav.expectOpen(true);
    await expect(hint!).toBeAttached();
    await nav.entryReady();
    await page.keyboard.press('F2'); // an input of the user
    await page.goBack();
    await expect(hint!).not.toBeAttached();
    await nav.quiet();
    await expect(form!).toBeAttached();
    await expect(discard!).not.toBeAttached();
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('F2');
      await page.goBack();
      await expect(discard!).toBeVisible();
      await expect(form!).toBeAttached();
      if (i === 0) await press('Go on');
    }
    await press('Discard');
    await expect(form!).not.toBeAttached();
    await nav.expectOpen(true);
    await nav.quiet(10);
    expect(await page.evaluate(() => window.__popstates.length)).toBeLessThan(10);
    await page.goBack();
    await nav.expectOpen(false);
  });

// Wave 216: after a reload a tip that is open with the page and stands after the form in it closes first, and with the entry
// that the form needs; or a list whose state stands in the address is there again, and its entry was taken for left over.
for (const nonav of [false, true])
  test.describe(`a form on a route of its own, loaded anew${nonav ? ' (no Navigation API)' : ''}`, () => {
    test.beforeEach(async ({ page }) => {
      if (nonav)
        await page.addInitScript(() =>
          Object.defineProperty(window, 'navigation', { value: undefined }),
        );
    });
    const views = (page: Page) => ({
      open: () =>
        page
          .locator('[data-view]')
          .evaluateAll((all) => all.map((e) => e.getAttribute('data-view')).join('+')),
      press: (name: string) => page.getByRole('button', { name, exact: true }).click(),
      /** A Back after an input of the user. */
      back: async () => {
        await page.keyboard.press('F2');
        await page.goBack();
      },
      loadAnew: async (nav: Nav) => {
        await page.reload();
        await nav.expectOpen(true);
        await nav.entryReady();
      },
    });

    for (const own of [false, true])
      test(`a tip that opens with the page is closed by ${own ? 'its own button' : 'Back'}: the next Back asks`, async ({
        nav,
        page,
      }) => {
        const { open, press, back, loadAnew } = views(page);
        await nav.goto('router=pushed-before-0&asks=react&tip=1&start=a/a2');
        await press('Open form');
        await expect.poll(open).toBe('form+tip');
        await loadAnew(nav);
        await expect.poll(open).toBe('form+tip');
        if (own) await press('Close tip');
        else await back();
        await expect.poll(open).toBe('form');
        await nav.quiet();
        for (let i = 0; i < 2; i++) {
          await back();
          await expect.poll(open).toBe('form+discard');
          if (i === 0) await press('Go on');
          await expect.poll(open).toBe(i === 0 ? 'form' : 'form+discard');
        }
        await press('Discard');
        await expect.poll(open).toBe('');
        await nav.quiet(10);
        await nav.expectOpen(true);
        await page.goBack();
        await nav.expectOpen(false);
      });

    test('over a list in the address, closed with `replace`: it does not open again', async ({
      nav,
      page,
    }) => {
      const { open, press, back, loadAnew } = views(page);
      await nav.goto('router=replaced-before-0&asks=react&start=a/a2');
      await press('Open list');
      await press('Open form');
      await expect.poll(open).toBe('list+form');
      await loadAnew(nav);
      await expect.poll(open).toBe('list+form');
      await back();
      await expect.poll(open).toBe('list+form+discard');
      await press('Discard');
      await expect.poll(open).toBe('list');
      const seen: string[] = [];
      for (let i = 0; i < 4 && (await nav.isOpen()); i++) {
        await back();
        await nav.quiet(20);
        seen.push((await nav.isOpen()) ? await open() : '-');
      }
      expect(seen).toEqual(['list', '', '-']);
    });
  });
