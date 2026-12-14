// Wave 88: every `<button>` of the package is `type="button"`. Without it a button inside an app's
// `<form>` is a submit button: a tap on the path bar, a neighbour button or the small wheel would send
// the form. The harness option `form=1` wraps the app in a `<form>` that logs `submit`.
import { expect, test } from './fixtures.ts';

// a/a2: a page with a neighbour on both sides; the path bar has links to the levels above and the small
// wheel goes back to the area
const OPEN = 'form=1&start=a/a2';

test.describe('buttons inside a form', () => {
  test('every button of an open page has type="button" (path bar, neighbour buttons, small wheel)', async ({
    nav,
    page,
  }) => {
    await nav.goto(OPEN);
    const types = await page.evaluate(() =>
      [...document.querySelectorAll('button')].map((b) => ({
        label: b.getAttribute('aria-label') ?? b.textContent,
        type: b.getAttribute('type'),
      })),
    );
    // each kind of button is among them: the small wheel, the two neighbour buttons, the levels of the path bar
    expect(await page.locator('button[aria-label^="Back to"]').count(), 'small wheel').toBe(1);
    expect(await page.locator('button.rn-neighbour').count(), 'neighbour buttons').toBe(2);
    expect(types.length, JSON.stringify(types)).toBeGreaterThanOrEqual(5);
    for (const b of types) expect(b.type, `type of the button ${b.label}`).toBe('button');
  });

  test('a tap on any button of an open page does not submit the form around the app', async ({
    nav,
    page,
  }) => {
    await nav.goto(OPEN);
    // The package's own handler of a button changes the page at once, and React renders that before the
    // browser runs the button's own action: the button is gone and nothing is submitted, whatever its type.
    // So the handlers are held back (capture phase on the document); what is left is the browser's action.
    await page.evaluate(() =>
      document.addEventListener('click', (e) => e.stopImmediatePropagation(), true),
    );
    const count = await page.locator('button').count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < count; i++) {
      await page.locator('button').nth(i).click();
      // a form submits synchronously within the click: nothing to wait for
      expect(await nav.log, `after the tap on button ${i}`).not.toContain('submit');
    }
  });
});
