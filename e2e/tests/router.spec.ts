import { expect, test } from './fixtures.ts';

// Wave 202. The open state of the views belongs to a router; the harness stands in for one (`router=…`). Routers hear a
// step before the wheel or after it and render the entry at once or later, and each has once been wrong with the others
// right (`back-gesture-hook.test.ts` has the whole matrix). Before, a question that a Back opens could never be closed by
// one, or the page closed with it.
for (const where of ['address', 'entry'])
  for (const hears of ['before', 'after'])
    for (const ms of [0, 1, 50])
      test(`views in the ${where}, a router that hears a step ${hears} the wheel and renders ${ms} ms later: one Back closes one of them`, async ({
        nav,
        page,
      }) => {
        test.slow(); // four scenes
        const start = async (button?: string) => {
          await nav.goto(
            `router=${where}-${hears}-${ms}&leave=${button ? '' : 'router'}&start=a/a2`,
          );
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
          const now = async () =>
            JSON.stringify([await open(), await nav.entryIndex, await nav.log]);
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

        const length = await start();
        const index = await nav.entryIndex;
        for (let i = 0; i < 2; i++) {
          expect(await after('goBack')).toBe('question');
          expect(await after('goBack')).toBe('');
          expect(await nav.entryIndex).toBe(index);
        }
        expect(await page.evaluate(() => history.length)).toBe(length); // nothing was added
      });
