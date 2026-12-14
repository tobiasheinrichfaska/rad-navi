// Wave 86: the wheel must not select text. `svg.rn-wheel` sets `userSelect` and, after it,
// `WebkitUserSelect` (in Chromium an alias of `user-select`, so the later one wins): a mutant that
// turned only the second one to `auto` survived tsc, vitest and the browser tests.
// The mutant `userSelect: 'none'` -> `'auto'` alone is equivalent in Chromium (the later
// `WebkitUserSelect: 'none'` overrides it) and is not tested; Safari reads the prefixed one.
import { expect, test } from './fixtures.ts';
import type { Page } from '@playwright/test';

const selection = (page: Page) => page.evaluate(() => String(getSelection()));

test.describe('no text selection on the wheel', () => {
  test('the wheel svg computes user-select: none', async ({ nav }) => {
    await nav.goto();
    expect(await nav.wheel.evaluate((svg) => getComputedStyle(svg).userSelect)).toBe('none');
  });

  for (const name of ['Alpha', 'Avocado']) {
    test(`a double click on the name "${name}" and a mouse drag across the wheel select nothing`, async ({
      nav,
      page,
    }) => {
      await nav.goto();
      await nav.settled();
      const box = await nav.piece(name).locator('text').first().boundingBox();
      expect(box, `the name ${name} is drawn`).not.toBeNull();
      const x = box!.x + box!.width / 2;
      const y = box!.y + box!.height / 2;
      await page.mouse.dblclick(x, y);
      expect(await selection(page)).toBe('');
      const g = await nav.geometry();
      await page.mouse.move(g.left + 10, y);
      await page.mouse.down();
      await page.mouse.move(g.left + g.width - 10, y + 40, { steps: 12 });
      expect(await selection(page)).toBe('');
      await page.mouse.up();
      expect(await selection(page)).toBe('');
    });
  }
});
