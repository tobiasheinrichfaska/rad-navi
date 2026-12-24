// What the app is told (`onStep`, `onPage`, `onOpenChange`: the harness logs `step`, `page:<id>`,
// `open:<node>`) and where the wheel stands afterwards, for a tap, a neighbour change, Back and a
// container ring. Wave 60: mutants in `useRingPath` (`position.ts`) survived the other tests.
import { expect, test } from './fixtures.ts';

test.describe('callbacks and wheel position', () => {
  test('a tap on a piece: step, its page, then open; Back: step and open null; the wheel stays on it', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    expect(await nav.log).toEqual(['open:null']);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.log).toEqual(['open:null', 'step', 'page:a3', 'open:a/a3']);
    await page.goBack();
    await nav.expectOpen(false);
    await nav.settled();
    expect(await nav.log).toEqual([
      'open:null',
      'step',
      'page:a3',
      'open:a/a3',
      'step',
      'open:null',
    ]);
    await nav.expectCurrent('Avocado');
  });

  test('a neighbour change (key): step and the new page each time; the wheel stands on the new page when the page closes', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=a/a2');
    expect(await nav.log).toEqual(['open:a/a2']);
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(await nav.log).toEqual(['open:a/a2', 'step', 'page:a3', 'open:a/a3']);
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Apricot');
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Apple');
    expect(await nav.log).toEqual([
      'open:a/a2',
      'step',
      'page:a3',
      'open:a/a3',
      'step',
      'page:a2',
      'open:a/a2',
      'step',
      'page:a1',
      'open:a/a1',
    ]);
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await nav.settled();
    // not "Apricot", where the wheel stood when the page was opened from the start
    await nav.expectCurrent('Apple');
    expect((await nav.log).slice(-2)).toEqual(['step', 'open:null']);
  });

  test('a neighbour change by the button reports the same and turns the wheel along', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(await nav.log).toEqual(['open:a/a2', 'step', 'page:a3', 'open:a/a3']);
    await page.getByRole('button', { name: 'Back to Test', exact: true }).click();
    await nav.expectOpen(false);
    await nav.settled();
    await nav.expectCurrent('Avocado');
  });

  test('a neighbour that is a container opens its ring: step, no page, the ring stands on its first page; Back up stands on the container', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=c/c2');
    expect(await nav.log).toEqual(['open:c/c2']);
    await page.keyboard.press('ArrowRight'); // the neighbour is the container "Box"
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.settled();
    expect(await nav.log).toEqual(['open:c/c2', 'step', 'open:null']); // a container has no page
    await nav.expectCurrent('Xigua'); // the inner ring stands on its first page
    await page.keyboard.press('Escape');
    await expect(nav.piece('Apple')).toBeAttached();
    await nav.settled();
    expect((await nav.log).slice(3)).toEqual(['step']);
    await nav.expectCurrent('Box'); // the outer ring stands on the container, not on "Cocoa"
  });

  test('a container opened by a tap and left by the path bar: one step each way, no page, the outer ring stands where it was', async ({
    nav,
  }) => {
    await nav.goto('start=c/box'); // the wheel is turned to the container, no page is open
    await nav.expectCurrent('Box');
    await nav.tapCurrent();
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.settled();
    expect(await nav.log).toEqual(['open:null', 'step']);
    await nav.expectCurrent('Xigua');
    await nav.frame.getByRole('button', { name: 'Test' }).click();
    await expect(nav.piece('Apple')).toBeAttached();
    await nav.settled();
    expect(await nav.log).toEqual(['open:null', 'step', 'step']);
    await nav.expectCurrent('Box'); // not the first area: it stands where the container was opened
  });

  // Wave 91 (mutant: `openChange.current = onOpenChange` removed in WheelNav.tsx): the app passes a new
  // `onOpenChange` function at a render; the next report must go to that one, not to the first render's.
  test('an onOpenChange function that changes between renders: the newest one is called', async ({
    nav,
    page,
  }) => {
    await nav.goto('openlabel=1&keys=1&start=a/a2');
    expect(await nav.log).toEqual(['open:a/a2']);
    expect(await page.evaluate(() => window.__openLabels)).toEqual(['first']);
    await page.evaluate(() => window.__app.setOpenLabel('second'));
    // the new function reaches WheelNav in the effects of a commit: wait for that commit
    await expect.poll(() => page.evaluate(() => window.__openRendered)).toBe('second');
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(await nav.log).toEqual(['open:a/a2', 'step', 'page:a3', 'open:a/a3']);
    expect(await page.evaluate(() => window.__openLabels)).toEqual(['first', 'second']);
    await page.evaluate(() => window.__app.setOpenLabel('third'));
    await expect.poll(() => page.evaluate(() => window.__openRendered)).toBe('third');
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Apricot');
    expect(await page.evaluate(() => window.__openLabels)).toEqual(['first', 'second', 'third']);
  });

  // Wave 182: `onStep` and `onPage` were the functions of the render of the tap (or of the question), not the app's
  // newest: `onPage={(p) => setRecent([...recent, p])}` lost what had changed meanwhile.
  test('onStep and onPage after the opening animation: the functions of the newest render are called', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('openlabel=1');
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    const g = await nav.geometry();
    await page.mouse.click(g.midX, g.contactY - 14);
    await page.clock.runFor(100); // the page is opening (260 ms)
    await page.evaluate(() => window.__app.setOpenLabel('second'));
    await expect.poll(() => page.evaluate(() => window.__openRendered)).toBe('second');
    expect(await page.evaluate(() => window.__stepLabels)).toEqual([]);
    await page.clock.runFor(1000);
    await nav.expectOpen(true);
    expect(await nav.log).toEqual(['open:null', 'step', 'page:a3', 'open:a/a3']);
    expect(await page.evaluate(() => window.__stepLabels)).toEqual(['step:second', 'page:second']);
  });

  test('onStep and onPage after a late "yes" of canLeave: the functions of the newest render are called', async ({
    nav,
    page,
  }) => {
    await nav.goto('openlabel=1&keys=1&leave=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await page.evaluate(() => window.__app.setOpenLabel('second'));
    await expect.poll(() => page.evaluate(() => window.__openRendered)).toBe('second');
    expect(await page.evaluate(() => window.__stepLabels)).toEqual([]);
    await nav.app('resolve');
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(await page.evaluate(() => window.__stepLabels)).toEqual(['step:second', 'page:second']);
  });

  test('a page requested on the first render: step before page before open', async ({ nav }) => {
    // wave 182: `onStep` and `onPage` swapped in the effect that tells the first request
    await nav.goto('nav=a/a3');
    await nav.expectOpen(true);
    expect(await nav.log).toEqual(['step', 'page:a3', 'open:a/a3']);
  });
});
