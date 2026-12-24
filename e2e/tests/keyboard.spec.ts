import { expect, test, type Nav } from './fixtures.ts';
import { focusColors } from '../../src/ui/colors.ts';

declare global {
  interface Window {
    /** Was each Backspace or Delete default-prevented when it reached the window? */
    __deleteTaken: boolean[];
  }
}

/** `#rrggbb` as the browser writes a computed colour. */
const rgb = (hex: string): string =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/**
 * Gets the keyboard focus onto the hub without passing a piece: Shift+Tab from the start of the document goes
 * to the last stops, which are the two hubs (the pieces of both rings come first in the tab order). Wave 98: Tab
 * through the pieces turns the wheel to every piece that is out of sight, so the page at the contact (the page
 * that a hub assigns) would no longer be the first one.
 */
async function tabToHub(nav: Nav, hub: 'top' | 'bottom'): Promise<number> {
  for (let n = 1; n <= 3; n++) {
    await nav.page.keyboard.press('Shift+Tab');
    const found = await nav.page.evaluate(
      (h) => document.activeElement?.getAttribute('data-hub') === h,
      hub,
    );
    if (found) return n;
  }
  throw new Error(`Shift+Tab never reached the ${hub} hub`);
}

test.describe('keyboard', () => {
  test('Tab reaches both hubs and every piece of the rings', async ({ nav, page }) => {
    await nav.goto();
    const seen = new Set<string>();
    const hubs = new Map<string, Set<string>>(); // the labels that each hub had when it was focused
    for (let n = 0; n < 40; n++) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => ({
        label: document.activeElement?.getAttribute('aria-label') ?? null,
        hub: document.activeElement?.getAttribute('data-hub') ?? null,
      }));
      if (stop.hub !== null)
        hubs.set(stop.hub, (hubs.get(stop.hub) ?? new Set()).add(stop.label ?? ''));
      else if (stop.label) seen.add(stop.label);
    }
    for (const name of [
      'Alpha',
      'Beta',
      'Gamma',
      'Apple · Alpha',
      'Cashew · Gamma',
      'Box · Gamma',
    ]) {
      expect(seen, `Tab reaches ${name}`).toContain(name);
    }
    expect(seen.size).toBe(15); // 3 areas + 12 page pieces
    // the two hubs say which one they are (wave 98: the page that they would assign is the one at the contact,
    // and the keyboard focus has turned the wheel to the pieces that it passed, so it is no longer Avocado)
    expect([...hubs.keys()].sort()).toEqual(['bottom', 'top']);
    for (const label of hubs.get('bottom') ?? [])
      expect(label).toMatch(/^Set shortcut to .+ \(lower hub\)$/);
    for (const label of hubs.get('top') ?? [])
      expect(label).toMatch(/^Set shortcut to .+ \(upper hub\)$/);
  });

  test('Enter and Space on an empty hub assign, Delete and Backspace clear it again, no page opens', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    await expect(nav.hub('top')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    // set and removed shortcuts are announced in the status region (the lit gear is only visual)
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await page.keyboard.press('Delete');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await expect(page.getByRole('status')).toHaveText('Shortcut removed from the upper hub');
    await page.keyboard.press('Space');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    await page.keyboard.press('Backspace');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    await nav.expectOpen(false);
  });

  test('Backspace and Delete after a mouse tap on a hub leave its shortcut alone (:focus-visible only)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y); // the tap assigns the page at the contact
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    // the focus stays on the hub after the tap (else the keys below would prove nothing)
    await expect(nav.hub('bottom')).toBeFocused();
    expect(await nav.hub('bottom').evaluate((el) => el.matches(':focus-visible'))).toBe(false);
    // wave 182: a key that does nothing is not taken either (`preventDefault` before the question whose focus it is)
    await page.evaluate(() => {
      window.__deleteTaken = [];
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' || e.key === 'Delete')
          window.__deleteTaken.push(e.defaultPrevented);
      });
    });
    for (const key of ['Backspace', 'Delete']) {
      await page.keyboard.press(key);
      await nav.quiet(5);
      await expect(nav.hub('bottom'), key).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
    }
    await page.keyboard.press('Tab'); // the keyboard takes over: Tab away and back
    await page.keyboard.press('Shift+Tab');
    await expect(nav.hub('bottom')).toBeFocused();
    await page.keyboard.press('Delete');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
    expect(await page.evaluate(() => window.__deleteTaken)).toEqual([false, false, true]);
  });

  // Wave 78: `hasKeyboardFocus` in `WheelNav.tsx`: a browser that does not know `:focus-visible` (its
  // `matches` throws) counts every focus on a hub as keyboard focus, so Delete still clears; the
  // `catch` returning nothing (a mouse tap's focus is then no keyboard focus) leaves the key without effect
  test('a browser without :focus-visible (matches throws): Delete after a mouse tap on a hub still clears', async ({
    nav,
    page,
  }) => {
    await page.addInitScript(() => {
      const matches = Element.prototype.matches;
      Element.prototype.matches = function (this: Element, selector: string): boolean {
        if (selector === ':focus-visible') throw new SyntaxError('not a valid selector');
        return matches.call(this, selector);
      } as typeof Element.prototype.matches;
    });
    await nav.goto();
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y); // the tap assigns the page at the contact
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await expect(nav.hub('bottom')).toBeFocused();
    await page.keyboard.press('Delete');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
  });

  test('click on a hub, then only keys: Shift+Enter assigns again and Backspace deletes (keyboard use takes over)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y); // the tap assigns and keeps the focus on the hub
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await expect(nav.hub('bottom')).toBeFocused();
    await page.keyboard.press('Backspace'); // still the mouse's hub: ignored
    await nav.quiet(5);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await page.keyboard.press('Shift+Enter'); // a key on the hub: from now on it is keyboard use
    expect(await nav.hub('bottom').evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await page.keyboard.press('Backspace');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
  });

  test('a pure Shift, AltGraph or CapsLock press on a mouse-focused hub is no keyboard use: Backspace leaves the shortcut', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await expect(nav.hub('bottom')).toBeFocused();
    for (const key of ['Shift', 'AltGraph', 'CapsLock']) {
      await page.keyboard.press(key);
      await page.keyboard.press('Backspace');
      await nav.quiet(5);
      await expect(nav.hub('bottom'), key).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
    }
  });

  // A press that is not accepted as a primary press (right button, Ctrl+click) does not end the keyboard
  // use of a hub: keyboard use (Shift+Enter), then the press ON the hub itself, then Backspace still
  // deletes. The Ctrl+click variant is a synthetic `pointerdown` with `ctrlKey` dispatched on the SVG,
  // not a real Ctrl+click (that stays manual: MT-09 step 9.7).
  for (const how of ['right click', 'Ctrl+click'] as const) {
    test(`a ${how} on the hub does not end the keyboard use of a hub`, async ({ nav, page }) => {
      await nav.goto();
      await nav.settled();
      const at = await nav.gearCentre('bottom');
      await page.mouse.click(at.x, at.y); // assigns, the focus stays on the hub (mouse use)
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
      await page.keyboard.press('Shift+Enter'); // a key on the hub: keyboard use from now on
      const press = async () => {
        if (how === 'right click') await page.mouse.click(at.x, at.y, { button: 'right' });
        else
          await nav.wheel.evaluate((svg, p) => {
            svg.dispatchEvent(
              new PointerEvent('pointerdown', {
                pointerId: 9,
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
          }, at);
      };
      await press();
      // the press is on the hub itself: the focus stays there, so Backspace reaches it (a right click
      // on free wheel area would move the focus to a piece: manual-only, MT-09)
      await page.keyboard.press('Backspace');
      await expect(nav.hub('bottom')).toHaveAttribute(
        'aria-label',
        'Set shortcut to Avocado (lower hub)',
      );
    });
  }

  test('a combination with Ctrl/Alt/Meta (Ctrl+C, Cmd+R) on a mouse-focused hub is no keyboard use either', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const at = await nav.gearCentre('bottom');
    await page.mouse.click(at.x, at.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await expect(nav.hub('bottom')).toBeFocused();
    for (const combo of [
      'Control',
      'Alt',
      'Meta',
      'Control+c',
      'Alt+x',
      'Meta+r',
      'Control+Backspace',
      'Alt+Backspace',
    ]) {
      await page.keyboard.press(combo);
      await page.keyboard.press('Backspace');
      await nav.quiet(5);
      await expect(nav.hub('bottom'), combo).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
    }
    await page.keyboard.press('Shift+Enter'); // a plain key is keyboard use: now Backspace deletes
    await nav.quiet(5);
    await page.keyboard.press('Backspace');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (lower hub)',
    );
  });

  test('Tab to a hub, then a mouse click on it: Backspace and Delete leave its shortcut alone', async ({
    nav,
    page,
  }) => {
    // The click must fall inside the 500 ms window (`FLASH_MS`) that the assigning Enter starts: there
    // a second tap on the hub is ignored (it would open the new shortcut and take the focus away).
    // Frames are no clock, so the time is measured in the page: `before` is taken before the Enter,
    // `after` after the click, so `after - before` is never shorter than the real gap; a run whose
    // measured gap is 450 ms or more (a loaded machine) is repeated on a fresh page (as in hubs.spec.ts).
    let gap = Infinity;
    for (let attempt = 0; attempt < 8 && gap >= 450; attempt++) {
      await nav.goto();
      await nav.settled();
      await tabToHub(nav, 'bottom');
      const at = await nav.gearCentre('bottom');
      const before = await nav.now();
      await page.keyboard.press('Enter'); // assigns the page at the contact
      await page.mouse.click(at.x, at.y); // a click on the focused hub, inside the window: ignored
      gap = (await nav.now()) - before;
    }
    expect(gap, 'a click inside the 500 ms window after the assigning Enter').toBeLessThan(450);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    await nav.quiet(5);
    await expect(nav.hub('bottom')).toBeFocused();
    await nav.expectOpen(false);
    for (const key of ['Backspace', 'Delete']) {
      await page.keyboard.press(key);
      await nav.quiet(5);
      await expect(nav.hub('bottom'), key).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (lower hub)',
      );
    }
  });

  test('a held Enter on a hub acts once: it assigns, it does not also open the new shortcut', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    await page.keyboard.down('Enter'); // the key goes down ...
    await page.keyboard.down('Enter'); // ... and repeats (repeat: true), twice
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    // the assign window (500 ms) began with the first key down, so a time read after the page has shown its effect is
    // later than its start (as in the test of wave 98 below: `t` read before the first key went down was too early by
    // the round trip of the keys, and the fresh press fell into the window on a loaded machine)
    const t = await nav.now();
    await nav.untilElapsed(t, 560); // real time: longer than the assign window of the hub (500 ms)
    await nav.expectOpen(false);
    await page.keyboard.press('Enter'); // a fresh press opens it
    await nav.expectOpen(true);
  });

  test('Shift+Enter assigns the page at the contact even when the hub has a shortcut', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'bottom');
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    // turn the wheel by the mouse wheel, then reassign with Shift+Enter
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Shortcut to Almond (lower hub)');
    await nav.expectOpen(false);
    // plain Enter now opens the shortcut
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
  });

  test('Enter and Space on a focused piece open its page', async ({ nav, page }) => {
    // wave 138: the title named both keys, the body pressed Space only (`e.key === 'Enter' ||` removed from
    // `onKeyDown` in `Ring.tsx` was green); now Space, Back to the wheel, then Enter on the same piece
    await nav.goto();
    await nav.piece('Almond').focus();
    await page.keyboard.press('Space');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
    await nav.entryReady();
    await page.goBack();
    await nav.expectOpen(false);
    await nav.settled();
    await nav.piece('Almond').focus();
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
  });

  test('Enter and Space on a focused area piece turn the wheel to that area', async ({
    nav,
    page,
  }) => {
    // wave 80: `choose` of an area piece (`position.glide(snapToPage(toGroup(...)))`); a no-op leaves the wheel
    await nav.goto();
    await nav.expectCurrent('Avocado');
    await nav.piece('Beta').focus();
    await page.keyboard.press('Enter');
    await nav.expectCurrent('Details');
    await nav.piece('Alpha').focus();
    await page.keyboard.press('Space');
    await nav.expectCurrent('Avocado');
  });

  test('a mouse click on a piece draws no focus contour', async ({ nav, page }) => {
    // wave 80: `matches(':focus-visible')` in `Ring.tsx`; `matches('')` throws, the catch counts every focus
    // as keyboard focus and draws the contour after a click
    await nav.goto();
    const contour = page.locator('.rn-focus-on');
    await nav.piece('Alpha').focus(); // the control: keyboard focus draws it
    await expect(contour.first()).toBeAttached();
    await nav.piece('Alpha').blur();
    await expect(contour).toHaveCount(0);
    const box = await nav.piece('Gamma').boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await nav.quiet(25);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
      'Gamma',
    );
    await expect(contour).toHaveCount(0);
  });

  test('an auto-repeated Enter (repeat: true) on a piece does not act', async ({ nav }) => {
    await nav.goto();
    // the first keydown opens the page and rebuilds the pieces, so a repeat never reaches the same
    // piece through the keyboard: it is sent alone, as the browser sends it for a key held on
    await nav
      .piece('Almond')
      .dispatchEvent('keydown', { key: 'Enter', repeat: true, bubbles: true });
    await nav.quiet();
    await nav.expectOpen(false);
    await nav.piece('Almond').dispatchEvent('keydown', { key: 'Enter', bubbles: true });
    await nav.expectOpen(true);
  });

  test('Enter and Space on a piece are default-prevented fresh and held, only a fresh one opens the page, other keys are not', async ({
    nav,
  }) => {
    await nav.goto();
    const prevented = (key: string, repeat = false) =>
      nav.piece('Almond').evaluate(
        (el, [k, r]) => {
          const e = new KeyboardEvent('keydown', {
            key: k as string,
            repeat: r as boolean,
            bubbles: true,
            cancelable: true,
          });
          el.dispatchEvent(e);
          return e.defaultPrevented;
        },
        [key, repeat] as const,
      );
    expect(await prevented('a')).toBe(false);
    await nav.quiet();
    await nav.expectOpen(false);
    // a held key repeats keydown: it must not scroll either (Space), but it opens nothing
    expect(await prevented(' ', true)).toBe(true);
    expect(await prevented('Enter', true)).toBe(true);
    await nav.quiet();
    await nav.expectOpen(false);
    expect(await prevented(' ')).toBe(true); // a fresh Space opens it
    await nav.quiet();
    await nav.expectOpen(true);
    // a fresh Enter does the same (a new page load, so the page is closed again)
    await nav.goto();
    expect(await prevented('Enter')).toBe(true);
    await nav.quiet();
    await nav.expectOpen(true);
  });

  test('on a hub a held key does nothing and a fresh Enter, Space, Shift+Enter, Delete or Backspace acts, is default-prevented and is announced', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    const empty = 'Set shortcut to Avocado (upper hub)';
    const set = 'Shortcut to Avocado (upper hub)';
    const hub = nav.hub('top');
    const prevented = (key: string, init: { repeat?: boolean; shiftKey?: boolean } = {}) =>
      hub.evaluate(
        (el, [k, i]) => {
          const e = new KeyboardEvent('keydown', {
            key: k as string,
            ...(i as object),
            bubbles: true,
            cancelable: true,
          });
          el.dispatchEvent(e);
          return e.defaultPrevented;
        },
        [key, init] as const,
      );
    expect(await prevented('a')).toBe(false);
    // held keys on an empty hub: scroll is still cancelled, but nothing is assigned
    for (const [key, init] of [
      ['Enter', { repeat: true }],
      [' ', { repeat: true }],
      ['Enter', { repeat: true, shiftKey: true }],
    ] as const) {
      expect(await prevented(key, init), `${key} ${JSON.stringify(init)}`).toBe(true);
    }
    await nav.quiet(10);
    await expect(hub).toHaveAttribute('aria-label', empty);
    // a fresh Space assigns (the same branch as Enter)
    expect(await prevented(' ')).toBe(true);
    await expect(hub).toHaveAttribute('aria-label', set);
    // a held Delete / Backspace does not remove ...
    expect(await prevented('Delete', { repeat: true })).toBe(true);
    expect(await prevented('Backspace', { repeat: true })).toBe(true);
    await nav.quiet(10);
    await expect(hub).toHaveAttribute('aria-label', set);
    // ... a fresh one does, and both are cancelled
    expect(await prevented('Delete')).toBe(true);
    await expect(hub).toHaveAttribute('aria-label', empty);
    expect(await prevented('Enter')).toBe(true);
    await expect(hub).toHaveAttribute('aria-label', set);
    expect(await prevented('Backspace')).toBe(true);
    await expect(hub).toHaveAttribute('aria-label', empty);
    expect(await prevented('Enter', { shiftKey: true })).toBe(true);
    await expect(hub).toHaveAttribute('aria-label', set);
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await nav.expectOpen(false);
  });

  test('a click event with detail 1 (the echo of a pointer tap) on a hub does nothing', async ({
    nav,
  }) => {
    await nav.goto();
    const hub = nav.hub('bottom');
    const empty = 'Set shortcut to Avocado (lower hub)';
    await expect(hub).toHaveAttribute('aria-label', empty);
    // a click that comes after a real pointer tap has detail >= 1 and is that tap's echo: no action
    await hub.dispatchEvent('click', { detail: 1 });
    await nav.quiet(10);
    await expect(hub).toHaveAttribute('aria-label', empty);
    // the same event an assistive technology sends (detail 0) is the tap itself
    await hub.dispatchEvent('click', { detail: 0 });
    await expect(hub).toHaveAttribute('aria-label', 'Shortcut to Avocado (lower hub)');
    // The assign window (500 ms) began with that first valid click, so a time read after the page has shown its
    // effect is later than its start. (Wave 98: `t` was read before the dispatch; on a loaded machine the click
    // arrived later than 60 ms after it and the second click fell into the window: 2 of 792 runs red.)
    const t = await nav.now();
    await nav.expectOpen(false);
    await nav.untilElapsed(t, 560); // real time: the assign window of the hub (500 ms) is over
    await hub.dispatchEvent('click', { detail: 0 });
    await nav.expectOpen(true);
  });

  test('a click event with detail 0 (assistive technology) on a piece opens its page, a mouse click opens it once', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    // an SVG group has no click(): the same event an assistive technology sends (detail 0)
    await nav.piece('Almond').dispatchEvent('click', { detail: 0 });
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    const before = await nav.entryIndex;
    await nav.clickPiece('Almond');
    await nav.expectOpen(true);
    await nav.quiet();
    expect(await nav.entryIndex).toBe(before + 1);
  });

  test('focus falls back to the document when a page opens and when it closes (known limitation, MT-06)', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    const piece = nav.piece('Almond').first();
    await piece.focus();
    await expect(piece).toBeFocused();
    await page.keyboard.press('Space');
    await nav.expectOpen(true);
    // the pieces are rebuilt: the focused one is gone, the document has the focus (Tab starts again)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test('no orphaned focus contour after going into an inner ring and back', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1');
    await nav.app('navigate', 'c');
    for (let n = 0; n < 40; n++) {
      await page.keyboard.press('Tab');
      if (
        (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) ===
        'Box · Gamma'
      )
        break;
    }
    const contour = page.locator('.rn-focus-on');
    await expect(contour.first()).toBeAttached(); // the control case: the focused piece has its contour
    await page.keyboard.press('Enter'); // the inner ring replaces the piece (no blur reaches it)
    await nav.quiet(20);
    await page.keyboard.press('Escape'); // and back: the piece is there again, but nothing is focused
    await nav.quiet(20);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await expect(contour).toHaveCount(0);
  });

  test('Alt, Ctrl and Meta with Backspace/Delete/Enter leave a hub alone', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    await page.keyboard.press('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    const assigned = await nav.now(); // not before the assignment
    for (const combo of ['Alt+Backspace', 'Control+Delete', 'Meta+Backspace']) {
      await page.keyboard.press(combo);
      await nav.quiet(5);
      await expect(nav.hub('top'), combo).toHaveAttribute(
        'aria-label',
        'Shortcut to Avocado (upper hub)',
      );
    }
    // wave 182: the assigning Enter counts from its keydown; within 500 ms of it a second tap is ignored anyway, so
    // without this wait nothing could open whatever Alt+Enter did; then longer than the 260 ms of an opening
    await nav.untilElapsed(assigned, 560);
    const pressed = await nav.now();
    await page.keyboard.press('Alt+Enter'); // not a tap either: nothing opens
    await nav.untilElapsed(pressed, 400);
    await nav.expectOpen(false);
    await page.keyboard.press('Shift+Backspace'); // Shift alone still clears
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
  });

  test('assigning the same page twice in a row changes the status text (it is read again)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    const status = page.getByRole('status');
    await page.keyboard.press('Shift+Enter');
    const first = await status.evaluate((el) => el.textContent);
    expect(first?.trim()).toBe('Shortcut set to Avocado');
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter'); // the other hub, the same text again within the 4 s
    await expect.poll(() => status.evaluate((el) => el.textContent)).not.toBe(first);
    await expect(status).toHaveText('Shortcut set to Avocado');
  });

  // wave 82: the cleanup `return () => window.clearTimeout(id)` of the announcement's timer in `WheelNav.tsx`. The
  // clock is the test's own (`page.clock`): announcement A at the pause (T), announcement B 3000 ms later; B must stay its
  // own 4000 ms (until T + 7000), A's timer (T + 4000) must not clear it. Without the cleanup B is gone at T + 4000.
  test('a second announcement keeps its own 4000 ms, the timer of the first does not clear it', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const status = page.getByRole('status');
    await tabToHub(nav, 'top');
    await page.keyboard.press('Shift+Enter'); // A
    await expect(status).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(3000); // T + 3000
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter'); // B, the same text again
    await expect(status).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(1500); // T + 4500: A's timer would have fired at T + 4000
    await expect(status).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(2499); // T + 6999: B's 4000 ms end at T + 7000
    await expect(status).toHaveText('Shortcut set to Avocado');
    await page.clock.runFor(1);
    await expect(status).toHaveText('');
  });

  test('assigning the page a hub already points to announces nothing', async ({ nav, page }) => {
    await nav.goto('status=Saved');
    const status = page.getByRole('status');
    await tabToHub(nav, 'top');
    await page.keyboard.press('Shift+Enter');
    await expect(status).toHaveText('Shortcut set to Avocado');
    const first = await status.evaluate((el) => el.textContent);
    await page.keyboard.press('Shift+Enter'); // nothing changes: nothing is announced again
    await nav.quiet(10);
    expect(await status.evaluate((el) => el.textContent)).toBe(first);
  });

  test('a silent removal text clears the announcement that is still showing', async ({
    nav,
    page,
  }) => {
    await nav.goto('status=Saved&quietremove=1');
    const status = page.getByRole('status');
    await tabToHub(nav, 'top');
    await page.keyboard.press('Shift+Enter');
    await expect(status).toHaveText('Shortcut set to Avocado');
    await page.keyboard.press('Delete');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    // Not the stale "Shortcut set" for the rest of the 4 s (ANNOUNCE_MS): the limit is below it, so
    // the old text that goes away by itself after 4 s cannot make this pass (wave 80)
    await expect(status).toHaveText('Saved', { timeout: 1500 });
  });

  test('Ctrl, Alt and Meta with Enter/Space on a piece leave it alone (IME, window menu)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await page.getByRole('button', { name: 'Apple · Alpha' }).focus();
    for (const combo of [
      'Control+Enter',
      'Alt+Enter',
      'Meta+Enter',
      'Control+Space',
      'Alt+Space',
      'Meta+Space',
    ]) {
      const prevented = await page.evaluate(
        (c) =>
          new Promise<boolean>((resolve) => {
            const el = document.activeElement as HTMLElement;
            const [mod, key] = c.split('+') as [string, string];
            const ev = new KeyboardEvent('keydown', {
              key: key === 'Space' ? ' ' : key,
              ctrlKey: mod === 'Control',
              altKey: mod === 'Alt',
              metaKey: mod === 'Meta',
              bubbles: true,
              cancelable: true,
            });
            el.dispatchEvent(ev);
            resolve(ev.defaultPrevented);
          }),
        combo,
      );
      expect(prevented, combo).toBe(false);
    }
    await nav.quiet(10);
    await nav.expectOpen(false);
    await page.keyboard.press('Enter'); // the plain key still opens the page
    await nav.expectOpen(true);
  });

  test('an empty announcement text switches it off: the app status stays', async ({
    nav,
    page,
  }) => {
    await nav.goto('silent=1&status=Saved');
    const status = page.getByRole('status');
    await expect(status).toHaveText('Saved');
    await tabToHub(nav, 'top');
    await page.keyboard.press('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado (upper hub)');
    // read at once (a retrying assertion would wait out the 4 s of a wrongly shown empty text)
    expect(await status.textContent()).toBe('Saved');
    await page.keyboard.press('Delete');
    await expect(nav.hub('top')).toHaveAttribute(
      'aria-label',
      'Set shortcut to Avocado (upper hub)',
    );
    expect(await status.textContent()).toBe('Saved');
  });

  test('the removal says which hub it was, for both hubs', async ({ nav, page }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await expect(page.getByRole('status')).toHaveText('Shortcut removed from the upper hub');
    await nav.hub('bottom').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await expect(page.getByRole('status')).toHaveText('Shortcut removed from the lower hub');
  });

  test('a neighbour button shows no box while unfocused and a focus contour once Tab reaches it (WCAG 2.4.7)', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    const next = page.getByRole('button', { name: 'Next page: Avocado' });
    const outline = () =>
      next.evaluate((el) => {
        const c = getComputedStyle(el);
        return { style: c.outlineStyle, width: c.outlineWidth, shadow: c.boxShadow };
      });
    // not focused: no box
    expect((await outline()).style).toBe('none');
    // the keyboard: Tab until the button has focus
    let focused = false;
    for (let n = 0; n < 12 && !focused; n++) {
      await page.keyboard.press('Tab');
      focused = await next.evaluate((el) => el === document.activeElement);
    }
    expect(focused, 'Tab reaches the neighbour button').toBe(true);
    const seen = await outline();
    expect(seen.style).toBe('solid');
    expect(seen.width).toBe('3px');
    expect(seen.shadow).not.toBe('none');
  });

  // Wave 87: the two focus colours reach the wheel's pieces and the neighbour buttons only through the custom
  // properties `--rn-focus-out` / `--rn-focus-in` that `WheelNav` sets on the svg and in the neighbour row.
  // The CSS fallbacks (`#1d232a`, `#ffffff`) are the light colours, so only the dark scheme shows a missing
  // property, and only the swapped pair shows in both; hence both schemes.
  for (const scheme of ['light', 'dark'] as const) {
    test(`the keyboard focus contour of a ring piece and of a neighbour button uses the ${scheme} focus colours`, async ({
      nav,
      page,
    }) => {
      const want = focusColors(scheme === 'dark');
      await page.emulateMedia({ colorScheme: scheme });
      await nav.goto();
      await nav.settled();
      await page.keyboard.press('Tab');
      const piece = await page.evaluate(() => {
        const active = document.activeElement;
        const stroke = (cls: string) => {
          // the contour is a sibling shape the ring draws for the focused piece only
          const c = getComputedStyle(document.querySelector(`svg.rn-wheel path${cls}`)!);
          return { stroke: c.stroke, opacity: c.strokeOpacity };
        };
        return {
          onWheel: active?.getAttribute('role') === 'button' && !!active.closest('svg.rn-wheel'),
          out: stroke('.rn-focus-out.rn-focus-on'),
          inner: stroke('.rn-focus-in.rn-focus-on'),
        };
      });
      expect(piece.onWheel, 'the first Tab stop is a piece of the wheel').toBe(true);
      expect(piece.out).toEqual({ stroke: rgb(want.outer), opacity: '1' }); // the wide outer line
      expect(piece.inner).toEqual({ stroke: rgb(want.inner), opacity: '1' }); // the narrow inner line

      await nav.goto('start=a/a2');
      const next = page.getByRole('button', { name: 'Next page: Avocado' });
      let focused = false;
      for (let n = 0; n < 12 && !focused; n++) {
        await page.keyboard.press('Tab');
        focused = await next.evaluate((el) => el === document.activeElement);
      }
      expect(focused, 'Tab reaches the neighbour button').toBe(true);
      const outline = await next.evaluate((el) => {
        const c = getComputedStyle(el);
        return {
          colour: c.outlineColor,
          width: c.outlineWidth,
          offset: c.outlineOffset,
          shadow: c.boxShadow,
        };
      });
      expect(outline.colour).toBe(rgb(want.outer));
      expect(outline.width).toBe('3px');
      // `outline-offset: -1px` draws the outline over the button's edge (a box-shadow ring of 2px lies inside it)
      expect(outline.offset).toBe('-1px');
      expect(outline.shadow).toBe(`${rgb(want.inner)} 0px 0px 0px 2px inset`);
    });
  }
});
