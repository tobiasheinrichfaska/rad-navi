import type { Page } from '@playwright/test';
import { expect, finger, test, touchDrag, type Nav } from './fixtures.ts';

declare global {
  interface Window {
    __popstates: number[];
  }
}

/** Where the rings and gears stand: the `transform` attributes inside the svg, as one string. */
const rings = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('svg [transform]')]
      .map((el) => el.getAttribute('transform'))
      .join('|'),
  );

/**
 * The page on a paused `page.clock` at rest on Avocado: what the page reads as time (event stamps, frames, the
 * glides) is what the test lets the clock run, whatever the load of the machine.
 */
async function pausedOnAvocado(nav: Nav, page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await nav.goto();
  // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000); // the first layout and its transitions are over
  await nav.expectCurrent('Avocado');
}

test.describe('turning with the mouse', () => {
  // A drag that ends in a rest is decided by the place alone: the wheel settles on the nearest page.
  // (A drag that is let go while still moving is thrown on by its speed, which depends on the timing
  // of the events and so on the load of the machine: not a thing to assert on from outside. The
  // rest is the documented rule `throwOff`, no run-on after a rest.) One page is about 138 px of
  // drag at this height, so 100 px is 0.72 of a page, 160 px is about 1.2 pages and 40 px is 0.3 of a page.
  test('dragging the upper wheel by more than half a page settles on the neighbour page', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 100, y, { steps: 12 });
    await nav.quiet(30); // the finger rests: nothing is thrown
    await page.mouse.up();
    await nav.expectCurrent('Apricot'); // dragged to the right: the page before
    await nav.expectOpen(false); // a drag is not a tap
    await page.mouse.move(g.midX + 80, y);
    await page.mouse.down();
    await page.mouse.move(g.midX - 80, y, { steps: 12 });
    await nav.quiet(30);
    await page.mouse.up();
    await nav.expectCurrent('Avocado'); // about 1.2 pages the other way: one page on
    await nav.expectOpen(false);
  });

  // A tap is a short touch that did not move (`!far && dt < TAP_MS`): a long hold on the current page is
  // none, and neither is a quick drag that ends on the piece it started on.
  test('holding the current page for 700 ms without moving does not open it', async ({
    nav,
    page,
  }) => {
    // wave 142: the touch time is what the page reads from the event stamps. On the real clock the test took
    // its start time before the press and waited until 700 ms after it, so a press that arrived more than
    // 200 ms late (a loaded machine; one failure in 2560 runs) was held for less than `TAP_MS` (500 ms) and
    // opened the page. On a paused `page.clock` the press and the release are exactly 700 ms apart.
    await pausedOnAvocado(nav, page);
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    await page.clock.runFor(700);
    await page.mouse.up();
    await page.clock.runFor(400); // longer than the 260 ms transition that a tap would start
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado');
    await page.mouse.click(g.midX, g.contactY - 14); // control: a quick click on the same spot opens it
    await page.clock.runFor(400);
    await nav.expectOpen(true);
  });

  test('a quick drag of 60 px in two steps that ends on the same piece turns, it does not open', async ({
    nav,
    page,
  }) => {
    await pausedOnAvocado(nav, page);
    const g = await nav.geometry();
    const y = g.contactY - 14;
    await page.mouse.move(g.midX, y);
    const before = await rings(page);
    await page.mouse.down();
    await page.mouse.move(g.midX + 60, y, { steps: 2 });
    // the wheel follows the finger while it is down (the page's time stands still, so the whole drag is
    // 0 ms of touch time: far, and quick enough for a tap if distance did not count)
    await expect.poll(() => rings(page)).not.toBe(before);
    await page.mouse.up();
    await page.clock.runFor(400); // a settle is 160 ms: no run-on without time between the moves
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado'); // 60 px is 0.43 of a page: back to the page it began on
  });

  test('a drag of less than half a page that rests springs back', async ({ nav, page }) => {
    await pausedOnAvocado(nav, page);
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX, y);
    const before = await rings(page);
    await page.mouse.down();
    await page.mouse.move(g.midX + 40, y, { steps: 12 });
    await expect.poll(() => rings(page)).not.toBe(before); // first it moved ...
    await page.clock.runFor(200); // ... then the finger rests (the page reads speed from the last 100 ms)
    await page.mouse.up();
    await page.clock.runFor(400); // long enough for a settle (160 ms)
    await nav.expectCurrent('Avocado'); // ... and it came back
    await nav.expectOpen(false);
  });

  test('a short press with a wobble of 3 px, below the slop, is a tap (opens)', async ({
    nav,
    page,
  }) => {
    // The press without any movement is a tap too: `tapCurrent` (a plain click) opens the page in a
    // large part of this suite. A tap lasts less than `TAP_MS` (500 ms) of touch time, and on the real clock
    // the five round trips of down, three moves and up took longer than that under load (wave 138: the
    // page's own time stamps measured 503, 621 and 690 ms in 3 of 80 runs, and exactly those runs did not
    // open). On a paused `page.clock` the time stamps stand still between clock steps, so the touch is 0 ms
    // whatever the machine does and only the wobble is under test (`TAP_SLOP` 8 as 2 or `far` as `true` is red).
    await pausedOnAvocado(nav, page);
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    await page.mouse.move(g.midX + 3, g.contactY - 14, { steps: 3 });
    await page.mouse.up();
    await page.clock.runFor(400); // the page opens at the end of its 260 ms transition
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a wobble of 3 px on a piece does not turn the wheel while the finger is down (below the tap slop)', async ({
    nav,
    page,
  }) => {
    // wave 85 (from the wave 84 test): `if (g.far)` as `if (true)`. No tap is expected here, so the
    // measurement between down and up costs nothing; the press is simply let go afterwards.
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    const before = await rings(page);
    await page.mouse.down();
    await page.mouse.move(g.midX + 3, g.contactY - 14, { steps: 3 });
    await nav.quiet(5);
    expect(await rings(page)).toBe(before);
    await page.mouse.up();
  });

  test('a move of 1 px on a piece does not turn the wheel (below the 8 px tap slop)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX + 60, y);
    const before = await rings(page);
    await page.mouse.down();
    await page.mouse.move(g.midX + 60, y + 1);
    await nav.quiet(5);
    expect(await rings(page)).toBe(before);
    // and from 8 px on it does (the control: the comparison above can tell a turn)
    await page.mouse.move(g.midX + 60, y + 30, { steps: 4 });
    await nav.quiet(5);
    expect(await rings(page)).not.toBe(before);
    await page.mouse.up();
  });

  test('a move of 1 px on a turn zone does not turn the wheel, 2 px does (`TURN_SLOP`)', async ({
    nav,
    page,
  }) => {
    // wave 85: only the unit tests of `gesture` held the 2 px (TURN_SLOP 2 → 0.5, 1 or 3 survived). The
    // point is between the hub and the ring of the pieces of the upper wheel, as in `glide-duration.spec.ts`;
    // whole pixels, so that the distance from pointer-down is exactly 1 and 2 px.
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const rTop = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-top-r')));
    const x = Math.round(g.midX);
    const y = Math.round(g.top_.y + (g.top_.hubR + rTop * 0.42) / 2);
    await page.mouse.move(x, y);
    const before = await rings(page);
    await page.mouse.down();
    await page.mouse.move(x + 1, y);
    await nav.quiet(5);
    expect(await rings(page)).toBe(before);
    await page.mouse.move(x + 2, y); // exactly 2 px from pointer-down: the wheel follows
    await nav.quiet(5);
    expect(await rings(page)).not.toBe(before);
    await page.mouse.up();
  });

  test('tapping a piece of the lower wheel brings that area to the contact', async ({ nav }) => {
    await nav.goto();
    await nav.clickPiece('Beta');
    await nav.settled();
    await expect
      .poll(async () => ['Beet', 'Anchors', 'Details', 'Bean'].includes(await nav.current()))
      .toBe(true);
    await nav.expectOpen(false);
  });
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('a tap with the finger opens a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.touchscreen.tap(g.midX, g.contactY - 14);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a finger drag on the wheel turns it and settles on a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await touchDrag(page, { x: g.midX, y }, { x: g.midX + 100, y }, { restFrames: 30 });
    await nav.expectCurrent('Apricot'); // more than half a page and at rest: the nearest page
    await nav.expectOpen(false);
  });

  test('swipe on an open page: left = next page, right = previous, no new history entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    const index = await nav.entryIndex;
    // One swipe, then a check that the page is the expected one, still open, and that the browser's
    // own history swipe (a right swipe is "back" for it in a full Chromium) did not pop the entry:
    // on a failure the app's log and the popstate events say what happened instead.
    const swipeTo = async (from: number, to: number, expected: string): Promise<void> => {
      // `quick` (wave 138): the touch lasts 10 ms per event as the page sees it. On the real clock a swipe is
      // refused when it lasts more than 800 ms (`swipe` in `ring.ts`), and under load it did: touch times of
      // 890, 915 and 951 ms were measured, each time the second swipe was ignored (no `step` in the log); a
      // swipe has no transition lock (`change` in `position.ts`), so this was never about the frame count below
      await touchDrag(page, { x: from, y: 300 }, { x: to, y: 300 }, { quick: true });
      await nav.quiet(19); // the new page has been drawn; a stray history step would show by now
      try {
        await expect(nav.sheet).toContainText(`Page ${expected}`);
        expect(await nav.entryIndex, 'no history step').toBe(index);
      } catch (error) {
        const log = await nav.log;
        const pops = await page.evaluate(() => window.__popstates);
        throw new Error(
          `after the swipe to ${expected}: log ${JSON.stringify(log)}, popstate ${JSON.stringify(pops)}, entry ${await nav.entryIndex} (was ${index})\n${String(error)}`,
        );
      }
    };
    await page.evaluate(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    await swipeTo(320, 120, 'Avocado');
    await swipeTo(120, 320, 'Apricot');
    await swipeTo(120, 320, 'Apple');
    // the area ends here: another swipe in the same direction does nothing (no wrap around)
    await swipeTo(120, 320, 'Apple');
    // one Back still closes the page
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('a right swipe on the first page of an area leaves the page open (no browser history swipe)', async ({
    nav,
    page,
  }) => {
    // A full Chromium takes a rightward touch drag for "back" (overscroll history navigation) unless
    // the page claims the horizontal pan (`touch-action: pan-y` on the swipe area and on the scrollers
    // inside it); that closed the
    // page through `popstate` and made the swipe test above fail on that browser build.
    await nav.goto('start=a/a1');
    await nav.expectOpen(true);
    const index = await nav.entryIndex;
    await page.evaluate(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    for (let i = 0; i < 3; i++) {
      await touchDrag(page, { x: 100, y: 300 }, { x: 340, y: 300 });
      await nav.quiet(19);
    }
    await expect(nav.sheet).toContainText('Page Apple');
    expect(await page.evaluate(() => window.__popstates)).toEqual([]);
    expect(await nav.entryIndex).toBe(index);
  });

  // wave 92: `start.current = null;` in `SwipeArea.onTouchEnd` (`WheelNav.tsx`). A swipe with no page to go to (right swipe
  // on the first page) must not leave its start behind: a `touchend` without a `touchstart` of its own (a finger that
  // began outside the swipe area, a lost `touchstart`) would be measured against it and turn the page. The events are
  // synthetic and sent in one task, so no timer and no frame lies between them (the swipe limit is 800 ms).
  test('a touchend without its own touchstart is no swipe, even right after a swipe that had no page to go to', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a1');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple');
    await page.evaluate(() => {
      const el = document.querySelector('[data-page-scroll]');
      if (!el) throw new Error('no page scroll box');
      const touch = (x: number) =>
        new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 });
      const fire = (type: 'touchstart' | 'touchend', x: number) => {
        const t = touch(x);
        el.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === 'touchstart' ? [t] : [],
            targetTouches: type === 'touchstart' ? [t] : [],
            changedTouches: [t],
          }),
        );
      };
      fire('touchstart', 200);
      fire('touchend', 300); // 100 px to the right: the page before Apple, there is none
      fire('touchend', 100); // alone: 100 px to the left of the old start would be the next page
    });
    await nav.quiet(19);
    await expect(nav.sheet).toContainText('Page Apple');
    // control: the same synthetic events as a swipe with its own touchstart do page (the mutant is not a broken helper)
    await page.evaluate(() => {
      const el = document.querySelector('[data-page-scroll]')!;
      const fire = (type: 'touchstart' | 'touchend', x: number) => {
        const t = new Touch({ identifier: 2, target: el, clientX: x, clientY: 300 });
        el.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === 'touchstart' ? [t] : [],
            targetTouches: type === 'touchstart' ? [t] : [],
            changedTouches: [t],
          }),
        );
      };
      fire('touchstart', 200);
      fire('touchend', 100);
    });
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a right swipe that starts on the neighbour row (outside the scrollers) is no browser history swipe', async ({
    nav,
    page,
  }) => {
    // The row of neighbour buttons sits inside the swipe area but outside the page scroller and the
    // placeholder: only the swipe area's own `touch-action: pan-y` claims the horizontal pan there.
    // In a full Chromium (PLAYWRIGHT_CHROMIUM_PATH) without it the drag is "back" and closes the page.
    await nav.goto('start=a/a1');
    await nav.expectOpen(true);
    const index = await nav.entryIndex;
    const box = await page.locator('.rn-neighbour').first().boundingBox();
    if (!box) throw new Error('no neighbour row');
    const y = Math.round(box.y + box.height / 2);
    await page.evaluate(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    for (let i = 0; i < 3; i++) {
      await touchDrag(page, { x: 100, y }, { x: 340, y });
      await nav.quiet(19);
    }
    await expect(nav.sheet).toContainText('Page Apple');
    expect(await page.evaluate(() => window.__popstates)).toEqual([]);
    expect(await nav.entryIndex).toBe(index);
  });

  test('the same on the placeholder of a page without app content', async ({ nav, page }) => {
    await nav.goto('noreal=1&start=a/a1');
    await nav.entryReady();
    const index = await nav.entryIndex;
    await page.evaluate(() => {
      window.__popstates = [];
      window.addEventListener('popstate', () => window.__popstates.push(performance.now()));
    });
    for (let i = 0; i < 3; i++) {
      await touchDrag(page, { x: 100, y: 300 }, { x: 340, y: 300 });
      await nav.quiet(19);
    }
    await expect(page.locator('[data-placeholder]')).toContainText('Apple');
    // wave 80: the computed value itself (a scroll container does not inherit the swipe area's claim;
    // `touchAction: ''` on the placeholder leaves `auto`, which the page's own pan would take)
    await expect(page.locator('[data-placeholder]')).toHaveCSS('touch-action', 'pan-y pinch-zoom');
    expect(await page.evaluate(() => window.__popstates)).toEqual([]);
    expect(await nav.entryIndex).toBe(index);
  });

  test('a mostly vertical or short drag is no swipe', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    await touchDrag(page, { x: 250, y: 200 }, { x: 150, y: 400 }); // more down than sideways
    await touchDrag(page, { x: 250, y: 300 }, { x: 220, y: 300 }); // 30 px only
    await nav.quiet(19);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  // wave 180: `swipe(dx, dy, ms)` in `SwipeArea` with the last two arguments exchanged. The touches of the tests above
  // last less than half as many ms as they are long, so the duration passed for a small `dy`. The stamps are the
  // test's own (`quick`): 10 ms per event, `restMs` on top.
  test('a swipe of 200 px that takes 300 ms changes the page', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    await touchDrag(
      page,
      { x: 300, y: 300 },
      { x: 100, y: 300 },
      { steps: 8, quick: true, restMs: 210 }, // 9 events after the first: 90 ms, and 210 ms at rest
    );
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a quick slanted drag, 100 px sideways and 200 px down, is no swipe', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    await touchDrag(page, { x: 250, y: 200 }, { x: 150, y: 400 }, { steps: 2, quick: true }); // 30 ms
    await nav.quiet(19);
    await expect(nav.sheet).toContainText('Page Apricot');
    // the same touch without the way down is one
    await touchDrag(page, { x: 250, y: 200 }, { x: 150, y: 200 }, { steps: 2, quick: true });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('the neighbour buttons beside the open page change it too', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.getByRole('button', { name: 'Previous page: Apricot' }).click();
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  // wave 82: `key={here.node.id}` on the `SwipeArea` in `WheelNav.tsx`: every page gets a fresh swipe area
  // (a fresh `FadeIn`, a fresh touch start). Without the key (a) the page no longer fades in and (b) a touch
  // that began on the page before still counts at the next one.
  test('a page change by a neighbour button fades the new page in (one `animate` call)', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1');
    await nav.expectOpen(true);
    await page.evaluate(() => {
      const w = window as unknown as { __animateCalls: number };
      w.__animateCalls = 0;
      const original = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<typeof original>) {
        w.__animateCalls++;
        return original.apply(this, args);
      };
    });
    const calls = () =>
      page.evaluate(() => (window as unknown as { __animateCalls: number }).__animateCalls);
    expect(await calls()).toBe(0);
    await page.getByRole('button', { name: /^Next page: / }).click();
    await expect(nav.sheet).toContainText('Anchors page');
    await expect.poll(calls).toBe(1);
  });

  test('a touch that began on one page does not carry over to the next page that a key opens', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b1&keys=1');
    await nav.expectOpen(true);
    const finger1 = await finger(page);
    await finger1.down({ x: 320, y: 300 });
    await finger1.move({ x: 295, y: 300 });
    await finger1.move({ x: 270, y: 300 }); // 50 px of a swipe that needs 60
    await page.keyboard.press('ArrowRight'); // Beet to Anchors, the finger is still down
    await expect(nav.sheet).toContainText('Anchors page');
    await finger1.move({ x: 200, y: 300 });
    await finger1.move({ x: 120, y: 300 }); // 200 px in all: far enough, quick enough
    await finger1.up();
    await finger1.done();
    await nav.quiet(25);
    // the swipe that began on Beet is not a swipe on Anchors: no second change (to Details)
    expect((await nav.log).filter((l) => l.startsWith('open:'))).toEqual([
      'open:b/b1',
      'open:b/b2',
    ]);
    await expect(nav.sheet).toContainText('Anchors page');
  });
});

