import { expect, test, touchDrag } from './fixtures.ts';

test.describe('turning with the mouse', () => {
  test('dragging the upper wheel by about a page settles on the neighbour page', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 65, y, { steps: 12 });
    await page.mouse.up();
    await nav.expectCurrent('Apricot'); // dragged to the right: the page before
    await nav.expectOpen(false); // a drag is not a tap
    await page.mouse.move(g.midX, y);
    await page.mouse.down();
    await page.mouse.move(g.midX - 130, y, { steps: 12 });
    await page.mouse.up();
    await nav.expectCurrent('Almond'); // two pages the other way
    await nav.expectOpen(false);
  });

  test('a short press without movement is a tap (opens), a small wobble below the slop too', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.mouse.move(g.midX, g.contactY - 14);
    await page.mouse.down();
    await page.mouse.move(g.midX + 3, g.contactY - 14, { steps: 3 });
    await page.mouse.up();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('tapping a piece of the lower wheel brings that area to the contact', async ({ nav }) => {
    await nav.goto();
    await nav.clickPiece('Beta');
    await nav.settled();
    await expect
      .poll(async () => ['Beet', 'Anchors', 'Details', 'Bean'].includes(await nav.current()))
      .toBe(true);
    await nav.expectOpen(false);
  });
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('a tap with the finger opens a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    await page.touchscreen.tap(g.midX, g.contactY - 14);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('a finger drag on the wheel turns it and settles on a page', async ({ nav, page }) => {
    await nav.goto();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await touchDrag(page, { x: g.midX, y }, { x: g.midX + 65, y });
    await nav.expectCurrent('Apricot');
    await nav.expectOpen(false);
  });

  test('swipe on an open page: left = next page, right = previous, no new history entry', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    const index = await nav.entryIndex;
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 });
    await expect(nav.sheet).toContainText('Page Avocado');
    await touchDrag(page, { x: 120, y: 300 }, { x: 320, y: 300 });
    await expect(nav.sheet).toContainText('Page Apricot');
    await touchDrag(page, { x: 120, y: 300 }, { x: 320, y: 300 });
    await expect(nav.sheet).toContainText('Page Apple');
    expect(await nav.entryIndex).toBe(index);
    // the area ends here: another swipe in the same direction does nothing (no wrap around)
    await touchDrag(page, { x: 120, y: 300 }, { x: 320, y: 300 });
    await page.waitForTimeout(300);
    await expect(nav.sheet).toContainText('Page Apple');
    // one Back still closes the page
    await page.goBack();
    await nav.expectOpen(false);
  });

  test('a mostly vertical or short drag is no swipe', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    await touchDrag(page, { x: 250, y: 200 }, { x: 150, y: 400 }); // more down than sideways
    await touchDrag(page, { x: 250, y: 300 }, { x: 220, y: 300 }); // 30 px only
    await page.waitForTimeout(300);
    await expect(nav.sheet).toContainText('Page Apricot');
  });

  test('the neighbour buttons beside the open page change it too', async ({ nav, page }) => {
    await nav.goto('start=a/a2');
    await page.getByRole('button', { name: 'Next to: Avocado' }).click();
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.getByRole('button', { name: 'Next to: Apricot' }).click();
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});
