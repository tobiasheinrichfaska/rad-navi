// The glide of the wheel while a page opens (wave 74): `openPage` in `WheelNav.tsx` glides the page to the
// contact by the shortest way, `k + Math.round((now - k) / n) * n` (n pages in the ring). The end state is the
// same whichever representative of `k` it aims at (the wheel is a circle), so a wrong formula was only
// visible DURING the 260 ms of the opening: the label of the page flew almost a full turn round instead of
// gliding the few pages to the contact. These tests sample the page's label every animation frame while it opens
// (harness option `big=1`: 6 areas of 40 pages, 240 in all, so "a few pages" and "a whole turn" are far apart)
// and check the way it travelled: as long as the distance between the wheel and the page, in one direction.
// Wave 96: the clock is the test's own (`page.clock`, paused, one frame of 16 ms per step, see `stepFrame`), so
// the opening always has its frames: before, the frames were sampled in real time and a loaded machine (one
// core, busy loops) drew none or one in the 260 ms, so the test needed a retry loop on the wall clock, which
// ran out once in the load run (total 0).
import { expect, stepFrame, test } from './fixtures.ts';

interface Sample {
  x: number;
  y: number;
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
      await page.clock.install({ time: 0 });
      await nav.goto(`big=1&start=${c.start}`);
      // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000);
      await nav.expectOpen(true);
      await page.goBack(); // the wheel view again, standing on the page that was open
      await page.clock.runFor(3000);
      await nav.expectOpen(false);
      await nav.expectCurrent(`P${c.start.slice(-3)}`);
      const label = `svg g[role="button"][aria-label^="${c.tap}"]:not([data-hub]) text`;
      const read = () =>
        page.locator(label).evaluate((t) => ({
          x: Number(t.getAttribute('x')),
          y: Number(t.getAttribute('y')),
        }));
      await nav.piece(c.tap).focus();
      const samples: Sample[] = [await read()]; // the page's label at rest
      await page.keyboard.press('Enter');
      // frame by frame until the page is open (the opening takes 260 ms: 17 frames; 60 are room enough)
      for (let i = 0; i < 60 && !(await nav.isOpen()); i++) {
        const at = await stepFrame(page, c.tap);
        if (Number.isFinite(at.x) && Number.isFinite(at.y)) samples.push(at); // none once the page is open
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
