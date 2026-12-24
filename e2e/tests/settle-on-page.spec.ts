// Wave 178 (finding of the wave 177 audit): the wheel always comes to rest on a page. Seven calls of `snapToPage` in
// `WheelNav.tsx` survived `npm test` and the whole e2e suite when they were left out: the arrow keys (the place a
// key starts from while the wheel still runs, and the area keys), Enter on an area piece, the keyboard focus on an
// area piece while the wheel runs, a tap on an area piece, and the lift after a drag of the lower wheel or of a gear
// behind. The page at the contact is then still the right one (the nearest one), so a test
// that asks for its name sees nothing; the wheel stands beside it. All three areas of the harness have four pages, so
// the middle of an area lies halfway between two pages: 15 degrees off (12 pages, 30 degrees each).
// The clock is the test's own (`page.clock`, paused): the second input comes after a given number of frames.
import { expect, stepFrame, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** How far (degrees, seen from the centre of the upper wheel) the piece at the contact stands beside the contact. */
function offContact(page: Page): Promise<number> {
  return page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('svg.rn-wheel')!;
    const name = svg.querySelector<SVGTextElement>('g[aria-current="true"] text')!;
    const at = new DOMPoint(
      Number(name.getAttribute('x')),
      Number(name.getAttribute('y')),
    ).matrixTransform(name.getCTM()!);
    const dx = at.x - Number(svg.getAttribute('width')) / 2;
    const dy = at.y - Number(svg.getAttribute('data-top-y'));
    return (Math.atan2(dx, dy) * 180) / Math.PI; // 0: straight down, at the contact
  });
}

/** The wheel at rest on Avocado, the clock paused. */
async function atRest(nav: Nav, page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await nav.goto('keys=1');
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000);
  await nav.expectCurrent('Avocado');
  expect(Math.abs(await offContact(page)), 'at rest on a page').toBeLessThan(0.01);
}

/** Two moving frames into the glide of a mouse wheel notch (however late the event arrives): between two pages. */
async function betweenTwoPages(nav: Nav, page: Page): Promise<void> {
  const g = await nav.geometry();
  await page.mouse.move(g.midX - 100, g.contactY - 100);
  await page.mouse.wheel(0, 100); // one page on, a glide of 140 ms
  for (let i = 0; i < 20 && Math.abs(await offContact(page)) < 1; i++)
    await stepFrame(page, 'Avocado');
  await stepFrame(page, 'Avocado');
  await nav.expectCurrent('Almond'); // more than half of the way: the nearest page is the next one
  expect(Math.abs(await offContact(page)), 'on its way').toBeGreaterThan(3);
}

/** A point on the vertical middle line, `below` px under the contact of the two wheels. */
async function pressAt(nav: Nav, below: number): Promise<{ x: number; y: number }> {
  const g = await nav.geometry();
  return { x: g.midX, y: g.contactY + below };
}

/** Everything has run out: the wheel stands exactly on the page `name`. */
async function expectOnPage(nav: Nav, page: Page, name: string): Promise<void> {
  await page.clock.runFor(2000);
  await stepFrame(page, name);
  expect(await nav.current()).toBe(name);
  expect(Math.abs(await offContact(page)), `${name} stands at the contact`).toBeLessThan(0.01);
}

test.describe('the wheel comes to rest on a page, not beside it', () => {
  test('an arrow key while a mouse wheel notch still glides: one page on from the nearest page', async ({
    nav,
    page,
  }) => {
    await atRest(nav, page);
    await betweenTwoPages(nav, page);
    await page.keyboard.press('ArrowRight');
    await expectOnPage(nav, page, 'Beet');
  });

  test('ArrowDown to an area of four pages', async ({ nav, page }) => {
    await atRest(nav, page);
    await page.keyboard.press('ArrowDown');
    await expectOnPage(nav, page, 'Details');
  });

  test('Enter on the piece of an area of four pages', async ({ nav, page }) => {
    await atRest(nav, page);
    await nav.piece('Beta').focus();
    await page.keyboard.press('Enter');
    await expectOnPage(nav, page, 'Details');
  });

  test('the keyboard focus on the piece of an area of four pages while a mouse wheel notch still glides', async ({
    nav,
    page,
  }) => {
    await atRest(nav, page);
    await betweenTwoPages(nav, page);
    await page.keyboard.press('Shift'); // the last input is the keyboard: the focus is `:focus-visible`
    await nav.piece('Beta').focus();
    await expectOnPage(nav, page, 'Details');
  });

  // The same gap at the tap on an area and at the lift after a drag (`snap: snapToPage` of the lower wheel and of a
  // gear behind; the one of the upper wheel was held already, it is here for the row to be complete).
  test('a tap on the piece of an area of four pages', async ({ nav, page }) => {
    await atRest(nav, page);
    await nav.clickPiece('Beta');
    await expectOnPage(nav, page, 'Details');
  });

  // [name, where the mouse is pressed, how far it is dragged]
  const drags = [
    ['the upper wheel', async (nav: Nav) => pressAt(nav, -100), { x: 40, y: 0 }],
    ['the lower wheel', async (nav: Nav) => pressAt(nav, 40), { x: 20, y: 0 }],
    [
      'a gear behind the wheels',
      async (nav: Nav) => {
        const c = await nav.gearCentre('compoundLarge');
        return { x: c.x + 170, y: c.y }; // near its teeth, where no wheel covers it (`gear-behind.spec.ts`)
      },
      { x: 0, y: 17 },
    ],
  ] as const;
  for (const [what, where, by] of drags) {
    test(`a drag of ${what} by less than half a page that rests before the lift`, async ({
      nav,
      page,
    }) => {
      await atRest(nav, page);
      const from = await where(nav);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
      await page.clock.runFor(200); // the finger rests: no run-on, the lift settles
      await stepFrame(page, 'Avocado');
      expect(Math.abs(await offContact(page)), 'held beside the page').toBeGreaterThan(3);
      await page.mouse.up();
      await expectOnPage(nav, page, 'Avocado');
    });
  }
});
