// Wave 134: the test helpers themselves (`e2e/tests/fixtures.ts`), what no other test pins. Each test here is
// the cage of one mutant of a helper that survived the whole suite: the fixture that fails a test on a console
// warning (not only on an error), `settled()` that must start counting again when something moves, and
// `current()` on an open page. The clock is the test's own (`page.clock`), so the frames are the same on every
// machine and under any load.
import { expect, stepFrame, test } from './fixtures.ts';

declare global {
  interface Window {
    __rafCalls: number;
  }
}

test.describe('the test helpers', () => {
  test('a console warning and a console error are problems of the test (a log and an info are not)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    expect(nav.problems).toEqual([]);
    await page.evaluate(() => {
      console.log('l-one');
      console.info('i-one');
      console.warn('w-one');
      console.error('e-one');
    });
    // the console events come in the order they were made: when the error is there, nothing else is on its way
    await expect.poll(() => nav.problems.length).toBeGreaterThanOrEqual(2);
    expect(nav.problems).toEqual(['console warning: w-one', 'console error: e-one']);
    // and a problem the test names is taken off the list, so the fixture's check at the end finds none left
    expect(nav.expectProblems(/^console warning: w-one$/, /^console error: e-one$/)).toHaveLength(
      2,
    );
    expect(nav.problems).toEqual([]);
  });

  test('settled() does not return while the wheel still moves (it starts counting again at every change)', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000); // the first layout and its transitions are over
    await nav.expectCurrent('Avocado');
    // count the page's animation frame requests (the wrapper goes round the clock's own `requestAnimationFrame`)
    await page.evaluate(() => {
      window.__rafCalls = 0;
      const own = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        window.__rafCalls++;
        return own(callback);
      };
    });
    const raf = () => page.evaluate(() => window.__rafCalls);
    const rest = await stepFrame(page, 'Avocado');
    expect(await stepFrame(page, 'Avocado')).toEqual(rest); // it stands still
    const idle = await raf();
    // `settled()` on the wheel at rest: it asks for its first frame, nothing else does (the wheel is idle)
    let finished = false;
    const waited = nav.settled().then(() => {
      finished = true;
    });
    await expect.poll(raf).toBeGreaterThan(idle);
    expect(finished).toBe(false); // no frame has run since
    // a notch on the right half of the upper wheel: one page, a glide of 140 ms (nine frames of 16 ms)
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    // six frames (96 ms): the wheel moves in most of them (the assertion asks for four of the six), so `settled()` has
    // not seen four frames of rest in a row; with a counter that is never reset it would be done after four frames
    let moved = 0;
    let before = rest;
    for (let i = 0; i < 6; i++) {
      const now = await stepFrame(page, 'Avocado');
      if (now.x !== before.x || now.y !== before.y) moved++;
      before = now;
    }
    expect(moved, 'the label moves in the frames of the glide').toBeGreaterThanOrEqual(4);
    expect(finished, 'still gliding: not settled').toBe(false);
    await page.clock.runFor(1000); // the glide is over, four frames of rest follow
    await waited;
    expect(finished).toBe(true);
    await nav.expectCurrent('Apricot');
  });

  test('current() on an open page is the empty string (no bold piece)', async ({ nav }) => {
    await nav.goto();
    expect(await nav.current()).toBe('Avocado');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await nav.current()).toBe('');
  });
});
