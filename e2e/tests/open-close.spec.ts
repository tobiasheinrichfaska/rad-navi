import type { Page } from '@playwright/test';
import { expect, stepFrame, test, type Nav } from './fixtures.ts';

test.describe('open and close a page', () => {
  test('a startNode that is a container of the top ring only turns the wheel to it', async ({
    nav,
  }) => {
    await nav.goto('start=c/box');
    await nav.expectOpen(false);
    await nav.expectCurrent('Box');
  });

  test('tap opens the page, system back closes it', async ({ nav, page }) => {
    await nav.goto();
    const before = await nav.historyLength;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Avocado');
    await nav.entryReady();
    expect(await nav.historyLength).toBe(before + 1);
    await page.goBack();
    await nav.expectOpen(false);
    await expect(nav.wheel).toBeVisible();
    expect(await nav.log).toContain('open:a/a3');
  });

  test('closing in the app (small wheel) takes the history entry away again', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    const before = await nav.entryIndex;
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(before + 1);
    await page.getByRole('button', { name: 'Back to Test', exact: true }).click();
    await nav.expectOpen(false);
    await expect.poll(() => nav.entryIndex).toBe(before);
    // and the page can be opened again: one entry above the wheel, not two
    await nav.tapCurrent();
    await nav.expectOpen(true);
    await nav.entryReady();
    expect(await nav.entryIndex).toBe(before + 1);
  });

  // wave 77: `return page >= 0 ? page : undefined` of `backTo` (`position.ts`) as `page >= 1` or `page > 0`: the
  // first page of a ring (index 0) was no page to shrink into, so closing it started no transition (the
  // page vanished at once, and the lock that a transition holds was never taken). While a close
  // transition runs the cross at the contact is hidden (opacity 0 instead of 0.5), so the values of that
  // attribute, recorded on every change (no sampling, no timer), are 0 and then 0.5 with a transition and 0.5
  // alone without one.
  test('closing the first page of the first area (index 0) runs the close transition', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a1'); // Apple: the first page of the root ring
    await nav.expectOpen(true);
    await page.evaluate(() => {
      const w = window as unknown as { __cross: string[] };
      w.__cross = [];
      const read = () => {
        const cross = document.querySelector('svg.rn-wheel path[d*="h20M"]');
        const value = cross?.getAttribute('opacity');
        if (value != null && w.__cross[w.__cross.length - 1] !== value) w.__cross.push(value);
      };
      new MutationObserver(read).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['opacity'],
      });
      read();
    });
    await page.getByRole('button', { name: 'Back to Test', exact: true }).click();
    await nav.expectOpen(false);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __cross: string[] }).__cross))
      .toEqual(['0', '0.5']);
  });

  test('a page opens by keyboard (Enter on a focused piece)', async ({ nav, page }) => {
    await nav.goto();
    await nav.piece('Apricot').focus();
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Apricot');
  });
});

