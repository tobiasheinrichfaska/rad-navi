// A navigateTo request that comes while a pointer gesture is running waits for its end (like for a
// transition), and a gesture that loses its view cannot leave a hold behind that kills the keys.
import { expect, finger, stampStart, test } from './fixtures.ts';
import type { Page } from '@playwright/test';

/**
 * A mouse press held at a point; `up` lets go 100 ms later as the page sees it (the events carry their own time
 * stamps, as a `stamped` finger's do), so it is a tap for the wheel however slow the machine is (`TAP_MS`, 500 ms).
 */
async function hold(page: Page, x: number, y: number): Promise<{ up: () => Promise<void> }> {
  const cdp = await page.context().newCDPSession(page);
  const start = await stampStart(page);
  const send = (type: 'mousePressed' | 'mouseReleased', at: number) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      clickCount: 1,
      timestamp: at / 1000,
    });
  await page.mouse.move(x, y);
  await send('mousePressed', start);
  return {
    up: async () => {
      await send('mouseReleased', start + 100);
      await cdp.detach();
    },
  };
}

test.describe('navigateTo during a pointer gesture', () => {
  test('a mouse held on a piece: the request waits, then wins over the tap; Esc still works', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    await nav.app('navigate', 'c/c3');
    await nav.quiet(); // long enough for a page transition: nothing happens while the mouse is down
    await nav.expectOpen(false);
    await page.mouse.up(); // the tap opens Avocado, then the request shows Cashew
    await expect(nav.sheet).toContainText('Page Cashew');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await page.keyboard.press('ArrowRight'); // the wheels answer keys too: no hold is left behind
    await expect.poll(() => nav.current()).not.toBe('Avocado');
  });

  test('a wheel dragged by the mouse: the request waits for the release', async ({ nav, page }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 40, y, { steps: 6 });
    await nav.app('navigate', 'c/c3');
    await page.mouse.move(g.midX + 65, y, { steps: 6 });
    await nav.quiet();
    await nav.expectOpen(false); // still being dragged
    await page.mouse.up();
    await expect(nav.sheet).toContainText('Page Cashew');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  test('a hub gear carried by the mouse: the request waits for the drop', async ({ nav, page }) => {
    await nav.goto('keys=1');
    const from = await nav.gearCentre('bottom');
    const g = await nav.geometry();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 120, g.contactY + 40, { steps: 8 });
    await nav.app('navigate', 'c/c3');
    await nav.quiet();
    await nav.expectOpen(false);
    await page.mouse.up(); // dropped on nothing
    await expect(nav.sheet).toContainText('Page Cashew');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  // Wave 72: `gestureEnded()` in `onPointerUp` of the wheel's svg. A tap that changes no state at all
  // (a hub whose tap only calls the app's `extraAction`, a touch on a turn zone with the page already
  // snapped) renders nothing by itself: the pointer-up renders on purpose, so that the request that
  // waited for the gesture runs. Without it the request would wait for the next unrelated render.
  test('a tap on a hub that only calls the extra action: the waiting request runs after it', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&extra=1');
    const from = await nav.gearCentre('bottom');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await nav.app('navigate', 'c/c3'); // waits: the hub is held
    await page.mouse.up(); // at once, so that it is a tap: the extra action runs, nothing else changes
    await expect(nav.sheet).toContainText('Page Cashew');
    expect((await nav.log).filter((l) => l === 'extra')).toHaveLength(1);
  });

  test('a touch on a turn zone that turns nothing: the waiting request runs after the lift', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.settled();
    const g = await nav.geometry();
    const f = await finger(page);
    await f.down({ x: g.midX, y: g.contactY - 100 }); // on the upper wheel, not on a hub or a piece
    await nav.app('navigate', 'c/c3'); // waits: the wheel is held
    await nav.quiet();
    await nav.expectOpen(false);
    await f.up(); // no move: the wheel stands on its page as before
    await expect(nav.sheet).toContainText('Page Cashew');
    await f.done();
  });

  test('a hold whose wheel is gone (the view changed under the mouse) does not kill Esc', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down(); // focuses the piece under it
    const t = await nav.now();
    await page.keyboard.press('Enter'); // the keyboard opens the page while the mouse is down
    await nav.expectOpen(true);
    await page.mouse.up(); // lands on the page: the wheel never sees it
    // The sheet is in the DOM from the start of the opening, but Esc is left alone while the
    // transition (`OPEN_MS`, 260 ms) runs: wait real time, not frames, so that it is over.
    await nav.untilElapsed(t, 700);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  test('a hold whose wheel is gone ends the gesture at once: the waiting request runs without a mouse-up', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down(); // the piece is held
    await nav.app('navigate', 'c/c3'); // waits for the gesture to end
    await nav.quiet();
    await nav.expectOpen(false);
    await page.keyboard.press('Enter'); // the keyboard opens Avocado under the held mouse
    // the wheel is gone, its hold is released and that render lets the request run, the mouse is still down
    await expect(nav.sheet).toContainText('Page Cashew');
    await page.mouse.up();
  });
});

