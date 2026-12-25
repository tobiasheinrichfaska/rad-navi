// Wave 98: a piece that the keyboard focuses must be seen (WCAG 2.4.7). The upper wheel is mostly outside the
// wheel area, so Tab used to land on pieces whose name and contour lay outside the viewport (at 390 x 700: the
// page pieces of the far side of the upper ring and some areas of the lower one; 5 of the 17 Tab stops of the
// harness). Now the keyboard focus turns the wheel until the piece shows at the contact. The clock is the
// test's own (`page.clock`, paused): the glide of 200 ms runs on exactly the time that the test gives it.
import { expect, finger, stepFrame, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

const VIEWPORT = { width: 390, height: 700 };

/** The two hops of a message channel: the render that a frame's `setState` scheduled has run when they are over. */
async function commit(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const hop = (n: number) => {
          const c = new MessageChannel();
          c.port1.onmessage = () => (n > 0 ? hop(n - 1) : resolve());
          c.port2.postMessage(0);
        };
        hop(1);
      }),
  );
}

interface Stop {
  label: string | null;
  hub: boolean;
  /** Middle of the focused piece's name, client coordinates. */
  x: number;
  y: number;
  /** The two contour paths: how many, and whether the box of each one touches the viewport. */
  contours: number;
  contourInSight: boolean;
}

/**
 * What the focused element is now, and where. With `afterCommit` the two hops of `commit` run first, in the same
 * round trip to the page (wave 140: one round trip instead of two, see "… the nearest way …" below).
 */
function focused(page: Page, afterCommit = false): Promise<Stop> {
  return page.evaluate(
    async ({ view, hops }) => {
      if (hops) {
        await new Promise<void>((resolve) => {
          const hop = (n: number) => {
            const c = new MessageChannel();
            c.port1.onmessage = () => (n > 0 ? hop(n - 1) : resolve());
            c.port2.postMessage(0);
          };
          hop(1);
        });
      }
      const el = document.activeElement as SVGGElement | null;
      const label = el?.getAttribute('aria-label') ?? null;
      const hub = !!el?.hasAttribute('data-hub');
      const r = (el?.querySelector('text') ?? el)?.getBoundingClientRect();
      const paths = [...document.querySelectorAll('path.rn-focus-on')];
      const inSight = (b: DOMRect) =>
        b.right > 0 && b.bottom > 0 && b.left < view.width && b.top < view.height;
      return {
        label,
        hub,
        x: r ? (r.left + r.right) / 2 : NaN,
        y: r ? (r.top + r.bottom) / 2 : NaN,
        contours: paths.length,
        contourInSight: paths.length > 0 && paths.every((p) => inSight(p.getBoundingClientRect())),
      };
    },
    { view: VIEWPORT, hops: afterCommit },
  );
}

const inView = (s: Stop) => s.x >= 0 && s.x <= VIEWPORT.width && s.y >= 0 && s.y <= VIEWPORT.height;

async function paused(nav: Nav, page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await nav.goto('keys=1');
  // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000); // the first layout and its transitions are over
  await nav.expectCurrent('Avocado');
}

