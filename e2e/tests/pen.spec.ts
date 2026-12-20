import { test } from './fixtures.ts';

// A pen is a pointer like a mouse: its tip (button 0) taps, its barrel button (button 2, a right click:
// `contextmenu` follows), eraser and middle button do not. This file drives only the tip and the barrel
// button, through the DevTools protocol as a synthetic pen (`Input.dispatchMouseEvent` with
// `pointerType: 'pen'`); the eraser (5) and the middle button (1) are covered by unit tests
// (`isPrimaryPress` in `tests/logic/zones.test.ts`, the hub grab machine in `tests/ui/review-fixes.test.tsx`).
test.describe('pen', () => {
  test('a tap with the pen tip opens the page, the barrel button does not', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const x = g.midX;
    const y = g.contactY - 14;
    const cdp = await page.context().newCDPSession(page);
    const press = async (button: 'left' | 'right', buttons: number) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, pointerType: 'pen' });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button,
        buttons,
        clickCount: 1,
        pointerType: 'pen',
      });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button,
        buttons: 0,
        clickCount: 1,
        pointerType: 'pen',
      });
    };
    await press('right', 2);
    await nav.quiet(25); // frames, not a time: the page would have opened by now
    await nav.expectOpen(false);
    await press('left', 1);
    await nav.expectOpen(true);
    await cdp.detach();
  });
});
