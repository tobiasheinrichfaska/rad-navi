import type { Locator, Page } from '@playwright/test';
import { expect, finger, Nav, test } from './fixtures.ts';

const STORE = 'e2e-shortcuts';

/**
 * Escape closes the open page and, in the same task, the hub gets focus and Enter. The close
 * transition (`CLOSE_MS`, 280 ms) must still run when Enter arrives: two Playwright calls are two
 * round trips, which under CPU load take longer than the transition (wave 70). The awaits only let
 * React commit the close (microtasks); no timer and no frame lies between the two keys. Returns the
 * time of the Enter.
 */
async function escapeThenEnterOnHub(page: Page, which: 'top' | 'bottom'): Promise<number> {
  return page.evaluate(async (hubName) => {
    const press = (el: Element, key: string) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true }),
      );
    press(document.body, 'Escape');
    let hub: SVGElement | null = null;
    for (let i = 0; i < 50 && !hub; i++) {
      await Promise.resolve();
      hub = document.querySelector<SVGElement>(`g[data-hub="${hubName}"]`);
    }
    if (!hub) throw new Error('the wheel with its hubs did not show after Escape');
    hub.focus();
    const at = performance.now();
    press(hub, 'Enter');
    return at;
  }, which);
}

test.describe('hub shortcuts', () => {
  test('a short shortcut name is drawn at the base size of its hub (0.09 of the lower wheel, 0.6 of the upper hub disc)', async ({
    nav,
    page,
  }) => {
    // wave 81: `rBottom * 0.09` and `topHubR * 0.6` of `Math.max(12, …)` in `WheelNav.hubButton` (the 12 px floor of the lower hub is the next test); "Bear" fits
    // both discs at the base size, so `fitLabel` leaves it alone. Measured at 390 x 700: 12.47 px below, 30.14 px above.
    await nav.goto('names=Beet|Beer|Bear|Beat');
    await nav.expectCurrent('Bear');
    const w = await nav.geometry();
    const size = (hub: 'top' | 'bottom') =>
      nav.hub(hub).evaluate((el) => Number(el.querySelector('text')!.getAttribute('font-size')));
    const lower = await nav.gearCentre('bottom');
    await page.mouse.click(lower.x, lower.y); // assigns the page at the contact
    await expect(nav.hub('bottom')).toContainText('Bear');
    // the flash of the assigning tap ends before the other hub is tapped (wave 93: no assertion that it is lit first, under
    // CPU load its 500 ms were over before the check: 1 of 120 runs; that the flash lights is tested with a paused clock in
    // `a second flash 300 ms after the first ...`)
    await expect(page.locator('g[data-lit]')).toHaveCount(0);
    const upper = await nav.gearCentre('top');
    await page.mouse.click(upper.x, upper.y);
    await expect(nav.hub('top')).toContainText('Bear');
    const bottomBase = Math.max(12, (w.bottom.hubR / 0.14) * 0.09);
    const topBase = Math.max(12, w.top_.hubR * 0.6);
    expect(await size('bottom')).toBeCloseTo(bottomBase, 0);
    expect(await size('top')).toBeCloseTo(topBase, 0);
    expect(Math.abs((await size('bottom')) - 12.47)).toBeLessThan(0.5);
    expect(Math.abs((await size('top')) - 30.14)).toBeLessThan(0.5);
  });

  test('the label of a hub is centred on its gear, and the focus circles of the hubs are not filled', async ({
    nav,
    page,
  }) => {
    // wave 88: `textAnchor="middle"` and `dominantBaseline="central"` of the hub label in `WheelNav.hubButton`
    // (with `start` / the alphabetic baseline the name hangs 14 px right of / 4 px above the middle of the gear), and
    // `fill="none"` of the two focus circles (a circle without it is a black disc over the gear; `.rn-focus` only
    // takes the stroke away). Only the middle is compared, not the width of the text: no font dependence.
    await nav.goto('names=Beet|Beer|Bear|Beat');
    await nav.expectCurrent('Bear');
    for (const hub of ['bottom', 'top'] as const) {
      const at = await nav.gearCentre(hub);
      await page.mouse.click(at.x, at.y); // assigns the page at the contact
      await expect(nav.hub(hub)).toContainText('Bear');
      await expect(page.locator('g[data-lit]')).toHaveCount(0); // the flash of the assigning tap is over
    }
    for (const hub of ['bottom', 'top'] as const) {
      const look = await nav.hub(hub).evaluate((el) => {
        const circles = [...el.querySelectorAll('circle')];
        const disc = circles
          .find((c) => !c.classList.contains('rn-focus'))!
          .getBoundingClientRect();
        const text = el.querySelector('text')!.getBoundingClientRect();
        return {
          dx: text.x + text.width / 2 - (disc.x + disc.width / 2),
          dy: text.y + text.height / 2 - (disc.y + disc.height / 2),
          focusFills: circles
            .filter((c) => c.classList.contains('rn-focus'))
            .map((c) => getComputedStyle(c).fill),
        };
      });
      expect(Math.abs(look.dx), `${hub} hub: horizontal middle of the label`).toBeLessThan(1);
      expect(Math.abs(look.dy), `${hub} hub: vertical middle of the label`).toBeLessThan(1);
      expect(look.focusFills, `${hub} hub: fill of the focus circles`).toEqual(['none', 'none']);
    }
  });

  test('on a small screen the lower hub label keeps the 12 px floor of its base size', async ({
    nav,
    page,
  }) => {
    // wave 82: the floor of `Math.max(12, rBottom * 0.09)` in `WheelNav.hubButton`: at 390 x 700 the 0.09 part wins
    // (12.47 px), so only a small screen shows the floor. At 320 x 400 the lower wheel is 90 px (its minimum) and
    // 0.09 of it is 8.1 px; a one-letter name fits the disc at the base size, so it is drawn at exactly 12 px.
    // (The upper hub's `Math.max(12, topHubR * 0.6)` cannot show its floor: `rTop` is at least 150, so `topHubR` is at
    // least 21 and 0.6 of it at least 12.6: that mutant is equivalent.)
    await page.setViewportSize({ width: 320, height: 400 });
    await nav.goto('names=A|B|C|D');
    await nav.expectCurrent('C');
    const lower = await nav.gearCentre('bottom');
    await page.mouse.click(lower.x, lower.y); // assigns the page at the contact
    await expect(nav.hub('bottom')).toContainText('C');
    const size = await nav
      .hub('bottom')
      .evaluate((el) => Number(el.querySelector('text')!.getAttribute('font-size')));
    expect(size).toBe(12);
  });

  test('on a small screen the lower hub disc keeps the 16 px floor of its radius', async ({
    nav,
    page,
  }) => {
    // wave 97: the floor of `Math.max(16, rBottom * 0.14)` (`lowerDiscR` in `WheelNav.tsx`). At 390 x 700 the
    // wheel area is 660 px high (700 less the 40 px path bar), the lower wheel 138.6 px (`frictionSizes`) and 0.14 of
    // it (19.4 px) wins; the wheel is never smaller than 90 px, so 0.14 of it is
    // 12.6 px and only a screen like this one (the wheel is 90 px at 320 x 400) shows the floor. The disc is what
    // the finger sees and the screen reader's focus contour follows (`r + 2`), so it is read from the page's own
    // drawing and by hit testing: a point 15.5 px from the centre of the gear is on the disc, 16.5 px is not.
    // (A floor of 15 or 17 is red: the drawn radius and one of the two points change sides.)
    await page.setViewportSize({ width: 320, height: 400 });
    await nav.goto();
    const w = await nav.geometry();
    const rBottom = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-bottom-r')));
    expect(rBottom * 0.14).toBeLessThan(16); // the floor, not the share, decides here
    expect(w.bottom.hubR).toBe(16);
    const drawn = await nav.hub('bottom').evaluate((el) => ({
      disc: Number(
        [...el.querySelectorAll('circle')]
          .find((c) => !c.classList.contains('rn-focus'))!
          .getAttribute('r'),
      ),
      focus: [...el.querySelectorAll('circle.rn-focus')].map((c) => Number(c.getAttribute('r'))),
    }));
    expect(drawn.disc).toBe(16);
    expect(drawn.focus).toEqual([18, 18]);
    const centre = await nav.gearCentre('bottom');
    const hubAt = (dy: number) =>
      page.evaluate(
        ([x, y]) =>
          document
            .elementFromPoint(x as number, y as number)
            ?.closest('[data-hub]')
            ?.getAttribute('data-hub') ?? null,
        [centre.x, centre.y + dy],
      );
    expect(await hubAt(15.5)).toBe('bottom');
    expect(await hubAt(16.5)).not.toBe('bottom');
  });

  test('the labels of the jump target and of the extra action are not fitted to the disc (known limitation, base size and wider than the disc)', async ({
    nav,
  }) => {
    // wave 81: `look.fitted && look.label` in `WheelNav.hubButton`: only a shortcut name goes through `fitLabel`; the
    // label of a jump target (lower hub) and of an extra action (upper hub) keeps the base size and may run over the
    // disc (Known Limitations, "Smaller keyboard/label/storage gaps"). With the condition as `look.label` both
    // would shrink to the disc.
    await nav.goto('jump=a/a1&extra=long&names=Averyveryveryverylongpagename|B|C|D');
    const w = await nav.geometry();
    const measure = (hub: 'top' | 'bottom') =>
      nav.hub(hub).evaluate((el) => {
        const disc = [...el.querySelectorAll('circle')].find(
          (c) => !c.classList.contains('rn-focus'),
        )!;
        const text = el.querySelector('text')!;
        return {
          shown: text.textContent,
          size: Number(text.getAttribute('font-size')),
          length: text.getComputedTextLength(),
          discWidth: 2 * Number(disc.getAttribute('r')),
        };
      });
    const lower = await measure('bottom');
    const upper = await measure('top');
    expect(lower.shown).toBe('Averyveryveryverylongpagename');
    expect(upper.shown).toBe('Extra action with a very long label');
    expect(lower.size).toBeCloseTo(Math.max(12, (w.bottom.hubR / 0.14) * 0.09), 1);
    expect(upper.size).toBeCloseTo(Math.max(12, w.top_.hubR * 0.6), 1);
    expect(lower.length).toBeGreaterThan(lower.discWidth);
    expect(upper.length).toBeGreaterThan(upper.discWidth);
  });

  test('a tap on an empty hub assigns the page at the contact, the next tap opens it', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const hub = nav.hub('bottom');
    await expect(hub).toHaveAttribute('aria-label', 'Set shortcut to Avocado (lower hub)');
    const g = await nav.gearCentre('bottom');
    // record the lit state of the hub from now on (no polling for a 500 ms window in real time)
    await page.evaluate(() => {
      const seen: boolean[] = [];
      (window as unknown as { __lit: boolean[] }).__lit = seen;
      const check = () => {
        const lit = !!document.querySelector('g[data-drop="bottom"][data-lit]');
        if (seen[seen.length - 1] !== lit) seen.push(lit);
      };
      check();
      new MutationObserver(check).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });
    await page.mouse.click(g.x, g.y);
    await expect(hub).toHaveAttribute('aria-label', 'Shortcut to Avocado (lower hub)');
    await expect(hub).toContainText('Avoca'); // the hub shows the name at once (cut: 4.26 em do not fit at 8 px, wave 57)
    // lit blue ... for a moment (not lit, lit, not lit again), waited for by the signal
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __lit: boolean[] }).__lit))
      .toEqual([false, true, false]);
    // a screen reader hears it, the lit gear is only visual
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await nav.expectOpen(false); // assigning does not open

    // turn the wheel elsewhere; the hub still points to Avocado
    const w = await nav.geometry();
    await page.mouse.move(w.midX - 100, w.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await page.mouse.click(g.x, g.y);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  const hubText = (hub: Locator) =>
    hub.evaluate((el) => {
      const disc = [...el.querySelectorAll('circle')].find(
        (c) => !c.classList.contains('rn-focus'),
      )!;
      const text = el.querySelector('text')!;
      return {
        discWidth: 2 * Number(disc.getAttribute('r')),
        length: text.getComputedTextLength(),
        size: Number(text.getAttribute('font-size')),
        shown: text.textContent,
      };
    });

  // Wave 78: `ANNOUNCE_MS` (4000) and the guard of the timer's effect in `WheelNav.tsx`. The clock is the
  // test's own (`page.clock`, paused): the timer fires at exactly 4000 ms, 3999 are not enough. The
  // effect's `if (!announcement) return;` as `if (announcement) return;` never sets the timer: red.
  test('the announcement of an assigned shortcut stays 4000 ms in the status region, not 3999 and not 4001', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    // wave 106: the first announcement is exactly its text; the non-breaking space at the end (`flip`) is only for
    // the same text said again (`toHaveText` normalises white space, so the line above does not see it). The
    // mutant `flip: ... : true` (the first announcement with the space) survived before.
    expect(await page.getByRole('status').textContent()).toBe('Shortcut set to Avocado');
    await page.clock.runFor(3999);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(1);
    await expect(page.getByRole('status')).toHaveText('');
  });

  // Wave 178: the open page has its own `Frame`; `status={status}` there would cut the announcement off.
  test('an announcement is still said on a page that opens within its 4000 ms', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const g = await nav.geometry();
    const hub = await nav.gearCentre('bottom');
    await page.mouse.click(hub.x, hub.y);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await page.mouse.click(g.midX, g.contactY - 14);
    await expect(async () => {
      await page.clock.runFor(100);
      expect(await nav.isOpen()).toBe(true);
    }).toPass({ intervals: [20] });
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(4000);
    await expect(page.getByRole('status')).toHaveText('');
    await nav.expectOpen(true);
  });

  // Wave 128: `flip` in `announce` (`WheelNav.tsx`): the same text said again gets a trailing no-break space, so a
  // live region reads it as a change. Both hubs say "Shortcut set to Avocado" for the same page: the lower hub's tap
  // is the first announcement (no space), the upper hub's tap 300 ms later (inside the 4000 ms, the clock paused) the
  // same text again (with the space), and when it runs out the region is empty. `textContent` is read, because
  // `toHaveText` normalises white space. Mutants: `flip: prev?.text === text ? !prev.flip : false` as `flip: false`
  // or as `? prev.flip :`, and the `(announcement.flip ? '\u00a0' : '')` of `statusShown` as `''`: red.
  test('the same announcement said again ends with a no-break space', async ({ nav, page }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const lower = await nav.gearCentre('bottom');
    await page.mouse.click(lower.x, lower.y);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    expect(await page.getByRole('status').textContent()).toBe('Shortcut set to Avocado');
    await page.clock.runFor(300);
    const upper = await nav.gearCentre('top');
    await page.mouse.click(upper.x, upper.y);
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached(); // the tap is through
    expect(await page.getByRole('status').textContent()).toBe('Shortcut set to Avocado\u00a0');
    await page.clock.runFor(3999);
    expect(await page.getByRole('status').textContent()).toBe('Shortcut set to Avocado\u00a0');
    await page.clock.runFor(1);
    expect(await page.getByRole('status').textContent()).toBe('');
  });

  // wave 82: the cleanup `return () => window.clearTimeout(id)` of the flash timer in `WheelNav.tsx` (FLASH_MS 500).
  // Times are relative to the pause (T). Lower hub at T, upper hub at T + 300: the second flash lasts until T + 800. Without the cleanup the first
  // timer (T + 500) switches the second flash off after 200 ms.
  test('a second flash 300 ms after the first stays lit its own 500 ms', async ({ nav, page }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const lower = await nav.gearCentre('bottom');
    await page.mouse.click(lower.x, lower.y);
    // wave 93: both layers of the flash (the tint under the copy and the mark above) carry `data-lit`; the clock
    // is paused, so the 500 ms of the flash cannot run out between the click and the count
    await expect(page.locator('g[data-drop="bottom"][data-lit]')).toHaveCount(2);
    await page.clock.runFor(300);
    const upper = await nav.gearCentre('top');
    await page.mouse.click(upper.x, upper.y);
    await expect(nav.hub('top')).toContainText('Avocado');
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached();
    await page.clock.runFor(450); // T + 750: the first timer (T + 500) is past, the second (T + 800) is not
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached();
    await page.clock.runFor(50); // T + 800
    await expect(page.locator('g[data-lit]')).toHaveCount(0);
  });

  test('the shortcut name on a hub is shrunk to fit the gear (Apricot at the lower hub)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const w = await nav.geometry();
    await page.mouse.move(w.midX - 100, w.contactY - 100);
    await page.mouse.wheel(0, -100); // Apricot, the page before Avocado
    await nav.settled();
    await nav.expectCurrent('Apricot');
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y); // assign Apricot
    const m = await hubText(nav.hub('bottom'));
    expect(m.shown).toBe('Apricot'); // short enough to stay whole
    // the base size of the lower hub is larger (about 12 px) than what fits: fitted down (3.6 em in
    // 33 px: 9.2 px; wave 57: the capital A is 0.78 em, it was 0.58 and the size 9.7)
    expect(m.size).toBeGreaterThan(9);
    expect(m.size).toBeLessThan(10);
    expect(m.length).toBeLessThanOrEqual(m.discWidth);
    // wave 130: the room of the name is 1.7 of the disc radius (`fitLabel(label, r * 1.7, base)` in `WheelNav.tsx`) and
    // Apricot is 3.6 em wide, so the size over the radius is 1.7 / 3.6 whatever the font (the disc radius itself moves a
    // little with and without Inter: 38.87 and 38.81 px wide, sizes 9.177 and 9.163); the loose bounds above let 1.717
    // and 1.74 through, and 1.683 only by the cut of the next test; a band of 0.0005 is about 0.1 % of the factor
    expect(m.size / (m.discWidth / 2)).toBeCloseTo(1.7 / 3.6, 3);
  });

  test('a name that does not fit even at the smallest size is cut with an ellipsis (Avocado)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y); // assign Avocado: 4.26 em, 34 px at 8 px, 33 px of room
    const m = await hubText(nav.hub('bottom'));
    expect(m.shown).toBe('Avoca…');
    expect(m.size).toBe(8);
    expect(m.length).toBeLessThanOrEqual(m.discWidth);
  });

  test('Enter on a focused empty hub during a close transition assigns nothing and flashes nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=a/a2');
    await nav.expectOpen(true);
    await page.evaluate(() => {
      const seen: boolean[] = [];
      (window as unknown as { __lit: boolean[] }).__lit = seen;
      const check = () => {
        if (document.querySelector('g[data-lit]')) seen.push(true);
      };
      new MutationObserver(check).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });
    // the page closes: a transition runs while the hubs are there; Enter comes in the same task
    const t = await escapeThenEnterOnHub(page, 'bottom');
    const hub = nav.hub('bottom');
    await nav.untilElapsed(t, 700); // longer than the flash (500 ms) and the transition together
    await nav.settled();
    expect(await page.evaluate(() => (window as unknown as { __lit: boolean[] }).__lit)).toEqual(
      [],
    );
    await expect(hub).toHaveAttribute('aria-label', /^Set shortcut to /);
  });

  test('Enter on a hub with a shortcut during a close transition opens nothing', async ({
    nav,
    page,
  }) => {
    // wave 70: `if (transition || !page) return` in `openPage` (`&&` would open the shortcut page in
    // the middle of the close transition)
    await nav.goto('keys=1&start=a/a2');
    await nav.expectOpen(true);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter'); // the lower hub takes Apricot, no assign window is started
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Apricot (lower hub)',
    );
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    const t = await escapeThenEnterOnHub(page, 'bottom');
    await nav.untilElapsed(t, 700); // an opening would be done 260 ms (`OPEN_MS`) after the Enter
    await nav.expectOpen(false);
    await nav.settled(); // the wheel is back
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Apricot (lower hub)',
    );
  });

  test('a container at the contact becomes the shortcut: a tap opens its ring; inside it the hub falls back', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.app('navigate', 'c');
    // the request settles the area on its middle page; no intermediate glide state is accepted
    await nav.expectCurrent('Box');
    await nav.settled();
    const hub = nav.hub('bottom');
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    // the assign window (500 ms) starts when the tap is handled, which is before this line: `t` taken here can only be
    // later than its start, so 560 ms after `t` the window is over whatever the round trip of the click took
    const t = await nav.now();
    await expect(hub).toHaveAttribute('aria-label', 'Shortcut to Box (lower hub)'); // the container itself
    await page.keyboard.press('ArrowLeft');
    await nav.expectCurrent('Cocoa');
    await nav.untilElapsed(t, 560); // real time: the assign window of the hub (500 ms) is over: a tap opens, it is no double tap
    await page.mouse.click(g.x, g.y); // the shortcut opens the container's ring
    await expect(nav.piece('Xylo')).toHaveCount(2);
    // inside that ring the container is not on the shown level: the hub does not resolve it
    await expect(hub).not.toHaveAttribute('aria-label', 'Shortcut to Box (lower hub)');
  });

  test('drop a carried hub on the other hub: the carried hub takes the page at the contact', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const top = await nav.gearCentre('top');
    await nav.dragHubTo('bottom', top);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await nav.expectCurrent('Avocado'); // carrying a gear did not turn the wheel
    // and the reverse direction
    const w = await nav.geometry();
    await page.mouse.move(w.midX - 100, w.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    const bottom = await nav.gearCentre('bottom');
    await nav.dragHubTo('top', bottom);
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Almond (upper hub)');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
  });

  // Wave 116: everything that is drawn above the wheels, apart from the hit areas of the pieces and the hubs, takes
  // no pointer events: the zones are decided from the pointer's coordinates (`zoneAt`), so the name of a piece, the
  // contact cross, the outline of the marked piece, the focus contour, a gear and the label of a hub must not take the
  // hit away from what lies below (a click on a contour or on a label would else not reach its piece or hub). Each of
  // the nine `pointerEvents: 'none'` that survived `tsc`, `npm test` and the whole e2e suite is pinned by the computed
  // style of its element (`Ring.tsx` names, contour group and outline, `GearTrain.tsx` gears behind and in the train,
  // the carried copy, `WheelNav.tsx` label of a hub and contact cross). The paths inside the contour group take it by
  // inheritance, so their own declaration is equivalent as long as the group has it.
  test('names, outlines, contours, gears, labels and the contact cross take no pointer events', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter'); // the lower hub takes the page at the contact: it shows a name
    await page.keyboard.press('Shift+Tab'); // the upper hub
    await page.keyboard.press('Shift+Tab'); // the piece before the hubs: its focus contour is drawn
    await expect(page.locator('path.rn-focus-on')).toHaveCount(2);
    // Wave 118: the elements are looked up and read in ONE `page.evaluate`, i.e. in one task. `locator.evaluateAll` looks
    // them up first and reads them in a second protocol call; a React commit in between (the tab stop reveal glides for
    // 200 ms and the marked piece changes under it: `Ring.tsx` key `outline-<id>`) detaches the path, and the computed
    // style of a detached element is `""`, not `none`. That was the whole flake of waves 116 and 117 (`isConnected` was
    // `false` in every bad read); a pause of some frames only made the window rarer, it never closed it.
    const events = (selector: string) =>
      page.evaluate(
        (s) => [...document.querySelectorAll(s)].map((el) => getComputedStyle(el).pointerEvents),
        selector,
      );
    const parents = (selector: string) =>
      page.evaluate(
        (s) =>
          [...document.querySelectorAll(s)].map(
            (el) => getComputedStyle(el.parentElement!).pointerEvents,
          ),
        selector,
      );
    const groups: [string, () => Promise<string[]>, number][] = [
      ['the names of the pieces', () => events('g[role="button"]:not([data-hub]) text'), 15],
      ['the outline of the marked piece', () => events('path[stroke-width="2.5"]'), 1],
      ['the focus contour group', () => parents('path.rn-focus-on'), 2],
      ['the focus contour paths', () => events('path.rn-focus-on'), 2],
      ['the gears', () => events('[data-gear]'), 5],
      ['the label of a hub', () => events('g[role="button"][data-hub] text'), 1],
      ['the contact cross', () => events('path[d*="h20"]'), 1],
    ];
    for (const [what, read, least] of groups) {
      const values = await read();
      expect(values.length, `${what}: how many there are`).toBeGreaterThanOrEqual(least);
      expect(values, what).toEqual(values.map(() => 'none'));
    }
    // the carried copy of a hub gear (while a hub is dragged)
    const from = await nav.gearCentre('bottom');
    const top = await nav.gearCentre('top');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(top.x, top.y, { steps: 10 });
    await expect(page.locator('g[data-copy="bottom"]')).toBeAttached();
    expect(await events('g[data-copy]'), 'the carried copy').toEqual(['none']);
    await page.mouse.up();
  });

  test('while a hub is carried the other gear and the idler light up; a drop elsewhere does nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const from = await nav.gearCentre('bottom');
    const top = await nav.gearCentre('top');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(top.x, top.y, { steps: 10 });
    await expect(page.locator('g[data-copy="bottom"]')).toBeAttached();
    // wave 92 (`copyNode` in `WheelNav.tsx`): the carried copy names the page at the contact. Its width fits the name or cuts
    // it with an ellipsis (`fitLabel`), which depends on the font: the text always starts with the name's first letters
    await expect(page.locator('g[data-copy="bottom"]')).toHaveText(/^Av/);
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached();
    // the label of the idler is not there while the idler is not the target (wave 80)
    await expect(page.getByText('Remove shortcut', { exact: true })).toHaveCount(0);
    const idler = await nav.gearCentre('idler');
    await page.mouse.move(idler.x, idler.y, { steps: 6 });
    await expect(page.locator('g[data-drop="idler"][data-lit]').first()).toBeAttached();
    await expect(page.locator('g[data-drop="idler"]').filter({ hasText: '×' })).toHaveCount(1);
    // wave 104: the × is a `<text>` of the idler's mark layer, not a bare text node (a `hasText` filter on the
    // group also counts that), and the mark layer of a hub has no empty `<text>` (`x &&` in `highlight`)
    await expect(
      page.locator('g[data-drop="idler"] > text').filter({ hasText: /^×$/ }),
    ).toHaveCount(1);
    await expect(page.locator('g[data-drop="top"] text')).toHaveCount(0);
    // the label "Remove shortcut" stands under the red × of the idler only (wave 80): once there, not on a hub
    await expect(page.getByText('Remove shortcut', { exact: true })).toHaveCount(1);
    await expect(
      page.locator('g[data-drop="idler"]').getByText('Remove shortcut', { exact: true }),
    ).toHaveCount(1);
    await expect(
      page.locator('g[data-drop="top"]').getByText('Remove shortcut', { exact: true }),
    ).toHaveCount(0);
    // drop on an empty corner of the screen
    const w = await nav.geometry();
    await page.mouse.move(w.left + 15, w.top + w.height - 15, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('g[data-copy]')).toHaveCount(0);
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
  });

  // wave 154: the colours of the idler's "remove shortcut" target in both colour schemes (`removeColors(dark)`, `f.ground`,
  // `labelColor` in `WheelNav.highlight`). Unit tests only see the pure function and the source text; a `removeColors(false)`,
  // `remove.text` where `remove.mark` belongs, a `fill={labelColor}` on the cross or a halo in the text colour changed nothing
  // in a test before. Read as computed style, so the rendered paint is compared, not the source.
  for (const scheme of ['light', 'dark'] as const) {
    test(`the idler target paints its tint, ring, cross and hint in the ${scheme} colours`, async ({
      nav,
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await nav.goto();
      const from = await nav.gearCentre('bottom');
      const idler = await nav.gearCentre('idler');
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(idler.x, idler.y, { steps: 10 });
      const hint = page
        .locator('g[data-drop="idler"]')
        .getByText('Remove shortcut', { exact: true });
      await expect(hint).toHaveCount(1);
      const paint = await page.evaluate(() => {
        const groups = [...document.querySelectorAll('g[data-drop="idler"]')];
        const styleOf = (el: Element) => {
          const c = getComputedStyle(el);
          return { fill: c.fill, stroke: c.stroke };
        };
        const find = (sel: string, text?: string) =>
          groups
            .flatMap((g) => [...g.querySelectorAll(sel)])
            .filter((el) => text === undefined || el.textContent === text);
        const tint = find('circle').filter((c) => getComputedStyle(c).fill !== 'none');
        const ring = find('circle').filter((c) => getComputedStyle(c).fill === 'none');
        return {
          tint: tint.map(styleOf),
          ring: ring.map(styleOf),
          cross: find('text', '×').map(styleOf),
          hint: find('text', 'Remove shortcut').map(styleOf),
        };
      });
      const red = 'rgb(209, 36, 47)'; // #d1242f: tint, ring and cross in both schemes
      const hintFill = scheme === 'dark' ? 'rgb(255, 123, 114)' : red; // #ff7b72 on the dark ground (4.5:1)
      const ground = scheme === 'dark' ? 'rgb(13, 17, 23)' : 'rgb(246, 248, 250)'; // #0d1117 / #f6f8fa: the halo
      expect(paint.tint.map((t) => t.fill)).toEqual([red]);
      expect(paint.ring.map((r) => r.stroke)).toEqual([red]);
      expect(paint.cross).toEqual([{ fill: red, stroke: ground }]);
      expect(paint.hint).toEqual([{ fill: hintFill, stroke: ground }]);
      await page.mouse.up();
    });
  }

  test('the upper hub carried over the lower gear lights the lower gear, not the upper one', async ({
    nav,
    page,
  }) => {
    // wave 80: the mirror of the test above. `otherHub` is the hub that is not carried: with the
    // condition of `dragging.hub === 'bottom' ? 'top' : 'bottom'` always true, carrying the upper hub
    // lit nothing over the lower gear.
    await nav.goto();
    const from = await nav.gearCentre('top');
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(bottom.x, bottom.y, { steps: 10 });
    await expect(page.locator('g[data-copy="top"]')).toBeAttached();
    await expect(page.locator('g[data-drop="bottom"][data-lit]').first()).toBeAttached();
    await expect(page.locator('g[data-drop="top"][data-lit]')).toHaveCount(0);
    await expect(page.locator('g[data-drop="bottom"]').getByText('Remove shortcut')).toHaveCount(0);
    await page.mouse.up();
    await expect(page.locator('g[data-copy]')).toHaveCount(0);
  });

  test('a tap flash on one hub followed at once by a carried gear that has that hub as its drop target raises no console error', async ({
    nav,
    page,
  }) => {
    // The e2e bundle is React's development build, which reports two children with the same key on
    // the console; the fixtures fail a test on any console error. The flash lasts 500 ms, so the
    // drag starts right after the tap. The test asserts no overlap itself (only the quiet console at the end,
    // nothing about both marks being on the hub together): a slow machine, where the flash is over before the
    // carried gear shows its marks, makes it pass without the overlap.
    await nav.goto();
    const bottom = await nav.gearCentre('bottom');
    const top = await nav.gearCentre('top');
    await page.mouse.click(bottom.x, bottom.y); // assigns: the bottom hub flashes
    await page.mouse.move(top.x, top.y);
    await page.mouse.down();
    await page.mouse.move(top.x + 40, top.y + 80, { steps: 4 }); // carry the top gear: the bottom hub is its drop target
    await expect(page.locator('g[data-copy="top"]')).toBeAttached();
    await page.mouse.up();
    await nav.quiet(5);
  });

  // Wave 91 (A-B4, documented as a known limitation, behaviour unchanged): `pageLabel` leaves out the area
  // when the page has the area's name, so the area piece (lower ring: turns it) and the page piece (upper ring:
  // opens it) are two tab stops with one accessible name. In a flat tree every page is on both rings.
  test('a page named like its area shares its accessible name with the area piece (known limitation)', async ({
    nav,
    page,
  }) => {
    await nav.goto('names=Alpha|Beet|Bear|Beat');
    await expect(page.getByRole('button', { name: 'Alpha', exact: true })).toHaveCount(2);
    // the pages of the other areas carry their area ("Beet · Alpha"): those names are unique
    await expect(page.getByRole('button', { name: 'Beet · Alpha', exact: true })).toHaveCount(1);
    await nav.goto('tiny=flat');
    for (const name of ['Apple', 'Apricot', 'Avocado'])
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(2);
  });

  test('the two hubs tell themselves apart for a screen reader', async ({ nav, page }) => {
    await nav.goto();
    await expect(nav.hub('bottom')).toMatchAriaSnapshot(
      '- button "Set shortcut to Avocado (lower hub)"',
    );
    await expect(nav.hub('top')).toMatchAriaSnapshot(
      '- button "Set shortcut to Avocado (upper hub)"',
    );
    // by role and name each hub is found once (a list of buttons has no two alike)
    await expect(page.getByRole('button', { name: /^Set shortcut to Avocado/ })).toHaveCount(2);
    await expect(
      page.getByRole('button', { name: 'Set shortcut to Avocado (upper hub)' }),
    ).toHaveCount(1);
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    // the same page on both hubs: still two names
    await nav.hub('top').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('bottom')).toMatchAriaSnapshot(
      '- button "Shortcut to Avocado (lower hub)"',
    );
    await expect(nav.hub('top')).toMatchAriaSnapshot('- button "Shortcut to Avocado (upper hub)"');
  });

  // Wave 94: the guard is a window of 500 ms (`FLASH_MS`, measured with `performance.now()`) that starts at the
  // assigning tap. The clock is the test's own (`page.clock`, paused): the second press comes exactly `delay` ms
  // after the first, whatever the machine does (before wave 94 the gap was made of real-time waits and a
  // measured delay, which a loaded machine stretched past the window: 12 of 12 runs failed under three busy
  // loops on the one core). The page stays closed inside the window and opens from its end; 499 ms is still
  // inside, 500 is the first that opens (`<`, not `<=`), so the window is pinned to exactly `FLASH_MS`.
  // Killed: no guard (the early presses open), a shorter or longer window (350/499 or 500/600 flip), `<` as `<=`
  // (500 stays closed).
  const CASES = [
    { delay: 200, opens: false },
    { delay: 350, opens: false },
    { delay: 499, opens: false },
    { delay: 500, opens: true },
    { delay: 600, opens: true },
    { delay: 700, opens: true },
  ] as const;

  /** Presses the lower hub (mouse) or the focused upper hub (Enter) twice, the second `delay` ms of clock time later. */
  async function twoPresses(
    nav: Nav,
    page: Page,
    how: 'mouse' | 'enter',
    delay: number,
  ): Promise<void> {
    await page.clock.install({ time: 0 });
    await nav.goto();
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const hub = nav.hub(how === 'mouse' ? 'bottom' : 'top');
    if (how === 'enter') await hub.focus();
    const press = async () => {
      if (how === 'mouse') {
        const g = await nav.gearCentre('bottom');
        await page.mouse.click(g.x, g.y);
      } else {
        await page.keyboard.press('Enter');
      }
    };
    await press(); // assigns Avocado: the window starts here
    await expect(hub).toHaveAttribute('aria-label', /^Shortcut to Avocado/);
    await page.clock.runFor(delay);
    await press();
    // an opening that was not ignored would be done 260 ms (`OPEN_MS`) after the press: a second of clock time is room enough
    await page.clock.runFor(1000);
  }

  for (const reduced of [false, true]) {
    for (const { delay, opens } of CASES) {
      test(`a second tap ${delay} ms after the assigning tap ${opens ? 'opens the page' : 'is ignored'}${reduced ? ' (reduced motion: the same 500 ms window; the flash itself is checked in `media.spec.ts`)' : ''}`, async ({
        nav,
        page,
      }) => {
        if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
        await twoPresses(nav, page, 'mouse', delay);
        if (opens) {
          await nav.expectOpen(true);
          await expect(nav.sheet).toContainText('Page Avocado');
        } else {
          await nav.expectOpen(false);
          await expect(nav.hub('bottom')).toHaveAttribute(
            'aria-label',
            'Shortcut to Avocado (lower hub)',
          );
        }
      });
    }
  }

  for (const { delay, opens } of CASES.filter((c) => c.delay !== 200)) {
    test(`the same for Enter on a focused empty hub: a second press ${delay} ms later ${opens ? 'opens the page' : 'is ignored'}`, async ({
      nav,
      page,
    }) => {
      await twoPresses(nav, page, 'enter', delay);
      if (opens) {
        await nav.expectOpen(true);
      } else {
        await nav.expectOpen(false);
        // and once the window is over a press opens it, as before
        await page.keyboard.press('Enter');
        await page.clock.runFor(1000);
        await nav.expectOpen(true);
      }
    });
  }

  test('pieces and hubs show the pointer cursor; a carried hub shows grabbing', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const cursor = (loc: ReturnType<Nav['hub']>) =>
      loc.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursor(nav.hub('bottom'))).toBe('pointer');
    expect(await cursor(nav.hub('top'))).toBe('pointer');
    expect(await cursor(nav.piece('Avocado'))).toBe('pointer');
    expect(await nav.wheel.evaluate((el) => getComputedStyle(el).cursor)).not.toBe('grabbing');
    const g = await nav.gearCentre('bottom');
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x + 60, g.y - 60, { steps: 6 });
    await expect(nav.wheel).toHaveCSS('cursor', 'grabbing');
    await page.mouse.up();
    await expect(nav.wheel).not.toHaveCSS('cursor', 'grabbing');
  });

  test('dropping a hub on the idler gear removes its shortcut', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y); // assign Avocado
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await nav.dragHubTo('bottom', await nav.gearCentre('idler'));
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
  });

  test('dropping an empty hub on the idler gear removes nothing and announces nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.dragHubTo('bottom', await nav.gearCentre('idler'));
    await nav.quiet(20);
    expect(await page.getByRole('status').textContent()).toBe(''); // nothing announced
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
    // control: with a shortcut the same drop is announced
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    await nav.dragHubTo('bottom', await nav.gearCentre('idler'));
    await expect(page.getByRole('status')).toHaveText('Shortcut removed from the lower hub');
  });

  // Wave 178: with the default texts a `DEFAULT_TEXTS.shortcutDelete` in place of `texts.shortcutDelete` under the
  // idler (`WheelNav.tsx`) cannot be seen. The announcement comes along (`shortcutRemovedFrom` instead of the fallback).
  test("the app's own texts stand under the idler and in the announcement of a removal", async ({
    nav,
    page,
  }) => {
    await nav.goto('removetexts=1');
    const from = await nav.gearCentre('bottom');
    await page.mouse.click(from.x, from.y);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    const idler = await nav.gearCentre('idler');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(idler.x, idler.y, { steps: 14 });
    await expect(page.locator('g[data-drop="idler"] > text')).toHaveText(['×', 'Take it off']);
    await page.mouse.up();
    await expect(page.getByRole('status')).toHaveText('Off: lower');
  });

  test('shortcuts survive a reload (localStorage) and a removal does too', async ({
    nav,
    page,
  }) => {
    await nav.goto('shortcuts=1');
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await nav.dragHubTo('bottom', await nav.gearCentre('top'));
    await nav.dragHubTo('top', await nav.gearCentre('bottom')); // and back: both hold Avocado
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    const stored = await page.evaluate((k) => localStorage.getItem(k), STORE);
    expect(stored).toContain('a/a3');

    await page.reload();
    await nav.wheel.waitFor();
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );

    await nav.dragHubTo('top', await nav.gearCentre('idler'));
    await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
    await page.reload();
    await nav.wheel.waitFor();
    await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
  });

  // Wave 144 (audit A of wave 143): `readRaw(storage ?? browserStorage(), storageKey)` in the `set` of
  // `useShortcuts.ts` as `readRaw(storage, storageKey)` survived `tsc`, `npm test` and the whole suite, because
  // `WheelNav` never passes `storage`, so the merge with what another tab stored was tested on no real path.
  // Two pages of one browser context share the localStorage: the stale one (loaded before the other wrote)
  // must replace only the hub it touches, not wipe the other hub.
  test('two tabs: a stale tab that assigns the other hub keeps what the first tab stored', async ({
    nav,
    page,
    context,
  }) => {
    await nav.goto('shortcuts=1');
    const second = await context.newPage();
    second.on('pageerror', (e) => nav.problems.push(`pageerror: ${e.message}`));
    second.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning')
        nav.problems.push(`console ${m.type()}: ${m.text()}`);
    });
    const other = new Nav(second);
    await other.goto('shortcuts=1'); // loaded now, with nothing stored: it is the stale tab from here on
    await expect(other.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);

    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y); // the first tab assigns the lower hub
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    expect(
      JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORE)) ?? 'null'),
    ).toEqual({ v: 1, bottom: 'a/a3' });

    const top = await other.gearCentre('top');
    await second.mouse.click(top.x, top.y); // the stale tab does not know the lower hub: it assigns the upper one
    await expect(other.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    expect(
      JSON.parse((await second.evaluate((k) => localStorage.getItem(k), STORE)) ?? 'null'),
    ).toEqual({ v: 1, top: 'a/a3', bottom: 'a/a3' }); // both: the merge read the other tab's write
  });

  test('a hub whose shortcut is not on the level shown assigns there and overwrites the stored one (known limitation, wave 68)', async ({
    nav,
    page,
  }) => {
    await nav.goto('shortcuts=1');
    const top = await nav.gearCentre('top');
    await page.mouse.click(top.x, top.y); // assigns the page at the contact on the top level
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    expect(
      JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORE)) ?? 'null'),
    ).toMatchObject({
      top: 'a/a3',
    });
    await nav.app('navigate', 'c/box'); // the inner ring of a container: another level
    await nav.expectCurrent('Xigua');
    await nav.settled();
    // a/a3 is not on this level: the hub does not resolve it, the tap assigns here
    await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to Xigua/);
    const t = await nav.now();
    await nav.untilElapsed(t, 560); // keep clear of the double-tap window of the first assignment
    const again = await nav.gearCentre('top');
    await page.mouse.click(again.x, again.y);
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Xigua (upper hub)');
    const stored = JSON.parse(
      (await page.evaluate((k) => localStorage.getItem(k), STORE)) ?? 'null',
    );
    expect(stored.top).toBe('box/x1'); // the stored a/a3 of the top level is gone
    expect(JSON.stringify(stored)).not.toContain('a/a3');
  });

  test('broken stored data is ignored: the hubs start empty', async ({ nav, page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, '{not json'), STORE);
    await nav.goto('shortcuts=1');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
  });

  // Wave 91 (mutants: `current.current = start.current` replaced by `void 0;` in `useShortcuts.ts`, at the
  // key that goes away and at the new key with nothing stored): `WheelNav` builds its next value from that
  // ref, so a stale ref brought the hub of the old key back with the next assignment.
  for (const next of [undefined, 'e2e-shortcuts-other'] as const) {
    test(`the storage key ${next === undefined ? 'goes away' : 'changes to one that holds nothing'} at run time: the next assignment does not bring back the hub of the old key`, async ({
      nav,
      page,
    }) => {
      await nav.goto('shortcuts=1');
      const top = await nav.gearCentre('top');
      await page.mouse.click(top.x, top.y); // assigns the page at the contact to the upper hub
      await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
      await expect(page.locator('g[data-lit]')).toHaveCount(0); // the flash of the assignment is over
      await page.evaluate((k) => window.__app.setShortcutsKey(k), next);
      await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
      await expect(nav.hub('bottom')).toHaveAttribute('aria-label', /^Set shortcut to/);
      const bottom = await nav.gearCentre('bottom');
      await page.mouse.click(bottom.x, bottom.y);
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
      // not the old key's shortcut again
      await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
    });
  }
});

