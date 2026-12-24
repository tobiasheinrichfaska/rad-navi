import { expect, test } from './fixtures.ts';

test.describe('navigateTo', () => {
  test('a page opens from the wheel like a tap (one history entry)', async ({ nav }) => {
    await nav.goto();
    const base = await nav.entryIndex;
    await nav.app('navigate', 'b/b3');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Details page');
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(base + 1);
    expect(await nav.log).toContain('open:b/b3');
  });

  test('page to page in another area: no new history entry, one Back closes', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    const base = await nav.entryIndex;
    await nav.app('navigate', 'c/c3');
    await expect(nav.sheet).toContainText('Page Cashew');
    expect(await nav.entryIndex).toBe(base);
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('an area closes the open page and turns the wheel to it', async ({ nav }) => {
    await nav.goto('start=a/a2');
    await nav.app('navigate', 'c');
    await nav.expectOpen(false);
    // the wheel settles on the middle of the area's four pieces; x.5 always rounds up (Math.round,
    // whatever whole turn it stands on), so it is the third piece: Box
    await nav.expectCurrent('Box');
    await expect(nav.piece('Cherry')).toBeAttached();
  });

  // Wave 84 (`goTo` in `position.ts`): `if (plan.page) onPage(plan.page)` as `if (true)` told the app about a page
  // `undefined` for an area (the test navigates to areas only, not to a container); `if (plan.step) onStep()` as `if (true)` reported
  // a step for a request that only moves the wheel on the level that is shown.
  test('an area names no page to the app and, on the level shown, reports no step', async ({
    nav,
  }) => {
    await nav.goto('keys=1');
    await nav.app('navigate', 'b');
    await nav.settled();
    await nav.app('navigate', 'a');
    await nav.settled();
    await nav.app('navigate', 'c');
    await nav.settled();
    const log = await nav.log;
    expect(log.filter((l) => l.startsWith('page:'))).toEqual([]);
    expect(log).not.toContain('step');
  });

  test('a container opens its ring without a page: no page, but the step is reported', async ({
    nav,
  }) => {
    await nav.goto();
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    const log = await nav.log;
    expect(log.filter((l) => l.startsWith('page:'))).toEqual([]);
    expect(log).toContain('step');
  });

  test('the root keeps the open page as the wheel position, not a stale place of a container', async ({
    nav,
  }) => {
    await nav.goto();
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click(); // the wheel stands on Box
    await nav.expectCurrent('Box');
    await nav.app('navigate', 'a/a2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('navigate', 'root');
    await nav.expectOpen(false);
    await nav.expectCurrent('Apricot');
  });

  // Wave 79: `seeded.current = true;` in `useRingPath` (`position.ts`). The stack of places a first-render
  // request brings is copied once; without the flag it is copied at every render and overwrites the place
  // `open` stored for the root ring, so Back from the container goes to Box, not to where the wheel stood.
  test('a first-render request seeds the places once: the root ring comes back where it stood when a container was opened by hand', async ({
    nav,
    page,
  }) => {
    await nav.goto('nav=c/box&keys=1');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click(); // the seeded place: the wheel stands on Box
    await nav.expectCurrent('Box');
    await nav.settled();
    await page.keyboard.press('ArrowLeft');
    await nav.settled();
    await nav.expectCurrent('Cocoa');
    await nav.clickPiece('Box'); // opens Box from a place that is not its own
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click();
    await nav.settled();
    await nav.expectCurrent('Cocoa'); // where it stood, not where the first request said
  });

  // Wave 78: `position.stop()` at the start of `goTo` (`position.ts`). A request that arrives while a glide
  // of the wheel runs (here ArrowLeft, 48 ms into its 140 ms, on the test's own clock) is a `set` plan
  // that puts the inner ring where it says (`setT`, no animation of its own): without the stop the old
  // glide goes on and drags the inner ring to its own target (Xylo instead of Xigua).
  test('a request while the wheel still glides puts the ring where the plan says, the glide does not drag it away', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1');
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.keyboard.press('ArrowLeft');
    await page.clock.runFor(48);
    await nav.app('navigate', 'c/box');
    await page.clock.runFor(2000);
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.expectCurrent('Xigua');
  });

  // Wave 78: `planPosition(plan.t, tStack.current, plan.path.length - 1, ringIndex)` in `goTo`: from the
  // inner ring back to the root, the root ring stands where the container was (Box); with the target
  // `path.length + 1`, `- 2` or `- 0` the stack is not asked (or the wrong entry), the wheel stays at its start
  test('from an inner ring back to the root, the root ring stands on the container', async ({
    nav,
  }) => {
    await nav.goto();
    await nav.expectCurrent('Avocado'); // not Box: the root ring has to move
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.app('navigate', 'root');
    await expect(nav.piece('Xylo')).toHaveCount(0);
    await nav.expectCurrent('Box');
  });

  // Wave 73: the container is the first page of the first group, so the place remembered for the root ring
  // is 0; a falsy 0 must not be taken for "nothing remembered" (the middle of the group is another page)
  test('the root ring comes back to a container on page index 0', async ({ nav }) => {
    await nav.goto('tiny=boxfirst');
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click();
    await nav.quiet();
    await nav.expectCurrent('Box');
  });

  test('control: the path bar back to an area keeps the open page as the wheel position', async ({
    nav,
  }) => {
    await nav.goto();
    await nav.app('navigate', 'a/a2');
    await nav.expectOpen(true);
    await nav.frame.getByRole('button', { name: 'Alpha' }).click();
    await nav.expectOpen(false);
    await nav.expectCurrent('Apricot');
  });

  test('a container opens its ring, a page inside it opens', async ({ nav }) => {
    await nav.goto();
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.app('navigate', 'box/x2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Xylo');
  });

  test('the same node needs a new nonce; the same nonce never acts twice', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.app('request', 'a/a1', 5);
    await expect(nav.sheet).toContainText('Page Apple');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await nav.settled();
    await nav.app('request', 'a/a1', 5); // same nonce: nothing
    await nav.quiet(32);
    await nav.expectOpen(false);
    await nav.app('request', 'a/a1', 6); // new nonce: acts again
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apple');
  });

  test('an unknown or empty id is ignored without an error', async ({ nav }) => {
    await nav.goto();
    await nav.app('navigate', 'no/such');
    await nav.app('navigate', '');
    await nav.quiet(25);
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado');
  });

  // Wave 65: an unknown id that comes while a request waits does not push the valid one out
  test('an unknown or empty id does not replace a request that waits for a gesture', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    // a frame between the calls: requests set within one render would be batched into the last one
    await nav.app('navigate', 'c/c3');
    await nav.quiet(3);
    await nav.app('navigate', 'zzz');
    await nav.quiet(3);
    await nav.app('navigate', '');
    await nav.quiet();
    await nav.expectOpen(false);
    await page.mouse.up(); // the tap opens Avocado, then the waiting request shows Cashew
    await expect(nav.sheet).toContainText('Page Cashew');
  });

  // Wave 65 (mutant: the "nothing to do" return removed): the open page again asks no question
  test('a new nonce for the page that is open asks nothing (canLeave) and changes nothing', async ({
    nav,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.expectOpen(true);
    await nav.app('navigate', 'a/a2');
    await nav.app('navigate', 'a/a2');
    await nav.quiet(10);
    expect(await nav.leaveCalls).toEqual([]);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('with reduced motion the page is there at once', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // no animation is started: counted, not timed (no wall-clock limit that a slow machine could miss)
    await page.addInitScript(() => {
      (window as unknown as { __animateCalls: number }).__animateCalls = 0;
      const original = Element.prototype.animate;
      Element.prototype.animate = function (...args: Parameters<Element['animate']>) {
        (window as unknown as { __animateCalls: number }).__animateCalls++;
        return original.apply(this, args);
      };
    });
    await nav.goto();
    await nav.app('navigate', 'a/a4');
    await expect(nav.sheet).toContainText('Page Almond');
    expect(
      await page.evaluate(() => (window as unknown as { __animateCalls: number }).__animateCalls),
    ).toBe(0);
  });

  test('a request on the first render is the start: no other page is open or stored first', async ({
    nav,
    page,
  }) => {
    await nav.goto('nav=c/c3&start=a/a3&remember=1');
    await expect(nav.sheet).toContainText('Page Cashew');
    await nav.quiet(5);
    const log = await nav.log;
    expect(log.filter((l) => l.startsWith('open:'))).toEqual(['open:c/c3']);
    expect(log).toContain('page:c3');
    expect(log.filter((l) => l === 'step')).toHaveLength(1);
    expect(await page.evaluate(() => localStorage.getItem('e2e-last'))).toBe('c/c3');
    await nav.entryReady();
    await page.goBack(); // one history entry for the page, as for any open page
    await nav.expectOpen(false);
  });

  // regression (audit wave 19): the start page opened first and the request then closed it again
  // (open:a/a2, open:null, one history entry more than a start without a page)
  for (const query of ['nav=root&start=a/a2', 'nav=root&remember=1']) {
    test(`a first request for the root wins over the start page: no page opens (${query})`, async ({
      nav,
      page,
    }) => {
      await page.addInitScript(() => localStorage.setItem('e2e-last', 'a/a3'));
      await nav.goto(query);
      await nav.quiet(10);
      await nav.expectOpen(false);
      const log = await nav.log;
      expect(log.filter((l) => l.startsWith('open:'))).toEqual(['open:null']);
      expect(await nav.historyLength).toBe(2); // the same as a start without a page
      expect(await page.evaluate(() => localStorage.getItem('e2e-last'))).toBe('a/a3');
    });
  }

  // wave 82: `if (initialPlan.step) onStep?.()` in `WheelNav.tsx` (props.ts: the root or an area of the top ring
  // fires neither onStep nor onPage); as `if (true)` an area request would tell a step that no tap chain made
  for (const area of ['a', 'b']) {
    test(`a first request for the area ${area} tells neither a step nor a page`, async ({
      nav,
    }) => {
      await nav.goto(`nav=${area}`);
      await nav.expectOpen(false);
      await nav.quiet(10);
      expect(await nav.log).toEqual(['open:null']);
    });
  }

  // wave 180: the area of the test above lies on the top ring; to reach one of an inner ring the way changes, which
  // is a step like opening its container (README and props.ts said "an area" without the ring)
  for (const [area, name] of [
    ['p', 'Xylo'],
    ['q', 'Xenon'],
  ] as const) {
    test(`a first request for the area ${area} of an inner ring tells the step, but no page`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`tiny=ringareas&nav=${area}`);
      await nav.expectCurrent(name); // the inner ring, turned to that area
      await expect(page.locator('nav')).toHaveText('Test›Gamma›Box');
      await nav.quiet(10);
      expect(await nav.log).toEqual(['step', 'open:null']);
    });
  }

  test('a first request for an inner page starts inside the inner ring', async ({ nav, page }) => {
    await nav.goto('nav=box/x2&start=a/a3');
    await expect(nav.sheet).toContainText('Page Xylo');
    expect((await nav.log).filter((l) => l.startsWith('open:'))).toEqual(['open:box/x2']);
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2); // the inner ring is shown
  });

  // Wave 73: the first request seeds the places of the rings it passes (`tStack`), so the way back to the
  // root ring finds the container under the contact (without the seed it is the middle of the first group)
  test('a first request inside an inner ring: Back, then the root ring stands on the container', async ({
    nav,
    page,
  }) => {
    await nav.goto('nav=box/x2');
    await expect(nav.sheet).toContainText('Page Xylo');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2); // the inner ring is shown
    await nav.quiet(); // the close transition is over (a tap during it is ignored)
    await nav.frame.getByRole('button', { name: 'Test' }).click(); // the path bar: up to the root ring
    await nav.quiet();
    await nav.expectCurrent('Box');
  });

  test('a startNode deeper in the tree (a ring in a ring) opens there; only the page is told, nothing stored', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=box/x2&remember=1');
    await expect(nav.sheet).toContainText('Page Xylo');
    await nav.quiet(5);
    const log = await nav.log;
    expect(log.filter((l) => l.startsWith('open:'))).toEqual(['open:box/x2']);
    expect(log).not.toContain('step'); // a start is no step, as for a start page of the top ring
    expect(log.some((l) => l.startsWith('page:'))).toBe(false);
    expect(await page.evaluate(() => localStorage.getItem('e2e-last'))).toBeNull();
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2); // the inner ring is shown
  });
});

