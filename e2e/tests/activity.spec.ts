// WheelNav inside `<Activity mode="hidden">` (React 19.2): hiding cleans every effect up, showing sets
// them up again, the state stays. A transition or a glide that was running at the hide must not stay
// open for good (the wheel would be locked); the history entry side is in back-gesture.spec.ts.
import { expect, ORIGIN, stepFrame, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** Is the ghost path of an opening or closing page drawn (the transition is running)? */
async function ghostShown(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [...document.querySelectorAll('svg.rn-wheel path[transform^="translate("]')].some((p) =>
      (p.getAttribute('style') ?? '').includes('pointer-events: none'),
    ),
  );
}

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => window.__app.setHidden(h), hidden);

/** The wheel answers again: a tap on the page at the contact opens it, Esc closes it. */
async function expectOperable(nav: Nav, page: Page): Promise<void> {
  await nav.settled();
  await nav.tapCurrent();
  await nav.expectOpen(true);
  await nav.entryReady();
  await page.keyboard.press('Escape');
  await nav.expectOpen(false);
  await nav.settled();
}

// Wave 129 (A-B1): this test used to hide `delay` ms after a real click on the wall clock and repeated the
// attempt when the round trip of the click ate the margin; under the load profile (`taskset -c 0`, three `yes`,
// `--workers=6`) it once failed (the hide landed at 374.9 ms, all five attempts missed the 240 ms window). Now the
// page's clock is paused and the test steps it frame by frame (`stepFrame`), so the hide lands after the same
// number of frames on every machine, and the precondition is read from the page (the ghost of the opening is
// still drawn) instead of timed.
for (const delay of [80, 180]) {
  test.describe(`<Activity> hidden ${delay} ms into a transition`, () => {
    test(`hide ${delay} ms after a tap, show: the page is open, Esc closes, the wheel is operable`, async ({
      nav,
      page,
    }) => {
      await page.clock.install({ time: 0 });
      await nav.goto('activity=1&keys=1');
      // relative to the clock as it stands: under CPU load the page may already be past 1000 ms
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000); // the first layout and its transitions are over
      const g = await nav.geometry();
      // `tapCurrent` waits for animation frames, which a paused clock never gives: a click of our own
      await page.mouse.click(g.midX, g.contactY - 14); // the open transition (260 ms) begins
      const frames = Math.floor(delay / 16);
      for (let i = 0; i < frames; i++) await stepFrame(page, 'Avocado');
      await page.clock.runFor(delay - frames * 16);
      // the precondition: the hide lands inside the open transition (OPEN_MS, 260 ms), its ghost is still drawn
      expect(
        await ghostShown(page),
        'the hide must land while the open transition still runs',
      ).toBe(true);
      await setHidden(page, true);
      await page.clock.runFor(100); // the hidden time
      await setHidden(page, false);
      await page.clock.runFor(3000);
      // the transition ended by itself: the page is open (the tap's effect), nothing is frozen
      await nav.expectOpen(true);
      await nav.entryReady();
      await page.keyboard.press('Escape');
      await page.clock.runFor(3000);
      await nav.expectOpen(false);
      await expect(nav.marked).toHaveCount(1); // the wheel shows its mark again
      await page.clock.resume(); // `expectOperable` waits for animation frames
      await expectOperable(nav, page);
    });
  });
}

test.describe('<Activity> hidden while a page closes', () => {
  test('Esc, hide 60 ms later, show: the wheel is back and operable', async ({ nav, page }) => {
    await nav.goto('activity=1&keys=1&start=b/b1');
    await nav.expectOpen(true);
    await nav.entryReady();
    const t0 = await nav.now();
    await page.keyboard.press('Escape');
    await nav.untilElapsed(t0, 60);
    await setHidden(page, true);
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.expectOpen(false);
    await expect(nav.marked).toHaveCount(1);
    await expectOperable(nav, page);
  });
});

