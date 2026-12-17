// The stamped finger of the e2e helpers (`finger`, `touchDrag` with `quick`; wave 102): the page must see the
// time stamps the helper sends, also on a page that has only just loaded. A stamp before the page's time origin
// reads as `event.timeStamp` 0 and React then uses `Date.now()` for it, so a swipe whose first stamp lay before
// the origin and whose last lay after it was never counted (leave.spec.ts "a swipe to the neighbour page is
// asked ...", own-gesture.spec.ts, on a machine where the harness was ready after less than 190 ms).
import { expect, finger, STAMP_MS, test } from './fixtures.ts';

test.describe('stamped finger', () => {
  test('a touch that begins far in the past on a page that has just loaded still has stamps after the time origin, 10 ms apart', async ({
    nav,
    page,
  }) => {
    await nav.goto('leave=1&start=a/a2');
    await page.evaluate(() => {
      const w = window as unknown as { __touch: Array<[string, number]> };
      w.__touch = [];
      for (const type of ['touchstart', 'touchmove', 'touchend'])
        document.addEventListener(type, (e) => w.__touch.push([type, e.timeStamp]), true);
    });
    // a lead of one second: the page is nowhere near that old after `goto`, so the finger has to wait for it
    const f = await finger(page, { stamped: true, lead: 1000 });
    await f.down({ x: 320, y: 300 });
    for (let i = 1; i <= 4; i++) await f.move({ x: 320 - 40 * i, y: 300 });
    await f.up();
    await f.done();
    const seen = await page.evaluate(
      () => (window as unknown as { __touch: Array<[string, number]> }).__touch,
    );
    expect(seen.map(([type]) => type)).toEqual([
      'touchstart',
      'touchmove',
      'touchmove',
      'touchmove',
      'touchmove',
      'touchend',
    ]);
    const stamps = seen.map(([, t]) => t);
    // not clamped to 0 (that is a stamp before the page's time origin)
    expect(stamps[0]).toBeGreaterThan(0);
    // 10 ms apart (the timer of the page is coarse, so a little room)
    for (let i = 1; i < stamps.length; i++)
      expect(Math.abs(stamps[i]! - stamps[i - 1]! - STAMP_MS)).toBeLessThanOrEqual(1);
  });
});