// `onStep` and `onPage` tell what the first request counts as once, not twice when StrictMode sets the
// effect up again (the development bundle does; the production bundle does not, so the test also holds there).
test.describe('first request under StrictMode', () => {
  test('onStep and onPage are told once, as without StrictMode', async ({ nav }) => {
    await nav.goto('nav=a/a3');
    await nav.expectOpen(true);
    const plain = await nav.log;
    await nav.goto('nav=a/a3&strict=1');
    await nav.expectOpen(true);
    const strict = await nav.log;
    const count = (log: string[], prefix: string) => log.filter((l) => l.startsWith(prefix)).length;
    expect(count(plain, 'page:'), 'the page is told in the plain run').toBe(1);
    expect(count(strict, 'page:')).toBe(count(plain, 'page:'));
    expect(count(strict, 'step')).toBe(count(plain, 'step'));
    expect(count(strict, 'open:a/a3')).toBe(1);
  });
});

// Wave 64: a nonce that comes back after other ones is a new request, not the first render's again (these two
// tests run without StrictMode; they were filed under "first request under StrictMode" until wave 146).
test.describe('the first render nonce coming back later', () => {
  test('the first render nonce coming back later is a new request, not dropped', async ({
    nav,
  }) => {
    await nav.goto('nav=c/c3'); // nonce 1 on the first render: a route, opens at once
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Cashew');
    await nav.app('request', 'a/a2', 2);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('request', 'b/b3', 1); // nonce 1 again: new, not initial
    await expect(nav.sheet).toContainText('Details page');
  });

  test('the first render nonce coming back later still asks canLeave', async ({ nav }) => {
    await nav.goto('nav=nope&leave=1&start=a/a2'); // nonce 1, no such node: nothing taken
    await nav.expectOpen(true);
    await nav.app('setLeave', 'no');
    await nav.app('request', 'b/b3', 2);
    await expect.poll(() => nav.leaveCalls).toHaveLength(1);
    await nav.app('request', 'c/c3', 1); // nonce 1 again: asked like any other
    await expect.poll(() => nav.leaveCalls).toHaveLength(2);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

// Wave 116: the wheel positions of a first-render request (`nav=` / `start=`) deeper in the tree. The inner
// ring has to stand on the page that was opened (`initialPlan.t` as the start position of `useRingPath`), not
// where the first area of the top ring stands: after Back it shows that page at the contact. The pieces are
// counted by the older tests only.
test.describe('the first request inside an inner ring', () => {
  for (const query of ['nav=box/x2', 'start=box/x2']) {
    test(`${query}: after Back the inner ring stands on the page that was open`, async ({
      nav,
      page,
    }) => {
      await nav.goto(query);
      await expect(nav.sheet).toContainText('Page Xylo');
      await nav.entryReady();
      await page.goBack();
      await nav.expectOpen(false);
      await expect(nav.piece('Xylo')).toHaveCount(2); // the inner ring is shown
      await nav.quiet();
      await nav.expectCurrent('Xylo'); // ... and Xylo is the page at the contact
    });
  }
});