// Wave 210: one finger moves a page that is zoomed in with two; that is no swipe to the page beside it.
test('no swipe changes the page while it is zoomed in with two fingers, afterwards it does again', async ({
  nav,
  page,
}) => {
  await nav.goto('start=a/a2');
  await nav.expectOpen(true);
  const cdp = await page.context().newCDPSession(page);
  const zoom = async (pageScaleFactor: number) => {
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor });
    await expect
      .poll(() => page.evaluate(() => window.visualViewport!.scale))
      .toBeCloseTo(pageScaleFactor, 2);
  };
  const swipe = async (expected: string) => {
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true });
    await nav.quiet(19);
    await expect(nav.sheet).toContainText(`Page ${expected}`);
  };
  await zoom(1.5);
  await swipe('Apricot');
  // wave 212: a tenth counts as zoomed in, what a pinch leaves when it goes back to 1 does not
  await zoom(1.1);
  await swipe('Apricot');
  await zoom(1.005);
  await swipe('Avocado');
  await zoom(1);
  await cdp.detach();
});

// Wave 212: the second finger of a pinch may be on the path bar, where the page does not hear it.
for (const [second, y] of [
  ['the path bar', 20],
  ['the page', 180],
] as const)
  test(`two fingers that zoom out, the second one on ${second}, are no swipe`, async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
    const scale = () => page.evaluate(() => window.visualViewport!.scale);
    await expect.poll(scale).toBeCloseTo(1.5, 2);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', way = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [
                { x: 60 + 100 * way, y: 100 + 20 * way, id: 0 },
                { x: 230 - 20 * way, y: y + 10 * way, id: 1 },
              ],
      });
    await send('touchStart');
    for (let i = 1; i <= 10; i++) await send('touchMove', i / 10);
    await expect.poll(scale).toBeCloseTo(1, 2); // before the fingers are lifted
    await send('touchEnd');
    await cdp.detach();
    await nav.quiet(19);
    await expect(nav.sheet).toContainText('Page Apricot');
    // one finger swipes as before
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

// Test DOMs and old browsers: nobody can tell whether the page is zoomed in, so a swipe counts.
test('without `visualViewport` a swipe changes the page', async ({ nav, page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'visualViewport', { value: undefined }),
  );
  await nav.goto('start=a/a2');
  await nav.expectOpen(true);
  await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true });
  await expect(nav.sheet).toContainText('Page Avocado');
});
