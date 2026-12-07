import { expect, test, type Nav } from './fixtures.ts';

declare global {
  interface Window {
    __wheelPrevented: boolean[];
  }
}

/** Records whether the page's wheel handler took each wheel event (preventDefault). */
async function recordPrevented(nav: Nav): Promise<void> {
  await nav.page.evaluate(() => {
    window.__wheelPrevented = [];
    window.addEventListener('wheel', (e) => window.__wheelPrevented.push(e.defaultPrevented));
  });
}

test.describe('mouse wheel', () => {
  test('the very first notch after the load turns exactly one page', async ({ nav, page }) => {
    // regression: a notch within 250 ms of the load used to count as a follow-up of an earlier one
    await page.goto('http://harness.test/');
    await nav.frame.waitFor();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
  });

  test('upper wheel: down on the right half turns back one page, on the left half forward', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.expectCurrent('Avocado');
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apple');
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    await page.mouse.wheel(0, -100); // up on the left half: the other way
    await nav.expectCurrent('Apple');
  });

  test('one notch is one page, whatever its size (100 or 120)', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 120);
    await nav.expectCurrent('Almond');
    await nav.settled();
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Beet'); // the next area's first page
  });

  test('small touchpad deltas add up to a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 30);
    await nav.quiet(16); // glide time; the sum is only 90 px: nothing turned
    await nav.expectCurrent('Avocado');
    await page.mouse.wheel(0, 30); // 120 in all
    await nav.expectCurrent('Almond');
  });

  test('lower wheel turns the other way than the upper one: right half down = next page', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 60, g.contactY + 60);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Almond');
    await page.mouse.move(g.midX - 60, g.contactY + 60);
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Avocado');
  });

  test('on the middle line nothing turns and the event is not taken', async ({ nav, page }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 2, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await nav.quiet(25); // would be long enough for a glide
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
  });

  test('Ctrl+wheel (browser zoom) is neither turned nor taken', async ({ nav, page }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Control');
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
    // and a plain notch right after still turns, and is taken
    await page.mouse.wheel(0, 100);
    await nav.expectCurrent('Apricot');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false, true]);
  });

  test('on an open page the wheel scrolls the page, the navigation does not take it', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=b/b2');
    await nav.expectOpen(true);
    await recordPrevented(nav);
    await nav.sheet.hover();
    await page.mouse.wheel(0, 300);
    await expect
      .poll(() => page.locator('[data-page-scroll]').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    expect((await page.evaluate(() => window.__wheelPrevented)).every((p) => !p)).toBe(true);
  });

  test('a sideways touchpad swipe with a small vertical rest turns nothing and is not taken', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    for (let i = 0; i < 16; i++) await page.mouse.wheel(60, 8); // the rests add up to 128 px
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented.some(Boolean))).toBe(false);
    await page.mouse.wheel(0, 100); // a vertical notch still turns
    await nav.expectCurrent('Apricot');
  });

  test('Shift+wheel (deltaY only, as Chromium on Linux sends it) is neither turned nor taken', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await recordPrevented(nav);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 100, g.contactY - 100);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 120);
    await page.keyboard.up('Shift');
    await nav.quiet(25);
    await nav.expectCurrent('Avocado');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false]);
    await page.mouse.wheel(0, 100); // without Shift it turns and is taken
    await nav.expectCurrent('Apricot');
    expect(await page.evaluate(() => window.__wheelPrevented)).toEqual([false, true]);
  });
});
