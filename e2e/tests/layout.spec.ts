import type { Page } from '@playwright/test';
import { expect, test, touchDrag } from './fixtures.ts';

declare global {
  interface Window {
    __firstWheel: { w: string | null; h: string | null } | null;
  }
}

test.describe('layout', () => {
  test('the first painted frame already has the real size', async ({ nav, page }) => {
    await page.setViewportSize({ width: 520, height: 820 });
    // A mutation observer is the proxy for "first painted frame": its callback runs as a microtask after the DOM
    // change, before the next paint, so it records the first committed size of the wheel, not a rendered frame.
    await page.addInitScript(() => {
      window.__firstWheel = null;
      new MutationObserver(() => {
        const svg = document.querySelector('svg.rn-wheel');
        if (svg && !window.__firstWheel)
          window.__firstWheel = { w: svg.getAttribute('width'), h: svg.getAttribute('height') };
      }).observe(document, { childList: true, subtree: true });
    });
    await nav.goto();
    await nav.quiet();
    const first = await page.evaluate(() => window.__firstWheel);
    const last = await page.evaluate(() => {
      const svg = document.querySelector('svg.rn-wheel');
      return { w: svg?.getAttribute('width') ?? null, h: svg?.getAttribute('height') ?? null };
    });
    expect(first).toEqual(last);
    // and it is not the default of the first render (390 × 700)
    expect(Number(first?.w)).toBe(520);
  });

  test('a resize after the mount is followed', async ({ nav, page }) => {
    // wave 80: the ResizeObserver of `WheelNav` (`observer.observe(el)`): without the call the size is read
    // once at the mount and the wheel keeps it, whatever the window does afterwards
    await nav.goto();
    const size = () =>
      nav.wheel.evaluate((svg) => [
        Number(svg.getAttribute('width')),
        Number(svg.getAttribute('height')),
      ]);
    const [w0, h0 = 0] = await size();
    expect(w0).toBe(390);
    const bar = 700 - h0; // the path bar above the wheel area
    expect(bar).toBeGreaterThan(0);
    await page.setViewportSize({ width: 500, height: 600 });
    await expect.poll(size).toEqual([500, 600 - bar]);
    await page.setViewportSize({ width: 360, height: 640 });
    await expect.poll(size).toEqual([360, 640 - bar]);
  });

  test('a pure width change moves the gear train with the wheel (wave 93)', async ({
    nav,
    page,
  }) => {
    // `train` in `WheelNav` depends on `[cx, bottomY, topY]`. On a wide window the wheel sizes follow the height only
    // (`frictionSizes`), so a change of the width alone leaves bottomY and topY and changes cx = w / 2: without `cx`
    // in the list the gears (and the hub hit areas) stay on the old centre while the rings and the SVG are centred anew
    await page.setViewportSize({ width: 600, height: 700 });
    await nav.goto();
    const svgWidth = () => nav.wheel.evaluate((svg) => Number(svg.getAttribute('width')));
    await expect.poll(svgWidth).toBe(600);
    await page.setViewportSize({ width: 800, height: 700 });
    await expect.poll(svgWidth).toBe(800);
    for (const which of ['top', 'bottom'] as const) {
      // the gear's own `data-x` (not the idler: its place also follows the hub distance)
      await expect
        .poll(() =>
          nav.wheel.evaluate(
            (svg, name) =>
              Math.abs(
                Number(svg.querySelector(`g[data-gear="${name}"]`)?.getAttribute('data-x')) -
                  Number(svg.getAttribute('width')) / 2,
              ),
            which,
          ),
        )
        .toBeLessThan(1);
    }
  });

  test('an open page can scroll its last line clear of the small wheel', async ({ nav, page }) => {
    // wave 81: the sheet has 112 px of room at the bottom (`padding: '12px 12px 112px'` in `WheelNav`); with 12 px the
    // last line of the page stays under the small wheel when the page is scrolled to its end
    await nav.goto('start=b/b2');
    await expect(nav.sheet).toContainText('Anchors page');
    await page.locator('[data-page-scroll]').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() =>
        page
          .locator('[data-page-scroll]')
          .evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop),
      )
      .toBeLessThan(1);
    const last = await page.locator('#two').boundingBox();
    const button = await page
      .getByRole('button', { name: /^Back to / })
      .first()
      .boundingBox();
    expect(last).not.toBeNull();
    expect(button).not.toBeNull();
    // measured: the last line ends at y 572, the small wheel's button starts at y 602 (without the room: y 672)
    expect(last!.y + last!.height).toBeLessThanOrEqual(button!.y);
  });

  test('the light sheet and the neighbour row of an open page are 680 px wide, centred, and the sheet counts its padding in', async ({
    nav,
    page,
  }) => {
    // wave 81: `maxWidth: 680`, `margin: '0 auto'` and `boxSizing: 'border-box'` of the sheet in `WheelNav`
    await page.setViewportSize({ width: 1200, height: 800 });
    await nav.goto('start=b/b2');
    await expect(nav.sheet).toContainText('Anchors page');
    const box = await nav.sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBe(680); // not 6800 (viewport width), not 680 + 24 (content-box adds the padding)
    expect(box!.x).toBe(260); // (1200 - 680) / 2: centred, not at the left edge
    // wave 82: the row of the two neighbour buttons has its own `maxWidth: 680` and `margin: '0 auto'` (`Neighbours`)
    const row = await page
      .getByRole('button', { name: /^Next page: / })
      .locator('xpath=..')
      .boundingBox();
    expect(row).not.toBeNull();
    expect(row!.width).toBe(680);
    expect(row!.x).toBe(260);
  });

  test('scrolling on an open page does not scroll the app behind', async ({ nav, page }) => {
    await nav.goto('tall=1');
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    // the page scrolls itself ...
    const scroller = page.locator('[data-page-scroll]');
    await expect(scroller).toHaveCSS('overscroll-behavior-y', 'contain');
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    // ... and past its end the document behind stays where it is
    await page.mouse.wheel(0, 5000);
    await page.mouse.wheel(0, 5000);
    await nav.quiet();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('the placeholder of a page without app content does not scroll the app behind either', async ({
    nav,
    page,
  }) => {
    await nav.goto('tall=1&noreal=1&start=a/a2');
    // (`nav.isOpen` looks for the light sheet of app content, which the placeholder has not)
    await nav.entryReady();
    await expect(page.locator('[data-page-scroll]')).toHaveCount(0); // the placeholder, not app content
    const placeholder = page.locator('[data-placeholder]');
    await expect(placeholder).toHaveCSS('overscroll-behavior-y', 'contain');
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 600);
    await page.mouse.wheel(0, 5000);
    await nav.quiet();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  // Wave 212: `overscroll-behavior: contain` held back what the browser shows of a page that is zoomed in, too.
  test.describe('a page that is zoomed in with two fingers', () => {
    const zoom = async (page: Page, pageScaleFactor: number) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor });
      await expect
        .poll(() => page.evaluate(() => window.visualViewport!.scale))
        .toBeCloseTo(pageScaleFactor, 2);
      await cdp.detach();
    };
    const drag = (page: Page, from: number, to: number) =>
      touchDrag(page, { x: 130, y: from }, { x: 130, y: to });
    const top = (page: Page) => page.evaluate(() => window.visualViewport!.offsetTop);

    for (const [what, options, scroller] of [
      ['a page', '', '[data-page-scroll]'],
      ['a placeholder', '&noreal=1', '[data-placeholder]'],
    ] as const)
      test(`${what} that fits the screen: one finger moves it up and down`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`start=a/a2${options}`);
        await nav.entryReady();
        const box = page.locator(scroller);
        await zoom(page, 1.5);
        await expect(box).toHaveCSS('overscroll-behavior-y', 'auto');
        await drag(page, 400, 100);
        await expect.poll(() => top(page)).toBeGreaterThan(100);
        await drag(page, 100, 400);
        await expect.poll(() => top(page)).toBe(0);
        await zoom(page, 1);
        await expect(box).toHaveCSS('overscroll-behavior-y', 'contain');
      });

    test('a long page scrolls first; the document behind it stays where it is once the zoom is over, also on the next page', async ({
      nav,
      page,
    }) => {
      await nav.goto('tall=1&start=a/a1&activity=1');
      await nav.entryReady();
      const box = page.locator('[data-page-scroll]');
      await expect(box).toHaveCSS('overscroll-behavior-y', 'contain');
      await zoom(page, 1.5);
      await drag(page, 400, 100);
      await expect.poll(() => box.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
      expect(await top(page)).toBe(0);
      // the next page opens zoomed in as well (its button is out of what the zoomed screen shows)
      await page.getByRole('button', { name: /^Next page: / }).dispatchEvent('click');
      await expect(nav.sheet).toContainText('Page Apricot');
      await expect(box).toHaveCSS('overscroll-behavior-y', 'auto');
      // the zoom ends while nobody listens
      await page.evaluate(() => window.__app.setHidden(true));
      await zoom(page, 1);
      await page.evaluate(() => window.__app.setHidden(false));
      await expect(box).toHaveCSS('overscroll-behavior-y', 'contain');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(195, 400);
      for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 5000);
      await nav.quiet();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });

  // Wave 87 (style sweep): the inline styles below each survived tsc, vitest and the earlier browser tests
  // when one line was deleted. Every test says which line it guards; each was checked with that line
  // removed (red) and with the original (green). Measured at 390 x 700.

  test('the frame keeps clear of the safe area on all four sides', async ({ nav, page }) => {
    // `paddingTop/Right/Bottom/Left: env(safe-area-inset-...)` in `Frame`. Chromium emulates the insets
    // (CDP `Emulation.setSafeAreaInsetsOverride`); what Safari/iOS does with them stays a device test (MT-05).
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Emulation.setSafeAreaInsetsOverride', {
        insets: { top: 20, bottom: 30, left: 10, right: 12 },
      });
      await nav.goto('start=a/a2');
      const m = await page.evaluate(() => {
        const frame = document.querySelector('[role="region"]')!;
        const c = getComputedStyle(frame);
        const bar = document.querySelector('nav')!.getBoundingClientRect();
        const back = [...document.querySelectorAll('button')].find((b) =>
          b.getAttribute('aria-label')?.startsWith('Back to'),
        )!;
        const mini = back.getBoundingClientRect();
        return {
          padding: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft],
          bar: { x: bar.x, y: bar.y, width: bar.width },
          miniGapRight: window.innerWidth - mini.right,
          miniGapBottom: window.innerHeight - mini.bottom,
        };
      });
      expect(m.padding).toEqual(['20px', '12px', '30px', '10px']);
      // the path bar starts below the top inset and between the side insets (390 - 10 - 12 = 368 wide)
      expect(m.bar).toEqual({ x: 10, y: 20, width: 368 });
      // the small wheel sits 14 px inside the padded frame: 12 + 14 from the right, 30 + 14 from the bottom
      expect(m.miniGapRight).toBe(26);
      expect(m.miniGapBottom).toBe(44);
    } finally {
      await cdp.send('Emulation.setSafeAreaInsetsOverride', {
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      await cdp.detach();
    }
  });

  test('a path bar button has no border, no background and the page font size', async ({
    nav,
    page,
  }) => {
    // `borderless` in `Frame` (`border`, `font`, `background`) and its spread onto the button
    await nav.goto('start=a/a2');
    const first = page.locator('nav button').first();
    await expect(first).toHaveText('Test');
    const m = await first.evaluate((el) => {
      const c = getComputedStyle(el);
      // the height of the text line depends on the font (20 px in Inter, 19 px in DejaVu Sans on the CI
      // runner, which has no Inter), so it is measured and the rest is derived from it
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        border: c.borderTopWidth,
        background: c.backgroundColor,
        fontSize: c.fontSize,
        line: range.getBoundingClientRect().height,
        bar: document.querySelector('nav')!.getBoundingClientRect().height,
        height: el.getBoundingClientRect().height,
      };
    });
    expect(m.border).toBe('0px'); // the browser default is 2px (the bar was 44 px high)
    expect(m.background).toBe('rgba(0, 0, 0, 0)'); // transparent, not the button grey rgb(239, 239, 239)
    expect(m.fontSize).toBe('16px'); // not the 13.33px of a button
    expect(m.line).toBeGreaterThan(14);
    expect(m.height).toBe(m.line + 6 + 6); // the text line and the 6 px padding above and below, no border
    expect(m.bar).toBe(m.height + 4 + 4); // the bar adds its 4 px padding
  });

  test('the separators and the status line of the path bar sit on the middle of the entries', async ({
    nav,
    page,
  }) => {
    // `alignItems: 'center'` on the `nav` (the status line) and on each entry (the separator `›`)
    await nav.goto('start=a/a2&status=Syncing');
    const m = await page.evaluate(() => {
      const bar = document.querySelector('nav')!;
      const middleOfText = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return { middle: r.top + r.height / 2, height: r.height };
      };
      return {
        entry: middleOfText(bar.querySelector('button')!),
        last: middleOfText(bar.querySelector('strong')!),
        separators: [...bar.querySelectorAll('span')]
          .filter((s) => s.textContent === '›')
          .map(middleOfText),
        status: middleOfText(bar.querySelector('[role="status"]')!),
        statusBox: bar.querySelector('[role="status"]')!.getBoundingClientRect().height,
      };
    });
    expect(m.separators).toHaveLength(2);
    for (const sep of m.separators)
      expect(Math.abs(sep.middle - m.entry.middle)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.last.middle - m.entry.middle)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.status.middle - m.entry.middle)).toBeLessThanOrEqual(1);
    expect(m.statusBox).toBeLessThan(20); // one line, not stretched over the 32 px entry
  });

  test('the placeholder card stands above its text with a 12 px gap and the placeholder fills its box exactly', async ({
    nav,
    page,
  }) => {
    // `flexDirection: 'column'`, `display: 'flex'` (with `gap: 12`) and `boxSizing: 'border-box'` of `Placeholder`
    await nav.goto('noreal=1&start=a/a2');
    await nav.entryReady();
    const m = await page.evaluate(() => {
      const holder = document.querySelector('[data-placeholder]')!;
      const card = holder.children[0]!.getBoundingClientRect();
      const text = holder.children[1]!.getBoundingClientRect();
      const around = holder.parentElement!;
      return {
        card: { x: card.x, width: card.width, bottom: card.bottom },
        text: { x: text.x, top: text.top, width: text.width },
        height: holder.getBoundingClientRect().height,
        around: { height: around.clientHeight, scrollHeight: around.scrollHeight },
      };
    });
    expect(m.text.top - m.card.bottom).toBe(12); // below the card (not beside it), 12 px apart
    expect(m.text.x).toBe(m.card.x); // under it, at the same left edge
    expect(m.text.width).toBe(m.card.width);
    // `height: 100%` plus the 12 px bottom padding must be counted in (border-box), or the placeholder
    // is 12 px taller than the box it fills and overflows it (measured: 788 px in a 776 px box)
    expect(m.height).toBe(m.around.height);
    expect(m.around.scrollHeight).toBe(m.around.height);
  });

  test('the names and arrows of the two neighbour buttons are painted in the text colour of the frame', async ({
    nav,
    page,
  }) => {
    // wave 176: `color: node ? f.text : 'transparent'` in `Neighbours` as always `'transparent'` was green:
    // every other test finds the buttons by their label or measures their boxes
    await nav.goto('start=a/a2');
    const colours = await page.evaluate(() =>
      [...document.querySelectorAll('button.rn-neighbour span')].map(
        (s) => `${s.textContent} ${getComputedStyle(s).color}`,
      ),
    );
    const text = 'rgb(29, 35, 42)'; // #1d232a, the light text colour
    expect(colours).toEqual([`‹ ${text}`, `Apple ${text}`, `Avocado ${text}`, `› ${text}`]);
  });

  test('the two neighbour buttons each take half of the row, hold their content to the outer edge and centre it vertically', async ({
    nav,
    page,
  }) => {
    // `flex: 1`, `justifyContent` and `alignItems: 'center'` of the buttons in `Neighbours`
    await nav.goto('start=a/a2');
    const m = await page.evaluate(() => {
      const [previous, next] = [
        ...document.querySelectorAll('button.rn-neighbour'),
      ] as HTMLElement[];
      const parts = (button: HTMLElement) => {
        const b = button.getBoundingClientRect();
        const spans = [...button.children].map((s) => {
          const range = document.createRange();
          range.selectNodeContents(s);
          const t = range.getBoundingClientRect();
          return { left: t.left, right: t.right, middle: t.top + t.height / 2 };
        });
        return {
          left: b.left,
          right: b.right,
          width: b.width,
          middle: b.top + b.height / 2,
          spans,
        };
      };
      return { previous: parts(previous!), next: parts(next!) };
    });
    const { previous, next } = m;
    // each takes half of the 390 px row (not the width of its content, 52 and 71 px)
    expect(previous.width).toBe(195);
    expect(next.width).toBe(195);
    // "previous": arrow, then name, from the left edge (4 px padding); "next": name, then arrow, ending
    // 4 px from the right edge (not at 199 px, the start of the right half)
    expect(previous.spans).toHaveLength(2);
    expect(previous.spans[0]!.left).toBe(previous.left + 4);
    expect(next.spans).toHaveLength(2);
    expect(next.spans[1]!.right).toBe(next.right - 4);
    // arrow and name stand on the middle of the button
    for (const s of [...previous.spans, ...next.spans])
      expect(Math.abs(s.middle - previous.middle)).toBeLessThanOrEqual(1);
    // With equal line heights `align-items` changes nothing (a mutant without it passed), so the name is made
    // taller here (30 px type, set on the element after the render): the arrow, the shorter box, must stay on
    // the middle of the name, not move to the top of the button.
    const taller = await page.evaluate(() =>
      [...document.querySelectorAll('button.rn-neighbour')].map((button) => {
        const [first, second] = [...button.children] as HTMLElement[];
        const [arrow, name] = first!.textContent === '‹' ? [first!, second!] : [second!, first!];
        name.style.fontSize = '30px';
        const a = arrow.getBoundingClientRect();
        const n = name.getBoundingClientRect();
        return {
          arrow: a.top + a.height / 2,
          name: n.top + n.height / 2,
          arrowHeight: a.height,
          nameHeight: n.height,
        };
      }),
    );
    for (const t of taller) {
      expect(t.nameHeight).toBeGreaterThan(t.arrowHeight + 8);
      expect(Math.abs(t.arrow - t.name)).toBeLessThanOrEqual(0.5);
    }
  });
});
