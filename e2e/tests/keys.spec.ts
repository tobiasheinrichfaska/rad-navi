import { expect, test, type Nav } from './fixtures.ts';

test.describe('keyboardEscape', () => {
  test('Esc closes a view inside the page first, then the page', async ({ nav, page }) => {
    await nav.goto('keys=1&start=b/b3');
    await page.getByRole('button', { name: 'Open detail' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('detail')).toBeHidden();
    await nav.expectOpen(true);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  test('Esc on an inner ring goes up one ring; on the top wheel nothing happens', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.app('navigate', 'c/box');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.settled();
    await page.keyboard.press('Escape');
    await expect(nav.piece('Apple')).toBeAttached();
    await page.keyboard.press('Escape');
    await nav.quiet(13);
    await expect(nav.piece('Apple')).toBeAttached();
    await nav.expectOpen(false);
  });

  test('Right onto a container opens its ring; Esc comes back standing on that container', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=c/c2');
    await nav.expectOpen(true);
    await page.keyboard.press('ArrowRight'); // the neighbour is the container "Box"
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.settled();
    await page.keyboard.press('Escape');
    await expect(nav.piece('Apple')).toBeAttached();
    await nav.expectCurrent('Box'); // not "Cocoa", where the wheel stood before the neighbour step
  });

  test('Esc is left alone in a field', async ({ nav, page }) => {
    await nav.goto('keys=1&start=a/a2');
    await page.getByLabel('Notes').focus();
    await page.keyboard.press('Escape');
    await nav.quiet(13);
    await nav.expectOpen(true);
  });

  // Wave 202: some routers keep the screen of the wheel mounted with `display: none` while another one is shown; Esc
  // there closed the page nobody saw, and went back to its screen.
  test('no key counts while the wheel is not displayed; `visibility` alone does not matter', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=a/a2');
    const style = (css: string) =>
      page.evaluate((css) => (document.getElementById('root')!.style.cssText = css), css);
    const prevented = (key: string) =>
      page.evaluate((key) => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        document.body.dispatchEvent(e);
        return e.defaultPrevented;
      }, key);
    await style('display: none');
    for (const key of ['Escape', 'ArrowRight']) expect(await prevented(key)).toBe(false);
    await nav.quiet(13);
    await nav.expectOpen(true);
    expect(await nav.entryIndex).toBe(1);
    await style('visibility: hidden');
    expect(await prevented('Escape')).toBe(true);
    await nav.expectOpen(false);
    await style('');
    await nav.settled(); // while the page closes no key counts either
    await style('display: none');
    expect(await prevented('ArrowDown')).toBe(false);
    await style('');
    expect(await prevented('ArrowDown')).toBe(true);
  });

  for (const role of ['searchbox', 'spinbutton'] as const) {
    test(`Esc and the arrows are left alone on a focused role=${role} element (wave 94)`, async ({
      nav,
      page,
    }) => {
      // wave 94: `KEY_OWNERS` (`src/logic/keys.ts`) lists the roles whose widgets use Esc and the arrows; a
      // misspelt or missing `searchbox` or `spinbutton` went unnoticed. Font-independent: no text measured.
      await nav.goto('keys=1&roles=1&start=a/a2');
      const widget = page.getByTestId(role);
      await widget.focus();
      await expect(widget).toBeFocused();
      await page.keyboard.press('Escape');
      await page.keyboard.press('ArrowRight');
      await nav.quiet(13);
      await nav.expectOpen(true);
      await expect(nav.sheet).toContainText('Page Apricot');
    });
  }

  test('Esc asks canLeave and a veto keeps the page', async ({ nav, page }) => {
    await nav.goto('keys=1&leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.keyboard.press('Escape');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>null']);
    await nav.expectOpen(true);
    await nav.app('setLeave', 'yes');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });

  test('without the props the keys do nothing', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await nav.quiet(19);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

test.describe('keyboardArrows', () => {
  test('on an open page Left/Right show the page before/after, Up/Down stay free', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=a/a2');
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Apricot');
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Apple');
    await page.keyboard.press('ArrowLeft'); // area ends: nothing
    await page.keyboard.press('ArrowDown');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Page Apple');
    // Up/Down stay free on an open page also in the middle area, where an area lies on each side (the wheel
    // view would go to the previous or next area there): the page stays
    await nav.goto('keys=1&start=b/b2');
    await expect(nav.sheet).toContainText('Anchors page');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Anchors page');
  });

  test('in a field the arrows keep their own job', async ({ nav, page }) => {
    await nav.goto('keys=1&start=a/a2');
    const input = page.getByLabel('Notes');
    await input.fill('abc');
    await page.keyboard.press('ArrowLeft');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Page Apricot');
    const caret = await input.evaluate((el: HTMLInputElement) => el.selectionStart);
    expect(caret).toBe(2); // the caret moved: the field got the key
  });

  test('on the wheels keys in quick succession add up, a key after another movement counts from where the wheel stands', async ({
    nav,
    page,
  }) => {
    // wave 72 (second part: wave 73): `heading` in `WheelNav.tsx`. Two arrow keys dispatched in one go
    // (the glide of the first has not moved the wheel yet) turn two pages:
    // the second adds to the first one's target. Without the memory both would count from the page
    // the wheel stands on and only one page would turn.
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    const press = (n: number) =>
      page.evaluate((count) => {
        for (let i = 0; i < count; i++)
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
          );
      }, n);
    await press(2);
    await nav.expectCurrent('Beet'); // Avocado, Almond, Beet
    await nav.settled();
    // Wave 73: the wheel is moved on by another way (one mouse-wheel notch, left half, down = forward), so
    // the place of the last key's target (Beet) is no longer where the wheel stands (Anchors). The next key
    // must count from where it stands; a memory that the notch did not change would count from Beet.
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Anchors');
    await nav.settled();
    await nav.untilElapsed(await nav.now(), 300);
    await press(1);
    await nav.expectCurrent('Details'); // from where the wheel stands: one page
    await nav.settled();
    await nav.expectCurrent('Details');
  });

  test('a key 300 ms after the last keys, a notch in between: it counts from the notch (reduced motion)', async ({
    nav,
    page,
  }) => {
    // wave 74: with reduced motion every move is instant, so the gap between the first keys and the late
    // key is the test's own: 300 ms from the first keys. The wheel is turned on by a mouse-wheel notch in
    // between, so the old target (Beet) is not where the wheel stands (Anchors). A memory of the keys alone
    // would count the late key from Beet and land on Anchors, not Details (until wave 182 it lasted 250 ms).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    const firstKeys = await nav.now();
    await page.evaluate(() => {
      for (let i = 0; i < 2; i++)
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
        );
    });
    await nav.expectCurrent('Beet'); // Avocado, Almond, Beet
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Anchors');
    await nav.untilElapsed(firstKeys, 300);
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      ),
    );
    await nav.expectCurrent('Details'); // from where the wheel stands: one page
  });

  test('on the wheels two quick area keys go two areas on, not one', async ({ nav, page }) => {
    // wave 75: `standing` in `performKey` is the area of the place already on its way (`base`), not of the
    // page the wheel has reached so far (`snapToPage(t)`). Two ArrowDown in one go (the glide of the first has
    // not moved the wheel yet): Avocado (area a) -> area b -> area c, whose nearest page is Box.
    // Counting the second key from the wheel's own place would turn to area b twice.
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.evaluate(() => {
      for (let i = 0; i < 2; i++)
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
        );
    });
    await nav.expectCurrent('Box');
    await nav.settled();
    await nav.expectCurrent('Box');
  });

  test('keys 12, 120 and 249 ms apart add up', async ({ nav, page }) => {
    // wave 75: the test owns the clock a key could read (`performance.now`, replaced for the four synchronous key
    // events and restored), so the gaps are exact and no load can change them. Four ArrowRight at 0, 12, 132 and
    // 381 ms add up (Avocado + 4 = Details). A window of 1, 10, 100, 200 or 249 ms would count one of the later
    // keys from the page the wheel has not left yet (the glides have not moved it in this synchronous run).
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.evaluate(() => {
      const real = performance.now.bind(performance);
      let fake = real();
      performance.now = () => fake;
      try {
        for (const gap of [0, 12, 120, 249]) {
          fake += gap;
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
          );
        }
      } finally {
        performance.now = real;
      }
    });
    await nav.expectCurrent('Details');
    await nav.settled();
    await nav.expectCurrent('Details');
  });

  test('keys 250 ms, a second and a minute apart add up as long as no frame has moved the wheel', async ({
    nav,
    page,
  }) => {
    // wave 184: the same fake clock as above. Until then a key 250 ms after the last one counted from the page the
    // wheel stands on, and this test (wave 76) held it to that: on a page that draws slowly the wheel has not
    // moved by then, and the key was lost. Avocado + 4 = Details, whatever the clock says.
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.evaluate(() => {
      const real = performance.now.bind(performance);
      let fake = real();
      performance.now = () => fake;
      try {
        for (const gap of [0, 250, 1000, 60_000]) {
          fake += gap;
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
          );
        }
      } finally {
        performance.now = real;
      }
    });
    await nav.expectCurrent('Details');
    await nav.settled();
    await nav.expectCurrent('Details');
  });

  test('on the wheels Left/Right turn by a page, Up/Down by an area', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond');
    await page.keyboard.press('ArrowLeft');
    await nav.expectCurrent('Avocado');
    await page.keyboard.press('ArrowDown');
    await expect
      .poll(async () => ['Beet', 'Anchors', 'Details', 'Bean'].includes(await nav.current()))
      .toBe(true);
    await page.keyboard.press('ArrowUp');
    await expect
      .poll(async () => ['Apple', 'Apricot', 'Avocado', 'Almond'].includes(await nav.current()))
      .toBe(true);
  });

  // macOS: Ctrl+click arrives as pointerdown (button 0, ctrlKey), then `contextmenu`, and no reliable
  // pointerup. If that press started a grip or a hub hold, the keys and the wheel stayed dead until the
  // next pointerdown. A Ctrl press is no tap or grab, so nothing is held and the arrow still works.
  for (const where of ['wheel', 'hub'] as const) {
    test(`a Ctrl+click on the ${where} (pointerdown, contextmenu, no pointerup) leaves the keys working`, async ({
      nav,
      page,
    }) => {
      await nav.goto('keys=1');
      await nav.expectCurrent('Avocado');
      const at =
        where === 'hub'
          ? await nav.gearCentre('bottom')
          : await nav
              .piece('Avocado')
              .locator('text')
              .boundingBox()
              .then((b) => ({
                x: b!.x + b!.width / 2,
                y: b!.y + b!.height / 2,
              }));
      await nav.wheel.evaluate((svg, p) => {
        svg.dispatchEvent(
          new PointerEvent('pointerdown', {
            pointerId: 7,
            pointerType: 'mouse',
            button: 0,
            buttons: 1,
            ctrlKey: true,
            clientX: p.x,
            clientY: p.y,
            bubbles: true,
            cancelable: true,
          }),
        );
        svg.dispatchEvent(
          new MouseEvent('contextmenu', {
            button: 2,
            ctrlKey: true,
            clientX: p.x,
            clientY: p.y,
            bubbles: true,
            cancelable: true,
          }),
        );
      }, at);
      await page.keyboard.press('ArrowRight');
      await nav.expectCurrent('Almond');
    });
  }

  test('Up on the first area goes round to the last one, Down on the last one to the first', async ({
    nav,
    page,
  }) => {
    // wave 180: `groups - 1` as `1 - groups`: an index below 0, no area; with two areas (the test of the smallest
    // wheels below) both are an odd step and give the same area
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado'); // the first of three areas
    await nav.settled();
    await page.keyboard.press('ArrowUp');
    await nav.expectCurrent('Box');
    await nav.settled();
    await page.keyboard.press('ArrowDown');
    await nav.expectCurrent('Avocado');
  });

  test('with canLeave a neighbour by key is asked', async ({ nav, page }) => {
    await nav.goto('keys=1&leave=1&start=a/a2');
    await nav.app('setLeave', 'no');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => nav.leaveCalls).toEqual(['a/a2>a/a3']);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

test.describe('keys in a shadow root', () => {
  test('a field inside a shadow root keeps Esc and the arrows (the window sees only its host)', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&shadow=1&start=a/a2');
    const field = page.getByLabel('Shadow field'); // Playwright pierces open shadow roots
    await field.focus();
    await expect(field).toBeFocused();
    // a real browser rewrites the window listener's event.target to the host: that is what is tested
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe(
      'shadow-host',
    );
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Page Apricot');
    await nav.expectOpen(true);
    // outside the field the same keys work
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a focused canvas inside a shadow root keeps the arrows (its own gesture, found through the composed path)', async ({
    nav,
    page,
  }) => {
    // wave 70: `ownGesture` of `useKeyboardNav` in `WheelNav.tsx`: `contains(target)` cannot see across the
    // shadow boundary, `path.includes(root)` does; with `&&` the canvas would not be asked at all
    await nav.goto('keys=1&shadow=1&start=a/a2');
    await page.locator('canvas#sc').focus(); // Playwright pierces open shadow roots
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe(
      'shadow-host',
    );
    await page.keyboard.press('ArrowRight');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Page Apricot');
    // outside the canvas the same key works
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('an arrow on plain text inside a shadow root whose host is an own-gesture box is left alone (the composed path)', async ({
    nav,
    page,
  }) => {
    // wave 180: the argument `path` of `ownGesture(...)` in the keys' `ownGesture` (`WheelNav.tsx`): without it the way
    // up from the paragraph ends at the shadow root and never reaches the host that `ownGestureSelector` names
    await nav.goto('keys=1&own=1&shadow=1&start=a/a2');
    const focused = await page.locator('[data-testid="shadow-host"]').evaluate((host) => {
      const plain = host.shadowRoot!.querySelector<HTMLElement>('#plain')!;
      plain.tabIndex = 0;
      plain.focus();
      return host.shadowRoot!.activeElement === plain && document.activeElement === host;
    });
    expect(focused).toBe(true);
    await page.keyboard.press('ArrowRight');
    await nav.quiet(13);
    await expect(nav.sheet).toContainText('Page Apricot');
    // without that focus the same key works
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('ArrowRight');
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('Esc with the opening button in a shadow root closes the popover, not the page', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&shadow=1&start=a/a2');
    const button = page.getByRole('button', { name: 'Shadow popover button' });
    await button.click();
    const open = () =>
      page.evaluate(() =>
        document
          .querySelector('[data-testid="shadow-host"]')
          ?.shadowRoot?.querySelector('#sp')
          ?.matches(':popover-open'),
      );
    expect(await open()).toBe(true);
    // the focus is on the button inside the shadow root (the window sees the host as the target)
    await page.keyboard.press('Escape');
    await expect.poll(open).toBe(false);
    await nav.quiet(13);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    // with the popover closed, Esc closes the page again
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
  });
});

/** One mouse wheel notch on the right half of the upper wheel: back one page. */
async function turnBack(nav: Nav): Promise<void> {
  const g = await nav.geometry();
  await nav.page.mouse.move(g.midX + 100, g.contactY - 100);
  await nav.page.mouse.wheel(0, 100);
}

test.describe('keys on the wheels and the wall clock', () => {
  test('a wall clock set back does not make an old key look recent', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond');
    await nav.settled();
    await turnBack(nav); // the wheel moves on by another way than the keys
    await nav.expectCurrent('Avocado');
    await nav.settled();
    // an hour back (a clock change, or a mocked Date): a window measured with Date.now would hold
    await page.evaluate(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() - 3_600_000;
    });
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond'); // relative to where the wheel stands, not to the old target
  });

  test('a frozen wall clock does not make every key look recent', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await page.evaluate(() => {
      Date.now = () => 0;
    });
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond');
    await nav.settled();
    await turnBack(nav); // the wheel moves on by another way than the keys
    await nav.expectCurrent('Avocado');
    await nav.settled();
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond');
  });
});

