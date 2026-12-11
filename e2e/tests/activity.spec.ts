// WheelNav inside `<Activity mode="hidden">` (React 19.2): hiding cleans every effect up, showing sets
// them up again, the state stays. A transition or a glide that was running at the hide must not stay
// open for good (the wheel would be locked); the history entry side is in back-gesture.spec.ts.
import { expect, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** `OPEN_MS` of `WheelNav.tsx`; `MARGIN`: how much earlier than its end the hide must land. */
const OPEN_MS = 260;
const MARGIN = 20;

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

for (const delay of [80, 180]) {
  test.describe(`<Activity> hidden ${delay} ms into a transition`, () => {
    test(`hide ${delay} ms after a tap, show: the page is open, Esc closes, the wheel is operable`, async ({
      nav,
      page,
    }) => {
      // precondition: the hide really lands inside the open transition (OPEN_MS, 260 ms). On a slow
      // machine the tap's round trip can eat the delay, so such an attempt is repeated on a fresh
      // page; only attempts that did not meet the precondition are repeated, never a failed check
      let hiddenAfter = Number.POSITIVE_INFINITY;
      for (let attempt = 0; attempt < 5 && hiddenAfter >= OPEN_MS - MARGIN; attempt++) {
        await nav.goto('activity=1&keys=1');
        await nav.settled();
        const g = await nav.geometry();
        const t0 = await nav.now();
        await page.mouse.click(g.midX, g.contactY - 14); // the open transition (260 ms) begins
        hiddenAfter = await page.evaluate(
          ([since, wait]) =>
            new Promise<number>((resolve) => {
              const step = () => {
                if (performance.now() - since < wait) return requestAnimationFrame(step);
                window.__app.setHidden(true); // in the same task as the time check
                resolve(performance.now() - since);
              };
              step();
            }),
          [t0, delay] as const,
        );
      }
      expect(hiddenAfter, 'the hide must land while the open transition still runs').toBeLessThan(
        OPEN_MS - MARGIN,
      );
      await nav.quiet(5);
      await setHidden(page, false);
      // the transition ended by itself: the page is open (the tap's effect), nothing is frozen
      await nav.expectOpen(true);
      await nav.entryReady();
      await page.keyboard.press('Escape');
      await nav.expectOpen(false);
      await expect(nav.marked).toHaveCount(1); // the wheel shows its mark again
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
    // the notch and the hide in one task: the glide (200 ms) cannot have ended before the cleanup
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
