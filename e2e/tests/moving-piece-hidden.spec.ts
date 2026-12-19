// Wave 117 (finding of the wave 116 audit): the piece of the page that opens (or closes) is hidden while its ghost grows out of it
// (or shrinks into it): `opacity: k === moving ? 0 : cover` in `pagePieces` of `WheelNav.tsx`. The mutant
// `k === moving ? 1 : cover` survived `npm test` and the whole e2e suite: the piece stays fully drawn
// under the ghost and shows its own outline around it at every frame (seen on a screenshot of the third
// frame of an opening). The tests of `open-close.spec.ts` read the ghost and the opacity of the pieces that
// stay, never the opacity of the moving piece itself.
import type { Page } from '@playwright/test';
import { expect, stepFrame, test, type Nav } from './fixtures.ts';

async function paused(nav: Nav, page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await nav.goto();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000);
  await nav.expectOpen(false);
}

async function movingOpacities(nav: Nav, page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await stepFrame(page, 'Avocado');
    const ghost = await page.evaluate(() =>
      [...document.querySelectorAll('svg.rn-wheel path[transform^="translate("]')].some((p) =>
        (p.getAttribute('style') ?? '').includes('pointer-events: none'),
      ),
    );
    if (!ghost || (await nav.piece('Avocado').count()) === 0) continue;
    seen.push((await nav.piece('Avocado').getAttribute('opacity')) ?? 'none');
  }
  return seen;
}

test.describe('the piece of the page that opens or closes is hidden behind its ghost', () => {
  test('opening: the piece of Avocado has opacity 0 in every frame of the transition', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    await nav.piece('Avocado').focus();
    await page.keyboard.press('Enter');
    const seen = await movingOpacities(nav, page);
    expect(seen.length, 'frames with the piece and the ghost').toBeGreaterThanOrEqual(10);
    expect(new Set(seen)).toEqual(new Set(['0']));
  });

  test('closing: the piece of Avocado has opacity 0 in every frame of the transition', async ({
    nav,
    page,
  }) => {
    await paused(nav, page);
    await nav.piece('Avocado').focus();
    await page.keyboard.press('Enter');
    await page.clock.runFor(3000);
    await nav.expectOpen(true);
    await nav.entryReady();
    await page.goBack();
    const seen = await movingOpacities(nav, page);
    expect(seen.length, 'frames with the piece and the ghost').toBeGreaterThanOrEqual(10);
    expect(new Set(seen)).toEqual(new Set(['0']));
  });
});
