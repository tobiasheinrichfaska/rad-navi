// Wave 178 (finding of the wave 177 audit): the wheel always comes to rest on a page. Seven calls of `snapToPage` in
// `WheelNav.tsx` survived `npm test` and the whole e2e suite when they were left out: the arrow keys (the place a
// key starts from while the wheel still runs, and the area keys), Enter on an area piece, the keyboard focus on an
// area piece while the wheel runs, a tap on an area piece, and the lift after a drag of the lower wheel or of a gear
// behind. The page at the contact is then still the right one (the nearest one), so a test
// that asks for its name sees nothing; the wheel stands beside it. All three areas of the harness have four pages, so
// the middle of an area lies halfway between two pages: 15 degrees off (12 pages, 30 degrees each).
// The clock is the test's own (`page.clock`, paused): the second input comes after a given number of frames.
// Wave 182 (findings of the wave 181 audit): two more gaps of that kind (a notch and a second Enter), and what a wheel
// that is still on its way does to the ring above when its own ring is left.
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
  test('an arrow key while a mouse wheel notch still glides: one page on from the page the notch goes to', async ({
    nav,
    page,
  }) => {
    await atRest(nav, page);
    await betweenTwoPages(nav, page);
    await page.keyboard.press('ArrowRight');
    await expectOnPage(nav, page, 'Beet');
  });

  test('a mouse wheel notch 60 ms after an arrow key: the glide of the key is not over yet', async ({
    nav,
    page,
  }) => {
    // wave 184: the notch counts from the page the key is on its way to, one page on from Almond
    await atRest(nav, page);
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(60);
    await stepFrame(page, 'Avocado', 1);
    expect(Math.abs(await offContact(page)), 'on its way').toBeGreaterThan(3);
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 100);
    await expectOnPage(nav, page, 'Beet');
  });

  // Wave 184: a key and a notch count from the place that an earlier one is on its way to, and that place is a page. The
  // place the wheel has reached counts after any other movement, here the glide to a tapped area: without the snap
  // (`snapToPage` of the key, `wheel.snap(moved)` as `moved` of the notch) the wheel stops as far beside a page as it was.
  for (const what of ['key', 'notch'] as const) {
    test(`a ${what} while the wheel glides to a tapped area: one page on from the nearest page`, async ({
      nav,
      page,
    }) => {
      await atRest(nav, page);
      await tapArea(nav, page, 'Beta');
      for (let i = 0; i < 20 && (await nav.current()) !== 'Beet'; i++)
        await stepFrame(page, 'Avocado');
      expect(await nav.current()).toBe('Beet');
      expect(Math.abs(await offContact(page)), 'on its way').toBeGreaterThan(3);
      if (what === 'key') await page.keyboard.press('ArrowRight');
      else await notch(nav, page);
      await expectOnPage(nav, page, 'Anchors');
    });
  }

  test('a second Enter while the page opens changes nothing: closed again, the wheel stands on the page', async ({
    nav,
    page,
  }) => {
    // `position.stop()` before the `transition` check in `openPage`: the second Enter opens nothing, but it would
    // stop the glide that turns the page to the contact
    await atRest(nav, page);
    await nav.piece('Almond').focus();
    await page.keyboard.press('Enter');
    await page.clock.runFor(100);
    await page.keyboard.press('Enter');
    await page.clock.runFor(1000);
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Almond');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await expectOnPage(nav, page, 'Almond');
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

/** The wheel stands on the container Box, its inner ring (Xigua, Xylo, Xenon) is open and at rest, the clock paused. */
async function insideBox(nav: Nav, page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await nav.goto('keys=1&start=c/box');
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000);
  await nav.expectCurrent('Box');
  const g = await nav.geometry();
  await page.mouse.click(g.midX, g.contactY - 14);
  await nav.expectCurrent('Xigua');
  await page.clock.runFor(1000);
}

const jumpTo = (nav: Nav, name: string) =>
  nav.frame.getByRole('button', { name, exact: true }).click();

/** One notch of the mouse wheel on the left half of the upper wheel: one page on. */
async function notch(nav: Nav, page: Page): Promise<void> {
  const g = await nav.geometry();
  await page.mouse.move(g.midX - 100, g.contactY - 100);
  await page.mouse.wheel(0, 100);
}

// Wave 182: `backTo` set the remembered place of the outer ring but left the glide of the inner ring running, and its
// next frame overwrote that place: the outer ring then stood on another page (`position.stop()` in `backTo`).
test.describe('an inner ring left while its wheel still moves: the outer ring stands where it was', () => {
  test('an arrow key, 60 ms later Esc', async ({ nav, page }) => {
    await insideBox(nav, page);
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(60);
    await page.keyboard.press('Escape');
    await expectOnPage(nav, page, 'Box');
  });

  test('an arrow key, 50 ms later the area in the path bar', async ({ nav, page }) => {
    await insideBox(nav, page);
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(50);
    await jumpTo(nav, 'Gamma');
    await expectOnPage(nav, page, 'Box');
  });

  test('a mouse wheel notch, 60 ms later the root in the path bar', async ({ nav, page }) => {
    await insideBox(nav, page);
    await notch(nav, page);
    await page.clock.runFor(60);
    await jumpTo(nav, 'Test');
    await expectOnPage(nav, page, 'Box');
  });

  test('a throw of the wheel, 100 ms later the root in the path bar', async ({ nav, page }) => {
    // the run-on goes on from the place set for the outer ring: a strong throw still has about a page to go
    await insideBox(nav, page);
    const g = await nav.geometry();
    await page.mouse.move(g.midX + 120, g.contactY - 60);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.clock.runFor(16);
      await page.mouse.move(g.midX + 120 - 40 * i, g.contactY - 60);
    }
    await page.mouse.up();
    await page.clock.runFor(68);
    const place = () =>
      page.evaluate(() => document.querySelector('svg.rn-wheel [transform]')!.outerHTML);
    const before = await place();
    await page.clock.runFor(32);
    expect(await place(), 'still running on').not.toBe(before);
    await jumpTo(nav, 'Test');
    await expectOnPage(nav, page, 'Box');
  });
});

