// What a throwing app callback does to the wheel (wave 68; the README says it in the paragraph on
// callbacks). The harness callbacks throw from the moment the test sets `window.__throw`.
import type { Page } from '@playwright/test';
import { expect, test, type Nav } from './fixtures.ts';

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