test.describe('nested container ring', () => {
  test('a container piece opens its inner ring, a page of it opens, Back goes one level at a time', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.piece('Box').focus();
    await page.keyboard.press('Enter');
    // a ring of pages with no areas above them: every page is its own area piece too
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await expect(nav.piece('Apple')).toHaveCount(0); // the outer ring is replaced
    await nav.expectOpen(false);
    await nav.piece('Xylo').last().focus();
    await page.keyboard.press('Enter');
    await nav.expectOpen(true);
    await expect(nav.sheet).toContainText('Page Xylo');
    await nav.entryReady();
    await page.goBack(); // system back closes the page ...
    await nav.expectOpen(false);
    await expect(nav.piece('Xylo')).toHaveCount(2); // ... and stays on the inner ring
  });

  test('a container opened while the wheel still glides: the inner ring stands where it was put, the glide does not run on', async ({
    nav,
    page,
  }) => {
    // wave 72: `position.stop()` in `openPage`. `open` puts the inner ring at its own place at once
    // (`setT`), but a glide that is still running would go on and drag that place to the end of the
    // outer ring's turn. An arrow key starts a glide of 140 ms; the Enter that follows opens the
    // container with the glide still running. Both keys are dispatched in one go inside the page, so
    // no timing of the test machine can let the glide end first. ArrowLeft, not ArrowRight: the glide
    // ends on a whole page of the outer ring, and with ArrowRight that is three pages (the size of the
    // inner ring) away from where the inner ring was put, so a glide that ran on would go unseen.
    //
    // Wave 113 (the mutant without the `stop()` survived every run of this test before, all of the
    // suite, and `tsc`): (1) the expected page is fixed (`Xigua`) and not measured in the same run, where
    // the plain open (a focus glide that had not ended) had the same defect and the two agreed on
    // `Xylo`; (2) the glide's end is not the proof: the glide ends on a page of the outer ring, which
    // can be the very page the inner ring was put on (the mutant ended on `Xigua` in about one run of
    // three), so the test reads the inner ring frame by frame on a paused `page.clock` and wants it not
    // to move at all while the 140 ms of the glide would run (without the `stop()` the first frame
    // already sets the inner ring to the place the glide began from).
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1');
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000); // the first layout and its transitions are over
    await nav.piece('Box').focus();
    await page.clock.runFor(3000); // a glide that the focus may have started is over
    await page.keyboard.press('Enter'); // the plain open: where the inner ring stands then
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await page.clock.runFor(3000);
    await nav.expectCurrent('Xigua');
    await nav.frame.getByRole('button', { name: 'Test' }).click(); // back to the outer ring
    await page.clock.runFor(3000);
    await expect(nav.piece('Apple')).toBeAttached();
    await nav.expectCurrent('Box');
    await nav.piece('Box').focus();
    await page.clock.runFor(3000); // the arrow key must be the only glide
    await page.evaluate(() => {
      const el = document.activeElement as Element;
      for (const key of ['ArrowLeft', 'Enter'])
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
    await expect(nav.piece('Xylo')).toHaveCount(2);
    // no frame has run yet: the inner ring stands where `open` put it
    await nav.expectCurrent('Xigua');
    const rest = await stepFrame(page, 'Xigua');
    // the 140 ms of the glide, and 160 ms beyond it, frame by frame: the inner ring does not move
    for (let t = 32; t <= 300; t += 16) {
      expect(await stepFrame(page, 'Xigua'), `${t} ms after the keys`).toEqual(rest);
    }
    await nav.expectCurrent('Xigua');
  });

  test('the path bar goes back up to the outer ring', async ({ nav, page }) => {
    await nav.goto();
    await nav.piece('Box').focus();
    await page.keyboard.press('Enter');
    await expect(nav.piece('Xylo')).toHaveCount(2);
    await nav.frame.getByRole('button', { name: 'Test' }).click();
    await expect(nav.piece('Apple')).toBeAttached();
  });
});