// The hubs' old actions (no shortcut set): the lower hub jumps to `jumpTarget` (or, without one on the
// level shown, runs `extraAction`), the upper hub runs `extraAction` while a jump target exists.
test.describe('hub jump target and extra action', () => {
  test('the lower hub opens the jump target, even the first page of the level; the upper hub runs the extra action', async ({
    nav,
    page,
  }) => {
    // Apple (a/a1) is index 0 of the level: `k < 0` (no target) must not be taken for `k <= 0`
    await nav.goto('jump=a/a1&extra=1');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Extra');
    const top = await nav.gearCentre('top');
    await page.mouse.click(top.x, top.y);
    await expect.poll(() => nav.log).toContain('extra');
    await nav.expectOpen(false); // the upper hub never opens the target
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple');
    expect((await nav.log).filter((l) => l === 'extra')).toHaveLength(1); // the lower hub did not run it
  });

  test('the lower hub opens a jump target on the first page of the level without an extra action', async ({
    nav,
    page,
  }) => {
    // wave 70: `jumpIndex() >= 0` in `tapHub` (`> 0` would take index 0 for "no old action" and assign
    // the page at the contact instead). The extra action is absent: it would hide the difference.
    await nav.goto('jump=a/a1');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple');
  });

  test('an upper hub whose extra action has an empty label is named by the empty-shortcut text, not by the page at the contact', async ({
    nav,
  }) => {
    // wave 80: `label || (withJump && extraAction ? empty : assignAria)` in `hubLook`: with a jump target and
    // an extra action without a label the tap runs the action, so the name must not promise an assignment
    // ("Set shortcut to Avocado"); the condition as `false` is red
    await nav.goto('jump=a/a1&extra=empty');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to the current page (upper hub)',
    );
    // the control: without the extra action the same hub does assign, and says so
    await nav.goto('jump=a/a1');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
  });

  test('without a jump target an extra action does not change the upper hub: it still assigns, and says so', async ({
    nav,
    page,
  }) => {
    // wave 97: `withJump && extraAction ? empty : assignAria` in `hubLook`: the extra action belongs to the
    // upper hub only together with a jump target, so here a tap on it assigns the page at the contact and the
    // name must promise exactly that; `true && extraAction` (the condition without `withJump`) names it
    // "Set shortcut to the current page (upper hub)" and is red
    await nav.goto('extra=1');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    // the lower hub of the same page runs the extra action (the test below this one taps it and checks the action)
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Extra');
    // wave 176: the tap and Enter do what the name says; `withJump && !!extraAction` in `tapHub` as
    // `!!extraAction` ran the extra action instead of assigning, and only the name was checked here
    const top = await nav.gearCentre('top');
    await page.mouse.click(top.x, top.y);
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    expect(await nav.log, 'after the tap').not.toContain('extra');
    await nav.goto('extra=1'); // a fresh page: the shortcut is gone
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await nav.hub('top').focus();
    await page.keyboard.press('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    expect(await nav.log, 'after Enter').not.toContain('extra');
    await nav.expectOpen(false);
  });

  test('without a jump target the lower hub runs the extra action itself', async ({
    nav,
    page,
  }) => {
    await nav.goto('extra=1');
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Extra');
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await expect.poll(() => nav.log).toContain('extra');
    await nav.expectOpen(false);
  });

  test('a jump target that is not on the level shown falls back to the extra action', async ({
    nav,
    page,
  }) => {
    await nav.goto('jump=nowhere&extra=1');
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await expect.poll(() => nav.log).toContain('extra');
    await nav.expectOpen(false);
  });

  test('the jump target is read again every minute: the label follows a target that changed meanwhile', async ({
    nav,
    page,
  }) => {
    // the clock is installed before the page loads, so the hook's interval is the fake one
    await page.clock.install();
    await nav.goto('jump=a/a1');
    await page.clock.resume(); // time flows again (animations, the effects of the first render)
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await page.evaluate(() => window.__app.setJump('a/a4')); // changes the answer, renders nothing
    await nav.quiet(10);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await page.clock.fastForward(61_000); // the minute tick
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Almond',
    );
  });

  // wave 92: the dependency list of the tick's effect in `WheelNav.tsx` (`[withJump]`). An app that gives `jumpTarget` only
  // after the mount (first none) needs the effect to run again when `withJump` turns true; with `[]` the interval never
  // starts and the label never follows a target that changes without another render.
  test('a jump target given after the mount is read again every minute too', async ({
    nav,
    page,
  }) => {
    await page.clock.install();
    await nav.goto('jump=a/a1&jumplate=1');
    await page.clock.resume();
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
    await page.evaluate(() => window.__app.setJumpEnabled(true)); // renders: the target is there now
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await page.evaluate(() => window.__app.setJump('a/a4')); // changes the answer, renders nothing
    await nav.quiet(10);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await page.clock.fastForward(61_000); // the minute tick
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Almond',
    );
  });

  test('a tap on the lower hub opens the target of the last render, the one its label names, not the one the app answers now', async ({
    nav,
    page,
  }) => {
    await nav.goto('jump=a/a1');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await page.evaluate(() => window.__app.setJump('a/a4')); // changes the answer, renders nothing
    await nav.quiet(10);
    const bottom = await nav.gearCentre('bottom');
    await page.mouse.click(bottom.x, bottom.y);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple'); // what the label said, not Almond
  });
});