// wave 82: the guard `transition || hubs.held() || grip.busy()` at the top of `performKey` in `WheelNav.tsx` (until now
// only a source regex). A key while a hub gear is carried, a wheel is held or a page opens must not turn the wheel;
// each of the three removed alone from the guard is red (Avocado turns to Almond).
test.describe('keyboardArrows while a gesture or a transition runs', () => {
  test('ArrowRight while a hub gear is carried turns nothing', async ({ nav, page }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    const from = await nav.gearCentre('bottom');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 100, g.contactY - 100, { steps: 10 });
    await page.keyboard.press('ArrowRight');
    await nav.quiet(40);
    await nav.expectCurrent('Avocado');
    await page.mouse.up();
    await nav.quiet(5);
    await nav.expectCurrent('Avocado');
  });

  test('ArrowRight while the mouse holds a wheel turns nothing', async ({ nav, page }) => {
    await nav.goto('keys=1');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.down();
    await page.mouse.move(g.midX + 104, g.contactY - 100);
    await page.keyboard.press('ArrowRight');
    await nav.quiet(40);
    await nav.expectCurrent('Avocado');
    await page.mouse.up();
    await nav.quiet(5);
    await nav.expectCurrent('Avocado');
  });

  test('ArrowRight while a page opens turns nothing: closed again, the wheel stands where it did', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1');
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const g = await nav.geometry();
    await page.mouse.click(g.midX, g.contactY - 14); // opens Avocado, the transition is still running
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(3000);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.keyboard.press('Escape');
    await page.clock.runFor(3000);
    await nav.expectOpen(false);
    await nav.expectCurrent('Avocado');
  });
});