// Wave 184: every test had two rings at most, so "the ring above" was always the root ring. `tiny=nested`: Test ›
// Gamma › Box › Qoppa › Deep, three rings; the two outer ones stand on the container that was opened, Box and Deep.
test.describe('three rings, one inside the other', () => {
  const way = (nav: Nav) => nav.frame.getByRole('navigation').innerText();
  const inDeep = async (nav: Nav, page: Page) => {
    await nav.goto('keys=1&tiny=nested&start=c/box');
    await nav.expectCurrent('Box');
    await nav.tapCurrent();
    await nav.expectCurrent('Xylo');
    for (const name of ['Xenon', 'Deep']) {
      await page.keyboard.press('ArrowRight');
      await nav.expectCurrent(name);
    }
    await nav.tapCurrent();
    await nav.expectCurrent('Beet');
    await nav.settled();
    expect((await way(nav)).replace(/\s+/g, '')).toBe('Test›Gamma›Box›Qoppa›Deep');
  };

  test('Esc goes back ring by ring, each ring stands where it stood', async ({ nav, page }) => {
    await inDeep(nav, page);
    await page.keyboard.press('ArrowRight');
    await nav.expectCurrent('Bean');
    await nav.tapCurrent();
    await expect(nav.sheet).toContainText('Page Bean');
    await page.keyboard.press('Escape');
    await nav.expectOpen(false);
    await nav.settled();
    await nav.expectCurrent('Bean');
    await page.keyboard.press('Escape');
    await nav.expectCurrent('Deep');
    await nav.settled();
    await nav.expectCurrent('Deep');
    await page.keyboard.press('Escape');
    await nav.expectCurrent('Box');
    await nav.settled();
    await nav.expectCurrent('Box');
  });

  test('the path bar from the innermost ring: to the middle ring, and straight to the root ring', async ({
    nav,
    page,
  }) => {
    const jump = (name: string) => nav.frame.getByRole('button', { name, exact: true }).click();
    await inDeep(nav, page);
    await jump('Box');
    await nav.expectCurrent('Deep');
    await nav.settled();
    await nav.expectCurrent('Deep');
    await nav.tapCurrent();
    await nav.expectCurrent('Beet');
    await nav.settled();
    await jump('Test');
    await nav.expectCurrent('Box');
    await nav.settled();
    await nav.expectCurrent('Box');
  });

  test('a request for a page in the innermost ring, then the path bar to the root ring: it stands on Box', async ({
    nav,
  }) => {
    // wave 186, mutant: only the last place of `stack` kept in `routeTo`
    await nav.goto('tiny=nested');
    await nav.settled();
    await nav.app('navigate', 'c/box/deep/b1');
    await expect(nav.sheet).toContainText('Page Beet');
    await nav.frame.getByRole('button', { name: 'Test', exact: true }).click();
    await nav.expectOpen(false);
    await nav.expectCurrent('Box');
    await nav.settled();
    await nav.expectCurrent('Box');
  });
});

// Audit wave 58 (mutants of `areaNode = path[ringIndex + 1]?.node ?? here.node` in `WheelNav.tsx`, `+ 1`
// as `- 1` or `+ 2`): the small wheel on an open page marks the field of the level the page came from
// (the area, or the container) that holds the page, not the first one.
test.describe('the small wheel on a page marks the field the page belongs to', () => {
  const cases: ReadonlyArray<readonly [string, string, number, number]> = [
    ['b/b3', 'Back to Test', 3, 1], // second of three areas
    ['c/c2', 'Back to Test', 3, 2], // third of three areas
    ['a/a2', 'Back to Test', 3, 0], // the first
    ['box/x2', 'Back to Box', 3, 1], // inside the container's inner ring: the second of its three pages
  ];
  for (const [start, label, count, marked] of cases) {
    test(`start=${start}: field ${marked + 1} of ${count} is marked`, async ({ nav, page }) => {
      await nav.goto(`start=${start}`);
      await nav.expectOpen(true);
      const strokes = await page
        .getByRole('button', { name: label, exact: true })
        .locator('path')
        .evaluateAll((paths) => paths.map((p) => Number(p.getAttribute('stroke-width'))));
      expect(strokes).toHaveLength(count);
      expect(strokes.map((w, i) => (w === 6 ? i : -1)).filter((i) => i >= 0)).toEqual([marked]);
    });
  }
});

// Audit wave 101 (B101-2, `RingGhost` in `Ring.tsx`, the prop `ghost` in `WheelNav.tsx`): while a page opens or
// closes, the page grows out of its piece over the wheel (or shrinks back into it): one `<path>` with a
// `translate(...)` transform, the colour of the page's area, opacity 1, no taps. Nothing in the whole suite
// looked at it (the mutant "RingGhost returns null" survived all of it): the opening and the closing look much
// the same without it, because the piece fades out and the sheet fades in. Now the paused `page.clock` runs the
// transition frame by frame (`stepFrame`, 16 ms; 260 ms to open, 280 ms to close) and every frame reads the
// ghost's box (`getBBox`: its own coordinates, the top wheel's centre as origin) and its inner radius (the radius
// of the last arc of its path): the box grows from the piece's own to the whole top wheel (2 * rTop on both
// sides) while the inner radius goes from the piece's to 0, and the other way round on closing. The numbers
// to compare with (the piece's own box at rest, `data-top-r`) are read from the page, not copied from the code.
interface GhostRead {
  w: number;
  h: number;
  x: number;
  inner: number;
  fill: string | null;
  opacity: string | null;
  transform: string | null;
  events: string;
}