test.describe('<Activity> hidden in the middle of a glide', () => {
  test('hide right after a mouse-wheel notch, show: the wheel settles on one page', async ({
    nav,
    page,
  }) => {
    // the reference: where the wheel stands after one notch without a hide
    const look = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('svg [transform]')]
          .map((el) => el.getAttribute('transform'))
          .join('|'),
      );
    await nav.goto('activity=1&keys=1');
    await nav.settled();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await nav.settled();
    const rest = await look();

    await nav.goto('activity=1&keys=1');
    await nav.settled();
    // the notch and the hide in one task: the glide (140 ms) cannot have ended before the cleanup
    await page.evaluate(
      ([x, y]) => {
        const svg = document.querySelector('svg.rn-wheel')!;
        svg.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 100,
            clientX: x!,
            clientY: y!,
            bubbles: true,
            cancelable: true,
          }),
        );
        window.__app.setHidden(true);
      },
      [g.midX + 100, g.contactY - 100],
    );
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.expectCurrent('Apricot');
    await nav.settled();
    expect(await look()).toBe(rest);
    await expectOperable(nav, page);
  });
});

// A shortcut set at runtime is state of the wheel: hiding and showing it again must not lose it (the
// effect of `useShortcuts` runs again at the show with an unchanged key).
for (const query of ['activity=1&keys=1', 'activity=1&keys=1&shortcuts=1']) {
  test.describe(`<Activity> hide and show, ${query}`, () => {
    test('a shortcut set with Shift+Enter on the lower hub survives', async ({ nav, page }) => {
      await nav.goto(query);
      await nav.settled();
      const hub = nav.hub('bottom');
      await expect(hub).toHaveAttribute('aria-label', 'Set shortcut to Avocado (lower hub)');
      await hub.focus();
      await page.keyboard.press('Shift+Enter');
      await expect(hub).toHaveAttribute('aria-label', 'Shortcut to Avocado (lower hub)');
      await setHidden(page, true);
      await nav.quiet(5);
      await setHidden(page, false);
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
      await nav.settled();
      // and it still works: a tap on the hub opens the page
      const g = await nav.gearCentre('bottom');
      await page.mouse.click(g.x, g.y);
      await nav.expectOpen(true);
    });
  });
}

test.describe('<Activity> hide and show: onOpenChange', () => {
  test('the same open page is not reported again at the show', async ({ nav, page }) => {
    await nav.goto('activity=1&keys=1&start=b/b1');
    await nav.expectOpen(true);
    await nav.entryReady();
    const before = (await nav.log).filter((l) => l.startsWith('open:'));
    expect(before).toEqual(['open:b/b1']);
    await setHidden(page, true);
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.expectOpen(true);
    expect((await nav.log).filter((l) => l.startsWith('open:'))).toEqual(before);
    // a real change is still reported
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    expect((await nav.log).filter((l) => l.startsWith('open:'))).toEqual([
      'open:b/b1',
      'open:null',
    ]);
  });

  test('on mount the wheel reports null once, and not again at a show', async ({ nav, page }) => {
    await nav.goto('activity=1&keys=1');
    await nav.settled();
    await setHidden(page, true);
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.settled();
    expect((await nav.log).filter((l) => l.startsWith('open:'))).toEqual(['open:null']);
  });
});

/**
 * Loads the harness with the wheel hidden: `nav.goto` waits for the (not visible) frame, so not that one.
 * The content of an Activity that starts hidden renders at a low priority, after `window.__app` exists and
 * after an animation frame, and on a slow CPU much later. A `navigateTo` made before that is the first
 * render's own request (the start), not a later one. So this waits until the frame's DOM is committed
 * (attached, not visible), which is the first render having happened.
 */
async function gotoHidden(page: Page, query: string): Promise<void> {
  await page.goto(`${ORIGIN}/?${query}`);
  await page.waitForFunction(() => typeof window.__app !== 'undefined');
  await page.locator('[role="region"][aria-label="Navigation"]').waitFor({ state: 'attached' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(0))));
}

