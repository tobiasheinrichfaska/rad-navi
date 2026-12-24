import { expect, stepFrame, test, type Nav } from './fixtures.ts';

declare global {
  interface Window {
    __wheelStamps: number[];
    __wheelPrevented: boolean[];
  }
}

/** Records whether the page's wheel handler took each wheel event (preventDefault). */
async function recordPrevented(nav: Nav): Promise<void> {
  await nav.page.evaluate(() => {
    window.__wheelPrevented = [];
    window.addEventListener('wheel', (e) => window.__wheelPrevented.push(e.defaultPrevented));
  });
}

test.describe('mouse wheel', () => {
  test('the very first notch after the load turns exactly one page', async ({ nav, page }) => {
    // regression: a notch within 250 ms of the load used to count as a follow-up of an earlier one
    await page.goto('http://harness.test/');
    await nav.frame.waitFor();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
  });

  test('upper wheel: down on the right half turns back one page, on the left half forward', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.expectCurrent('Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apple');
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await page.mouse.wheel(0, -100); // up on the left half: the other way
    await nav.expectCurrent('Apple');
  });

  test('with the wheel area shifted sideways the direction follows the pointer relative to the wheel', async ({
    nav,
    page,
  }) => {
    // wave 82: `e.clientX - box.left` in `onMouseWheel` (the zone and `dx`), as `+` for each: a navigation that is
    // offset from the left edge of the window (a safe-area inset, an app margin) reads the pointer on the wrong
    // side of the middle line. 100 px of padding on the region moves the wheel area to x 100.
    await nav.goto();
    await page.addStyleTag({
      content: '[role="region"] { padding-left: 100px !important; }',
    });
    await expect.poll(async () => (await nav.geometry()).left).toBe(100);
    await nav.settled();
    await nav.expectCurrent('Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 60, g.contactY - 100); // right of the middle: down turns back one page
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await nav.settled();
    await page.mouse.move(g.midX - 60, g.contactY - 100); // left of the middle: down turns on
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Avocado');
  });

  // wave 92: the dependency list of the wheel listener's effect in `WheelNav.tsx` (`[hasMouse, here.type]`). The
  // listener sits on the area element, which exists only in the wheel view; without `here.type` the effect does not run
  // again when a page is closed, and the listener stays on the removed element: the mouse wheel is dead from then on.
  test('the mouse wheel still turns after a page was opened and closed', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await nav.settled();
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    const after = await nav.geometry();
    await page.mouse.move(after.midX + 100, after.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apple');
  });

  // wave 82: the guard `transition || hubs.held() || grip.busy()` of `onMouseWheel` in `WheelNav.tsx` (until now only a
  // source regex): a notch while a wheel is held, a hub is carried or a page opens must not turn the wheel. Each of
  // the three alone removed from the guard is red (Avocado turns to Apricot).
  test('a notch while the mouse holds the wheel turns nothing', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX + 100, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 104, y); // a turn of a few pixels, the hold goes on
    await nav.quiet(5);
    await page.mouse.wheel(0, 100);
    await nav.quiet(40); // a glide takes about 10 frames
    await nav.expectCurrent('Avocado');
    await page.mouse.up();
    await nav.expectCurrent('Avocado');
    await nav.expectOpen(false);
  });

  test('a notch while a hub gear is carried turns nothing', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    const from = await nav.gearCentre('bottom');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 100, g.contactY - 100, { steps: 10 });
    await nav.quiet(5);
    await page.mouse.wheel(0, 100);
    await nav.quiet(40);
    await nav.expectCurrent('Avocado');
    await page.mouse.up(); // dropped on nothing: nothing happens
    await nav.quiet(5);
    await nav.expectCurrent('Avocado');
    await nav.expectOpen(false);
  });

  test('a notch while a page is opening turns nothing: closed again, the wheel stands where it did', async ({
    nav,
    page,
  }) => {
    // the clock is the test's own (`page.clock`, paused): the opening transition is still running at the notch
    await page.clock.install({ time: 0 });
    await nav.goto();
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const g = await nav.geometry();
    await page.mouse.click(g.midX, g.contactY - 14); // a tap on the page at the contact: it opens
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await page.clock.runFor(3000);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    await page.goBack();
    await page.clock.runFor(3000);
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado');
  });

  test('one notch is one page, whatever its size (100 or 120)', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 120);
    await nav.expectCurrent('Almond');
    await nav.settled();
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Beet'); // the next area's first page
  });

  test('one event of 300 px turns three pages, not one', async ({ nav, page }) => {
    // wave 70: `target === wheel.snap(base)` in `onMouseWheel` (a mutant that adds a page whenever the
    // target differs from the page the wheel stands on would land on Almond)
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 300);
    await nav.expectCurrent('Anchors'); // Avocado, Almond, Beet, Anchors
  });

  test('small touchpad deltas add up to a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    // Wave 72: let the page get older than the 400 ms pause first. `restAfter` compares an event's
    // `timeStamp` (time since the page started) with the time of the previous wheel event, which
    // starts at 0: within 400 ms of the load a missing `w.seen = e.timeStamp` goes unnoticed, since
    // the "pause" has not yet passed; later it drops the leftover at every event and nothing adds up.
    await nav.untilElapsed(0, 500);
    // The four events are dispatched in one go inside the page: their timestamps lie microseconds
    // apart, so the 400 ms pause that drops the leftover (WHEEL_PAUSE_MS) cannot come in between,
    // however loaded the machine is. Nothing is waited for to "not happen": the answer to each event
    // (taken by the wheel or not) is read from the event itself.
    const taken = await page.evaluate(
      ({ x, y }) => {
        const target = document.querySelector('svg.rn-wheel') as Element;
        return [30, 30, 30, 30].map((deltaY) => {
          const e = new WheelEvent('wheel', {
            deltaY,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          });
          target.dispatchEvent(e);
          return e.defaultPrevented;
        });
      },
      { x: g.midX - 100, y: g.contactY - 100 },
    );
    // 30, 60, 90 px: nothing turns yet, but the wheel takes the events (the page behind must not
    // scroll along); the fourth makes 120 px: one page
    expect(taken).toEqual([true, true, true, true]);
    await nav.expectCurrent('Almond');
  });

  test('the first touchpad delta after the load of 99 px turns no page: the leftover starts at nothing', async ({
    nav,
    page,
  }) => {
    // wave 97: the start value `rest: 0` of `wheelState` in `WheelNav.tsx`. `restAfter` drops the leftover of a
    // pause longer than 400 ms, counted from `seen: 0` (the load); only within 400 ms of the load the start value
    // itself counts, and a start value of 1 makes a first delta of 99 px a page (99 + 1 = 100). On the wall clock
    // that window is a matter of luck, so the events carry their own time (`timestamp` of the DevTools protocol,
    // which is the page's `event.timeStamp`): 100 ms and 200 ms after the page's time origin, however long the
    // test took to get here. The test reads the stamps back from the page and fails if they are not those. The
    // control: a second delta of 99 px makes 198 px, and that turns exactly one page.
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100); // right half, down: one page back
    await page.evaluate(() => {
      window.__wheelStamps = [];
      window.addEventListener('wheel', (e) => window.__wheelStamps.push(Math.round(e.timeStamp)));
    });
    await recordPrevented(nav);
    const origin = await page.evaluate(() => performance.timeOrigin);
    const cdp = await page.context().newCDPSession(page);
    const delta = (at: number) =>
      cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: g.midX + 100,
        y: g.contactY - 100,
        deltaX: 0,
        deltaY: 99,
        timestamp: (origin + at) / 1000,
      });
    await delta(100);
    await nav.quiet(30); // a page turned by the first delta would be on its way (the glide is 140 ms)
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([true]); // taken, though nothing turned
    await delta(200);
    await nav.expectCurrent('Apricot');
    expect(await page.evaluate(() => window.__wheelStamps)).toEqual([100, 200]);
    await cdp.detach();
  });

  test('notches in quick succession add up to the place already on their way', async ({
    nav,
    page,
  }) => {
    // wave 72: `w.at = e.timeStamp` in `onMouseWheel`. Two notches dispatched in one go (their time
    // stamps lie microseconds apart, well within the 250 ms of `followsQuickly`): the second starts
    // from the first one's target, so two pages turn. Without `w.at` the second starts from the
    // place the wheel stands on (the glide has not moved it yet) and only one page turns.
    await nav.goto();
    const g = await nav.geometry();
    await page.evaluate(
      ({ x, y }) => {
        const target = document.querySelector('svg.rn-wheel') as Element;
        for (let i = 0; i < 2; i++)
          target.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: 100,
              clientX: x,
              clientY: y,
              bubbles: true,
              cancelable: true,
            }),
          );
      },
      { x: g.midX - 100, y: g.contactY - 100 },
    );
    await nav.expectCurrent('Beet'); // left half, down = forward: Avocado, Almond, Beet
    await nav.settled();
    await nav.expectCurrent('Beet');
  });

  test('a notch after the wheel has settled counts from the place it stands on', async ({
    nav,
    page,
  }) => {
    // wave 72: the other side of `w.at`: a notch that comes later than 250 ms after the previous one
    // is no follow-up and counts from where the wheel stands, not from an old target.
    // Wave 73: between the two notches the wheel is turned on by another way (an arrow key), so the
    // place the first notch aimed at (Almond) is not where the wheel stands (Beet): without the
    // 250 ms limit the second notch would count from Almond and land on Beet instead of Anchors.
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await nav.settled();
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Beet');
    await nav.settled();
    // Wave 74: the real gap since the first notch is more than a second here (the glides settle first), so
    // this test only rules out a memory that never expires or lasts for seconds; the 250 ms limit itself is
    // pinned by the reduced-motion test below.
    await nav.untilElapsed(await nav.now(), 300);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Anchors');
    await nav.settled();
    await nav.expectCurrent('Anchors');
  });

  test('a notch 300 ms after the first one is no follow-up: the limit is well under 400 ms (reduced motion)', async ({
    nav,
    page,
  }) => {
    // wave 74: with reduced motion every move is instant, so the gap is the test's own: 300 ms from the
    // first notch (`untilElapsed` waits at least that long, so the original 250 ms limit has run out in any
    // case). An arrow key turns the wheel on in between (the notch memory knows nothing of it), so the
    // place the first notch aimed at (Almond) is not where the wheel stands (Beet). A limit of 400, 600 or
    // 1000 ms in `followsQuickly` would count the second notch from Almond and land on Beet, not Anchors.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    const firstNotch = await nav.now();
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Beet');
    await nav.untilElapsed(firstNotch, 300);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Anchors');
  });

  test('touchpad deltas in the dead zone add nothing to the leftover that counts when leaving it', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    // In one go inside the page (no pause can come in between): 2 × 40 px on the middle line (not
    // taken, adds nothing), then 40 px off the line: 40 px only, no page. Before the fix the 80 px
    // from the dead zone would have counted and turned a page.
    const taken = await page.evaluate(
      ({ x, y }) => {
        const target = document.querySelector('svg.rn-wheel') as Element;
        return [x + 2, x + 2, x - 100].map((clientX) => {
          const e = new WheelEvent('wheel', {
            deltaY: 40,
            clientX,
            clientY: y,
            bubbles: true,
            cancelable: true,
          });
          target.dispatchEvent(e);
          return e.defaultPrevented;
        });
      },
      { x: g.midX, y: g.contactY - 100 },
    );
    expect(taken).toEqual([false, false, true]);
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
  });

  test('a wheel event in page mode (deltaMode 2) turns one page, not eight', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.evaluate(
      ({ x, y }) => {
        const target = document.querySelector('svg.rn-wheel') as Element;
        target.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 1,
            deltaMode: 2,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      { x: g.midX - 100, y: g.contactY - 100 },
    );
    await nav.expectCurrent('Almond'); // one page forward on the left half
    await nav.settled();
    await nav.expectCurrent('Almond');
  });

  test('touchpad deltas below one page do not scroll the document behind', async ({
    nav,
    page,
  }) => {
    await nav.goto('tall=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await recordPrevented(nav);
    await nav.untilElapsed(0, 500); // wave 72: older than the 400 ms pause, see the test above
    // 6 × 30 px in a row (no pause: a pause of 400 ms would start a fresh count): the first three
    // only add up, the fourth makes a page; the document behind must not scroll with any of them
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 30);
    await nav.expectCurrent('Apricot'); // 180 px: one page, 80 px left over
    await nav.quiet(25);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual(Array(6).fill(true));
  });

  test('lower wheel turns the other way than the upper one: right half down = next page', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 60, g.contactY + 60);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await page.mouse.move(g.midX - 60, g.contactY + 60);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Avocado');
  });

  // The area is not at the top of the viewport (the path bar is above it): the pointer position is
  // taken relative to the area. Just above the contact (the upper wheel) a position that still carried
  // the bar's height would already be on the lower wheel, which turns the other way.
  test('the pointer position is taken relative to the area: just above the contact the upper wheel turns', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    expect(g.top).toBeGreaterThan(20); // the path bar is above the area: the offset is not zero
    await page.mouse.move(g.midX + 60, g.contactY - 10);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot'); // the upper wheel: down on the right half = the page before
  });

  test('on the free area beside the wheels a notch turns the wheel of that height and is taken, on the path bar it is left alone', async ({
    nav,
    page,
  }) => {
    // wave 180: the documents said that the event is left alone outside the wheels and gears; the free area belongs
    // to the zone `turn` (`zoneAt`), as for a finger: above the contact the upper wheel's, below it the lower one's
    await page.setViewportSize({ width: 900, height: 700 }); // wide enough for free area at every height
    await nav.goto('tall=1');
    await recordPrevented(nav);
    await nav.settled();
    const g = await nav.geometry();
    const free = [
      { x: g.left + 40, y: g.contactY - 20, page: 'Almond' }, // the upper wheel, left half: one page on
      { x: g.left + 40, y: g.contactY + 60, page: 'Avocado' }, // the lower wheel turns the other way
      { x: g.left + g.width - 40, y: g.contactY + 60, page: 'Almond' },
    ];
    for (const at of free) {
      // over the svg, outside both discs and outside the circle around every gear
      const outside = await nav.wheel.evaluate((svg, { x, y }) => {
        const n = (k: string) => Number(svg.getAttribute(k));
        const box = svg.getBoundingClientRect();
        const middle = box.left + box.width / 2;
        const circles = [
          { x: middle, y: box.top + n('data-top-y'), r: n('data-top-r') },
          { x: middle, y: box.top + n('data-bottom-y'), r: n('data-bottom-r') },
          ...[...document.querySelectorAll('[data-gear]')].map((gear) => {
            const b = gear.getBoundingClientRect();
            return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, r: b.width / 2 };
          }),
        ];
        return (
          document.elementFromPoint(x, y) === svg &&
          circles.length > 3 &&
          circles.every((c) => Math.hypot(x - c.x, y - c.y) > c.r + 4)
        );
      }, at);
      expect(outside, `(${at.x}, ${at.y}) is free`).toBe(true);
      await page.mouse.move(at.x, at.y);
      await page.mouse.wheel(0, 100);
      await nav.expectCurrent(at.page);
      await nav.settled();
    }
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([true, true, true]);
    expect(await page.evaluate(() => scrollY)).toBe(0); // the document behind did not move
    await page.mouse.move(g.midX, g.top - 20); // the path bar
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([true, true, true, false]);
    await nav.settled();
    await nav.expectCurrent('Almond');
  });

  test('on the middle line nothing turns and the event is not taken', async ({ nav, page }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 2, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.quiet(25); // would be long enough for a glide
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
  });

  test('Ctrl+wheel (browser zoom) is neither turned nor taken', async ({ nav, page }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Control');
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
    // and a plain notch right after still turns, and is taken
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false, true]);
  });

  test('on an open page the wheel scrolls the page, the navigation does not take it', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b2');
    await nav.expectOpen(true);
    await recordPrevented(nav);
    await nav.sheet.hover();
    await page.mouse.wheel(0, 300);
    await expect
      .poll(() => page.locator('[data-page-scroll]').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    expect((await page.evaluate(() => window.__wheelPrevented)).every((p) => !p)).toBe(true);
  });

  test('a sideways touchpad swipe with a small vertical rest turns nothing and is not taken', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    for (let i = 0; i < 16; i++) await page.mouse.wheel(60, 8); // the rests add up to 128 px
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented.some(Boolean))).toBe(false);
    await page.mouse.wheel(0, 100); // a vertical notch still turns
    await nav.expectCurrent('Apricot');
  });

  test('Shift+wheel (deltaY only, as Chromium on Linux sends it) is neither turned nor taken', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 120);
    await page.keyboard.up('Shift');
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
    await page.mouse.wheel(0, 100); // without Shift it turns and is taken
    await nav.expectCurrent('Apricot');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false, true]);
  });

  // Wave 79: the cleanup of the listener effect in `WheelNav.tsx` (`return () => el.removeEventListener(...)`
  // as `return;`). When the mouse goes away while the app runs (the last pointing device unplugged, here
  // touch emulation, which makes `(any-hover: hover) and (any-pointer: fine)` false), the effect runs again
  // with `hasMouse` false and must take the old listener off: without it the wheel keeps turning.
  test('when the mouse goes away while running the wheel stops turning', async ({ nav, page }) => {
    await nav.goto();
    await nav.expectCurrent('Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100); // with a mouse it turns (so the listener is there)
    await nav.expectCurrent('Apricot');
    const size = page.viewportSize()!;
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: size.width,
        height: size.height,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await expect
        .poll(() =>
          page.evaluate(() => matchMedia('(any-hover: hover) and (any-pointer: fine)').matches),
        )
        .toBe(false);
      await nav.settled();
      await recordPrevented(nav);
      await page.mouse.move(g.midX + 100, g.contactY - 100);
      await page.mouse.wheel(0, 100);
      await nav.quiet(25);
      await nav.expectCurrent('Apricot'); // not Apple
      expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
    } finally {
      await cdp
        .send('Emulation.setTouchEmulationEnabled', { enabled: false })
        .catch(() => undefined);
      await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  });
});

