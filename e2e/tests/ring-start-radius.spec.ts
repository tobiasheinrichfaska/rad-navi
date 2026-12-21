// Wave 117 (finding of the wave 116 audit): the radius where the pieces of a ring begin (`innerTop = rTop * 0.42`,
// `innerBottom = rBottom * 0.42` in `WheelNav.tsx`, the line between the `turn` and the `piece` zone)
// is pinned from both sides. `* 0.462` (10 % more) of either line survived `npm test` and the whole e2e suite:
// the wave 106 test takes one point well inside (middle of hub zone and 0.42) and one well outside
// (middle of 0.42 and 1), and the glide test of the upper wheel also takes the middle, so neither
// notices the edge moving by 4 % of the radius.
import { expect, test } from './fixtures.ts';

const BEFORE = 0.4; // just inside the 0.42 edge (a turn zone: a tap picks nothing)
const AFTER = 0.44; // just outside it, and still inside 0.462 (a piece: a tap picks it)

test.describe('where the pieces of a ring begin', () => {
  test('upper wheel: a tap at 0.40 of the radius from the hub picks no page, at 0.44 it opens the page at the contact', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const rTop = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-top-r')));
    const g = await nav.geometry();
    expect(BEFORE * rTop, 'clear of the hub zone').toBeGreaterThan(g.top_.hubR + 10);
    await page.mouse.click(g.midX, g.top_.y + BEFORE * rTop);
    await nav.quiet(30);
    await nav.expectOpen(false);
    await page.mouse.click(g.midX, g.top_.y + AFTER * rTop);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
  });

  test('lower wheel: a tap at 0.40 of the radius from the hub picks no area, at 0.44 it picks an area (not the current one)', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const rBottom = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-bottom-r')));
    const g = await nav.geometry();
    expect(BEFORE * rBottom, 'clear of the hub zone').toBeGreaterThan(g.bottom.hubR + 10);
    expect(await nav.current()).toBe('Avocado');
    await page.mouse.click(g.midX, g.bottom.y + BEFORE * rBottom);
    await nav.settled();
    expect(await nav.current()).toBe('Avocado');
    await page.mouse.click(g.midX, g.bottom.y + AFTER * rBottom);
    await nav.settled();
    expect(await nav.current()).not.toBe('Avocado');
  });
});
