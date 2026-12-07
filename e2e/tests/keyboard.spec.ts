import { expect, test, type Nav } from './fixtures.ts';

/** Presses Tab until the hub has focus (the pieces of both rings come first in the tab order). */
async function tabToHub(nav: Nav, hub: 'top' | 'bottom'): Promise<number> {
  for (let n = 1; n <= 60; n++) {
    await nav.page.keyboard.press('Tab');
    const found = await nav.page.evaluate(
      (h) => document.activeElement?.getAttribute('data-hub') === h,
      hub,
    );
    if (found) return n;
  }
  throw new Error(`Tab never reached the ${hub} hub`);
}

test.describe('keyboard', () => {
  test('Tab reaches both hubs and every piece of the rings', async ({ nav, page }) => {
    await nav.goto();
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      if (label) seen.add(label);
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
    expect([...seen].filter((l) => l.startsWith('Set shortcut'))).toHaveLength(1); // both hubs, same text
    expect(seen.size).toBe(16); // 3 areas + 12 page pieces + the hubs' one label
  });

  test('Enter on an empty hub assigns, Enter again opens; Delete clears', async ({ nav, page }) => {
    await nav.goto();
    await tabToHub(nav, 'top');
    await expect(nav.hub('top')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    // set and removed shortcuts are announced in the status region (the lit gear is only visual)
    await expect(page.getByRole('status')).toHaveText('Shortcut set to Avocado');
    await page.keyboard.press('Delete');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Set shortcut to Avocado');
    await expect(page.getByRole('status')).toHaveText('Shortcut removed');
    await page.keyboard.press('Space');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    await page.keyboard.press('Backspace');
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Set shortcut to Avocado');
    await nav.expectOpen(false);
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
    await expect(nav.hub('top')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    await nav.quiet(20);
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
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    // turn the wheel by the mouse wheel, then reassign with Shift+Enter
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await nav.hub('bottom').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Shortcut to Almond');
    await nav.expectOpen(false);
    // plain Enter now opens the shortcut
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
  });

  test('Enter and Space on a focused piece open its page', async ({ nav, page }) => {
    await nav.goto();
    await nav.piece('Almond').focus();
    await page.keyboard.press('Space');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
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

  test('a neighbour button shows a focus contour on keyboard focus only (WCAG 2.4.7)', async ({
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
    const shot = process.env['RAD_NAVI_FOCUS_SHOT']; // a look at it by hand: path of a PNG
    if (shot) await page.locator('div[role="region"]').screenshot({ path: shot });
  });
});
