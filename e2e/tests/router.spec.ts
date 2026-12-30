import { expect, test } from './fixtures.ts';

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