test.describe('hub shortcuts with a finger', () => {
  test.use({ hasTouch: true });

  test('a thumb tap assigns; the carried copy rides 56 px above the finger', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const bottom = await nav.gearCentre('bottom');
    await page.touchscreen.tap(bottom.x, bottom.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );

    const f = await finger(page);
    const top = await nav.gearCentre('top');
    await f.down(bottom);
    for (let i = 1; i <= 10; i++) {
      await f.move({ x: bottom.x, y: bottom.y + ((top.y + 56 - bottom.y) * i) / 10 });
    }
    // the finger is 56 px under the top gear's centre: the copy is over it, the gear lights up
    await expect(page.locator('g[data-copy="bottom"]')).toBeAttached();
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached();
    const lift = () =>
      page.locator('g[data-copy="bottom"]').evaluate((el) => {
        const svg = el.closest('svg')!.getBoundingClientRect();
        const m = /translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(el.getAttribute('transform') ?? '');
        return { x: svg.left + Number(m?.[1]), y: svg.top + Number(m?.[2]) };
      });
    // the last move may still be rendering: poll
    await expect.poll(async () => (await lift()).y).toBeCloseTo(top.y, 0); // finger at top.y + 56
    expect((await lift()).x).toBeCloseTo(bottom.x, 0);
    await f.up();
    await f.done();
    await expect(page.locator('g[data-copy]')).toHaveCount(0);
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
  });
});

