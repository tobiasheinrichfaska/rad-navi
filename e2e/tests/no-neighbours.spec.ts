import { expect, test } from './fixtures.ts';

// Wave 120 (finding of the wave 119 audit): a page without a previous and a next neighbour (one area, one page,
// `tiny=one`) shows no neighbour row. `Neighbours` (`WheelNav.tsx`) returns `null` for it. The mutant
// `return 0` survived `npm test` and the whole e2e suite, and it is a real difference: React draws a number
// returned by a component as a text node, so a stray "0" stood beside the page.
test.describe('neighbour row', () => {
  test('a lone page draws nothing for the neighbours (no buttons, no stray text next to the page)', async ({
    nav,
    page,
  }) => {
    await nav.goto('tiny=one&start=a/a1');
    await nav.expectOpen(true);
    await expect(page.locator('.rn-neighbour')).toHaveCount(0);
    const stray = await nav.sheet.evaluate((sheet) => {
      const found: string[] = [];
      for (let el: Element | null = sheet; el && el !== document.body; el = el.parentElement) {
        for (const n of Array.from(el.childNodes)) {
          if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '') {
            found.push(n.textContent ?? '');
          }
        }
      }
      return found;
    });
    expect(stray).toEqual([]);
  });
});
