import { expect, test, touchDrag } from './fixtures.ts';

// A page name that is one long unbreakable word (`longname=1`: page a1, "Apple" otherwise). It must
// neither run out of its card or off the screen, nor turn the placeholder into a box that scrolls
// sideways (the swipe to the neighbour page would then be left to that "scroller").
const LONG = 'Straßenverkehrsordnungsänderungsgesetzentwurf';
const VIEWPORT = 390;

test.describe('long page names', () => {
  test('the placeholder wraps the name inside its card and does not scroll sideways', async ({
    nav,
    page,
  }) => {
    await nav.goto('noreal=1&keys=1&longname=1&start=a/a1');
    const placeholder = page.locator('[data-placeholder]');
    await expect(placeholder).toContainText(LONG);
    const m = await placeholder.evaluate((el) => {
      const card = el.firstElementChild as HTMLElement;
      const r = card.getBoundingClientRect();
      return {
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        overflowX: getComputedStyle(el).overflowX,
        cardRight: r.right,
        cardLeft: r.left,
        cardScrollW: card.scrollWidth,
        cardClientW: card.clientWidth,
        cardHeight: r.height,
      };
    });
    expect(m.overflowX).toBe('hidden');
    expect(m.scrollW).toBeLessThanOrEqual(m.clientW);
    // the name lies inside the card (it was 779 px wide in a 366 px card), the card inside the screen
    expect(m.cardScrollW).toBeLessThanOrEqual(m.cardClientW);
    expect(m.cardLeft).toBeGreaterThanOrEqual(0);
    expect(m.cardRight).toBeLessThanOrEqual(VIEWPORT);
    expect(m.cardHeight).toBeGreaterThan(100); // it wrapped onto several lines
    // and the page has no sideways scroll
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      VIEWPORT,
    );
  });

  test('a swipe on the placeholder with a long name still goes to the neighbour page', async ({
    nav,
    page,
  }) => {
    await nav.goto('noreal=1&keys=1&longname=1&start=a/a1');
    await nav.entryReady();
    await touchDrag(page, { x: 340, y: 300 }, { x: 60, y: 300 });
    await expect(page.locator('[data-placeholder]')).toContainText('Apricot');
    await expect(page.locator('[data-placeholder]')).not.toContainText(LONG);
  });

  test('the path bar cuts a long last entry with an ellipsis; its name stays whole', async ({
    nav,
    page,
  }) => {
    await nav.goto('noreal=1&longname=1&start=a/a1');
    const last = page.getByRole('navigation', { name: 'Path' }).locator('strong');
    await expect(last).toHaveText(LONG); // the full text is the accessible name
    const m = await last.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        right: r.right,
        left: r.left,
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        ellipsis: getComputedStyle(el).textOverflow,
      };
    });
    expect(m.ellipsis).toBe('ellipsis');
    expect(m.scrollW).toBeGreaterThan(m.clientW); // really cut
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(VIEWPORT);
    // the earlier entries stay buttons with their names
    await expect(page.getByRole('button', { name: 'Alpha' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      VIEWPORT,
    );
  });

  test('a neighbour button with a long name stays on the screen', async ({ nav, page }) => {
    await nav.goto('noreal=1&longname=1&start=a/a2');
    const button = page.getByRole('button', { name: new RegExp(LONG) });
    await expect(button).toBeVisible();
    const r = (await button.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(VIEWPORT);
  });
});