// Wave 184: a hold whose way changes under it (the keyboard goes on while the mouse is down). From the wheel to a page the
// svg is gone; from a ring to a ring it stays, and the release came to it: the tap belonged to the ring that was left.
test.describe('a hold while the keyboard changes the way', () => {
  test('a hub held while Enter opens its page: after the release Esc and navigateTo still work', async ({
    nav,
    page,
  }) => {
    // the twin of "a hold whose wheel is gone (the view changed under the mouse) …" above: `hubs.release()` in the same effect
    await nav.goto('keys=1');
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y); // the empty hub takes Avocado
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', /Avocado/);
    await nav.untilElapsed(await nav.now(), 560); // the double-tap guard of the assigning tap is over
    await page.mouse.down();
    const t = await nav.now();
    await page.keyboard.press('Enter');
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.mouse.up(); // lands on the page: the hub never sees it
    await nav.untilElapsed(t, 700); // the opening (`OPEN_MS`, 260 ms) is over
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await nav.app('navigate', 'c/c3');
    await expect(nav.sheet).toContainText('Page Cashew');
  });

  test('a container held while Enter opens its ring: the release opens nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=c/box');
    await nav.settled();
    const g = await nav.geometry();
    const mouse = await hold(page, g.midX, g.contactY - 14); // on Box, and Box has the focus
    await page.keyboard.press('Enter');
    await nav.expectCurrent('Xigua');
    await mouse.up();
    await nav.quiet();
    await nav.expectOpen(false);
    await nav.expectCurrent('Xigua');
    expect((await nav.log).filter((l) => l.startsWith('page:'))).toEqual([]);
    await page.keyboard.press('ArrowRight'); // no hold is left behind
    await nav.expectCurrent('Xylo');
  });

  test('a container held while Enter opens its ring: a request does not wait for the release', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=c/box');
    await nav.settled();
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    await page.keyboard.press('Enter');
    await nav.expectCurrent('Xigua');
    await nav.app('navigate', 'a/a1');
    await expect(nav.sheet).toContainText('Page Apple'); // the mouse is still down
    await page.mouse.up();
  });

  test('a hub held while Enter opens the ring of its shortcut: the release does not assign the hub anew', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=c/box');
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y); // the empty hub takes Box
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', /Shortcut to Box/);
    await nav.untilElapsed(await nav.now(), 560);
    const mouse = await hold(page, at.x, at.y);
    await page.keyboard.press('Enter');
    await nav.expectCurrent('Xigua');
    await mouse.up();
    await nav.quiet();
    await page.keyboard.press('Escape');
    await nav.expectCurrent('Box');
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', /Shortcut to Box/);
  });
});

// Wave 60: a pointer that is cancelled or loses its capture in the middle of a gesture ends the gesture
// (`onPointerCancel` / `onLostPointerCapture` of `useGrip` and `useHubGrab`). The window has listeners
// for `pointercancel` as well, so the page stops the event at the document: only the handlers of the
// wheel's own svg (React's) are left to end the hold.
test.describe('a gesture that is cancelled or loses its pointer capture', () => {
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    test(`wheel drag, ${type} on the svg: the waiting request runs, the wheel is usable again`, async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1');
      // the window listens for `pointercancel` too: stop it at the document, so only the svg's own
      // handlers (React's) can end the hold
      await page.evaluate(() =>
        document.addEventListener('pointercancel', (e) => e.stopPropagation()),
      );
      const g = await nav.geometry();
      const y = g.contactY - 100;
      await page.mouse.move(g.midX, y);
      await page.mouse.down();
      await page.mouse.move(g.midX + 40, y, { steps: 6 });
      await nav.app('navigate', 'c/c3');
      await nav.quiet();
      await nav.expectOpen(false); // still held
      await nav.wheel.evaluate((svg, t) => {
        svg.dispatchEvent(
          new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', bubbles: true }),
        );
      }, type);
      await expect(nav.sheet).toContainText('Page Cashew'); // no mouse-up was needed
      await page.mouse.up();
      await page.keyboard.press('Escape');
      await nav.expectOpen(false);
      await nav.settled();
      // nothing hangs: a new drag turns the wheel as before
      const before = await nav.current();
      const g2 = await nav.geometry();
      await page.mouse.move(g2.midX, g2.contactY - 100);
      await page.mouse.down();
      await page.mouse.move(g2.midX + 100, g2.contactY - 100, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => nav.current()).not.toBe(before);
    });

    test(`hub gear carried, ${type} on the svg: the waiting request runs, the hub is usable again`, async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1');
      // the window listens for `pointercancel` too: stop it at the document, so only the svg's own
      // handlers (React's) can end the hold
      await page.evaluate(() =>
        document.addEventListener('pointercancel', (e) => e.stopPropagation()),
      );
      const from = await nav.gearCentre('bottom');
      const g = await nav.geometry();
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(g.midX + 120, g.contactY + 40, { steps: 8 });
      await nav.app('navigate', 'c/c3');
      await nav.quiet();
      await nav.expectOpen(false);
      await nav.wheel.evaluate((svg, t) => {
        svg.dispatchEvent(
          new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', bubbles: true }),
        );
      }, type);
      await expect(nav.sheet).toContainText('Page Cashew');
      await page.mouse.up();
      await page.keyboard.press('Escape');
      await nav.expectOpen(false);
      await nav.settled();
      // wave 154: nothing hangs, the hub works as before (the counterpart of the wheel drag above): the carried gear
      // dropped on the other hub takes the page at the contact (a hold that stayed would carry no copy)
      const name = await nav.current();
      await nav.dragHubTo('bottom', await nav.gearCentre('top'));
      await expect(page.locator('g[data-copy]')).toHaveCount(0);
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        `Shortcut to ${name} (lower hub)`,
      );
    });
  }
});