// Wave 182: the place that a key or a notch was on its way to belonged to the ring it was pressed on. No clock runs
// between the inputs, so the wheel has not come any nearer to that place.
test.describe('a key or a notch right after the way changed counts from the ring shown', () => {
  test('an arrow key, Esc out of the inner ring, an arrow key: one page on', async ({
    nav,
    page,
  }) => {
    await insideBox(nav, page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await nav.expectCurrent('Box');
    await page.keyboard.press('ArrowRight');
    await expectOnPage(nav, page, 'Cashew'); // the page after Box, not two pages after the first of the ring
  });

  test('a notch, the path bar out of the inner ring, a notch: one page on', async ({
    nav,
    page,
  }) => {
    await insideBox(nav, page);
    await notch(nav, page);
    await jumpTo(nav, 'Test');
    await nav.expectCurrent('Box');
    await notch(nav, page);
    await expectOnPage(nav, page, 'Cashew');
  });

  test('an arrow key to a container, Enter, an arrow key: one page on in the inner ring', async ({
    nav,
    page,
  }) => {
    // wave 186, mutant: `position.stop()` of `openPage` as `wheels.stop()` (the memory of the key stays)
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1&start=c/box');
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await page.keyboard.press('ArrowLeft');
    await page.clock.runFor(1000);
    await nav.expectCurrent('Cocoa');
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(1000);
    await nav.expectCurrent('Box');
    await nav.piece('Box').focus();
    await page.keyboard.press('Enter');
    await nav.expectCurrent('Xigua');
    await page.keyboard.press('ArrowRight');
    await expectOnPage(nav, page, 'Xylo');
  });

  test('an arrow key, a page opened, its neighbour, Esc, an arrow key (reduced motion): one page on', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await atRest(nav, page);
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Almond');
    const g = await nav.geometry();
    await page.mouse.click(g.midX, g.contactY - 14);
    await expect(nav.sheet).toContainText('Page Almond');
    await page.keyboard.press('ArrowLeft');
    await expect(nav.sheet).toContainText('Page Avocado');
    await page.keyboard.press('Escape');
    await nav.expectCurrent('Avocado');
    await page.keyboard.press('ArrowRight');
    await expectOnPage(nav, page, 'Almond');
  });
});