// Wave 63: WheelNav mounted inside an <Activity> that is hidden from the first render. Its effects run at
// the first show only; the request of the first render was applied as the start, a later one is a new request.
for (const strict of ['', '&strict=1']) {
  test.describe(`<Activity> hidden from the first render${strict ? ' (StrictMode)' : ''}`, () => {
    test('a later navigateTo (new nonce) is carried out at the show, not dropped as the first request', async ({
      nav,
      page,
    }) => {
      await gotoHidden(page, `activity=1&hidden0=1&nav=a/a4${strict}`);
      await nav.quiet(5);
      await page.evaluate(() => window.__app.navigate('a/a3')); // nonce 2, still hidden
      await nav.quiet(5);
      await setHidden(page, false);
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Avocado');
      // the request of the first render is not carried out twice (applied as the start), a3 is the end result
      expect((await nav.log).filter((l) => l.startsWith('open:'))).not.toContain('open:null');
      expect(await nav.log).toContain('open:a/a3');
      await nav.quiet(10);
      await expect(nav.sheet).toContainText('Page Avocado');
      // each page was told once: the first render's request is not applied again at the show
      const log = await nav.log;
      expect(log.filter((l) => l === 'page:a4')).toHaveLength(1);
      expect(log.filter((l) => l === 'page:a3')).toHaveLength(1);
    });

    test('a later navigateTo at the show asks canLeave about the page the first request opened', async ({
      nav,
      page,
    }) => {
      await gotoHidden(page, `activity=1&hidden0=1&leave=1&nav=a/a4${strict}`);
      await nav.app('setLeave', 'no');
      await page.evaluate(() => window.__app.navigate('a/a3'));
      await setHidden(page, false);
      await expect.poll(() => nav.leaveCalls).toEqual(['a/a4>a/a3']);
      await nav.quiet(10);
      await expect(nav.sheet).toContainText('Page Almond'); // the app said no
    });

    test('control: only the request of the first render, then show: that page, once', async ({
      nav,
      page,
    }) => {
      await gotoHidden(page, `activity=1&hidden0=1&nav=a/a4${strict}`);
      await setHidden(page, false);
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Almond');
      await nav.quiet(5);
      expect((await nav.log).filter((l) => l === 'page:a4')).toHaveLength(1);
    });

    test('control: no request on the first render, a later one at the show is carried out', async ({
      nav,
      page,
    }) => {
      await gotoHidden(page, `activity=1&hidden0=1&start=a/a2${strict}`);
      await page.evaluate(() => window.__app.navigate('a/a3'));
      await setHidden(page, false);
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Avocado');
    });
  });
}

// Wave 63: `FadeIn` (the page's fade-in) ran again at every show of the <Activity>: React sets all effects up
// again, so the page that had been open all along faded in once more.
test.describe('<Activity> hide and show: the page does not fade in again', () => {
  /** Counts the calls of `Element.prototype.animate` in `window.__animateCalls`. */
  const spyOnAnimate = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __animateCalls: number };
      w.__animateCalls = 0;
      const original = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<typeof original>) {
        w.__animateCalls++;
        return original.apply(this, args);
      };
    });
  const animateCalls = (page: Page) =>
    page.evaluate(() => (window as unknown as { __animateCalls: number }).__animateCalls);

  test('an open page fades in once, not again after a hide and show', async ({ nav, page }) => {
    await spyOnAnimate(page);
    await nav.goto('activity=1&start=a/a2');
    await nav.expectOpen(true);
    const before = await animateCalls(page);
    expect(before, 'the page faded in when it appeared').toBeGreaterThanOrEqual(1);
    await setHidden(page, true);
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.quiet(5);
    await expect(nav.sheet).toContainText('Page Apricot');
    expect(await animateCalls(page)).toBe(before);
  });

  test('a page that opens after a show still fades in', async ({ nav, page }) => {
    await spyOnAnimate(page);
    await nav.goto('activity=1&keys=1&start=a/a2');
    await nav.expectOpen(true);
    await setHidden(page, true);
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.quiet(5);
    await nav.entryReady(); // the back-gesture hook and the keys listen again before Esc
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    const before = await animateCalls(page);
    await nav.settled();
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await animateCalls(page)).toBeGreaterThan(before);
  });
});