test.describe('the keyboard focus turns the wheel to a piece that is out of sight', () => {
  test('Tab through all stops: every piece is in the viewport with its contour once the glide is over', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    let hiddenOnArrival = 0;
    const seen = new Set<string>();
    for (let n = 0; n < 17; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const arrival = await focused(page);
      if (arrival.hub || arrival.label === null) continue;
      seen.add(arrival.label);
      if (!inView(arrival)) hiddenOnArrival++; // the wheel has not moved yet: the clock is paused
      await page.clock.runFor(400); // the glide of 200 ms is over, with room
      await commit(page);
      const after = await focused(page);
      expect(after.label, 'the focus stays on the piece').toBe(arrival.label);
      expect(inView(after), `${after.label} is in sight: ${JSON.stringify(after)}`).toBe(true);
      expect(after.contours, `contour of ${after.label}`).toBe(2);
      expect(after.contourInSight, `contour of ${after.label} is in sight`).toBe(true);
    }
    expect(seen.size, 'Tab reached the 15 pieces').toBe(15);
    // the test can tell: without the turn these stops were out of sight (the audit counted 5 of 17)
    expect(hiddenOnArrival, 'stops that were out of sight before the turn').toBeGreaterThanOrEqual(
      5,
    );
  });

  // Wave 176: `Math.max(a.top, 0)` in `outOfSight` as `0` was green: at 390 x 700 no piece stands under the path bar
  // on arrival. In a wide window three do: the name is in the viewport, but above the svg, behind the path bar
  // (at 800 x 600 at y 7.6 with Inter; at 1024 x 768 only 0.9, and -0.2 without Inter, where the bar is 1 px lower).
  test('in a window of 800 x 600 a piece under the path bar counts as out of sight: every name ends inside the svg', async ({
    nav,
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await paused(nav, page);
    const name = () =>
      page.evaluate(() => {
        const el = document.activeElement as SVGGElement;
        const r = (el.querySelector('text') ?? el).getBoundingClientRect();
        const top = el.ownerSVGElement?.getBoundingClientRect().top ?? NaN;
        return { label: el.getAttribute('aria-label'), y: (r.top + r.bottom) / 2, top };
      });
    let underTheBar = 0;
    for (let n = 0; n < 17; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const stop = await focused(page);
      if (stop.hub || stop.label === null) continue;
      const arrival = await name();
      if (arrival.y >= 0 && arrival.y < arrival.top) underTheBar++;
      await page.clock.runFor(400); // the glide of 200 ms is over, with room
      await commit(page);
      const after = await name();
      expect(after.label, 'the focus stays on the piece').toBe(arrival.label);
      expect(after.y, `${after.label} is below the path bar`).toBeGreaterThanOrEqual(after.top);
    }
    // the test can tell: at least one stop was in the viewport but under the path bar before the turn
    expect(underTheBar, 'stops under the path bar on arrival').toBeGreaterThanOrEqual(1);
  });

  test('the turn is a glide of 200 ms: under way after 100 ms, over after 260 ms', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    let checked = 0;
    for (let n = 0; n < 17 && checked < 3; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const arrival = await focused(page);
      if (arrival.hub || inView(arrival)) {
        await page.clock.runFor(400);
        continue;
      }
      await page.clock.runFor(100);
      await commit(page);
      const half = await focused(page);
      expect(
        Math.hypot(half.x - arrival.x, half.y - arrival.y),
        `${arrival.label} has begun to move`,
      ).toBeGreaterThan(5);
      await page.clock.runFor(160);
      await commit(page);
      const done = await focused(page);
      await page.clock.runFor(200);
      await commit(page);
      const rest = await focused(page);
      expect(Math.hypot(done.x - rest.x, done.y - rest.y), `${arrival.label} stands`).toBeLessThan(
        0.5,
      );
      expect(
        Math.hypot(half.x - rest.x, half.y - rest.y),
        `${arrival.label} was on its way`,
      ).toBeGreaterThan(0.5);
      checked++;
    }
    expect(checked, 'stops that were out of sight').toBe(3);
  });

  // Wave 129 (A-B2 b): `REVEAL_MS` (200) 10 % shorter or longer (180, 220) survived the whole suite: the test above
  // only asks "… under way after 100 ms, over after 260 ms" (1 and 800 ms are red). On the paused clock the
  // ease-out is deterministic: for the first Tab stop out of sight (`Apple · Alpha`) the share of the way still to go
  // (distance of the name to where it ends up over the distance on arrival) 48 and 112 ms into the glide (32 and 96
  // ms after the first frame that moves it) is 0.4555 and 0.0890 for 200 ms (180: 0.410 and 0.056; 190: 0.433 and 0.073; 210: 0.4755 and
  // 0.106; 220: 0.495 and 0.121), a band of 0.005 (`toBeCloseTo(…, 2)`) is about 2 ms.
  test('the turn is a glide of 200 ms: the share of the way still to go, frame by frame', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    let arrival: Stop | undefined;
    for (let n = 0; n < 17 && !arrival; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const stop = await focused(page);
      if (stop.hub || inView(stop)) await page.clock.runFor(400);
      else arrival = stop;
    }
    expect(arrival, 'a stop out of sight').toBeDefined();
    const track: Stop[] = [arrival as Stop];
    for (let i = 0; i < 16; i++) {
      await page.clock.runFor(16);
      await commit(page);
      track.push(await focused(page));
    }
    const rest = track[track.length - 1] as Stop;
    const total = Math.hypot((arrival as Stop).x - rest.x, (arrival as Stop).y - rest.y);
    expect(total, 'the turn is long').toBeGreaterThan(100);
    // frame 0 is the arrival, frame 1 the first one of the glide (it only begins it), frame 2 the first that moves
    // the name: 16 ms into the glide; frame i is 16 * (i - 1) ms into it
    for (const [frame, share] of [
      [4, 0.4555],
      [8, 0.089],
    ] as const) {
      const s = track[frame] as Stop;
      expect(
        Math.hypot(s.x - rest.x, s.y - rest.y) / total,
        `${16 * (frame - 1)} ms into the glide`,
      ).toBeCloseTo(share, 2);
    }
  });

  // Wave 99 (A99-1): the wheel turns to the nearest place of the piece (`k + round((now - k) / n) * n`). From the start
  // the nearest place is the piece's own (round gives 0), so the three sign mutants of that line (`k -`, `now + k`,
  // `/ n` for `* n`) stayed green. After a long turn the wheel stands more than half a revolution (n / 2 = 6 places
  // of 30 degrees) from some pieces: only then does the choice of the copy decide which way the wheel goes.
  for (const [half, direction, farOff] of [
    [100, 'back', 100],
    [-100, 'on', 50],
  ] as const) {
    test(`after a turn of 9 pages ${direction}, the wheel takes the nearest way to the piece (never more than half a revolution)`, async ({
      nav,
      page,
    }) => {
      // wave 140: every frame of the way costs round trips to the page (17 Tab stops, up to 16 frames each: a clock
      // step, the two hops and the read), and a machine under load pays for each of them: the audit of wave 139 saw
      // 4 of 20 runs time out at the default 30 s (one core, three busy loops, six workers); on the machine of this
      // wave the old version took up to 22.4 s there (40 runs, none timed out). The steps and what is read are
      // the same as before; the test gets three times the time (`test.slow()`: 90 s) and a frame costs two round
      // trips, not three (the new version took up to 19.9 s under the same load, 40 runs).
      test.slow();
      await paused(nav, page);
      const g = await nav.geometry();
      await page.mouse.move(g.midX + half, g.contactY - 100); // right half: down turns back, left half: on
      await page.mouse.wheel(0, 900); // one event of 900 px: nine pages
      await commit(page);
      await page.clock.runFor(1500);
      await commit(page);
      await nav.expectCurrent(direction === 'back' ? 'Anchors' : 'Cashew');
      let turned = 0;
      let longest = 0;
      for (let n = 0; n < 17; n++) {
        await page.keyboard.press('Tab');
        const arrival = await focused(page, true);
        if (arrival.hub || arrival.label === null || inView(arrival)) {
          await page.clock.runFor(400);
          continue;
        }
        // the way of the piece around the upper wheel's hub, frame by frame, as a signed sum of small angles
        let before = Math.atan2(arrival.y - g.top_.y, arrival.x - g.top_.x);
        let way = 0;
        let farthest = 0;
        for (let frame = 0; frame < 16; frame++) {
          await page.clock.runFor(16);
          const s = await focused(page, true);
          const angle = Math.atan2(s.y - g.top_.y, s.x - g.top_.x);
          let step = angle - before;
          while (step > Math.PI) step -= 2 * Math.PI;
          while (step < -Math.PI) step += 2 * Math.PI;
          way += step;
          before = angle;
          farthest = Math.max(farthest, Math.abs(way));
        }
        const degrees = (farthest * 180) / Math.PI;
        expect(degrees, `${arrival.label}: the way of the wheel in degrees`).toBeLessThanOrEqual(
          180.5,
        );
        longest = Math.max(longest, degrees);
        turned++;
        await page.clock.runFor(400);
        expect(inView(await focused(page, true)), `${arrival.label} shows at the end`).toBe(true);
      }
      expect(turned, 'stops that were out of sight').toBeGreaterThanOrEqual(5);
      // the test can tell: at least one piece lay a good way off (measured: 5 places = 150 degrees back, 2 places = 60 on)
      expect(longest, 'the longest way of a piece, in degrees').toBeGreaterThan(farOff);
    });
  }

  test('with reduced motion the piece shows at once (no glide)', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await paused(nav, page);
    for (let n = 0; n < 17; n++) {
      await page.keyboard.press('Tab');
      await commit(page); // the clock does not run: nothing but the focus handler can have moved the wheel
      const s = await focused(page);
      if (s.hub || s.label === null) continue;
      expect(inView(s), `${s.label} is in sight at once`).toBe(true);
    }
  });

  test('a piece that is in sight does not turn the wheel', async ({ nav, page }) => {
    await paused(nav, page);
    let still = 0;
    for (let n = 0; n < 17; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const arrival = await focused(page);
      await page.clock.runFor(400);
      await commit(page);
      if (arrival.hub || arrival.label === null || !inView(arrival)) continue;
      const after = await focused(page);
      expect(
        Math.hypot(after.x - arrival.x, after.y - arrival.y),
        `${arrival.label} stays where it was`,
      ).toBeLessThan(0.5);
      still++;
    }
    expect(still, 'pieces that were in sight on arrival').toBeGreaterThan(3);
  });

  test('Tab held down (a stop every 50 ms, the wheel still on its way): the last piece of each burst shows', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    let bursts = 0;
    for (let burst = 0; burst < 6; burst++) {
      for (let n = 0; n < 3; n++) {
        await page.keyboard.press('Tab');
        await page.clock.runFor(50); // less than the glide of 200 ms: the next focus finds the wheel on its way
        await commit(page);
      }
      await page.clock.runFor(400);
      await commit(page);
      const after = await focused(page);
      if (after.hub || after.label === null) continue;
      bursts++;
      expect(inView(after), `${after.label} shows at the end of a burst`).toBe(true);
      expect(after.contourInSight, `contour of ${after.label} shows`).toBe(true);
    }
    expect(bursts, 'bursts that ended on a piece').toBeGreaterThanOrEqual(4);
  });

  test('a finger on the wheel keeps it: the keyboard focus does not turn it under the finger', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    const g = await nav.geometry();
    const f = await finger(page);
    await f.down({ x: g.midX - 100, y: g.contactY - 100 }); // the upper wheel, held, not moved
    await page.clock.runFor(50);
    let held: Stop | undefined;
    for (let n = 0; n < 17 && !held; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const s = await focused(page);
      if (!s.hub && s.label !== null && !inView(s)) held = s;
    }
    expect(held, 'a Tab stop out of sight').toBeDefined();
    await page.clock.runFor(400);
    await commit(page);
    const later = await focused(page);
    expect(later.label).toBe((held as Stop).label);
    expect(Math.hypot(later.x - (held as Stop).x, later.y - (held as Stop).y)).toBeLessThan(0.5);
    await f.up();
    await f.done();
  });

  // Wave 103 (A102): `if (transition || hubs.held() || grip.busy()) return;` in `reveal` (`WheelNav.tsx`). The finger
  // test above holds only the third operand: a mutant that read `transition && hubs.held() || grip.busy()` stayed
  // green. Each of the two tests below holds exactly one of the other two operands, on the test's own clock.

  /** The transforms of every moving part of the wheel: equal strings mean that nothing has turned. */
  const turning = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('svg [transform]')]
        .map((el) => el.getAttribute('transform'))
        .join('|'),
    );

  test('while a page opens, the keyboard focus does not turn the wheel: no second glide', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    let current = false;
    for (let n = 0; n < 17 && !current; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      current = ((await focused(page)).label ?? '').startsWith('Avocado');
    }
    expect(current, 'Tab reached the piece at the contact').toBe(true);
    await page.keyboard.press('Enter'); // the page opens (260 ms); the clock is paused, so the opening is under way
    await commit(page);
    expect(await nav.sheet.count(), 'the page has not shown yet').toBe(0);
    const resting = await turning(page);
    let outOfSight = 0;
    for (let n = 0; n < 5; n++) {
      await page.keyboard.press('Tab'); // the next piece: without the lock, one that is out of sight would turn the wheel
      await commit(page);
      const s = await focused(page);
      if (!s.hub && s.label !== null && !inView(s)) outOfSight++;
    }
    expect(outOfSight, 'stops that were out of sight during the opening').toBeGreaterThan(0);
    for (let frame = 0; frame < 12; frame++) {
      await page.clock.runFor(16);
      await commit(page);
      expect(await turning(page), `frame ${frame}: the wheel stands`).toBe(resting);
    }
    await page.clock.runFor(400);
    await commit(page);
    await expect(nav.sheet).toHaveCount(1); // the page is open, on the page that was at the contact
  });

  test('a hub that is carried keeps the wheel: the keyboard focus does not turn it', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    const f = await finger(page);
    await f.down(await nav.gearCentre('bottom')); // a finger on the lower hub: held, no wheel is gripped
    await page.clock.runFor(50);
    const resting = await turning(page);
    let held: Stop | undefined;
    for (let n = 0; n < 17 && !held; n++) {
      await page.keyboard.press('Tab');
      await commit(page);
      const s = await focused(page);
      if (!s.hub && s.label !== null && !inView(s)) held = s;
    }
    expect(held, 'a Tab stop out of sight').toBeDefined();
    await page.clock.runFor(400);
    await commit(page);
    const later = await focused(page);
    expect(later.label).toBe((held as Stop).label);
    expect(Math.hypot(later.x - (held as Stop).x, later.y - (held as Stop).y)).toBeLessThan(0.5);
    expect(await turning(page), 'the wheel stands').toBe(resting);
    await f.up();
    await f.done();
  });
});