// Wave 186 (mutant: `layout.groups` for `layoutNew.groups` in `backTo`): the ring above can have been left in another area,
// because a hub's shortcut opens a container from anywhere. One level back from its ring is its area, so the wheel turns there.
test.describe('a container opened by a hub while the wheel stands in another area: back to its area', () => {
  for (const how of ['Esc', 'the path bar'] as const) {
    test(`${how}: the wheel turns to the area of the container`, async ({ nav, page }) => {
      await page.clock.install({ time: 0 });
      await nav.goto('keys=1&start=c/box');
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000);
      const at = await nav.gearCentre('bottom');
      await page.mouse.click(at.x, at.y); // the empty hub takes Box
      await expect(nav.hub('bottom')).toHaveAttribute('aria-label', /Shortcut to Box/);
      await page.clock.runFor(1000); // the double-tap guard of the assigning tap is over
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(1000);
      await nav.expectCurrent('Avocado');
      await page.mouse.click(at.x, at.y);
      await nav.expectCurrent('Xigua');
      if (how === 'Esc') await page.keyboard.press('Escape');
      else await jumpTo(nav, 'Gamma');
      await nav.expectCurrent('Avocado'); // as it was left, no frame is drawn yet
      await expectOnPage(nav, page, 'Box');
    });
  }
});

/** The lower wheel's piece of the area `name`, tapped. */
async function tapArea(nav: Nav, page: Page, name: string): Promise<void> {
  const box = (await nav.piece(name).locator('text').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** The upper wheel turned back by hand (260 px) to the page `name` and let go at rest, 110 ms in all. */
async function dragTo(nav: Nav, page: Page, name: string): Promise<void> {
  const g = await nav.geometry();
  await page.mouse.move(g.midX - 130, g.contactY - 30);
  await page.mouse.down();
  await page.mouse.move(g.midX, g.contactY - 30);
  await page.mouse.move(g.midX + 130, g.contactY - 30);
  await page.clock.runFor(110); // the finger rests: no throw
  await page.mouse.up();
  await nav.expectCurrent(name);
}

// Wave 182: the target of a key counted for 250 ms whatever moved the wheel in between, and that of a notch too: the
// next key or notch then threw the movement in between away. Any other movement ends that memory (`withMoved`); the
// next one counts from the page at the contact. Wave 184: keys and notches share one memory (`heading`), and it lasts
// until another movement ends it, not for a time. The pages: Apple, Apricot, Avocado, Almond, Beet, Anchors, Details, Bean, ..., the wheel stands on Avocado.
test.describe('another movement between two keys or two notches: the second counts from where the wheel is', () => {
  const key = (page: Page) => page.keyboard.press('ArrowRight');

  test('a key, a notch, a key: three pages on', async ({ nav, page }) => {
    await atRest(nav, page);
    await key(page);
    await page.clock.runFor(100);
    await notch(nav, page);
    await page.clock.runFor(100);
    await key(page);
    await expectOnPage(nav, page, 'Anchors');
  });

  test('a notch, a key, a notch: three pages on', async ({ nav, page }) => {
    await atRest(nav, page);
    await notch(nav, page);
    await page.clock.runFor(100);
    await key(page);
    await page.clock.runFor(100);
    await notch(nav, page);
    await expectOnPage(nav, page, 'Anchors');
  });

  for (const [what, again] of [
    ['key', key],
    ['notch', undefined],
  ] as const) {
    const press = (nav: Nav, page: Page) => (again ? again(page) : notch(nav, page));

    test(`a ${what}, a tap on an area, a ${what}: on from the area`, async ({ nav, page }) => {
      await atRest(nav, page);
      await press(nav, page);
      await page.clock.runFor(30);
      await tapArea(nav, page, 'Beta');
      await page.clock.runFor(180);
      const from = (await nav.current())!;
      expect(['Anchors', 'Details']).toContain(from);
      await press(nav, page);
      await expectOnPage(nav, page, from === 'Anchors' ? 'Details' : 'Bean');
    });

    test(`a ${what}, a turn by hand, a ${what}: on from the page it was turned to`, async ({
      nav,
      page,
    }) => {
      await atRest(nav, page);
      await press(nav, page);
      await page.clock.runFor(60);
      await dragTo(nav, page, 'Apricot');
      await press(nav, page);
      await expectOnPage(nav, page, 'Avocado');
    });
  }

  test('a key, Enter on the piece of an area, a key: on from the area (no press stops the wheel)', async ({
    nav,
    page,
  }) => {
    await atRest(nav, page);
    await key(page);
    await nav.piece('Beta').focus();
    await page.keyboard.press('Enter');
    await page.clock.runFor(300);
    await nav.expectCurrent('Details');
    await key(page);
    await expectOnPage(nav, page, 'Bean');
  });

  test('a key, the keyboard focus on a piece out of sight, a key: on from that piece', async ({
    nav,
    page,
  }) => {
    // wave 186, mutant: `position.glide` of `reveal` as `wheels.glide` (the memory of the first key stays)
    await atRest(nav, page);
    await key(page);
    await page.clock.runFor(300);
    await nav.expectCurrent('Almond');
    await nav.piece('Cherry').focus();
    await page.clock.runFor(400);
    await nav.expectCurrent('Cherry');
    await key(page);
    await expectOnPage(nav, page, 'Cocoa');
  });

  test('a key between two touchpad deltas of half a page: the leftover of the first still counts', async ({
    nav,
    page,
  }) => {
    await atRest(nav, page);
    const g = await nav.geometry();
    await page.mouse.move(g.midX - 100, g.contactY - 100);
    await page.mouse.wheel(0, 60);
    await page.clock.runFor(100);
    await key(page);
    await page.clock.runFor(150);
    await nav.expectCurrent('Almond');
    await page.mouse.wheel(0, 60);
    await expectOnPage(nav, page, 'Beet');
  });

  test('a notch and a key in one go with reduced motion: two pages on', async ({ nav, page }) => {
    // no render in between: the key asks for the place itself (`position.now`), not for the one last drawn
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await atRest(nav, page);
    const g = await nav.geometry();
    await page.evaluate(
      ({ x, y }) => {
        document.elementFromPoint(x, y)!.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 100,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
        );
      },
      { x: g.midX - 100, y: g.contactY - 100 },
    );
    await expectOnPage(nav, page, 'Beet');
  });
});

type Input = 'key' | 'notch' | 'key back' | 'notch back' | number;

/** Keys and notches (one page on, or back) in one task of the page: no frame is drawn in between. A number blocks the page for so many ms. */
async function inOneTask(nav: Nav, page: Page, inputs: readonly Input[]): Promise<void> {
  const g = await nav.geometry();
  await page.evaluate(
    ({ x, y, list }) => {
      for (const input of list) {
        if (typeof input === 'number') {
          const end = performance.now() + input;
          while (performance.now() < end);
        } else if (input.startsWith('key'))
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: input === 'key' ? 'ArrowRight' : 'ArrowLeft',
              bubbles: true,
              cancelable: true,
            }),
          );
        else
          document.elementFromPoint(x, y)!.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: input === 'notch' ? 100 : -100,
              clientX: x,
              clientY: y,
              bubbles: true,
              cancelable: true,
            }),
          );
      }
    },
    { x: g.midX - 100, y: g.contactY - 100, list: [...inputs] },
  );
}

