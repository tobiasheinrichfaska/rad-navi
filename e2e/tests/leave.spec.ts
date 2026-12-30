import { expect, test, touchDrag } from './fixtures.ts';

test.describe('canLeave', () => {
  test('system back with a veto stays, history as it was; with consent it closes', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    const base = await nav.entryIndex;
    await nav.app('setLeave', 'no');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await expect.poll(() => nav.entryIndex).toBe(base); // back on its entry
    await nav.app('setLeave', 'yes');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
  });

  // Wave 162 (mutant: `history.pushState(ENTRY, '')` and `ask(…)` swapped in `onBack` of useBackGesture.ts, green in
  // `tsc`, `npm test` and the whole suite before): the entry the gesture popped comes back BEFORE anything is asked,
  // so the app's `canLeave` already sees the page's entry (`history.state` `{ radNavi: 'page' }`), not the entry
  // below it (`null`). Since wave 198 the history goes forward to it, before that a new one was added. The harness records `history.state` at every question (`window.__leaveStates`).
  test('system back: the page entry is back in the history before canLeave is asked', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    expect(await page.evaluate(() => window.__leaveStates)).toEqual(['{"radNavi":"page"}']);
    await nav.expectOpen(true);
  });

  // Wave 198: until then the page got a new entry, with the address and the state of the wheel's.
  for (const answer of ['no', 'async-no'] as const)
    test(`system back with a veto (${answer}), again and again: address and state of the page stay, nothing is added`, async ({
      nav,
      page,
    }) => {
      await nav.goto('leave=1&start=a/a2');
      await nav.app('setLeave', answer);
      await page.evaluate(() =>
        history.replaceState({ ...history.state, tab: 2 }, '', `${location.search}&tab=2`),
      );
      const entry = () =>
        page.evaluate(() => {
          const { key, index } = navigation.currentEntry!;
          return [key, index, location.search, JSON.stringify(history.state), history.length];
        });
      const before = await entry();
      for (let asked = 1; asked <= 3; asked++) {
        await page.goBack();
        await expect.poll(() => nav.leaveCalls).toHaveLength(asked);
        if (answer === 'async-no') await nav.answered(asked);
        await nav.quiet(5);
        expect(await entry()).toEqual(before);
        await nav.expectOpen(true);
      }
      const state = '{"radNavi":"page","tab":2}';
      expect(await page.evaluate(() => window.__leaveStates)).toEqual([state, state, state]);
      await nav.app('setLeave', 'yes');
      await page.goBack();
      await nav.expectOpen(false);
      await expect.poll(() => nav.entryIndex).toBe((before[1] as number) - 1);
      expect(await nav.href).not.toContain('tab');
    });

  // Wave 200. Until then the second Back, which closes the question, used up the entry of the page, and Chromium's Back
  // button left the app at the third without asking.
  for (const [what, leave] of [
    ['a view of its own', 'view'],
    ['a view of its own whose state stands in the address', 'address'],
  ])
    test(`the question is ${what}: Back opens it, the next Back closes it, again and again; the page keeps its entry`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`leave=${leave}&start=a/a2`);
      await page.evaluate(() => {
        const url = new URL(location.href);
        url.searchParams.set('tab', '2');
        history.replaceState({ ...history.state, tab: 2 }, '', url);
      });
      const stands = () =>
        page.evaluate(() => [
          (window as unknown as { navigation: { currentEntry: { key: string } } }).navigation
            .currentEntry.key,
          location.search,
          history.state,
          history.length,
        ]);
      const before = await stands();
      const question = page.getByTestId('question');
      for (let i = 1; i <= 3; i++) {
        await page.goBack();
        await expect(question).toHaveAttribute('data-registered'); // painted before a Back can close it
        await page.goBack(); // no click in between
        await expect
          .poll(async () => (await nav.log).filter((l) => l === 'close question').length)
          .toBe(i);
        await expect(question).toHaveCount(0);
        await nav.quiet(5);
        await expect(question).toHaveCount(0);
        await nav.expectOpen(true);
        expect(await stands()).toEqual(before);
        expect(await nav.leaveCalls).toHaveLength(i);
      }
      await page.goBack();
      await page.getByRole('button', { name: 'Leave' }).click();
      await nav.expectOpen(false);
      await expect.poll(() => nav.entryIndex).toBe(0);
    });

  test('an async answer: "no" stays, "yes" leaves', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'async-no');
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => nav.leaveCalls).toHaveLength(1);
    await nav.answered(1); // the app has answered
    await nav.quiet(5);
    await nav.expectOpen(true);
    await nav.app('setLeave', 'async-yes');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    expect(await nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>null']);
  });

  test('the neighbour button is asked with the target page', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('setLeave', 'yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('the small wheel (back to the wheel) is asked too', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Back to Test', exact: true }).click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.expectOpen(true);
    await nav.app('setLeave', 'async-yes');
    await page.getByRole('button', { name: 'Back to Test', exact: true }).click();
    await nav.expectOpen(false);
  });

  // wave 77: `onJump={goBack}` of the page view's path bar as `onJump={back}` (no question: the page would
  // close under a veto) survived every test
  test('the path bar is asked too: a veto keeps the page, a "yes" closes it', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await nav.frame
      .getByRole('navigation', { name: 'Path', exact: true })
      .getByRole('button', { name: 'Test', exact: true })
      .click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.quiet(20); // a close transition would have shown by now
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('setLeave', 'yes');
    await nav.frame
      .getByRole('navigation', { name: 'Path', exact: true })
      .getByRole('button', { name: 'Test', exact: true })
      .click();
    await nav.expectOpen(false);
    expect(await nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>null']);
    await expect(page.locator('svg.rn-wheel')).toBeVisible();
  });

  // wave 77: `if (target) changeTo(target)` of the swipe as `change(target)` (no question) survived
  test('a swipe to the neighbour page is asked with the target page: a veto stays, a "yes" goes', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true }); // left: the next page
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.quiet(20);
    await expect(nav.sheet).toContainText('Page Apricot');
    await touchDrag(page, { x: 120, y: 300 }, { x: 320, y: 300 }, { quick: true }); // right: the previous page
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3', 'a/a2>a/a1']);
    await nav.quiet(20);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('setLeave', 'yes');
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true });
    await expect(nav.sheet).toContainText('Page Avocado');
    expect(await nav.leaveCalls).toEqual(['a/a2>a/a3', 'a/a2>a/a1', 'a/a2>a/a3']);
  });

  test('navigateTo is asked unless it is forced', async ({ nav }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await nav.app('navigate', 'a/a4');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a4']);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('navigate', 'a/a4', true); // force: no question, goes
    await expect(nav.sheet).toContainText('Page Almond');
    expect(await nav.leaveCalls).toEqual(['a/a2>a/a4']);
  });

  // wave 178: `to` is `null` only for a step back (system back, Esc, path bar, small wheel: the tests above and
  // `keys.spec.ts`), not for every way that closes the page
  test('navigateTo an area, a container or the root is asked with that id, not with null', async ({
    nav,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    const asked: string[] = [];
    for (const id of ['a', 'b', 'c/box', 'root']) {
      await nav.app('navigate', id);
      asked.push(`a/a2>${id}`);
      await expect.poll(() => nav.leaveCalls).toEqual(asked);
    }
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('opening a page from the wheel and turning the wheels are not asked', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1');
    await nav.app('setLeave', 'no');
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await nav.leaveCalls).toEqual([]);
  });

  test('a view inside the page closes without asking', async ({ nav, page }) => {
    await nav.goto('leave=1&start=b/b3');
    await nav.app('setLeave', 'no');
    await page.getByRole('button', { name: 'Open detail' }).click();
    await nav.entryReady();
    await page.goBack();
    await expect(page.getByTestId('detail')).toBeHidden();
    expect(await nav.leaveCalls).toEqual([]);
  });

  test('a late "yes" for a page that was left and opened again changes nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.app('navigate', 'a/a4', true); // forced: no question
    await expect(nav.sheet).toContainText('Page Almond');
    await nav.app('navigate', 'a/a2', true); // the same page is open again
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('resolve'); // now the old "yes" comes
    await nav.answered(1);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a forced navigateTo away from a page with an open question frees the gate for the new page', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&keys=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await nav.app('navigate', 'a/a4', true); // forced: leaves the page, no question
    await expect(nav.sheet).toContainText('Page Almond');
    // a new question on the new page is asked, not silently dropped by the old open one
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3', 'a/a4>null']);
    await nav.app('resolve'); // the OLD question's yes: ignored
    await nav.app('resolve'); // the new one's yes: the page closes
    await nav.answered(2);
    await nav.expectOpen(false);
  });

  // Wave 109 (mutants of the path effect in WheelNav.tsx: `seenPath.current === path` to `!==`, and
  // `gate.invalidate()` removed; each survived tsc, vitest and the whole e2e suite before). Every other way
  // that changes the path calls `gate.invalidate()` itself (a forced `navigateTo` in `showRequested`) or comes
  // after the answer (`proceed` of a "yes"), so the effect only matters when the way changes without the gate:
  // the app takes `canLeave` away (`canLeave={dirty ? ask : undefined}`) while a question is open, and Esc
  // closes the page without asking. The old question must then neither block the gate nor answer for the
  // page that is opened again. (The `way` counter next to it is dead code behind `invalidate`, see CLAUDE.md.)
  test('a page closed without a check while a question is open: the question is stale, the gate is free for the page opened again', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&keys=1&start=a/a2');
    await nav.app('setLeave', 'held-yes');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']); // the question is open
    await page.evaluate(() => window.__app.setLeaveEnabled(false));
    await expect.poll(() => page.evaluate(() => window.__leaveRendered)).toBe('off');
    await page.keyboard.press('Escape'); // no canLeave now: closes at once
    await nav.expectOpen(false);
    expect(await nav.leaveCalls).toEqual(['a/a2>null']);
    await page.evaluate(() => window.__app.setLeaveEnabled(true));
    await expect.poll(() => page.evaluate(() => window.__leaveRendered)).toBe('first');
    await nav.expectCurrent('Apricot');
    await nav.tapCurrent(); // the same page is open again, by the user (no forced request)
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    // a new question is asked: the old, unanswered one does not keep the gate
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>null']);
    await nav.app('resolve'); // the OLD question's yes: ignored, the page stays
    await nav.answered(1);
    await nav.quiet(10);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.app('resolve'); // the new question's yes: the page closes
    await nav.answered(2);
    await nav.expectOpen(false);
  });

  // Wave 62 (mutant: `leaveCheck.current = canLeave` removed in WheelNav.tsx): the app passes a new
  // `canLeave` function at a render; the next question must go to that one, not to the first render's.
  test('a canLeave function that changes between renders: the newest one is asked', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&keys=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.evaluate(() => window.__app.setLeaveLabel('second'));
    // the new canLeave reaches WheelNav in the effects of a commit: wait for that commit
    await expect.poll(() => page.evaluate(() => window.__leaveRendered)).toBe('second');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    expect(await page.evaluate(() => window.__leaveLabels)).toEqual(['second']);
    await page.evaluate(() => window.__app.setLeaveLabel('third'));
    await expect.poll(() => page.evaluate(() => window.__leaveRendered)).toBe('third');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click();
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>a/a3']);
    expect(await page.evaluate(() => window.__leaveLabels)).toEqual(['second', 'third']);
  });

  // Wave 60 (mutant of the cleanup `return gate.connect()` in WheelNav.tsx): an answer that comes after
  // the component is gone must not reach the app: no callback, no error.
  test('a "yes" that comes after an unmount calls nothing of the app', async ({ nav, page }) => {
    await nav.goto('leave=1&start=a/a2');
    expect(await nav.log).toEqual(['open:a/a2']);
    await nav.app('setLeave', 'held-yes');
    await page.getByRole('button', { name: 'Next page: Avocado' }).click(); // asks, the answer is held back
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await page.evaluate(() => window.__unmount());
    await expect(nav.wheel).toHaveCount(0);
    await nav.app('resolve'); // the "yes" comes to a component that is gone
    await nav.answered(1);
    await nav.quiet(30);
    expect(await nav.log).toEqual(['open:a/a2']);
  });
  // Wave 61: `<Activity>` hide/show runs the effects again without the way having changed. An open
  // question belongs to the page that is still open, so it stays open and its answer is honoured.
  test.describe('inside <Activity>', () => {
    const hide = (page: import('@playwright/test').Page, hidden: boolean) =>
      page.evaluate((h) => window.__app.setHidden(h), hidden);
    const blurAndEsc = async (page: import('@playwright/test').Page) => {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('Escape');
    };

    test('a question open over a hide and show: its "yes" still closes the page, a second Esc asks nothing more', async ({
      nav,
      page,
    }) => {
      await nav.goto('activity=1&keys=1&leave=1&start=a/a2');
      await nav.app('setLeave', 'held-yes');
      await blurAndEsc(page);
      await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
      await hide(page, true);
      await hide(page, false);
      await blurAndEsc(page); // the first question is still open: dropped, no second dialog
      await nav.quiet(10);
      expect(await nav.leaveCalls).toEqual(['a/a2>null']);
      await nav.app('resolve');
      await nav.answered(1);
      await nav.expectOpen(false);
    });

    // Wave 62: the probe's cleanup count says when the hide's passive cleanups have run (no frame guess)
    const cleanups = (page: import('@playwright/test').Page) =>
      page.evaluate(() => window.__activityCleanups);
    const hideAndWait = async (page: import('@playwright/test').Page) => {
      const before = await cleanups(page);
      await hide(page, true);
      await expect.poll(() => cleanups(page)).toBeGreaterThan(before);
    };

    test('a "yes" that comes while the wheel is hidden counts once it is shown again', async ({
      nav,
      page,
    }) => {
      await nav.goto('activity=1&keys=1&leave=1&start=a/a2');
      await nav.app('setLeave', 'held-yes');
      await blurAndEsc(page);
      await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
      await hideAndWait(page);
      await nav.app('resolve');
      await nav.answered(1);
      // Frames only for the negative. Parked or applied at once cannot be told apart here: React defers
      // a state update made inside a hidden `<Activity>` until the show anyway (a mutant without the
      // parking passes this test); the parking itself is pinned by `tests/logic/leave.test.ts`, and the
      // cases where the order matters by the two `navigateTo` tests below.
      await nav.quiet(20);
      expect(await nav.log).not.toContain('open:null');
      await hide(page, false);
      await nav.expectOpen(false);
      expect(await nav.log).toContain('open:null');
      expect(await nav.leaveCalls).toEqual(['a/a2>null']);
    });

    // Wave 62: a request from outside that comes while the wheel is hidden runs in the effect flush of
    // the show. The parked "yes" must not be applied before it (that closed the page first).
    for (const strict of ['', '&strict=1']) {
      test(`a forced navigateTo made while hidden wins over a parked "yes"${strict}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`activity=1&keys=1&leave=1&start=a/a2${strict}`);
        await nav.app('setLeave', 'held-yes');
        await blurAndEsc(page);
        await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
        await hideAndWait(page);
        await nav.app('resolve'); // the "yes" is parked
        await nav.answered(1);
        const steps = (await nav.log).filter((l) => l === 'step').length;
        await nav.app('navigate', 'a/a4', true);
        await hide(page, false);
        await expect(nav.sheet).toContainText('Page Almond');
        await nav.quiet(30);
        const log = await nav.log;
        expect(log).not.toContain('open:null'); // the old "yes" did not close the page
        expect(log.filter((l) => l === 'step')).toHaveLength(steps + 1); // one change of page, no overtaken close
        expect(log.slice(-2)).toEqual(['page:a4', 'open:a/a4']);
        expect(await nav.leaveCalls).toEqual(['a/a2>null']);
      });

      test(`a navigateTo made while hidden asks its own question and drops a parked "yes"${strict}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`activity=1&keys=1&leave=1&start=a/a2${strict}`);
        await nav.app('setLeave', 'held-yes');
        await blurAndEsc(page);
        await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
        await hideAndWait(page);
        await nav.app('resolve'); // the "yes" is parked
        await nav.answered(1);
        await nav.app('navigate', 'a/a4');
        await hide(page, false);
        // the page is still open, so its question is asked once, with the right `from`
        await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>a/a4']);
        await nav.quiet(30);
        expect(await nav.log).not.toContain('open:null');
        await expect(nav.sheet).toContainText('Page Apricot');
        await nav.app('resolve'); // the answer to the new question
        await nav.answered(2);
        await expect(nav.sheet).toContainText('Page Almond');
        expect(await nav.leaveCalls).toEqual(['a/a2>null', 'a/a2>a/a4']);
        expect(await nav.log).not.toContain('open:null');
      });
    }

    test('the way really changing after a hide and show still ignores the old question', async ({
      nav,
      page,
    }) => {
      await nav.goto('activity=1&keys=1&leave=1&start=a/a2');
      await nav.app('setLeave', 'held-yes');
      await blurAndEsc(page);
      await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
      await hide(page, true);
      await hide(page, false);
      await nav.app('navigate', 'a/a4', true);
      await expect(nav.sheet).toContainText('Page Almond');
      await nav.app('resolve'); // the old "yes": ignored
      await nav.answered(1);
      await nav.quiet(10);
      await expect(nav.sheet).toContainText('Page Almond');
    });
  });
});