// The smallest sizes: exactly two pages (the arrows turn, the area keys have nothing to go to) and
// exactly two areas (the area keys go to the other area), and one page alone (nothing moves).
test.describe('keyboardArrows on the smallest wheels', () => {
  test('exactly two pages: Right and Left turn between them, Up and Down do nothing', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&tiny=pages');
    await nav.settled();
    const first = await nav.current();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => nav.current()).not.toBe(first);
    await nav.settled();
    const second = await nav.current();
    expect(new Set(['Apple', 'Apricot'])).toEqual(new Set([first, second]));
    await page.keyboard.press('ArrowLeft');
    await nav.expectCurrent(first);
    await nav.settled();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await nav.quiet(25);
    await nav.expectCurrent(first); // one area: no other area to go to
  });

  test('exactly two areas: Down goes to the other area and Up comes back', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&tiny=areas');
    await nav.settled();
    const first = await nav.current();
    expect(['Apple', 'Beet']).toContain(first);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => nav.current()).not.toBe(first);
    await nav.settled();
    const other = await nav.current();
    expect(new Set(['Apple', 'Beet'])).toEqual(new Set([first, other]));
    await page.keyboard.press('ArrowUp');
    await nav.expectCurrent(first);
  });

  test('a flat tree of pages only (way of two steps): Esc closes the open page', async ({
    nav,
    page,
  }) => {
    // wave 70: `path.length < 2` in `performKey` (`<= 2` would keep the page open: ring + page is a way of 2)
    await nav.goto('keys=1&tiny=flat&start=a2');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await nav.expectCurrent('Apricot');
  });

  test('one page alone: no arrow moves anything', async ({ nav, page }) => {
    await nav.goto('keys=1&tiny=one');
    await nav.settled();
    const first = await nav.current();
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])
      await page.keyboard.press(key);
    await nav.quiet(25);
    await nav.expectCurrent(first);
    await nav.expectOpen(false);
  });
});

