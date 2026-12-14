// Waves 86 and 87: the wheel must not select text. `svg.rn-wheel` sets `userSelect` and, after it,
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

  // Wave 87: the double click and the drag are separate tests. The double click on "Avocado" opens that
  // page, so a drag after it started on the opened sheet and selected its text (4 of 12 runs red under load,
  // measured with `taskset -c 0`, three `yes` and 6 workers); and a drag that came after a double click
  // proved nothing alone (it stayed green without the styles). Each test now starts on a fresh wheel.
  for (const name of ['Alpha', 'Avocado']) {
    test(`a double click on the name "${name}" selects nothing`, async ({ nav, page }) => {
      await nav.goto();
      await nav.settled();
      const box = await nav.piece(name).locator('text').first().boundingBox();
      expect(box, `the name ${name} is drawn`).not.toBeNull();
      await page.mouse.dblclick(box!.x + box!.width / 2, box!.y + box!.height / 2);
      expect(await selection(page)).toBe('');
    });
  }

  test('a mouse drag across the wheel leaves no selection and no caret behind', async ({
    nav,
    page,
  }) => {
    // no double click before it: the drag alone must go red without the styles (without them the drag leaves
    // a caret, `rangeCount` 1, in the wheel's text)
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const box = await nav.piece('Alpha').locator('text').first().boundingBox();
    expect(box, 'the name Alpha is drawn').not.toBeNull();
    const y = box!.y + box!.height / 2;
    await page.mouse.move(g.left + 10, y);
    await page.mouse.down();
    await page.mouse.move(g.left + g.width - 10, y + 40, { steps: 12 });
    const during = await page.evaluate(() => ({
      text: String(getSelection()),
      ranges: getSelection()!.rangeCount,
    }));
    await page.mouse.up();
    const after = await page.evaluate(() => ({
      text: String(getSelection()),
      ranges: getSelection()!.rangeCount,
    }));
    expect(during).toEqual({ text: '', ranges: 0 });
    expect(after).toEqual({ text: '', ranges: 0 });
  });

  test('a mouse drag from the path bar down across the wheel selects no name of the wheel', async ({
    nav,
    page,
  }) => {
    // the selection starts outside the wheel (on the path bar's last entry) and runs over the wheel's text:
    // without `user-select: none` on the svg it takes "Test", "Alp..." and more (measured: "Test\nAlp")
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const entry = await page.locator('nav strong').boundingBox();
    expect(entry, 'the path bar has an entry').not.toBeNull();
    await page.mouse.move(entry!.x + 1, entry!.y + entry!.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.left + g.width / 2, g.top + g.height - 5, { steps: 12 });
    expect(await selection(page)).toBe('');
    await page.mouse.up();
    expect(await selection(page)).toBe('');
  });
});
