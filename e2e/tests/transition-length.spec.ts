// Wave 117 (finding of the wave 116 audit): the length of the opening transition is pinned from both sides.
// `OPEN_MS` (260) of `WheelNav.tsx` 10 % longer (286) survived `npm test` and the whole e2e suite:
// the ghost test of `open-close.spec.ts` only asks for 14 to 19 frames when opening and 15 to 19 when closing.
// On a paused `page.clock` stepped 16 ms at a time the number of frames that show the ghost path is
// deterministic (measured 17 for the opening in 10 of 10 runs without Inter; the test below allows 16 or 17);
// 273 gives 18, 234 gives 15.
// Wave 130 (measured by editing `OPEN_MS` in a copy, with and without Inter): the test allows 16 or 17 frames, so
// every `OPEN_MS` from 241 to 272 ms stays green (240 gives 15, 273 gives 18, both red): the window is about -19/+12 ms
// around 260, not 2 to 3 ms; a mutant within -19/+12 ms (about -7 / +5 per cent) survives, 240, 273 and beyond are caught.
import type { Page } from '@playwright/test';
import { expect, stepFrame, test } from './fixtures.ts';

async function ghostShown(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [...document.querySelectorAll('svg.rn-wheel path[transform^="translate("]')].some((p) =>
      (p.getAttribute('style') ?? '').includes('pointer-events: none'),
    ),
  );
}

async function frames(page: Page, go: () => Promise<unknown>): Promise<number> {
  await go();
  let shown = 0;
  for (let i = 0; i < 40; i++) {
    await stepFrame(page, 'Avocado');
    if (await ghostShown(page)) shown++;
  }
  return shown;
}

test.describe('the length of the page transitions', () => {
  test('opening a page shows the transition for 260 ms: 16 or 17 frames of 16 ms', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectOpen(false);
    await nav.piece('Avocado').focus();
    const n = await frames(page, () => page.keyboard.press('Enter'));
    await nav.expectOpen(true);
    expect(n).toBeGreaterThanOrEqual(16);
    expect(n).toBeLessThanOrEqual(17);
  });

  // Wave 129 (A-B2 a): `CLOSE_MS` (280) 10 % shorter (252) survived `npm test` and the whole e2e suite (308 was
  // red by the ghost test of `open-close.spec.ts`). The ghost is drawn for the frames at 0, 16, ... 272 ms of the
  // closing (p < 1), 18 frames; a duration from 273 to 288 ms gives the same 18, 272 or less gives 17 or fewer
  // (252: 16), 289 or more 19 or more (308: 20).
  test('closing a page shows the transition for 280 ms: 18 frames of 16 ms', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1&start=b/b1');
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectOpen(true);
    const n = await frames(page, () => page.keyboard.press('Escape'));
    await nav.expectOpen(false);
    expect(n).toBe(18);
  });
});