test.describe('keyboardArrows: where a key comes from', () => {
  test('a key whose target is the document element is ours (as one on the body)', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.evaluate(() =>
      document.documentElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      ),
    );
    await nav.expectCurrent('Almond');
  });

  test('a key on a body that scrolls sideways is ours, the body is not a box of its own gesture', async ({
    nav,
    page,
  }) => {
    // wave 170 (finding of the wave 169 audit): `ownGesture` of `useKeyboardNav` in `WheelNav.tsx` asks first whether the
    // target is inside the navigation (`root.current.contains(target) || path.includes(root.current)`). The body is not, so
    // a sideways-scrolling body is no box the key could belong to and the key goes on. The mutant `(true)` for that
    // condition survived `tsc`, `npm test` and the whole suite: `ownGesture` then walks from the body, finds its own
    // `overflow-x: scroll` and the key counts as that box's own. (`root.current.contains(target)` as `false` is
    // equivalent: a target inside the navigation is also on the path of its event.)
    await nav.goto('keys=1');
    await nav.expectCurrent('Avocado');
    await page.evaluate(() => {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.cssText += ';overflow-x:scroll;width:100px;';
      const wide = document.createElement('div');
      wide.style.cssText = 'width:3000px;height:1px;pointer-events:none';
      document.body.appendChild(wide);
    });
    // the real condition of the rule: the body really overflows sideways
    expect(
      await page.evaluate(
        () =>
          document.body.scrollWidth > document.body.clientWidth &&
          getComputedStyle(document.body).overflowX,
      ),
    ).toBe('scroll');
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      ),
    );
    await nav.expectCurrent('Almond');
  });

  test('a key in another part of the page is not ours', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await page.evaluate(() => {
      const other = document.createElement('div');
      other.id = 'outside';
      document.body.appendChild(other);
      other.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
    });
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
  });
});

