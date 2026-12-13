// How long the short glides last (wave 75): `position.glide(target, 140)` for a mouse-wheel notch and for an
// arrow key in `WheelNav.tsx`. The end state is the same whatever the duration, so only the frames in
// between show a duration of 1400 ms instead of 140 ms. The glide is a function of the animation frames'
// own timestamps (`(time - begin) / ms`), not of a timer, so the test reads the position on every frame and
// asks a question that load cannot change: a frame taken 200 ms or more after the first moving frame must
// already stand on the final place (140 ms glide: yes, whatever the machine does, as the glide began no later
// than that frame; a glide of 290 ms or more is still on its way at some frame in the window, 1400 ms is about
// half way). Mutants `glide(target, 290)`, 400, 600 and 1400 are red. The sampling goes on until a frame 400 ms after the first moving frame has been seen, so
// there is always a frame to judge, however few the loaded machine draws.
import { expect, test } from './fixtures.ts';

interface Frame {
  t: number;
  x: number;
  y: number;
}

test.describe('a short glide is over within 200 ms of its first moving frame', () => {
  for (const how of ['a mouse-wheel notch', 'an arrow key'] as const) {
    test(how, async ({ nav, page }) => {
      await nav.goto('keys=1');
      await nav.expectCurrent('Avocado');
      await nav.settled();
      // from here on the label of the piece "Avocado" is read on every frame
      await page.evaluate(() => {
        const w = window as unknown as { __frames: Frame[]; __first: number; __done: boolean };
        w.__frames = [];
        w.__first = -1;
        w.__done = false;
        const step = () => {
          const text = document.querySelector(
            'svg g[role="button"][aria-label^="Avocado"]:not([data-hub]) text',
          );
          if (text) {
            const f = {
              t: performance.now(),
              x: Number(text.getAttribute('x')),
              y: Number(text.getAttribute('y')),
            };
            const first = w.__frames[0];
            w.__frames.push(f);
            if (w.__first < 0 && first && (f.x !== first.x || f.y !== first.y)) w.__first = f.t;
            if (w.__first >= 0 && f.t >= w.__first + 400) {
              w.__done = true;
              return;
            }
          }
          requestAnimationFrame(step);
        };
        step();
      });
      if (how === 'an arrow key') {
        await page.keyboard.press('ArrowRight');
      } else {
        const g = await nav.geometry();
        await page.mouse.move(g.midX + 100, g.contactY - 100);
        await page.mouse.wheel(0, 100); // right half, down: one page back
      }
      await page.waitForFunction(() => (window as unknown as { __done: boolean }).__done);
      const { frames, first } = await page.evaluate(() => {
        const w = window as unknown as { __frames: Frame[]; __first: number };
        return { frames: w.__frames, first: w.__first };
      });
      const last = frames[frames.length - 1] as Frame;
      const late = frames.filter((f) => f.t >= first + 200);
      expect(late.length).toBeGreaterThan(0);
      for (const f of late) {
        expect(Math.hypot(f.x - last.x, f.y - last.y)).toBeLessThan(0.5);
      }
      // and it did move (the first frames differ from the end)
      const start = frames[0] as Frame;
      expect(Math.hypot(start.x - last.x, start.y - last.y)).toBeGreaterThan(5);
    });
  }
});