/** The ghost path of a transition (the only path with a `translate` transform and no taps), or `null`. */
async function ghostRead(page: Page): Promise<GhostRead | null> {
  return page.evaluate(() => {
    const path = [...document.querySelectorAll('svg.rn-wheel path[transform^="translate("]')].find(
      (p) => (p.getAttribute('style') ?? '').includes('pointer-events: none'),
    );
    if (!path) return null;
    const box = (path as SVGGraphicsElement).getBBox();
    const arcs = [...(path.getAttribute('d') ?? '').matchAll(/A([\d.]+) [\d.]+ 0 0 0 /g)];
    return {
      w: box.width,
      h: box.height,
      x: box.x,
      inner: Number(arcs[arcs.length - 1]?.[1] ?? NaN),
      fill: path.getAttribute('fill'),
      opacity: path.getAttribute('opacity'),
      transform: path.getAttribute('transform'),
      events: (path as SVGElement).style.pointerEvents,
    };
  });
}

/** What the piece of page `name` looks like at rest (box, inner radius, colour, the ring's transform), and `rTop`. */
async function pieceRead(nav: Nav, name: string) {
  return nav.piece(name).evaluate((g) => {
    const path = g.querySelector('path') as SVGPathElement;
    const box = path.getBBox();
    const arcs = [...(path.getAttribute('d') ?? '').matchAll(/A([\d.]+) [\d.]+ 0 0 0 /g)];
    const wheel = g.closest('svg') as SVGSVGElement;
    return {
      w: box.width,
      h: box.height,
      x: box.x,
      inner: Number(arcs[arcs.length - 1]?.[1] ?? NaN),
      fill: path.getAttribute('fill'),
      transform: g.parentElement?.getAttribute('transform') ?? null,
      rTop: Number(wheel.getAttribute('data-top-r')),
    };
  });
}

/** The ghost (or `null`) of each of 40 frames from the moment `go` is done; a transition is over long before. */
async function ghostFrames(page: Page, name: string, go: () => Promise<unknown>) {
  await go();
  const frames: Array<GhostRead | null> = [];
  for (let i = 0; i < 40; i++) {
    await stepFrame(page, name);
    frames.push(await ghostRead(page));
  }
  return frames;
}

