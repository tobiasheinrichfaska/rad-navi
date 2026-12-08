import { expect, finger, test } from './fixtures.ts';

const STORE = 'e2e-shortcuts';

test.describe('hub shortcuts', () => {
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
    await expect(hub).toContainText('Avocado'); // the hub shows the name at once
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
    await expect(hub).toHaveAttribute('aria-label', 'Shortcut to Box (lower hub)'); // the container itself
    await page.keyboard.press('ArrowLeft');
    await nav.expectCurrent('Cocoa');
    await nav.quiet(40); // the assign window of the hub (500 ms) is over: a tap opens, it is no double tap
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
    await expect(page.locator('g[data-drop="top"][data-lit]').first()).toBeAttached();
    const idler = await nav.gearCentre('idler');
    await page.mouse.move(idler.x, idler.y, { steps: 6 });
    await expect(page.locator('g[data-drop="idler"][data-lit]').first()).toBeAttached();
    await expect(page.locator('g[data-drop="idler"]').filter({ hasText: '×' })).toHaveCount(1);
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

  test('the tap flash of one hub and the marks of a carried gear can light the same hub at once', async ({
    nav,
    page,
  }) => {
    // The e2e bundle is React's development build, which reports two children with the same key on
    // the console; the fixtures fail a test on any console error. The flash lasts 500 ms, so the
    // drag starts right after the tap (a slow machine only makes this test pass without the overlap).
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

  // The guard is a window of 500 ms of real time after the assigning tap (`FLASH_MS`). The second tap
  // comes after the re-render (the hub already names its shortcut, so only the guard can stop it from
  // opening the page), well inside the window; the page must stay closed until the window is over
  // and open on the next tap. Times are `performance.now()`, not frames (a frame is 8 ms at 120 Hz).
  for (const reduced of [false, true]) {
    test(`a double tap on an empty hub assigns once, it does not open the page${reduced ? ' (reduced motion: no flash, same window)' : ''}`, async ({
      nav,
      page,
    }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await nav.goto();
      const g = await nav.gearCentre('bottom');
      const t0 = await nav.now(); // before the tap: the window starts after it
      await page.mouse.click(g.x, g.y); // assigns Avocado
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      ); // the state the second tap would open
      await page.mouse.click(g.x, g.y); // inside the window: ignored, not "open the shortcut"
      expect((await nav.now()) - t0, 'the second tap came inside the window').toBeLessThan(400);
      await nav.untilElapsed(t0, 700); // the window (500 ms) is over, the page never opened
      await nav.expectOpen(false);
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
      await page.mouse.click(g.x, g.y); // after the window a tap opens it as before
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Avocado');
    });
  }

  test('the same for Enter on a focused empty hub (a repeated press within the window is ignored)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.hub('top').focus();
    const t0 = await nav.now();
    await page.keyboard.press('Enter'); // assigns
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    await page.keyboard.press('Enter'); // inside the window: ignored
    expect((await nav.now()) - t0, 'the second press came inside the window').toBeLessThan(400);
    await nav.untilElapsed(t0, 700);
    await nav.expectOpen(false);
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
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

  test('broken stored data is ignored: the hubs start empty', async ({ nav, page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, '{not json'), STORE);
    await nav.goto('shortcuts=1');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', /^Set shortcut to/);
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