// Wave 60: mutants of the hub look in `WheelNav.tsx` that survived: the upper hub with a jump target but
// no extra action, the faded hub while it is carried, and the disc behind a label.
test.describe('hub look', () => {
  test('an upper hub with a jump target but no extra action is a plain assign hub', async ({
    nav,
    page,
  }) => {
    await nav.goto('jump=a/a1');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Jump to the suggested page: Apple',
    );
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    const top = await nav.gearCentre('top');
    await page.mouse.click(top.x, top.y);
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    await nav.expectOpen(false);
  });

  test('the carried hub is faded to 0.3, the other one is not; a hub that shows a label has a disc of 0.9', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const hubOpacity = (which: 'top' | 'bottom') =>
      nav.hub(which).evaluate((el) => el.getAttribute('opacity'));
    expect(await hubOpacity('bottom')).toBe('1');
    expect(await hubOpacity('top')).toBe('1');
    const from = await nav.gearCentre('bottom');
    const g = await nav.geometry();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 120, g.contactY + 40, { steps: 8 });
    await expect.poll(() => hubOpacity('bottom')).toBe('0.3');
    expect(await hubOpacity('top')).toBe('1');
    // the disc behind the label of the lower hub (it always has one)
    await expect(nav.hub('bottom').locator('> circle[opacity="0.9"]')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => hubOpacity('bottom')).toBe('1');
  });
});