// Wave 186: a wheel that was just sent on its way stands on a page until the next frame is drawn, and `reveal` took that
// for a wheel at rest: a piece focused in that moment (Tab right after an arrow key, on a page that draws slowly) turned
// out of sight. The input and the focus come in one task of the page, so no frame lies between them.
test.describe('the keyboard focus right after the wheel was sent on its way, before a frame is drawn', () => {
  const rows: ReadonlyArray<readonly [string, 'ArrowDown' | 'Enter' | 'notch', string]> = [
    ['an arrow key, then a piece still in sight', 'ArrowDown', 'Apricot'],
    ['an arrow key, then the piece at the contact', 'ArrowDown', 'Avocado'],
    ['a mouse wheel turn of four pages, then a piece still in sight', 'notch', 'Apricot'],
    ['Enter on an area (no keyboard props), then a piece still in sight', 'Enter', 'Apricot'],
  ];
  for (const [what, input, name] of rows) {
    test(`${what}: the wheel turns to the focused piece`, async ({ nav, page }) => {
      await nav.goto(input === 'Enter' ? '' : 'keys=1');
      await nav.expectCurrent('Avocado');
      await nav.settled();
      const g = await nav.geometry();
      await page.keyboard.press('Shift'); // the last input is the keyboard: the focus is `:focus-visible`
      await page.evaluate(
        ({ type, to, x, y }) => {
          const piece = (n: string) =>
            document.querySelector<SVGElement>(`svg g[role="button"][aria-label^="${n}"]`)!;
          if (type === 'notch')
            document.elementFromPoint(x, y)!.dispatchEvent(
              new WheelEvent('wheel', {
                deltaY: 400,
                clientX: x,
                clientY: y,
                bubbles: true,
                cancelable: true,
              }),
            );
          else {
            const from = type === 'Enter' ? piece('Beta') : document.body;
            if (type === 'Enter') piece('Beta').focus();
            from.dispatchEvent(
              new KeyboardEvent('keydown', { key: type, bubbles: true, cancelable: true }),
            );
          }
          piece(to).focus();
        },
        { type: input, to: name, x: g.midX - 100, y: g.contactY - 100 },
      );
      await nav.quiet(5); // the glide has begun, or it never does
      await nav.settled();
      expect(await nav.current()).toBe(name);
      const s = await focused(page);
      expect(s.label).toContain(name);
      expect(inView(s), `${name} is in sight: ${JSON.stringify(s)}`).toBe(true);
    });
  }
});

