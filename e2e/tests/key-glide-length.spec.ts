// Wave 117 (finding of the wave 116 audit): the glide of an arrow key (`position.glide(target, 140)` in `performKey`, `WheelNav.tsx`)
// is pinned from both sides. `140` as `154` (10 % longer) survived `npm test` and the whole e2e suite: the
// test in `glide-duration.spec.ts` only asks for the final place 200 ms after the first moving frame and
// for a label still on its way 80 ms after it (the notch's glide has the extra test of wave 114, the key's
// had none). On a paused `page.clock`, frame by frame, the label's distance from its final place is exact:
// 96 ms after the first moving frame it is 1.07 px away, 112 ms after it 0.08 px (a glide of 154 ms:
// 2.71 and 0.64 px, 150 ms: 2.17 and 0.42, 130 ms: 0.35 and 0, 126 ms: 0.18 and 0).
import { expect, stepFrame, test } from './fixtures.ts';

test('an arrow key glides for 140 ms: 112 ms after the first moving frame the label is there, 96 ms after it not yet', async ({
  nav,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await nav.goto('keys=1');
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000);
  await nav.expectCurrent('Avocado');
  const rest = await stepFrame(page, 'Avocado');
  await page.keyboard.press('ArrowRight');
  const frames = [{ t: 0, ...rest }];
  for (let t = 16; t <= 320; t += 16) frames.push({ t, ...(await stepFrame(page, 'Avocado')) });
  const last = frames[frames.length - 1]!;
  const first = frames.find((f) => Math.hypot(f.x - rest.x, f.y - rest.y) > 0);
  expect(first, 'the label moved').toBeDefined();
  const away = (after: number) => {
    const f = frames.find((x) => x.t === first!.t + after)!;
    return Math.hypot(f.x - last.x, f.y - last.y);
  };
  expect(away(112), '112 ms after the first moving frame').toBeLessThan(0.25);
  expect(away(96), '96 ms after the first moving frame').toBeGreaterThan(0.7);
});