test.describe('hub drawing details (wave 93)', () => {
  // Presentation attributes read from the computed style (no text measured, so no dependence on the font).
  const style = (loc: Locator, ...props: string[]) =>
    loc.evaluate((el, names) => {
      const cs = getComputedStyle(el);
      return names.map((n) => cs.getPropertyValue(n));
    }, props);

  test('the cross where the wheels touch is drawn: 20 px arms, 2 px stroke, half opaque', async ({
    nav,
  }) => {
    // `strokeWidth={2}` of the contact cross in `WheelNav`: without a stroke width a path with only a stroke
    // would still draw at the default 1 px, so the width itself is pinned; it shows where the page is chosen
    await nav.goto();
    const cross = nav.wheel.locator('path[d$="v20"]');
    await expect(cross).toHaveCount(1);
    expect(await style(cross, 'stroke-width', 'opacity', 'stroke')).toEqual([
      '2px',
      '0.5',
      expect.not.stringMatching(/^(none|)$/),
    ]);
  });

  test('a lit drop target and a waiting one differ in both layers; the carried copy has its shadow and outline', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const from = await nav.gearCentre('bottom');
    const top = await nav.gearCentre('top');
    const g = await nav.geometry();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // first away from both gears: the upper gear waits (dashed outline, faint tint), nothing is lit
    await page.mouse.move(g.midX + 140, g.contactY + 60, { steps: 8 });
    await expect(page.locator('g[data-copy="bottom"]')).toBeAttached();
    const waiting = page.locator('g[data-drop="top"]');
    await expect(waiting).toHaveCount(2);
    await expect(page.locator('g[data-lit]')).toHaveCount(0);
    const wTint = waiting.nth(0).locator('circle');
    const wMark = waiting.nth(1).locator('circle');
    expect(await style(wTint, 'fill-opacity')).toEqual(['0.08']);
    expect(await style(wMark, 'stroke-width', 'opacity', 'stroke-dasharray')).toEqual([
      '2px',
      '0.6',
      '6px, 5px',
    ]);
    // then over it: both layers are lit (`data-lit` on each), the tint is stronger, the outline solid and thick
    await page.mouse.move(top.x, top.y, { steps: 10 });
    const lit = page.locator('g[data-drop="top"][data-lit]');
    await expect(lit).toHaveCount(2);
    expect(await style(lit.nth(0).locator('circle'), 'fill-opacity')).toEqual(['0.28']);
    expect(
      await style(lit.nth(1).locator('circle'), 'stroke-width', 'opacity', 'stroke-dasharray'),
    ).toEqual(['4px', '1', 'none']);
    // the idler waits, red, with its × and without a lit mark
    await expect(page.locator('g[data-drop="idler"]')).toHaveCount(2);
    await expect(page.locator('g[data-drop="idler"][data-lit]')).toHaveCount(0);
    // wave 104: exactly one `<text>` in the idler's groups, the ×; none in those of the hub (no empty `<text>`)
    await expect(page.locator('g[data-drop="idler"] > text')).toHaveCount(1);
    await expect(page.locator('g[data-drop="idler"] > text')).toHaveText('×');
    await expect(page.locator('g[data-drop="top"] text')).toHaveCount(0);
    // the carried copy: a shadow disc (0.22) and a 2 px outline of the gear
    const copy = page.locator('g[data-copy="bottom"]');
    expect(await style(copy.locator('> circle').first(), 'opacity')).toEqual(['0.22']);
    expect(await style(copy.locator('> path'), 'stroke-width')).toEqual(['2px']);
    // the idler as target: its layers are lit
    const idler = await nav.gearCentre('idler');
    await page.mouse.move(idler.x, idler.y, { steps: 8 });
    await expect(page.locator('g[data-drop="idler"][data-lit]')).toHaveCount(2);
    await expect(page.locator('g[data-drop="top"][data-lit]')).toHaveCount(0);
    await page.mouse.up();
    await expect(page.locator('g[data-copy]')).toHaveCount(0);
    await expect(page.locator('g[data-drop]')).toHaveCount(0);
  });

  test('the gears have a 1.5 px edge, and only the carried one is see-through', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const gear = (name: string) => nav.wheel.locator(`g[data-gear="${name}"]`);
    await expect(gear('bottom')).toHaveCount(1);
    expect(await style(gear('bottom').locator('> path'), 'stroke-width')).toEqual(['1.5px']);
    expect(await gear('bottom').getAttribute('opacity')).toBe('1');
    const from = await nav.gearCentre('bottom');
    const g = await nav.geometry();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 120, g.contactY + 40, { steps: 8 });
    // `faded={dragging?.hub ?? undefined}`: the gear under the carried copy goes to 0.3, the other stays whole
    await expect.poll(() => gear('bottom').getAttribute('opacity')).toBe('0.3');
    expect(await gear('top').getAttribute('opacity')).toBe('1');
    await page.mouse.up();
    await expect.poll(() => gear('bottom').getAttribute('opacity')).toBe('1');
  });
});