// Wave 186 (mutant: `g.getRootNode()` as `document` in `Ring.tsx`): inside a shadow root `document.activeElement` is the
// host, so the contour of the focused piece went away again right after it was drawn.
test('in an open shadow root the focused piece keeps its contour', async ({ nav, page }) => {
  await nav.goto('inshadow=1');
  await nav.settled();
  await page.keyboard.press('Shift');
  await nav.piece('Avocado').focus();
  await nav.quiet(5);
  await expect(page.locator('path.rn-focus-on')).toHaveCount(2);
});

// Wave 188: when the window gets the focus back (Alt+Tab), the browser sends a new focus event to the element that had it,
// `:focus-visible` as before, and the wheel turned back to that piece although an arrow key or the mouse wheel had turned it
// on. A headless page never loses the focus of its window, so the test sends the two events as the browser does then: the
// piece stays `activeElement` all the time (checked by hand in a Chromium with windows).
test.describe('the window loses the focus and gets it back while a piece has the focus', () => {
  /**
   * What the browser does when the window goes and comes back; React renders in between, as it does for a real user (wave
   * 190). `meanwhile`: a dialog takes the focus while the window is away (no event tells the piece), and after the return
   * it goes and gives the focus back.
   */
  const awayAndBack = (page: Page, meanwhile = false) =>
    page.evaluate(async (dialog) => {
      let el = document.activeElement as HTMLElement;
      el = (el.shadowRoot?.activeElement as HTMLElement | null) ?? el;
      const send = (type: string) =>
        el.dispatchEvent(new FocusEvent(type, { bubbles: true, composed: true }));
      const task = () => new Promise((resolve) => setTimeout(resolve, 20));
      send('blur');
      send('focusout');
      window.dispatchEvent(new FocusEvent('blur'));
      await task();
      window.dispatchEvent(new FocusEvent('focus'));
      if (!dialog) {
        send('focus');
        send('focusin');
      }
      await task();
      if (dialog) {
        send('focus');
        send('focusin');
      }
      return el.matches(':focus-visible');
    }, meanwhile);

  for (const [where, option] of [
    ['', ''],
    [' (in an open shadow root)', '&inshadow=1'],
  ] as const)
    test(`the wheel, turned on since then, stays; a real new focus turns it${where}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1${option}`);
      await nav.expectCurrent('Avocado');
      await nav.settled();
      await page.keyboard.press('Shift'); // the last input is the keyboard: the focus is `:focus-visible`
      await nav.piece('Apricot').focus();
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
      const turned = 'Box'; // five pages on from Avocado
      await expect.poll(() => nav.current()).toBe(turned);
      await nav.settled();
      for (let i = 0; i < 2; i++) {
        expect(await awayAndBack(page), ':focus-visible').toBe(true);
        await nav.quiet(5); // the glide has begun, or it never does
        await nav.settled();
        expect(await nav.current()).toBe(turned);
      }
      await expect(page.locator('path.rn-focus-on')).toHaveCount(2);
      // Tab away and back: that is a new focus
      await page.keyboard.press('Tab');
      await expect.poll(() => nav.current()).toBe('Avocado');
      await nav.settled();
      // turned on once more: beside a wheel at rest on Avocado, Apricot is in sight and nothing would have to turn
      // (`settled` does not see into a shadow root, so whether the wheel rests must not matter here)
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
      await expect.poll(() => nav.current()).toBe(turned);
      await nav.settled();
      await page.keyboard.press('Shift+Tab');
      await expect.poll(() => nav.current()).toBe('Apricot');
    });

  // Wave 190: before, the piece still counted as the one that had kept the focus, and its contour stayed out of sight.
  test('a dialog had taken the focus meanwhile and gives it back later: that is a new focus', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await nav.settled();
    await page.keyboard.press('Shift');
    await nav.piece('Apricot').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    await expect.poll(() => nav.current()).toBe('Box');
    await nav.settled();
    expect(await awayAndBack(page, true), ':focus-visible').toBe(true);
    await expect.poll(() => nav.current()).toBe('Apricot');
  });
});

