// The glide of the wheel while a page opens (wave 74): `openPage` in `WheelNav.tsx` glides the page to the
// contact by the shortest way, `k + Math.round((now - k) / n) * n` (n pages in the ring). The end state is the
// same whichever representative of `k` it aims at (the wheel is a circle), so a wrong formula was only
// visible DURING the 260 ms of the opening: the label of the page flew almost a full turn round instead of
// gliding the few pages to the contact. These tests sample the page's label every animation frame while it opens
// (harness option `big=1`: 6 areas of 40 pages, 240 in all, so "a few pages" and "a whole turn" are far apart)
// and check the way it travelled: as long as the distance between the wheel and the page, in one direction.
import { expect, test, type Nav } from './fixtures.ts';

interface Sample {
  t: number;
  x: number;
  y: number;
}

/** Samples the label position of the piece named `name` on every frame until `stop` is called. */
async function startSampling(nav: Nav, name: string): Promise<() => Promise<Sample[]>> {
  await nav.page.evaluate((prefix) => {
    const w = window as unknown as { __glide: Sample[]; __glideOn: boolean };
    w.__glide = [];
    w.__glideOn = true;
    const step = () => {
      if (!w.__glideOn) return;
      const text = document.querySelector(
        `svg g[role="button"][aria-label^="${prefix}"]:not([data-hub]) text`,
      );
      if (text) {
        w.__glide.push({
          t: performance.now(),
          x: Number(text.getAttribute('x')),
          y: Number(text.getAttribute('y')),
        });
      }
      requestAnimationFrame(step);
    };
    step();
  }, name);
  return () =>
    nav.page.evaluate(() => {
      const w = window as unknown as { __glide: Sample[]; __glideOn: boolean };
      w.__glideOn = false;
      return w.__glide;
    });
}

/** The way the label travelled, in pages: the sum of the steps, the net step and the steps themselves. */
function travelled(samples: Sample[], pages: number) {
  const width = (2 * Math.PI) / pages;
  const angles = samples.map((s) => Math.atan2(s.x, -s.y));
  const steps: number[] = [];
  for (let i = 1; i < angles.length; i++) {
    let d = (angles[i] as number) - (angles[i - 1] as number);
    d = ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; // the shorter way
    steps.push(d / width);
  }
  return {
    total: steps.reduce((sum, d) => sum + Math.abs(d), 0),
    net: steps.reduce((sum, d) => sum + d, 0),
    steps,
  };
}

test.describe('the glide while a page opens takes the short way', () => {
  const cases = [
    // the page is 3 pages ahead of where the wheel stands (the mutants `Math.floor`, `now + k` and `/ n` → `* n`)
    { start: 'g3/p100', tap: 'P103', pages: 3, title: 'three pages ahead' },
    // 3 pages behind
    { start: 'g3/p100', tap: 'P097', pages: 3, title: 'three pages behind' },
    // across the end of the ring: from the last page to the second one is 2 pages on, not 238 back (the
    // mutants `Math.floor` and `k + Math.round` → `k - Math.round`)
    { start: 'g6/p239', tap: 'P001', pages: 2, title: 'two pages on across the end of the ring' },
  ];

  for (const c of cases) {
    test(`${c.title}: ${c.start} to ${c.tap}`, async ({ nav, page }) => {
      // Wave 75: on a machine with almost no CPU left (one core, busy loops) the browser may draw no frame, or only
      // one at the start, in the 260 ms of the opening, and there is nothing to measure. A run counts
      // when the frames show a movement and the last of them is at least 130 ms after the first
      // moving one (the ease-out has then covered 87 % of the way); otherwise the same steps are
      // repeated, up to three times. The third run is judged whatever it shows: a wrong glide is never
      // let through by repeating (a wrong glide is wrong in every run), and nothing is skipped.
      let samples: Sample[] = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        await nav.goto(`big=1&start=${c.start}`);
        await nav.expectOpen(true);
        await page.goBack(); // the wheel view again, standing on the page that was open
        await nav.expectOpen(false);
        await nav.expectCurrent(`P${c.start.slice(-3)}`);
        await nav.settled();
        const stop = await startSampling(nav, c.tap);
        await nav.piece(c.tap).focus();
        await page.keyboard.press('Enter');
        await nav.expectOpen(true);
        samples = await stop();
        const first = samples[0];
        const moving = first ? samples.find((s) => s.x !== first.x || s.y !== first.y) : undefined;
        const last = samples[samples.length - 1];
        if (moving && last && last.t - moving.t >= 130) break;
      }
      expect(samples.length).toBeGreaterThanOrEqual(3);
      const { total, net, steps } = travelled(samples, 240);
      // never more than the distance (the last frame before the page opens is a little short of it)
      expect(total).toBeLessThanOrEqual(c.pages + 0.05);
      expect(total).toBeGreaterThan(c.pages / 2); // it did move
      // one direction all the way: no step against the net direction
      const direction = Math.sign(net);
      expect(steps.every((d) => d * direction >= -0.01)).toBe(true);
      await expect(nav.sheet).toContainText(`Page ${c.tap}`);
    });
  }
});
