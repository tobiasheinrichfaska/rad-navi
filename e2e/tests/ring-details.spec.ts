// Wave 60: details of `Ring.tsx` that only a browser measures: the focus contour of the piece that has
// keyboard focus, and the badge pill behind its number.
import { expect, test, touchDrag } from './fixtures.ts';
import { gearTrain } from '../../src/logic/gears.ts';
import { hubRadius } from '../../src/logic/zones.ts';

test.describe('ring details', () => {
  test('Tab through the pieces: every focused piece has exactly the two contour paths', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const contour = page.locator('path.rn-focus-on');
    await expect(contour).toHaveCount(0);
    const seen = new Set<string>();
    for (let n = 0; n < 8; n++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement;
        return el instanceof SVGGElement &&
          el.getAttribute('role') === 'button' &&
          !el.hasAttribute('data-hub')
          ? el.getAttribute('aria-label')
          : null;
      });
      if (label === null) continue; // a hub, a button of the page: no ring piece
      seen.add(label);
      await expect(contour, `focus on ${label}`).toHaveCount(2);
      await expect(page.locator('path.rn-focus-out.rn-focus-on')).toHaveCount(1);
      await expect(page.locator('path.rn-focus-in.rn-focus-on')).toHaveCount(1);
      // wave 88: the contour is two lines only: without `fill="none"` the wedge would be a black area over the piece
      const fills = await contour.evaluateAll((paths) =>
        paths.map((p) => getComputedStyle(p).fill),
      );
      expect(fills, `fill of the contour of ${label}`).toEqual(['none', 'none']);
    }
    expect(seen.size, 'Tab reached several ring pieces').toBeGreaterThan(2);
  });

  test('the badge pill lies behind its number, centred on it', async ({ nav, page }) => {
    await nav.goto('badge=1');
    const pills = page.locator('[data-badge]');
    await expect(pills).toHaveCount(3);
    const boxes = await pills.evaluateAll((groups) =>
      groups.map((g) => {
        const pill = g.querySelector('rect')!;
        const number = g.querySelector('text')!;
        const rect = pill.getBBox();
        const text = number.getBBox();
        return {
          // wave 174: SVG paints in document order, so "behind" means that the number follows the pill
          behind: !!(pill.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING),
          rect: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, h: rect.height },
          text: {
            x: text.x + text.width / 2,
            y: text.y + text.height / 2,
            w: text.width,
            h: text.height,
          },
          rectWidth: rect.width,
        };
      }),
    );
    for (const b of boxes) {
      expect(b.behind, 'the pill is painted before its number').toBe(true);
      expect(Math.abs(b.rect.x - b.text.x), 'horizontal middle').toBeLessThan(1);
      expect(Math.abs(b.rect.y - b.text.y), 'vertical middle').toBeLessThan(b.rect.h / 4);
      expect(b.rectWidth, 'the pill is wider than its number').toBeGreaterThan(b.text.w);
      expect(b.rect.h, 'the pill is taller than its number').toBeGreaterThan(b.text.h * 0.8);
      expect(Math.abs(b.rect.x), 'centred on the origin of its group').toBeLessThan(0.5);
    }
  });

  test('the names of the pieces are white and readable on every piece colour', async ({
    nav,
    page,
  }) => {
    // wave 88: `fill="#fff"` of the name in `Ring.tsx`; a black name would still be a name
    await nav.goto();
    const names = await page.evaluate(() => {
      const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const c = v! / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      return [...document.querySelectorAll('svg g[role="button"]:not([data-hub])')].map((g) => {
        const text = g.querySelector('text')!;
        const fill = getComputedStyle(text).fill;
        const piece = getComputedStyle(g.querySelector('path')!).fill;
        const a = lum(channels(fill));
        const b = lum(channels(piece));
        return {
          name: text.textContent,
          fill,
          contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        };
      });
    });
    expect(names.length, 'pieces of the shown rings').toBeGreaterThan(4);
    for (const n of names) {
      expect(n.fill, `fill of ${n.name}`).toBe('rgb(255, 255, 255)');
      // large bold text on a colour field (WCAG 1.4.3 asks 3:1 for it)
      expect(n.contrast, `contrast of ${n.name}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('the name of a piece is centred on its point of the ray (not set off by its baseline)', async ({
    nav,
    page,
  }) => {
    // wave 88: `dominantBaseline="central"` of the name: with the default (alphabetic) baseline the written
    // name lies about half a line height off the point on the ray the ring puts it at, across the ray
    await nav.goto();
    const offsets = await page.evaluate(() =>
      [...document.querySelectorAll('svg g[role="button"]:not([data-hub]) text')].map((t) => {
        const at = new DOMPoint(
          Number(t.getAttribute('x')),
          Number(t.getAttribute('y')),
        ).matrixTransform((t.parentNode as SVGGElement).getScreenCTM()!);
        const box = t.getBoundingClientRect();
        return {
          name: t.textContent,
          dx: box.x + box.width / 2 - at.x,
          dy: box.y + box.height / 2 - at.y,
        };
      }),
    );
    expect(offsets.length).toBeGreaterThan(4);
    for (const o of offsets) {
      // measured, largest of the 15 names: 0.29 px with Inter, 0.34 px with the fallback font (DejaVu Sans).
      // Mutants: `"middle"` is 1.7 px off with Inter and 1.2 px without it, `"auto"` about 5 px; the limit sits
      // between the largest original offset and the nearest mutant (wave 89: 1.5 px let `"middle"` pass without Inter)
      expect(Math.hypot(o.dx, o.dy), `${o.name} (${JSON.stringify(o)})`).toBeLessThan(0.6);
    }
  });

  test('the lower wheel: inside the ring of its pieces (below 0.42 of the radius) a tap picks no piece, outside a tap picks the area', async ({
    nav,
    page,
  }) => {
    // wave 106: `innerBottom = rBottom * 0.42` in `WheelNav.tsx` (the radius where the pieces of the lower ring begin).
    // The mutant `rBottom * 0` survived everything: the zone inside the ring changed from `turn` to `piece`, and no
    // test tapped there. Points straight below the wheel's centre (the page at the contact sits straight above it,
    // so its area is never the one there): one between the hub zone and 0.42 of the radius (a turn zone: a tap
    // picks nothing, a drag turns the wheel), one outside 0.42 (a piece: a tap picks the area, the wheel turns to it).
    await nav.goto();
    await nav.settled();
    const w = await nav.wheel.evaluate((svg) => {
      const n = (k: string) => Number(svg.getAttribute(k));
      return { rBottom: n('data-bottom-r'), bottomY: n('data-bottom-y'), topY: n('data-top-y') };
    });
    const g = await nav.geometry();
    // the hub zone of the lower gear, by the same function as the page (the gear train of the two hubs)
    const train = gearTrain({ x: g.midX, y: w.bottomY }, { x: g.midX, y: w.topY });
    const gear = train.gears.find((x) => x.name === 'bottom')!;
    const hubZone = hubRadius(gear, train.module);
    const ringStart = w.rBottom * 0.42;
    const inside = (hubZone + ringStart) / 2;
    const outside = (ringStart + w.rBottom) / 2;
    expect(inside, 'a point between the hub zone and the ring of pieces').toBeGreaterThan(
      hubZone + 5,
    );
    expect(ringStart - inside).toBeGreaterThan(5);
    const at = (d: number) => ({ x: g.midX, y: g.bottom.y + d });
    const before = await nav.current();
    expect(before).toBe('Avocado');

    // inside: a tap picks no piece
    await page.mouse.click(at(inside).x, at(inside).y);
    await nav.settled();
    expect(await nav.current()).toBe(before);
    // outside: the same tap picks the area under it, the wheel turns to it
    await page.mouse.click(at(outside).x, at(outside).y);
    await nav.settled();
    const picked = await nav.current();
    expect(picked).not.toBe(before);
    expect(picked).not.toBe('');
  });

  test('the lower wheel: a drag that starts inside the ring of its pieces turns the wheel', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const w = await nav.wheel.evaluate((svg) => ({
      rBottom: Number(svg.getAttribute('data-bottom-r')),
    }));
    const g = await nav.geometry();
    const d = w.rBottom * 0.3; // outside the hub zone (32 px at this size), inside 0.42
    expect(d).toBeGreaterThan(g.bottom.hubR + 10);
    const before = await nav.current();
    await touchDrag(
      page,
      { x: g.midX, y: g.bottom.y + d },
      { x: g.midX + 90, y: g.bottom.y + d },
      { steps: 8, restFrames: 8 },
    );
    await nav.settled();
    expect(await nav.current()).not.toBe(before);
  });
});