// Wave 184: the place a key or a notch was on its way to counted for 250 ms only. On a page that draws slowly the glide
// (140 ms) had not moved the wheel by then, and the next input counted from the page the wheel still stood on: it was
// lost. A key and a notch also had a memory each, so one right after the other was lost. The wheel stands on Avocado,
// then come Almond, Beet, Anchors, Details.
test.describe('keys and notches while no frame is drawn: none is lost', () => {
  const rows: ReadonlyArray<readonly [string, readonly Input[], string]> = [
    ['three keys, 300 ms apart', ['key', 300, 'key', 300, 'key'], 'Anchors'],
    ['three notches, 300 ms apart', ['notch', 300, 'notch', 300, 'notch'], 'Anchors'],
    ['a key, 300 ms later a notch', ['key', 300, 'notch'], 'Beet'],
    ['a notch and a key', ['notch', 'key'], 'Beet'],
    ['a key and a notch', ['key', 'notch'], 'Beet'],
    ['a notch, two keys and a notch', ['notch', 'key', 'key', 'notch'], 'Details'],
    // wave 186: over the first page of the ring, place 0 (mutant: `heading.current ||` for `??`, in either handler)
    ['three keys back', ['key back', 'key back', 'key back'], 'Cashew'],
    ['three notches back', ['notch back', 'notch back', 'notch back'], 'Cashew'],
  ];
  for (const [what, inputs, name] of rows) {
    test(`${what}: on to ${name}`, async ({ nav, page }) => {
      await nav.goto('keys=1');
      await nav.expectCurrent('Avocado');
      await nav.settled();
      await inOneTask(nav, page, inputs);
      await nav.expectCurrent(name);
      await nav.settled();
      expect(await nav.current()).toBe(name);
    });
  }
});
