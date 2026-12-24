import { expect, STAMP_MS, stampStart, test, touchDrag } from './fixtures.ts';
import type { Page } from '@playwright/test';

// Wave 96: every swipe here is `quick` (10 ms of touch time per event as the page sees it, see `finger` in
// `fixtures.ts`). The page swipe refuses a touch over 800 ms, and on a loaded machine the round trips of the
// events alone can take that long: a swipe that must change the page then stayed on the page (the control case
// of the two-finger sweep, once under the documented load), and a swipe that must stay its own would have
// passed for the wrong reason (too slow).
const swipe = (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: Parameters<typeof touchDrag>[3] = {},
) => touchDrag(page, from, to, { quick: true, ...options });

// Things that use touch and keys themselves (a box that scrolls sideways, a canvas, the app's
// `ownGestureSelector`, an open popover): the navigation must leave their swipes and keys alone.
// Page Apricot (a/a2) is open, its neighbours are Apple (before) and Avocado (after).

test.describe('own gesture: swipe', () => {
  test('a swipe on plain page content goes to the neighbour page (the control case)', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&start=a/a2');
    const box = await page.getByTestId('plain').boundingBox();
    await swipe(page, { x: box!.x + 280, y: box!.y + 20 }, { x: box!.x + 60, y: box!.y + 20 });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a two-finger sweep on plain page content is no page swipe (the control case moves the page)', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&start=a/a2');
    const box = await page.getByTestId('plain').boundingBox();
    const y = box!.y + 20;
    const cdp = await page.context().newCDPSession(page);
    // stamped like `swipe` above: 10 ms per event, whatever the machine does
    let stamp = await stampStart(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dx = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        timestamp: (stamp += STAMP_MS) / 1000,
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [
                { id: 1, x: box!.x + 280 + dx, y },
                { id: 2, x: box!.x + 240 + dx, y: y + 10 },
              ],
      });
    await touch('touchStart');
    for (let i = 1; i <= 8; i++) await touch('touchMove', -(220 * i) / 8);
    await touch('touchEnd');
    await cdp.detach();
    await nav.quiet(30);
    await expect(nav.sheet).toContainText('Page Apricot'); // a one-finger sweep this far shows Avocado
    await swipe(page, { x: box!.x + 280, y }, { x: box!.x + 60, y });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  for (const [name, id] of [
    ['a box that scrolls sideways', 'scroller'],
    ['a canvas', 'canvas'],
    ['an element of ownGestureSelector', 'own'],
  ] as const) {
    test(`a swipe that starts on ${name} stays its own`, async ({ nav, page }) => {
      await nav.goto('own=1&start=a/a2');
      if (id === 'scroller') {
        // the real condition of the rule: the box really is wider than it shows
        expect(
          await page
            .getByTestId('scroller')
            .evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX),
        ).toBe('auto');
      }
      const box = await page.getByTestId(id).boundingBox();
      await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
      await nav.quiet(25);
      await expect(nav.sheet).toContainText('Page Apricot');
    });
  }

  test('a swipe that starts on a field outside the swipe area (a portal into the body) stays its own', async ({
    nav,
    page,
  }) => {
    // wave 79: the composed path of such a touch never passes the swipe area, so `ownGesture` falls back
    // to walking up with `parents`. Mutants (`WheelNav.tsx`): `el !== until` as `el === until`, `yield el;`
    // deleted (the chain is empty, the field counts as page content) and `path[0]` as `path[1]` (the
    // target is the body, not the field): each one turns the page.
    await nav.goto('portal=1&start=a/a2');
    const box = await page.getByTestId('portal-field').boundingBox();
    expect(
      await page.evaluate(
        () =>
          !document
            .querySelector('[data-sheet]')!
            .contains(document.querySelector('input[aria-label="Portal field"]')),
      ),
    ).toBe(true); // it really is outside the page's DOM
    await swipe(page, { x: box!.x + 280, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
    // the control: the same swipe on the page's own heading shows the next page
    const h = await page.getByRole('heading', { name: 'Page Apricot' }).boundingBox();
    await swipe(page, { x: h!.x + 280, y: h!.y + 10 }, { x: h!.x + 60, y: h!.y + 10 });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a swipe that starts on a child of a sideways scrolling box outside the swipe area (a portal) stays its own', async ({
    nav,
    page,
  }) => {
    // wave 80: the same fallback with more than one step up: the touch lands on a span (it matches no
    // selector), and only its parent, the box with `overflow-x: scroll`, makes it a scroll of its own.
    // `el = el.parentElement` of `parents` as `el = null` ends the walk at the span: the page turns.
    await nav.goto('portal=1&start=a/a2');
    const geometry = await page.getByTestId('portal-box').evaluate((el) => ({
      sideways: el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX,
      outside: !document.querySelector('[data-sheet]')!.contains(el),
      box: el.getBoundingClientRect().toJSON() as { x: number; y: number },
    }));
    expect(geometry.sideways).toBe('scroll');
    expect(geometry.outside).toBe(true);
    const span = await page.getByTestId('portal-span').boundingBox();
    const y = geometry.box.y + 8;
    expect(span!.y).toBeLessThan(y);
    expect(span!.y + span!.height).toBeGreaterThan(y);
    await swipe(page, { x: geometry.box.x + 260, y }, { x: geometry.box.x + 30, y });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a swipe that starts on a video stays its own', async ({ nav, page }) => {
    // wave 75: `video` is named twice, in the selector of `ownGesture` (`WheelNav.tsx`) and in `KEY_OWNERS`
    // (`keys.ts`, asked by `isKeyOwner`): either one alone keeps the swipe, so removing just one of them
    // survives (equivalent). Both removed: the swipe changes the page and this test is red.
    await nav.goto('own=more&start=a/a2');
    const box = await page.getByTestId('video').boundingBox();
    await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a swipe that starts on a box with overflow-x: scroll that really overflows stays its own', async ({
    nav,
    page,
  }) => {
    // wave 75: `x === 'auto' || x === 'scroll'` in `ownGesture` (`WheelNav.tsx`); the `scroll` half
    await nav.goto('own=more&start=a/a2');
    const box = page.getByTestId('scroller-always');
    expect(
      await box.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX),
    ).toBe('scroll');
    const at = await box.boundingBox();
    await swipe(page, { x: at!.x + 250, y: at!.y + 20 }, { x: at!.x + 30, y: at!.y + 20 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a swipe on page content that is wider than the page still goes to the neighbour (the page scroll box is not a sideways scroller)', async ({
    nav,
    page,
  }) => {
    // wave 75: `if (el.hasAttribute('data-page-scroll')) continue;` in `ownGesture`. The page's own scroll
    // box has `overflow-y: auto`, so its computed `overflow-x` is `auto` too, and a block that is wider
    // than the page makes it overflow sideways: without the skip every swipe on such a page was
    // taken for a sideways scroll of the box and was lost.
    await nav.goto('wide=1&start=a/a2');
    expect(
      await page
        .locator('[data-page-scroll]')
        .evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX),
    ).toBe('auto');
    const box = await page.getByTestId('wide').boundingBox();
    await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a swipe that takes longer than 800 ms is no page swipe, a quick one with the same path is', async ({
    nav,
    page,
  }) => {
    // wave 75: `e.timeStamp - s.t` in `SwipeArea` (`WheelNav.tsx`). `swipe` refuses a touch over 800 ms;
    // with a time of 0 every slow drag would change the page. The touch lasts 1000 ms as the page sees it
    // (time stamps, no real wait).
    await nav.goto('own=1&start=a/a2');
    const box = await page.getByTestId('plain').boundingBox();
    const from = { x: box!.x + 280, y: box!.y + 20 };
    const to = { x: box!.x + 60, y: box!.y + 20 };
    await swipe(page, from, to, { restMs: 1000 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
    await swipe(page, from, to);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  for (const [name, id] of [
    ['a contenteditable element', 'editable'],
    ['a role=slider element', 'slider'],
    ['a role=tablist element', 'tabs'],
  ] as const) {
    test(`a swipe that starts on ${name} stays its own (the keys' list of owners)`, async ({
      nav,
      page,
    }) => {
      await nav.goto('own=1&start=a/a2');
      const box = await page.getByTestId(id).boundingBox();
      await swipe(page, { x: box!.x + 250, y: box!.y + 15 }, { x: box!.x + 30, y: box!.y + 15 });
      await nav.quiet(25);
      await expect(nav.sheet).toContainText('Page Apricot');
    });
  }

  test('a swipe that starts on a contenteditable element inside a shadow root stays its own', async ({
    nav,
    page,
  }) => {
    await nav.goto('shadow=1&start=a/a2');
    const box = await page.locator('#sce').boundingBox();
    await swipe(page, { x: box!.x + 250, y: box!.y + 15 }, { x: box!.x + 30, y: box!.y + 15 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a swipe that starts on plain text inside a shadow root whose host is an own-gesture box stays its own (the composed path)', async ({
    nav,
    page,
  }) => {
    // wave 85: `end >= 0` in `ownGesture`. `parentElement` ends at the shadow root, so only the composed
    // path sees the host (an ancestor outside the shadow root) matching `ownGestureSelector`.
    // wave 182: the paragraph stands at the lower edge of the window and the page is up to 10 px lower while it fades
    // in, so the touch could land below the window, on nothing. It is scrolled into the middle, and the test asks
    // what lies under the finger.
    await nav.goto('shadow=1&own=1&start=a/a2');
    const plain = page.locator('#plain');
    await plain.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = await plain.boundingBox();
    const from = { x: box!.x + 250, y: box!.y + 15 };
    expect(
      await plain.evaluate(
        (el, at) => (el.getRootNode() as ShadowRoot).elementFromPoint(at.x, at.y) === el,
        from,
      ),
      'the finger lands on the paragraph',
    ).toBe(true);
    await swipe(page, from, { x: box!.x + 30, y: from.y });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
    // the control: the same host without the class is no own gesture, the same swipe shows the next page
    await page.getByTestId('shadow-host').evaluate((el) => el.classList.remove('own-gesture'));
    await swipe(page, from, { x: box!.x + 30, y: from.y });
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a swipe that starts on a canvas inside a shadow root stays its own', async ({
    nav,
    page,
  }) => {
    await nav.goto('shadow=1&start=a/a2');
    const box = await page.locator('canvas#sc').boundingBox(); // Playwright pierces open shadow roots
    await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a box that scrolls sideways still scrolls by touch (the swipe area claims no sideways pan for it)', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&start=a/a2');
    const box = await page.getByTestId('scroller').boundingBox();
    await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await expect
      .poll(() => page.getByTestId('scroller').evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(50);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('a box that does not overflow is not an own gesture (a swipe on it still turns the page)', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&start=a/a2');
    await page.getByTestId('scroller').evaluate((el) => {
      (el.firstElementChild as HTMLElement).style.width = '100px'; // nothing to scroll any more
    });
    const box = await page.getByTestId('scroller').boundingBox();
    await swipe(page, { x: box!.x + 250, y: box!.y + 20 }, { x: box!.x + 30, y: box!.y + 20 });
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});

test.describe('own gesture: keys', () => {
  test('Left/Right in a box that scrolls sideways, a canvas or an ownGestureSelector element are theirs', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    for (const id of ['scroller', 'canvas', 'own']) {
      await page.getByTestId(id).focus();
      await page.keyboard.press('ArrowRight');
      await nav.quiet(13);
      await expect(nav.sheet).toContainText('Page Apricot');
    }
    // the control case: the same key on plain content moves the page
    await page.getByTestId('plain').focus();
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('the box scrolls with the key while the page stays', async ({ nav, page }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    const scroller = page.getByTestId('scroller');
    await scroller.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

test.describe('open popover', () => {
  test('Esc closes the popover and leaves the page open (focus on the button that opened it)', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await page.getByRole('button', { name: 'Show popover' }).click();
    await expect(page.locator('#pop')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#pop')).toBeHidden();
    await nav.quiet(13);
    await nav.expectOpen(true);
    // with nothing open, Esc closes the page again
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  // wave 78: the selector `OPEN_ESC_POPOVER` must end in `:popover-open`; without it the closed
  // `popover="auto"` element of the harness (`#pop`) would count as open and hold Esc back
  test('a closed popover="auto" in the document does not hold Esc back: Esc closes the page', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await expect(page.locator('#pop')).toBeHidden();
    expect(
      await page.evaluate(() => document.querySelectorAll('[popover]:popover-open').length),
    ).toBe(0);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
  });

  test('an open popover="manual" does not hold Esc back: Esc closes the page, the toast stays', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await page.getByRole('button', { name: 'Show toast' }).click();
    await expect(page.locator('#toast')).toBeVisible();
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
  });

  test('focus INSIDE an open popover="manual" holds Esc back no more than outside it', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await page.getByRole('button', { name: 'Show toast' }).click();
    const inside = page.getByRole('button', { name: 'Toast button' });
    await inside.focus();
    await expect(inside).toBeFocused();
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  test('focus INSIDE an open popover="manual" does not hold the arrows back either', async ({
    nav,
    page,
  }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await page.getByRole('button', { name: 'Show toast' }).click();
    const inside = page.getByRole('button', { name: 'Toast button' });
    await inside.focus();
    await expect(inside).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test("arrows are not the popover's: Right still moves the page", async ({ nav, page }) => {
    await nav.goto('own=1&keys=1&start=a/a2');
    await page.getByRole('button', { name: 'Show popover' }).click();
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});

// Wave 114: two mutants of `WheelNav.tsx` that survived every test. (1) `extra ?` as `true ?` in `ownGesture`: the
// selector then ends in a comma for an empty `ownGestureSelector` (`''` is allowed and means none), `matches` throws a
// `SyntaxError` and the page swipe is dead. (2) `path[0] ?? e.target` as `e.target` in the swipe area's `touchstart`:
// a field in a shadow root inside a portal outside the swipe area reaches the swipe area through React's tree only,
// the composed path never passes it, and `e.target` is the shadow host, which no selector names.
test.describe('own gesture: empty selector and a shadow root in a portal', () => {
  test.use({ hasTouch: true });

  test('an empty ownGestureSelector is no selector: the page swipe works and nothing throws', async ({
    nav,
    page,
  }) => {
    await nav.goto('ownempty=1&start=a/a2');
    const heading = await page.getByRole('heading', { name: 'Page Apricot' }).boundingBox();
    expect(heading).not.toBeNull();
    const at = (dx: number) => ({ x: heading!.x + dx, y: heading!.y + 10 });
    await swipe(page, at(280), at(60));
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a swipe on a field in a shadow root in a portal outside the swipe area stays its own', async ({
    nav,
    page,
  }) => {
    await nav.goto('portal=shadow&start=a/a2');
    const box = await page.getByTestId('shadow-host').boundingBox();
    expect(box).not.toBeNull();
    // the host is outside the page sheet (that is what makes the composed path miss the swipe area)
    expect(
      await page.evaluate(
        () =>
          !document
            .querySelector('[data-sheet]')!
            .contains(document.querySelector('[data-testid="shadow-host"]')),
      ),
    ).toBe(true);
    await swipe(page, { x: box!.x + 140, y: box!.y + 10 }, { x: box!.x + 10, y: box!.y + 10 });
    await nav.quiet(25);
    await expect(nav.sheet).toContainText('Page Apricot');
    // the control: the same swipe on the page itself changes the page
    const heading = await page.getByRole('heading', { name: 'Page Apricot' }).boundingBox();
    expect(heading).not.toBeNull();
    const at = (dx: number) => ({ x: heading!.x + dx, y: heading!.y + 10 });
    await swipe(page, at(280), at(60));
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});