// Wave 114: `hubs.onPointerDown` takes a press on a hub zone first, but its `locked` also holds while a finger holds a
// wheel; the grip's own `locked` does not. With `z.zone === 'hub' ? undefined : wheelFor(z)` as `false ? …` a second
// finger on a hub zone took the first finger's hold over and the wheel stopped following the first finger.
test.describe('two fingers', () => {
  test('a second finger that lands on a hub does not take the hold of the first one over', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const hub = await nav.gearCentre('bottom');
    const cdp = await page.context().newCDPSession(page);
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      ...points: { x: number; y: number; id: number }[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const y = g.contactY - 100; // on the upper wheel, away from the hubs
    const first = (dx: number) => ({ x: g.midX + dx, y, id: 1 });
    const second = { x: hub.x, y: hub.y, id: 2 };
    const labelX = async () =>
      (await nav.piece('Avocado').locator('text').boundingBox())?.x ?? Number.NaN;
    try {
      await send('touchStart', first(0));
      for (let i = 1; i <= 4; i++) await send('touchMove', first(i * 10));
      const before = await labelX();
      await send('touchStart', first(40), second); // the second finger lands on the lower hub
      for (let i = 5; i <= 8; i++) await send('touchMove', first(i * 10), second); // the first one goes on
      const after = await labelX();
      // the wheel kept following the first finger: about 24 px further at 390 px wide (the mutant: not at all)
      expect(Math.abs(after - before)).toBeGreaterThan(12);
    } finally {
      await send('touchEnd').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  });
});
