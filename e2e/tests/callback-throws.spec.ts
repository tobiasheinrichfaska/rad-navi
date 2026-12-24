// What a throwing app callback does to the wheel (wave 68; the README says it in the paragraph on
// callbacks). The harness callbacks throw from the moment the test sets `window.__throw`.
import type { Page } from '@playwright/test';
import { expect, ORIGIN, test, type Nav } from './fixtures.ts';

/** The page error of a callback that threw on purpose (and, in the development build, React's own warning). */
function thrown(nav: Nav, what: string, reactWarning: boolean) {
  nav.expectProblems(new RegExp(`^pageerror: boom ${what}$`));
  const warning = nav.problems.findIndex((p) => /An error occurred in the </.test(p));
  if (reactWarning && warning >= 0) nav.problems.splice(warning, 1);
}
const told = (log: string[], what: string) => log.some((l) => l.includes(`boom ${what}`));

const throwFrom = (page: Page, ...names: string[]) =>
  page.evaluate((list) => {
    window.__throw = Object.fromEntries(list.map((n) => [n, true]));
  }, names);

test.describe('throwing app callbacks', () => {
  test('onOpenChange: the whole tree is gone (no error boundary inside), history without a leftover entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1');
    const before = await nav.historyLength;
    await throwFrom(page, 'onOpenChange');
    await nav.tapCurrent();
    await expect(nav.wheel).toHaveCount(0);
    await expect(nav.frame).toHaveCount(0);
    expect(told(await nav.log, 'onOpenChange')).toBe(true);
    thrown(nav, 'onOpenChange', true);
    expect(await nav.historyLength).toBe(before);
    expect(
      await page.evaluate(() => (history.state as { radNavi?: string } | null)?.radNavi),
    ).not.toBe('page');
  });

  test('onOpenChange that throws while a page is open (a neighbour, or the close): the tree is gone, the entry of the page stays', async ({
    nav,
    page,
  }) => {
    // wave 180: the README said "no history entry is left behind" for every case; that holds while a page opens
    for (const key of ['ArrowRight', 'Escape']) {
      await page.goto('about:blank');
      await nav.goto('throw=1&keys=1');
      const base = await nav.entryIndex;
      await nav.tapCurrent();
      await nav.expectOpen(true);
      await nav.entryReady();
      await throwFrom(page, 'onOpenChange');
      await page.keyboard.press(key);
      await expect(nav.frame).toHaveCount(0);
      await nav.quiet(10);
      thrown(nav, 'onOpenChange', true);
      expect(await nav.entryIndex, key).toBe(base + 1);
      expect(await page.evaluate(() => history.state)).toEqual({ radNavi: 'page' });
    }
  });

  test('onOpenChange that throws when the system Back closes the page: the tree is gone, no entry of the page is left', async ({
    nav,
    page,
  }) => {
    // wave 182: the README said the entry stays on every way back; the system's Back has taken it away already
    await nav.goto('throw=1&keys=1');
    const base = await nav.entryIndex;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    await throwFrom(page, 'onOpenChange');
    await page.goBack();
    await expect(nav.frame).toHaveCount(0);
    await nav.quiet(10);
    thrown(nav, 'onOpenChange', true);
    expect(await nav.entryIndex).toBe(base);
    expect(await page.evaluate(() => history.state)).toBe(null);
  });

  test('pageFor: the whole tree is gone, history without a leftover entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1');
    const before = await nav.historyLength;
    await throwFrom(page, 'pageFor');
    await nav.tapCurrent();
    await expect(nav.frame).toHaveCount(0);
    thrown(nav, 'pageFor', true);
    expect(await nav.historyLength).toBe(before);
  });

  test('the page component that throws while it renders: the whole tree is gone, history without a leftover entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1');
    const before = await nav.historyLength;
    await throwFrom(page, 'pageComponent');
    await nav.tapCurrent();
    await expect(nav.frame).toHaveCount(0);
    thrown(nav, 'pageComponent', true);
    expect(await nav.historyLength).toBe(before);
  });

  test('jumpTarget: the whole tree is gone at the next render', async ({ nav, page }) => {
    await nav.goto('throw=1&jump=a/a1');
    await expect(nav.frame).toHaveCount(1);
    await throwFrom(page, 'jumpTarget');
    await nav.tapCurrent(); // a render follows
    await expect(nav.frame).toHaveCount(0);
    thrown(nav, 'jumpTarget', true);
  });

  test('onStep: navigation goes on, but onPage after it is not called', async ({ nav, page }) => {
    await nav.goto('throw=1');
    await throwFrom(page, 'onStep');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    const log = await nav.log;
    expect(told(log, 'onStep')).toBe(true);
    thrown(nav, 'onStep', false);
    expect(log).toContain('step');
    expect(log).not.toContain('page:a3');
    expect(log).toContain('open:a/a3');
    await throwFrom(page); // Back calls onStep again
    await page.goBack(); // and back works
    await nav.expectOpen(false);
  });

  // Wave 160 (mutants swapping `setPath` and `onStep` in `useRingPath`, `src/ui/position.ts`, which
  // survived `tsc`, `npm test` and the whole suite): `setPath` has to be queued before `onStep` runs,
  // so that an `onStep` that throws cannot stall the step. One test per path: the way back (`backTo`)
  // and the neighbour change (`change`).
  test('onStep that throws on the way back: the page still closes (setPath is queued before onStep)', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1&keys=1&start=a/a2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.entryReady();
    await throwFrom(page, 'onStep');
    await page.evaluate(() => history.back());
    await nav.expectOpen(false);
    expect(told(await nav.log, 'onStep')).toBe(true);
    thrown(nav, 'onStep', false);
    expect(await nav.entryIndex).toBe(0);
  });

  test('onStep that throws on a neighbour change: the neighbour page still opens (setPath is queued before onStep)', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1&keys=1&start=a/a2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.entryReady();
    await throwFrom(page, 'onStep');
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(told(await nav.log, 'onStep')).toBe(true);
    thrown(nav, 'onStep', false);
  });

  test('onPage: navigation goes on, the app is told the open page', async ({ nav, page }) => {
    await nav.goto('throw=1');
    await throwFrom(page, 'onPage');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    const log = await nav.log;
    expect(told(log, 'onPage')).toBe(true);
    thrown(nav, 'onPage', false);
    expect(log).toContain('page:a3');
    expect(log).toContain('open:a/a3');
    await page.goBack();
    await nav.expectOpen(false);
  });

  // Wave 69: where `onStep`/`onPage` run depends on what asks for the step. In the event handler of a
  // gesture (above) the navigation goes on; from `navigateTo` that changes the ring (an effect) or from
  // the start request (a mount effect) a throw removes the whole tree like one from `onOpenChange`;
  // at the end of an open animation (the frame loop) the navigation goes on.
  for (const callback of ['onStep', 'onPage'] as const) {
    test(`${callback} from a navigateTo that replaces the open page (it runs in an effect): the whole tree is gone`, async ({
      nav,
      page,
    }) => {
      await nav.goto('throw=1&start=a/a2');
      await throwFrom(page, callback);
      await page.evaluate(() => window.__app.navigate('b/b1'));
      await expect(nav.frame).toHaveCount(0);
      expect(told(await nav.log, callback)).toBe(true);
      thrown(nav, callback, true);
    });

    // wave 180: without the animation the step of a `navigateTo` to a page of the ring shown runs in the effect as well
    test(`${callback} from a navigateTo to a page of the ring shown, reduced motion: the whole tree is gone`, async ({
      nav,
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await nav.goto('throw=1');
      await throwFrom(page, callback);
      await page.evaluate(() => window.__app.navigate('a/a3'));
      await expect(nav.frame).toHaveCount(0);
      expect(told(await nav.log, callback)).toBe(true);
      thrown(nav, callback, true);
    });

    test(`${callback} from the start request (a mount effect): the whole tree is gone`, async ({
      nav,
      page,
    }) => {
      await page.addInitScript((name) => {
        window.__throw = { [name]: true };
      }, callback);
      await page.goto(`${ORIGIN}/?throw=1&nav=a/a4`);
      await expect(nav.frame).toHaveCount(0);
      expect(told(await nav.log, callback)).toBe(true);
      thrown(nav, callback, true);
    });
  }

  test('onStep at the end of an open animation (a navigateTo to a page of the ring shown): the navigation goes on', async ({
    nav,
    page,
  }) => {
    await nav.goto('throw=1');
    await throwFrom(page, 'onStep');
    await page.evaluate(() => window.__app.navigate('a/a3'));
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(told(await nav.log, 'onStep')).toBe(true);
    thrown(nav, 'onStep', false);
    expect(await nav.log).toContain('open:a/a3');
  });

  test('onStep after a late "yes" of canLeave: the page still closes, the error is an unhandled rejection', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&throw=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await throwFrom(page, 'onStep');
    await nav.app('resolve');
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    await expect.poll(() => nav.log).toContain('rejection: Error: boom onStep');
    expect((await nav.log).filter((l) => l.startsWith('error:'))).toEqual([]);
    thrown(nav, 'onStep', false);
  });

  test('onStep after a "yes" that came while the wheel was hidden (<Activity>): it runs at the show in an effect, the whole tree is gone', async ({
    nav,
    page,
  }) => {
    // wave 182: unlike a late "yes" on a wheel that shows (above), which closes the page and only reports the error
    await nav.goto('activity=1&leave=1&throw=1&keys=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await page.evaluate(() => window.__app.setHidden(true));
    await expect.poll(() => page.evaluate(() => window.__activityCleanups)).toBeGreaterThan(0);
    await throwFrom(page, 'onStep');
    await nav.app('resolve');
    await nav.answered(1);
    await nav.quiet(5);
    expect(told(await nav.log, 'onStep')).toBe(false); // kept until the show
    await page.evaluate(() => window.__app.setHidden(false));
    await expect(nav.frame).toHaveCount(0);
    expect(told(await nav.log, 'onStep')).toBe(true);
    thrown(nav, 'onStep', true);
  });

  test('onShortcutsChange: the storage is written and the hub works', async ({ nav, page }) => {
    await nav.goto('throw=1&shortcuts=1');
    await throwFrom(page, 'onShortcutsChange');
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    expect(told(await nav.log, 'onShortcutsChange')).toBe(true);
    thrown(nav, 'onShortcutsChange', false);
    const stored = await page.evaluate(() => localStorage.getItem('e2e-shortcuts'));
    expect(stored).toContain('a/a3');
  });

  // Wave 162 (mutant: `current.current = merged` moved behind `change.current?.(merged)` in `set` of
  // useShortcuts.ts, green in `tsc`, `npm test` and the whole suite before): the callback throws after the shortcut
  // is kept in state and storage, but the ref the next tap reads must be updated before it is called. With the ref
  // stale the second tap finds no shortcut, assigns again and throws again instead of opening the page.
  test('onShortcutsChange that throws: the next tap on the hub opens the assigned page', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('throw=1&shortcuts=1');
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await throwFrom(page, 'onShortcutsChange');
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y); // assigns Avocado, the callback throws
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await page.clock.runFor(600); // past the 500 ms window in which a second tap is ignored
    await page.mouse.click(g.x, g.y); // the shortcut opens its page
    await page.clock.runFor(1000);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    expect((await nav.log).filter((l) => l.includes('boom onShortcutsChange'))).toHaveLength(1);
    thrown(nav, 'onShortcutsChange', false);
  });

  for (const how of ['canLeave', 'canLeaveReject'] as const) {
    test(`canLeave ${how === 'canLeave' ? 'that throws' : 'whose promise rejects'} counts as "no": the page stays, no unhandled rejection`, async ({
      nav,
      page,
    }) => {
      await nav.goto('leave=1&throw=1&start=a/a2');
      await throwFrom(page, how);
      await nav.entryReady();
      await page.goBack();
      await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
      await nav.quiet(10);
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Apricot');
      const log = await nav.log;
      expect(log.filter((l) => l.startsWith('rejection:'))).toEqual([]);
      expect(log.filter((l) => l.startsWith('error:'))).toEqual([]);
      // the wheel is still usable afterwards: with consent the page closes
      await throwFrom(page); // nothing throws any more
      await nav.app('setLeave', 'yes');
      await nav.entryReady();
      await page.goBack();
      await nav.expectOpen(false);
    });
  }
});

// Wave 83 (mutant `return openChange.current?.(openNode);` in WheelNav.tsx): an `onOpenChange` that hands
// back a Promise (every async function does) must not become the effect's cleanup. React's development
// build warns about a returned non-function, and the fixtures fail a test on any console message.
test.describe('onOpenChange that returns a Promise', () => {
  test('no React warning or console error on open, close and unmount', async ({ nav, page }) => {
    await nav.goto('openret=1&keys=1');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    await page.evaluate(() => window.__unmount());
    await expect(nav.wheel).toHaveCount(0);
    await nav.quiet(5);
    const told = (await nav.log).filter((l) => l.startsWith('open:'));
    expect(told.length).toBeGreaterThanOrEqual(3); // four are expected (null at the mount, the page, null at the close, the page); three at least are asked: the point is the quiet console, the count only shows that the callback ran
    expect(nav.problems).toEqual([]);
  });
});