// Audit wave 58 (mutants of `performKey` in `WheelNav.tsx`, `false` as `true`): a key that did nothing
// is not cancelled. A swallowed key would stop the browser's own use of it (page scroll on an arrow).
test.describe('a key that does nothing is not cancelled (defaultPrevented)', () => {
  /** Sends the key to the body and says whether the package cancelled it. */
  async function cancelled(page: import('@playwright/test').Page, key: string): Promise<boolean> {
    return page.evaluate((k) => {
      const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    }, key);
  }

  test('Esc on the top wheel (no level above) is left to the browser', async ({ nav, page }) => {
    await nav.goto('keys=1');
    await nav.settled();
    expect(await cancelled(page, 'Escape')).toBe(false);
  });

  test('on an open page only Left and Right are ours, and only toward an existing neighbour', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=a/a1'); // the first page of the first area
    await nav.expectOpen(true);
    expect(await cancelled(page, 'ArrowUp')).toBe(false);
    expect(await cancelled(page, 'ArrowDown')).toBe(false);
    expect(await cancelled(page, 'ArrowLeft')).toBe(false); // no page before it
    expect(await cancelled(page, 'ArrowRight')).toBe(true); // the page after it
  });

  test('one page alone: no arrow is cancelled', async ({ nav, page }) => {
    await nav.goto('keys=1&tiny=one');
    await nav.settled();
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])
      expect(await cancelled(page, key), key).toBe(false);
  });

  test('two pages in one area: Left and Right are ours, Up and Down (no other area) are not', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&tiny=pages');
    await nav.settled();
    expect(await cancelled(page, 'ArrowDown')).toBe(false);
    expect(await cancelled(page, 'ArrowUp')).toBe(false);
    expect(await cancelled(page, 'ArrowLeft')).toBe(true); // the wheel is a ring: Left turns it back, from the first page too
    await nav.settled();
    expect(await cancelled(page, 'ArrowRight')).toBe(true);
  });

  test('two pages in one area: Down is not cancelled after the wheel has turned off the first page either', async ({
    nav,
    page,
  }) => {
    // wave 75: `groups < 2` in `performKey`. With one area the area keys have nothing to do. At the start the
    // wheel stands on the area's first page, so the target of "this same area" equals the place and the
    // key does nothing anyway; after a page key the wheel stands on the second page, and only the
    // `groups < 2` test keeps Down from turning back to the area's start and cancelling the key.
    await nav.goto('keys=1&tiny=pages');
    await nav.settled();
    const first = await nav.current();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => nav.current()).not.toBe(first);
    await nav.settled();
    const second = await nav.current();
    expect(await cancelled(page, 'ArrowDown')).toBe(false);
    expect(await cancelled(page, 'ArrowUp')).toBe(false);
    await nav.quiet(13);
    expect(await nav.current()).toBe(second);
  });

  test('two areas with one page each: Down goes to the other area and is cancelled', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&tiny=areas');
    await nav.settled();
    expect(await cancelled(page, 'ArrowDown')).toBe(true);
  });
});