test.describe('the page grows out of its piece and shrinks back into it (RingGhost)', () => {
  for (const type of ['open', 'close'] as const) {
    const title = type === 'open' ? 'opening' : 'closing';
    const way =
      type === 'open'
        ? 'grows from the piece to the whole wheel'
        : 'shrinks from the whole wheel to the piece';
    test(`${title} a page: the ghost path exists during the transition, ${way} and is gone after`, async ({
      nav,
      page,
    }) => {
      await page.clock.install({ time: 0 });
      await nav.goto();
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000);
      await nav.expectOpen(false);
      const piece = await pieceRead(nav, 'Avocado');
      expect(await ghostRead(page)).toBeNull(); // at rest there is none
      await nav.piece('Avocado').focus();
      let frames: Array<GhostRead | null>;
      if (type === 'open') {
        frames = await ghostFrames(page, 'Avocado', () => page.keyboard.press('Enter'));
        await nav.expectOpen(true);
      } else {
        await page.keyboard.press('Enter');
        await page.clock.runFor(3000); // the opening is over
        await nav.expectOpen(true);
        await nav.entryReady();
        expect(await ghostRead(page)).toBeNull(); // none on the open page
        frames = await ghostFrames(page, 'Avocado', () => page.goBack());
        await nav.expectOpen(false);
      }
      // the frames with a ghost are one run: it starts with the transition and is gone for good after it
      const on = frames.map((f) => f !== null);
      const first = on.indexOf(true);
      const last = on.lastIndexOf(true);
      expect(first, 'a ghost shows').toBeGreaterThanOrEqual(0);
      expect(on.slice(first, last + 1).every(Boolean)).toBe(true);
      expect(last).toBeLessThan(frames.length - 1); // and goes away
      const run = frames.slice(first, last + 1) as GhostRead[];
      // 260 ms (open) or 280 ms (close) at 16 ms a frame: 17 (open) or 18 (close) frames (measured: 17 and 18 in every run),
      // a few less when the first one is lost
      expect(run.length).toBeGreaterThanOrEqual(type === 'open' ? 14 : 15);
      expect(run.length).toBeLessThanOrEqual(19);
      // what it is: the colour of the piece's area, opaque, no taps, at the top wheel's centre
      for (const f of run) {
        expect(f.fill).toBe(piece.fill);
        expect(f.opacity).toBe('1');
        expect(f.events).toBe('none');
        expect(f.transform).toBe(piece.transform);
      }
      // from the piece to the whole wheel (open), or back (close): one direction, no step the other way
      const ordered = type === 'open' ? run : [...run].reverse();
      for (let i = 1; i < ordered.length; i++) {
        const [a, b] = [ordered[i - 1] as GhostRead, ordered[i] as GhostRead];
        expect(b.w, `frame ${i}: width`).toBeGreaterThanOrEqual(a.w - 0.5);
        expect(b.h, `frame ${i}: height`).toBeGreaterThanOrEqual(a.h - 0.5);
        expect(b.inner, `frame ${i}: inner radius`).toBeLessThanOrEqual(a.inner + 0.5);
      }
      const small = ordered[0] as GhostRead; // the end at the piece
      const big = ordered[ordered.length - 1] as GhostRead; // the end over the wheel
      // at the piece: its box (the end frame is a frame short of the end of the move), its hole
      expect(Math.abs(small.w - piece.w)).toBeLessThan(piece.w * 0.1);
      expect(Math.abs(small.h - piece.h)).toBeLessThan(piece.h * 0.1);
      expect(Math.abs(small.x - piece.x)).toBeLessThan(piece.w * 0.1);
      expect(Math.abs(small.inner - piece.inner)).toBeLessThan(piece.inner * 0.15);
      // over the wheel: the whole top wheel (diameter 2 * rTop on both sides), no hole left
      expect(big.w).toBeGreaterThan(2 * piece.rTop - 4);
      expect(big.w).toBeLessThan(2 * piece.rTop + 4);
      expect(big.h).toBeGreaterThan(2 * piece.rTop - 4);
      expect(big.h).toBeLessThan(2 * piece.rTop + 4);
      expect(big.inner).toBeLessThan(piece.inner * 0.15);
      expect(big.w * big.h).toBeGreaterThan(small.w * small.h * 2);
    });
  }
});

// Wave 106: `cover` in `WheelNav.tsx` (`transition ? (open ? 1 - q : q) : 1`) is the opacity of the pieces that do not
// move, of the hubs and of the gears while a page opens or closes: they fade out on opening and fade in on closing.
// The mutants `=== -> !==`, `1 - q -> 1 + q`, `2 - q` and `0 - q` survived everything: no test looked at the
// direction. Now the paused `page.clock` runs the transition frame by frame (`stepFrame`) and each frame reads the
// `opacity` of an area piece (Beta), of a page piece that does not move (Apricot) and of the upper hub.
async function coverRead(page: Page): Promise<{ area: number; piece: number; hub: number } | null> {
  return page.evaluate(() => {
    const of = (sel: string) => {
      const el = document.querySelector(sel);
      return el ? Number(el.getAttribute('opacity')) : null;
    };
    const area = of('svg g[role="button"][aria-label^="Beta"]:not([data-hub])');
    const piece = of('svg g[role="button"][aria-label^="Apricot"]:not([data-hub])');
    const hub = of('svg g[data-hub="top"]');
    return area === null || piece === null || hub === null ? null : { area, piece, hub };
  });
}