// Wave 114: `if (angle === 0) return;` of the wheel handler. Without it a touchpad delta that adds up to no page yet
// still set the notch memory and started a fresh glide of 140 ms toward the place already on its way, so the wheel
// arrived late. The clock is paused and runs frame by frame (`stepFrame`): the 4 px delta arrives 96 ms after the
// notch, and 112 ms after the first moving frame the glide of the notch must be over.
test.describe('mouse wheel on a paused clock', () => {
  test('a few pixels of a touchpad in the middle of a notch glide do not restart it', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectCurrent('Avocado');
    const rest = await stepFrame(page, 'Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100); // one notch: one page, glide of 140 ms
    const frames = [{ t: 0, ...rest }];
    for (let t = 16; t <= 400; t += 16) {
      if (t === 96) await page.mouse.wheel(0, 4); // a touchpad's few pixels: no page yet
      frames.push({ t, ...(await stepFrame(page, 'Avocado')) });
    }
    const last = frames[frames.length - 1]!;
    const firstMoving = frames.find((f) => Math.hypot(f.x - rest.x, f.y - rest.y) > 0);
    expect(firstMoving, 'the notch moved the wheel').toBeDefined();
    expect(Math.hypot(last.x - rest.x, last.y - rest.y), 'a whole page').toBeGreaterThan(20);
    // 112 ms after the first moving frame the glide of 140 ms has arrived (the mutant restarted it at 96 ms
    // and was still 6 px away at 144 ms and 3 px at 160 ms)
    const late = frames.filter((f) => f.t >= firstMoving!.t + 112);
    expect(late.length).toBeGreaterThan(5);
    for (const f of late)
      expect(Math.hypot(f.x - last.x, f.y - last.y), `${f.t} ms`).toBeLessThan(0.5);
  });
});