// Wave 116: the AREA pieces' `reveal` (`WheelNav.tsx`). The areas are always in sight, so the Tab tests above never
// need it; but `reveal` also turns the wheel when it is not at rest (`position.moving()`): an area that the
// keyboard focuses while the wheel still runs on after a flick gets the wheel's turn to its place, and without the
// property the wheel runs on to wherever the flick throws it. Everything runs on the paused `page.clock`: the
// flick's speed is made by the clock steps between the touch moves (as in `glide-duration.spec.ts`), the focus
// comes 400 ms after the lift (the run-on of this flick lasts well over a second, so the wheel is still moving),
// and the verdict is read after 2 s more, so no machine and no load can change where the wheel ends.
// The control test says what the flick does alone: it ends outside area Alpha (on `Details`), so a wheel that
// ends in Alpha after the focus was turned there by the area piece.
const ALPHA_PAGES = /^(Apple|Apricot|Avocado|Almond)$/;

test.describe('the keyboard focus on an area piece while the wheel still runs on after a flick', () => {
  for (const focus of [true, false]) {
    test(
      focus
        ? 'the wheel turns to that area and stays there'
        : 'control: without the focus the same flick ends outside that area',
      async ({ nav, page }) => {
        await paused(nav, page);
        const g = await nav.geometry();
        const y = g.contactY - 100;
        // a quick flick of the upper wheel: 200 px in 12 ms of the clock, let go while moving
        const f = await finger(page);
        await f.down({ x: g.midX - 100, y });
        for (let i = 1; i <= 6; i++) {
          await page.clock.runFor(2);
          await f.move({ x: g.midX - 100 + (200 * i) / 6, y });
        }
        await f.up();
        await f.done();
        await page.clock.runFor(400);
        await commit(page);
        // the wheel is still on its way (two frames, two places)
        const a = await stepFrame(page, 'Avocado');
        const b = await stepFrame(page, 'Avocado');
        expect(Math.hypot(a.x - b.x, a.y - b.y), 'the wheel runs on').toBeGreaterThan(1);
        if (focus) {
          await page.keyboard.press('Shift'); // the last input is the keyboard: the focus is `:focus-visible`
          await page.getByRole('button', { name: 'Alpha', exact: true }).focus();
          await expect(page.getByRole('button', { name: 'Alpha', exact: true })).toBeFocused();
          await commit(page);
        }
        await page.clock.runFor(2000);
        await commit(page);
        const where = await nav.current();
        if (focus) expect(where).toMatch(ALPHA_PAGES);
        else expect(where).not.toMatch(ALPHA_PAGES);
        // ... and it stands there
        const c = await stepFrame(page, where);
        const d = await stepFrame(page, where);
        expect(Math.hypot(c.x - d.x, c.y - d.y), 'the wheel stands').toBeLessThan(0.5);
      },
    );
  }
});
