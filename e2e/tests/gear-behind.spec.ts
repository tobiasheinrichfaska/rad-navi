// Wave 72: the gears behind the wheels turn by hand too (the `behind` branch of `wheelFor` in
// `WheelNav.tsx`): where neither wheel covers them, a drag or the mouse wheel on the compound gears
// turns the lower wheel by their ratio, so that the gear itself follows the finger's angle (to half a degree: `toBeCloseTo(…, 0)`).
import { buildTree } from '../harness/tree.ts';
import { layoutOf, pageWidth } from '../../src/logic/ring.ts';
import { ratioOf, type GearName } from '../../src/logic/gears.ts';
import { expect, test, type Nav } from './fixtures.ts';

type Compound = 'compoundLarge' | 'compoundSmall';

/** Where a compound gear stands (client coordinates) and how far its teeth reach. */
async function gearInfo(nav: Nav, name: Compound) {
  const c = await nav.gearCentre(name);
  const tip = await nav.wheel.evaluate(
    (svg, which) => Number(svg.querySelector(`g[data-gear="${which}"]`)?.getAttribute('data-tip')),
    name,
  );
  return { ...c, tip };
}

/** The turn of a gear in degrees (the rotation of its teeth). */
function turnOf(nav: Nav, name: GearName): Promise<number> {
  return nav.wheel.evaluate((svg, which) => {
    const transform = svg.querySelector(`g[data-gear="${which}"] path`)?.getAttribute('transform');
    const m = /rotate\((-?[\d.e+-]+)\)/.exec(transform ?? '');
    if (!m) throw new Error(`no rotation on gear ${which}: ${transform}`);
    return Number(m[1]);
  }, name);
}

/**
 * A point on the gear at `distance` from its centre, `angle` radians clockwise from straight up, that
 * neither wheel covers (else the wheel's zone, not the gear's, would be under the pointer).
 */
async function freePoint(nav: Nav, name: Compound, distance: number, angle: number) {
  const g = await gearInfo(nav, name);
  const geo = await nav.geometry();
  const radii = await nav.wheel.evaluate((svg) => ({
    top: Number(svg.getAttribute('data-top-r')),
    bottom: Number(svg.getAttribute('data-bottom-r')),
  }));
  expect(distance).toBeLessThan(g.tip);
  const at = (a: number) => ({
    x: g.x + distance * Math.sin(a),
    y: g.y - distance * Math.cos(a),
  });
  const p = at(angle);
  const free =
    Math.hypot(p.x - geo.top_.x, p.y - geo.top_.y) > radii.top &&
    Math.hypot(p.x - geo.bottom.x, p.y - geo.bottom.y) > radii.bottom;
  expect(free, `the point at ${angle} rad on ${name} lies outside both wheels`).toBe(true);
  return { g, at };
}

