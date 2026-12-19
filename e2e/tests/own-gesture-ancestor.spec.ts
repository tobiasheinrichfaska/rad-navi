import { expect, test, touchDrag } from './fixtures.ts';

// Wave 120 (finding of the wave 119 audit): `ownGesture` walks the composed path only UP TO the swipe area
// (`path.slice(0, end)`, `WheelNav.tsx`). An ancestor of the wheel (the app's own root) that scrolls sideways is
// not a box the page swipe could belong to: the swipe must still go to the neighbour page. The mutants
// `path.slice(0)` and `path.slice()` survived `npm test` and the whole e2e suite: the walk then goes on above
// the swipe area, finds the app's `overflow-x: scroll` root and every page swipe counts as its own gesture.
// The swipe is `quick` (10 ms of touch time per event as the page sees it, see `touchDrag` in `fixtures.ts`),
// so a loaded machine cannot make it too slow.
test.describe('own gesture: ancestors above the swipe area', () => {
  test('an overflowing sideways-scrolling app root around the wheel does not take the page swipe', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a2');
    await nav.expectOpen(true);
    await page.evaluate(() => {
      const root = document.getElementById('root')!;
      root.style.position = 'relative';
      root.style.overflowX = 'scroll';
      const wide = document.createElement('div');
      wide.style.cssText =
        'position:absolute;top:0;left:0;width:3000px;height:1px;pointer-events:none';
      root.appendChild(wide);
    });
    // the real condition of the rule: the root really overflows sideways
    expect(
      await page.evaluate(() => {
        const r = document.getElementById('root')!;
        return r.scrollWidth > r.clientWidth && getComputedStyle(r).overflowX;
      }),
    ).toBe('scroll');
    await touchDrag(page, { x: 320, y: 300 }, { x: 120, y: 300 }, { quick: true });
    await expect(nav.sheet).toContainText('Page Avocado');
  });
});