test.describe('the wheel fades out while a page opens and fades in while it closes (cover)', () => {
  for (const type of ['open', 'close'] as const) {
    test(`${type === 'open' ? 'opening' : 'closing'} a page: the pieces that stay and the hub get ${type === 'open' ? 'fainter' : 'stronger'}, between 0 and 1`, async ({
      nav,
      page,
    }) => {
      await page.clock.install({ time: 0 });
      await nav.goto();
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000);
      await nav.expectOpen(false);
      const rest = await coverRead(page);
      expect(rest).toEqual({ area: 1, piece: 1, hub: 1 }); // at rest the pieces are whole
      await nav.piece('Avocado').focus();
      let go: () => Promise<unknown>;
      if (type === 'open') {
        go = () => page.keyboard.press('Enter');
      } else {
        await page.keyboard.press('Enter');
        await page.clock.runFor(3000); // the opening is over
        await nav.expectOpen(true);
        await nav.entryReady();
        expect(await coverRead(page)).toBeNull(); // no wheel on the open page
        go = () => page.goBack();
      }
      await go();
      const frames: Array<{ area: number; piece: number; hub: number }> = [];
      for (let i = 0; i < 40; i++) {
        await stepFrame(page, 'Avocado');
        const c = await coverRead(page);
        if (c) frames.push(c);
      }
      // the pieces are there for the transition only (the open page has no wheel), at least 14 frames of it
      expect(frames.length).toBeGreaterThanOrEqual(14);
      for (const key of ['area', 'piece', 'hub'] as const) {
        const run = frames.map((f) => f[key]);
        for (const [i, o] of run.entries()) {
          expect(o, `${key}, frame ${i}`).toBeGreaterThanOrEqual(0);
          expect(o, `${key}, frame ${i}`).toBeLessThanOrEqual(1);
        }
        const ordered = type === 'open' ? run : [...run].reverse(); // the way of an opening: from 1 down
        for (let i = 1; i < ordered.length; i++) {
          expect(ordered[i] as number, `${key}, frame ${i}`).toBeLessThanOrEqual(
            (ordered[i - 1] as number) + 1e-6,
          );
        }
        expect(ordered[0] as number, `${key}: the start`).toBeGreaterThan(0.8);
        expect(ordered[ordered.length - 1] as number, `${key}: the end`).toBeLessThan(0.2);
        // in between it is neither whole nor gone
        expect(
          ordered.filter((o) => o > 0.05 && o < 0.95).length,
          `${key}: in between`,
        ).toBeGreaterThanOrEqual(5);
      }
    });
  }
});

// Wave 114: `back` of `WheelNav` (`if (transition) return;`) was pinned by no test: a click on the path bar while a
// page closes started a second `backTo`, and the wheel went up to the root ring instead of staying where the close
// leaves it. The clock is paused (the page only moves when the test lets it run) so that the click lands inside the
// 280 ms of the close, whatever the machine does.
test.describe('the path bar during a close', () => {
  test('a click on the path bar while a page closes is ignored, the inner ring stays', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('start=c/box');
    // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectCurrent('Box');
    // `tapCurrent` and `settled` wait for animation frames, which a paused clock never gives: a click of our own
    const g = await nav.geometry();
    const tap = () => page.mouse.click(g.midX, g.contactY - 14);
    await tap(); // the container opens its ring at once
    await page.clock.runFor(3000);
    await nav.expectCurrent('Xigua');
    await tap(); // the page opens (260 ms)
    await page.clock.runFor(3000);
    await expect(nav.sheet).toHaveCount(1);
    await page.getByRole('button', { name: /^Back to/ }).click(); // the close starts
    await page.clock.runFor(48); // three frames into its 280 ms
    await expect(nav.sheet).toHaveCount(0); // the sheet is already gone: the wheel shows under the closing page
    await nav.frame.getByRole('button', { name: 'Test' }).click(); // the root entry of the path bar, in the middle of the close
    await page.clock.runFor(3000);
    await expect(nav.piece('Xigua')).toHaveCount(2); // still the inner ring (the mutant went up to the root ring: `Apple`)
    await expect(nav.piece('Apple')).toHaveCount(0);
    await nav.expectCurrent('Xigua');
  });
});