test.describe('the gears behind the wheels turn by hand', () => {
  for (const name of ['compoundLarge', 'compoundSmall'] as const) {
    // the large gear is touched near its teeth, the small one (which the large one lies under) well
    // inside the large one's reach
    const distance = name === 'compoundLarge' ? 170 : 100;
    const side = name === 'compoundLarge' ? Math.PI / 2 : Math.PI / 2 + 0.1;

    test(`dragging ${name} turns it by the angle of the finger (to half a degree)`, async ({
      nav,
      page,
    }) => {
      await nav.goto();
      await nav.settled();
      const { at } = await freePoint(nav, name, distance, side);
      const start = at(side);
      const before = await turnOf(nav, name);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      // 0.4 rad further clockwise round the gear's centre, in small steps (still held)
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const p = at(side + (0.4 * i) / steps);
        await page.mouse.move(p.x, p.y);
      }
      const expected = (0.4 * 180) / Math.PI; // 22.9 degrees, clockwise
      await expect
        .poll(async () => (await turnOf(nav, name)) - before, { timeout: 3000 })
        .toBeCloseTo(expected, 0);
      await page.mouse.up();
      await nav.settled();
    });

    test(`dragging ${name} counter-clockwise turns it back by the angle of the finger`, async ({
      nav,
      page,
    }) => {
      await nav.goto();
      await nav.settled();
      const { at } = await freePoint(nav, name, distance, side);
      const start = at(side);
      const before = await turnOf(nav, name);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (let i = 1; i <= 16; i++) {
        const p = at(side - (0.4 * i) / 16);
        await page.mouse.move(p.x, p.y);
      }
      await expect
        .poll(async () => (await turnOf(nav, name)) - before, { timeout: 3000 })
        .toBeCloseTo(-(0.4 * 180) / Math.PI, 0);
      await page.mouse.up();
      await nav.settled();
    });
  }

  test('the mouse wheel on a gear: down on its right half turns it anticlockwise, one notch 30 degrees', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    // the root ring has 12 pages: one notch turns the gear itself by a twelfth of a turn (30 degrees,
    // one page width of that ring); the lower wheel follows by the gear's ratio (0.5: it turns twice as far, 60 degrees)
    for (const name of ['compoundLarge', 'compoundSmall'] as const) {
      const distance = name === 'compoundLarge' ? 170 : 100;
      const right = await freePoint(nav, name, distance, Math.PI / 2 + 0.1);
      const left = await freePoint(nav, name, distance, -Math.PI / 2 - 0.1);
      const r = right.at(Math.PI / 2 + 0.1);
      const l = left.at(-Math.PI / 2 - 0.1);
      let before = await turnOf(nav, name);
      await page.mouse.move(r.x, r.y);
      await page.mouse.wheel(0, 100);
      await expect.poll(async () => (await turnOf(nav, name)) - before).toBeCloseTo(-30, 0);
      await nav.settled();
      before = await turnOf(nav, name);
      await page.mouse.move(l.x, l.y);
      await page.mouse.wheel(0, 100);
      await expect.poll(async () => (await turnOf(nav, name)) - before).toBeCloseTo(30, 0);
      await nav.settled();
    }
  });
});

// Wave 166: the two hub gears are drawn by their own element in `WheelNav.tsx` (`HubGears`, next to
// `GearsBehind`), with their own `bottom` prop, so the tests above do not reach them: a wrong turn
// of the hub gears (`-t / pageWidth(layout)` instead of `-t * pageWidth(layout)`) changed the DOM
// and no test noticed. The expected turn comes from the tree and the gear ratio, not from a measurement.
test.describe('the hub gears turn with the wheel', () => {
  test('after mouse wheel notches the lower hub gear has turned by the pages moved times the page width, the upper one the same angle the other way', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.expectCurrent('Avocado');
    const pages = layoutOf(buildTree()).pages.map((p) => p.node.name);
    const width = (pageWidth(layoutOf(buildTree())) * 180) / Math.PI; // 30 degrees for 12 pages
    expect(width).toBeCloseTo(30, 9);
    const g = await nav.geometry();
    let at = 'Avocado';
    let lower = await turnOf(nav, 'bottom');
    let upper = await turnOf(nav, 'top');
    const start = { lower, upper };
    // [pointer side, wheel delta, page the wheel stands on afterwards]
    const steps = [
      [100, 100, 'Apricot'],
      [100, 100, 'Apple'],
      [-100, 100, 'Apricot'],
    ] as const;
    for (const [side, delta, to] of steps) {
      await page.mouse.move(g.midX + side, g.contactY - 100);
      await page.mouse.wheel(0, delta);
      await nav.expectCurrent(to);
      await nav.settled();
      const moved = pages.indexOf(to) - pages.indexOf(at); // pages moved, the sign is the direction
      expect(Math.abs(moved)).toBe(1);
      // the lower hub gear turns with the lower wheel: -t pages of `width` degrees
      expect((await turnOf(nav, 'bottom')) - lower).toBeCloseTo(-moved * width, 6);
      // the upper one by the ratio of the train (-1)
      expect((await turnOf(nav, 'top')) - upper).toBeCloseTo(ratioOf('top') * -moved * width, 6);
      lower = await turnOf(nav, 'bottom');
      upper = await turnOf(nav, 'top');
      at = to;
    }
    // in all: Avocado to Apricot (one page back, Apple another, then one forward)
    expect(lower - start.lower).toBeCloseTo(width, 6);
    expect(upper - start.upper).toBeCloseTo(-width, 6);
  });
});
