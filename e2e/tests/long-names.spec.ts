import { expect, test, touchDrag } from './fixtures.ts';
import { EMOJI_NAMES, WIDE_NAMES } from '../harness/tree.ts';
import { escapeRegExp } from '../../tests/escape-regexp.ts';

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
    await touchDrag(page, { x: 340, y: 300 }, { x: 60, y: 300 }, { quick: true });
    await expect(page.locator('[data-placeholder]')).toContainText('Apricot');
    await expect(page.locator('[data-placeholder]')).not.toContainText(LONG);
  });

  test('the path bar cuts a long last entry with an ellipsis; its name stays whole', async ({
    nav,
    page,
  }) => {
    await nav.goto('noreal=1&longname=1&start=a/a1');
    const last = page.getByRole('navigation', { name: 'Path', exact: true }).locator('strong');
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

  test('a long status line is cut with an ellipsis inside its 45 % of the bar and does not run off the screen', async ({
    nav,
    page,
  }) => {
    // 129 characters, with spaces: only `white-space: nowrap` keeps it on one line (wave 86)
    const text =
      'Saved to the shared folder, then synchronised with the other devices; the last change was made a few minutes ago by someone else.';
    await nav.goto(`noreal=1&status=${encodeURIComponent(text)}`);
    const status = page.getByRole('status');
    await expect(status).toHaveText(text);
    const m = await status.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        overflowX: s.overflowX,
        ellipsis: s.textOverflow,
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        left: r.left,
        right: r.right,
        height: r.height,
        lineHeight: parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5,
      };
    });
    expect(m.overflowX).toBe('hidden');
    expect(m.ellipsis).toBe('ellipsis');
    expect(m.scrollW).toBeGreaterThan(m.clientW); // really cut
    expect(m.right).toBeLessThanOrEqual(VIEWPORT);
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.clientW).toBeLessThanOrEqual(VIEWPORT * 0.45 + 12); // maxWidth 45 % plus its 2 x 6 px padding
    expect(m.height).toBeLessThan(m.lineHeight * 2); // one line
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      VIEWPORT,
    );
  });

  test('a neighbour button with a long name stays on the screen', async ({ nav, page }) => {
    await nav.goto('noreal=1&longname=1&start=a/a2');
    const button = page.getByRole('button', { name: new RegExp(escapeRegExp(LONG)) });
    await expect(button).toBeVisible();
    const r = (await button.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(VIEWPORT);
  });

  for (const [side, query] of [
    ['previous', 'longname=1'],
    ['next', 'longnext=1'],
  ] as const) {
    test(`at 320 px the ${side} button cuts the name, not the arrow that shows the direction`, async ({
      nav,
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await nav.goto(`noreal=1&${query}&start=a/a2`);
      const button = page.getByRole('button', {
        name: new RegExp(`${side} page: ${escapeRegExp(LONG)}`, 'i'),
      });
      await expect(button).toBeVisible();
      const m = await button.evaluate((el, which) => {
        const [first, last] = [el.firstElementChild!, el.lastElementChild!];
        const arrow = (which === 'previous' ? first : last) as HTMLElement;
        const name = (which === 'previous' ? last : first) as HTMLElement;
        const b = el.getBoundingClientRect();
        const a = arrow.getBoundingClientRect();
        const n = name.getBoundingClientRect();
        const at = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
        return {
          arrowText: arrow.textContent,
          arrowInside: a.left >= b.left - 0.5 && a.right <= b.right + 0.5,
          arrowHit: at === arrow,
          nameCut: name.scrollWidth > name.clientWidth,
          cs: {
            overflow: getComputedStyle(name).overflowX,
            ellipsis: getComputedStyle(name).textOverflow,
          },
          // the right edge of what is painted of the name: the text itself, but a span with
          // `overflow: hidden` clips it at its own box (without it the text runs over the arrow)
          paintedRight: (() => {
            const range = document.createRange();
            range.selectNodeContents(name);
            const t = range.getBoundingClientRect();
            return getComputedStyle(name).overflowX === 'hidden'
              ? Math.min(t.right, n.right)
              : t.right;
          })(),
          paintedLeft: (() => {
            const range = document.createRange();
            range.selectNodeContents(name);
            return Math.max(range.getBoundingClientRect().left, n.left);
          })(),
          arrowLeft: a.left,
          arrowRight: a.right,
          nameClear: which === 'previous' ? n.left >= a.right - 0.5 : n.right <= a.left + 0.5,
          left: b.left,
          right: b.right,
        };
      }, side);
      expect(m.arrowText).toBe(side === 'previous' ? '‹' : '›');
      expect(m.arrowInside).toBe(true);
      expect(m.arrowHit).toBe(true);
      expect(m.nameCut).toBe(true); // the name is the part that gets the ellipsis
      expect(m.nameClear).toBe(true);
      expect(m.cs).toEqual({ overflow: 'hidden', ellipsis: 'ellipsis' });
      // the painted name ends before the arrow (next) / starts after it (previous)
      if (side === 'next') expect(m.paintedRight).toBeLessThanOrEqual(m.arrowLeft + 0.5);
      else expect(m.paintedLeft).toBeGreaterThanOrEqual(m.arrowRight - 0.5);
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.right).toBeLessThanOrEqual(320);
    });
  }

  // Names with letters wider than the 0.58 em average (`widenames=1`): the name written along the ray
  // must end inside its piece, measured in the browser (start and end of the real glyph run).
  test('wide letters (M, W, CJK, flags) stay inside their piece on the wheel', async ({ nav }) => {
    await nav.goto('widenames=1');
    const names = [
      'MMMMMMMM',
      '日本語のとても長いページ名前です',
      'WWWWWWWWWWWW',
      '🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪', // six flags: 7.5 em in Noto Color Emoji
    ];
    for (const name of names) {
      const m = await nav.wheel.evaluate((svg, wanted) => {
        const text = [...svg.querySelectorAll('text')].find((t) => t.textContent === wanted);
        if (!text) return undefined;
        const path = text.parentElement!.querySelector('path')!;
        const n = text.getNumberOfChars();
        // start of the first and end of the last glyph, moved to the middle of the line (the
        // baseline is lower than the centre by about a third of the font size)
        const size = Number(text.getAttribute('font-size'));
        const matrix = DOMMatrix.fromMatrix(text.transform.baseVal.consolidate()!.matrix);
        const toPiece = (p: DOMPoint) =>
          matrix.transformPoint(new DOMPoint(p.x, p.y - size * 0.35));
        const start = toPiece(text.getStartPositionOfChar(0));
        const end = toPiece(text.getEndPositionOfChar(n - 1));
        return {
          size,
          length: text.getComputedTextLength(),
          startIn: path.isPointInFill(start),
          endIn: path.isPointInFill(end),
        };
      }, name);
      expect(m, `${name} is on the wheel`).toBeDefined();
      expect(m!.size).toBeGreaterThan(0);
      expect(m!.startIn, `${name}: start of the name inside its piece`).toBe(true);
      expect(m!.endIn, `${name}: end of the name inside its piece`).toBe(true);
    }
  });

  // The same, for names of emoji only (`widenames=emoji`: six keycaps, eight faces, four families, six
  // flags, each 1.25 em per emoji in Chromium with Noto Color Emoji).
  test('emoji names stay inside their piece on the wheel', async ({ nav }) => {
    await nav.goto('widenames=emoji');
    for (const name of Object.values(EMOJI_NAMES)) {
      const m = await nav.wheel.evaluate((svg, wanted) => {
        const text = [...svg.querySelectorAll('text')].find((t) => t.textContent === wanted);
        if (!text) return undefined;
        const path = text.parentElement!.querySelector('path')!;
        const n = text.getNumberOfChars();
        const size = Number(text.getAttribute('font-size'));
        const matrix = DOMMatrix.fromMatrix(text.transform.baseVal.consolidate()!.matrix);
        const toPiece = (p: DOMPoint) =>
          matrix.transformPoint(new DOMPoint(p.x, p.y - size * 0.35));
        return {
          startIn: path.isPointInFill(toPiece(text.getStartPositionOfChar(0))),
          endIn: path.isPointInFill(toPiece(text.getEndPositionOfChar(n - 1))),
        };
      }, name);
      expect(m, `${name} is on the wheel`).toBeDefined();
      expect(m!.startIn, `${name}: start inside its piece`).toBe(true);
      expect(m!.endIn, `${name}: end inside its piece`).toBe(true);
    }
  });

  // A hub shows the name of its shortcut, fitted to the gear by `fitLabel`: the drawn text must not be
  // wider than the gear's disc, for names the old estimate (1.02 em for an emoji, 0.58 for a keycap)
  // let run over.
  const HUB_CASES: Array<[string, string, number]> = [
    ['widenames=emoji', EMOJI_NAMES['a1']!, -2], // keycaps
    ['widenames=emoji', EMOJI_NAMES['a2']!, -1], // faces
    ['widenames=emoji', EMOJI_NAMES['a3']!, 0], // joined families
    ['widenames=emoji', EMOJI_NAMES['a4']!, 1], // flags
    ['widenames=1', WIDE_NAMES['a3']!, 0], // wide capitals
  ];
  for (const [query, name, steps] of HUB_CASES) {
    test(`the lower hub fits the shortcut name ${name} (${query})`, async ({ nav, page }) => {
      await nav.goto(query);
      const w = await nav.geometry();
      await page.mouse.move(w.midX - 100, w.contactY - 100);
      for (let i = 0; i < Math.abs(steps); i += 1) {
        await page.mouse.wheel(0, Math.sign(steps) * 100);
        await nav.quiet(25);
      }
      await nav.settled();
      await nav.expectCurrent(name);
      const g = await nav.gearCentre('bottom');
      await page.mouse.click(g.x, g.y); // assigns the page at the contact to the hub
      const hub = nav.hub('bottom');
      await expect(hub).toContainText(name.slice(0, 2));
      const m = await hub.evaluate((el) => {
        const disc = [...el.querySelectorAll('circle')].find(
          (c) => !c.classList.contains('rn-focus'),
        )!;
        const text = el.querySelector('text')!;
        return {
          discWidth: 2 * Number(disc.getAttribute('r')),
          length: text.getComputedTextLength(),
          size: Number(text.getAttribute('font-size')),
          shown: text.textContent,
        };
      });
      expect(m.size, 'a readable size').toBeGreaterThanOrEqual(8 - 1e-9);
      expect(
        m.length,
        `${m.shown} is ${m.length} px wide in a disc of ${m.discWidth} px`,
      ).toBeLessThanOrEqual(m.discWidth);
    });
  }
});