// Wave 180: the window's own end of a hold (`onIdle` of `useGrip` in `WheelNav.tsx`, the counterpart of the hub tests
// "hub held, window ..."): nothing has moved, the wheel stands on its page, so nothing else renders and only
// `gestureEnded()` lets the request run. The events go to the window, the svg never sees them. Wave 186: `pagehide` too, for
// a document that is left with the mouse down and shown again on Back (the test sends the event, it does not leave).
test.describe('a wheel held without a move whose hold the window ends', () => {
  for (const type of ['blur', 'pagehide', 'pointercancel'] as const) {
    test(`wheel held, window ${type}: the waiting request runs`, async ({ nav, page }) => {
      await nav.goto('keys=1');
      await nav.settled();
      const g = await nav.geometry();
      await page.mouse.move(g.midX, g.contactY - 14);
      await page.mouse.down();
      await nav.app('navigate', 'b/b1');
      await nav.quiet(20);
      await nav.expectOpen(false); // still held
      await page.evaluate((t) => {
        window.dispatchEvent(
          t === 'pointercancel' ? new PointerEvent(t, { pointerId: 1 }) : new Event(t),
        );
      }, type);
      await expect(nav.sheet).toContainText('Page Beet'); // no mouse-up was needed
      await page.mouse.up();
    });
  }
});

// Wave 72: `gestureEnded()` in each of the svg's three end handlers. A real mouse-up fires `pointerup`
// and then `lostpointercapture`, so either call alone is covered by the other; here each event comes
// alone (synthetic, on the svg) and ends a hold that moved nothing (a press on a turn zone with the page
// snapped: the wheel does not move, so no animation frame renders either). The request that waited must
// run on that one event.
test.describe('a gesture that ends without any change of state', () => {
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    test(`press on a turn zone, ${type} on the svg: the waiting request runs`, async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1');
      // the window listens for `pointercancel` too: stop it at the document, so only the svg's own
      // handlers (React's) can end the hold
      await page.evaluate(() =>
        document.addEventListener('pointercancel', (e) => e.stopPropagation()),
      );
      await nav.settled();
      const g = await nav.geometry();
      await page.mouse.move(g.midX, g.contactY - 100);
      await page.mouse.down();
      await nav.app('navigate', 'c/c3'); // waits: the wheel is held
      await nav.quiet();
      await nav.expectOpen(false);
      await nav.wheel.evaluate((svg, t) => {
        svg.dispatchEvent(
          new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', bubbles: true }),
        );
      }, type);
      await expect(nav.sheet).toContainText('Page Cashew');
      await page.mouse.up();
    });
  }
});

// Wave 116: the WINDOW ends a hub hold (a lost focus, since wave 186 also a document that is left, or a system cancel that never reaches the wheel's svg).
// Nothing else changes then, so only `onIdle` of the hub grab (`gestureEnded`) makes the render that lets a
// `navigateTo` request, which waited for the hold, run. The svg's own handlers are tested above.
test.describe('a hub hold that the window ends', () => {
  for (const type of ['blur', 'pagehide', 'pointercancel'] as const) {
    test(`hub held, window ${type}: the waiting request runs`, async ({ nav, page }) => {
      await nav.goto('keys=1');
      const from = await nav.gearCentre('bottom');
      await page.mouse.move(from.x, from.y);
      await page.mouse.down(); // the hub is held (no move: still a possible tap)
      await nav.app('navigate', 'c/c3'); // waits for the gesture to end
      await nav.quiet();
      await nav.expectOpen(false);
      // the window ends the hold; the svg never sees it
      await page.evaluate((t) => {
        if (t !== 'pointercancel') window.dispatchEvent(new Event(t));
        else
          window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true }));
      }, type);
      await expect(nav.sheet).toContainText('Page Cashew');
    });
  }
});
