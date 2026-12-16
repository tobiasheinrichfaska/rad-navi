// How long the short glides last (wave 75): `position.glide(target, 140)` for a mouse-wheel notch and for an
// arrow key in `WheelNav.tsx`. The end state is the same whatever the duration, so only the frames in
// between show a duration of 1400 ms instead of 140 ms. Wave 96: the clock is the test's own (`page.clock`,
// paused, then stepped by one frame of 16 ms at a time, the React commit awaited after each step), so the
// glide runs on exactly the frames the test lets it have, whatever the machine does. (Before, the frames
// were recorded with `performance.now()` inside a real `requestAnimationFrame` callback: that time is later
// than the frame's own timestamp, which is what the glide counts, so under CPU load a late callback was
// read as "200 ms after the first moving frame" while the glide was still on its way: 5 of 8 red at one
// core with three busy loops.) The question is the same as before: a frame 200 ms or more after the first
// moving frame must already stand on the final place (140 ms glide: yes; a glide of 290 ms or more is still
// on its way then, 1400 ms is about half way). Mutants `glide(target, 290)`, 400, 600 and 1400 are red.
import { expect, finger, stepFrame, test, touchDrag, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

interface Frame {
  t: number;
  x: number;
  y: number;
}

const FRAME_MS = 16;
const AVOCADO = 'Avocado';

test.describe('a short glide is over within 200 ms of its first moving frame', () => {
  for (const how of ['a mouse-wheel notch', 'an arrow key'] as const) {
    test(how, async ({ nav, page }) => {
      await page.clock.install({ time: 0 });
      await nav.goto('keys=1');
      // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.clock.runFor(3000); // the first layout and its transitions are over
      await nav.expectCurrent('Avocado');
      const rest = await stepFrame(page, AVOCADO);
      expect(await stepFrame(page, AVOCADO)).toEqual(rest); // it stands still
      if (how === 'an arrow key') {
        await page.keyboard.press('ArrowRight');
      } else {
        const g = await nav.geometry();
        await page.mouse.move(g.midX + 100, g.contactY - 100);
        await page.mouse.wheel(0, 100); // right half, down: one page back
      }
      // the frames of the next 600 ms, one by one: `t` is the clock's own time since the key or the notch
      const frames: Frame[] = [{ t: 0, ...rest }];
      for (let t = FRAME_MS; t <= 600; t += FRAME_MS)
        frames.push({ t, ...(await stepFrame(page, AVOCADO)) });
      const first = frames.find((f) => Math.hypot(f.x - rest.x, f.y - rest.y) > 0);
      expect(first, 'the label moved').toBeDefined();
      const last = frames[frames.length - 1] as Frame;
      const late = frames.filter((f) => f.t >= (first as Frame).t + 200);
      expect(late.length).toBeGreaterThan(10);
      for (const f of late) {
        expect(Math.hypot(f.x - last.x, f.y - last.y)).toBeLessThan(0.5);
      }
      // and it did move (the first frames differ from the end)
      expect(Math.hypot(rest.x - last.x, rest.y - last.y)).toBeGreaterThan(5);
    });
  }
});

// Wave 77: the settle glide of 160 ms, in the three places of `position.ts` that call `glide(snap, 160)` after
// a hold of a wheel: the end of a flick's run-on (`coast`: the speed has run out), the lift of a touch on a
// turn zone that moved nothing (it settles a wheel that was running on), and the lift of a drag that rests.
// A wrong 1600 (a tenth of the speed) survived every test, as the end state is the same.
//
// What a test may rely on is only the frames' own timestamps (the glide is a function of them): the anchor is
// the first frame after the lift (`up`), recorded in the page on every frame, and
//   - for the touch and the rested drag the glide begins on that very frame, so a frame 160 ms later (plus the
//     longest gap between two frames seen, three times, and 60 ms for rounding) must stand on the final place;
//   - for the flick the run-on first has to run out: the speed falls by `exp(-0.004 * ms)` from at most `vMax`
//     to below the stop speed 0.0004 pages/ms, `tStar` = ln(vMax / 0.0004) / 0.004 after the first frame at
//     the latest (a slower flick runs out sooner), and then the glide begins on the next frame.
// A run counts only if it can tell: the glide has to cover at least 20 px (else even 1600 ms would be near
// the end) and no gap between frames above 100 ms (a machine with no CPU left); otherwise the steps are
// repeated, up to five times, and the last run is judged as it is, so load cannot turn a test red (nothing is
// skipped). The clock is the frames', never a timer: `touchDrag` options only make a touch longer.
interface Sample {
  t: number;
  x: number;
  y: number;
}
interface Recording {
  frames: Sample[];
  /** For every touchend: the number of frames recorded before it (the next frame is the first one after). */
  ups: number[];
}

const PAGES_IN_WHEEL = 12; // the harness' fixed tree: 4 + 4 + 3 pages and the container piece
/** Most that a flick can run on before the speed is below the stop speed, in ms (`vMax` = 0.015 rad/ms). */
const T_STAR = Math.log((0.015 * PAGES_IN_WHEEL) / (2 * Math.PI) / 0.0004) / 0.004;

async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __rec: Recording };
    const rec: Recording = { frames: [], ups: [] };
    w.__rec = rec;
    document.addEventListener('touchend', () => rec.ups.push(rec.frames.length), true);
    const step = () => {
      const text = document.querySelector(
        'svg g[role="button"][aria-label^="Avocado"]:not([data-hub]) text',
      );
      if (text) {
        rec.frames.push({
          t: performance.now(),
          x: Number(text.getAttribute('x')),
          y: Number(text.getAttribute('y')),
        });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Waits until a frame `ms` after the first frame following the lift number `which` has been recorded. */
async function framesAfterUp(page: Page, which: number, ms: number): Promise<Recording> {
  await page.waitForFunction(
    ([n, after]) => {
      const rec = (window as unknown as { __rec: Recording }).__rec;
      const i = rec.ups[n as number];
      if (i === undefined) return false;
      const first = rec.frames[i];
      const last = rec.frames[rec.frames.length - 1];
      return first !== undefined && last !== undefined && last.t >= first.t + (after as number);
    },
    [which, ms],
  );
  return page.evaluate(() => (window as unknown as { __rec: Recording }).__rec);
}

const dist = (a: Sample, b: Sample) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Judges one run: the frames from the first one after lift `which`, `beginsAfter` ms later the glide begins
 * at the latest (0 for a touch, `T_STAR` for the run-on), `before` is the frame index that stands for the place
 * the wheel was at when the glide began. Returns whether the run could tell, and the verdict.
 */
function judge(rec: Recording, which: number, beginsAfter: number, before: number) {
  const first = rec.ups[which] as number;
  const anchor = rec.frames[first] as Sample;
  const frames = rec.frames.slice(first);
  let maxGap = 0;
  for (let i = 1; i < frames.length; i++)
    maxGap = Math.max(maxGap, (frames[i] as Sample).t - (frames[i - 1] as Sample).t);
  const last = frames[frames.length - 1] as Sample;
  const from = rec.frames[before] as Sample;
  const covered = dist(from, last);
  const judgedFrom = anchor.t + beginsAfter + 160 + 3 * maxGap + 60;
  const late = frames.filter((f) => f.t >= judgedFrom);
  const standing = late.every((f) => dist(f, last) < 0.5);
  return { tells: covered >= 20 && maxGap <= 100 && late.length > 0, standing, covered, maxGap };
}

/** Repeats a run up to five times until it can tell; the verdict of the last one counts. */
async function judged(run: (attempt: number) => Promise<ReturnType<typeof judge>>) {
  let result = { ...(await run(0)), attempts: 1 };
  for (let attempt = 1; attempt < 5 && !result.tells; attempt++)
    result = { ...(await run(attempt)), attempts: attempt + 1 };
  return result;
}

/** A quick drag of the upper wheel that is let go while moving (the run-on). */
async function flick(nav: Nav, page: Page, attempt: number): Promise<void> {
  const g = await nav.geometry();
  const y = g.contactY - 100 - attempt * 7;
  await touchDrag(page, { x: g.midX - 100 - attempt * 5, y }, { x: g.midX + 100, y }, { steps: 6 });
}

test.describe('the settle glide after a hold lasts 160 ms', () => {
  test('the end of a flick: the speed has run out, the wheel settles in 160 ms', async ({
    nav,
    page,
  }) => {
    const result = await judged(async (attempt) => {
      await nav.goto();
      await nav.settled();
      expect(await nav.wheel.locator('g[role="button"]:not([data-hub])').count()).toBe(
        3 + PAGES_IN_WHEEL,
      ); // areas and pages, so the run-on limit above is the one of this tree
      await record(page);
      await flick(nav, page, attempt);
      const rec = await framesAfterUp(page, 0, T_STAR + 160 + 600);
      const first = rec.ups[0] as number;
      const anchor = rec.frames[first] as Sample;
      // the place at 100 ms before the latest end of the run-on: the speed is then at most a pixel a frame
      let before = first;
      for (let i = first; i < rec.frames.length; i++) {
        if ((rec.frames[i] as Sample).t <= anchor.t + T_STAR - 100) before = i;
      }
      return judge(rec, 0, T_STAR, before);
    });
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });

  test('a touch on a turn zone that moves nothing settles a running wheel in 160 ms', async ({
    nav,
    page,
  }) => {
    const result = await judged(async (attempt) => {
      await nav.goto();
      await nav.settled();
      await record(page);
      await flick(nav, page, attempt); // the wheel runs on ...
      const g = await nav.geometry();
      const f = await finger(page);
      // ... a touch on the upper wheel stops it where it is: inside the ring of its pieces (`rTop * 0.42`, the
      // `innerTop` of `WheelNav.tsx`) and outside the hub, so the zone is a turn zone and not a piece or a hub
      const rTop = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-top-r')));
      expect(rTop * 0.42).toBeGreaterThan(g.top_.hubR + 20);
      await f.down({ x: g.midX, y: g.top_.y + (g.top_.hubR + rTop * 0.42) / 2 });
      await nav.quiet(6);
      await f.up(); // no move: the wheel settles on the nearest page
      await f.done();
      const rec = await framesAfterUp(page, 1, 160 + 600);
      return judge(rec, 1, 0, (rec.ups[1] as number) - 1);
    });
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });

  test('the lift of a drag that rests on the way settles in 160 ms', async ({ nav, page }) => {
    const result = await judged(async (attempt) => {
      await nav.goto();
      await nav.settled();
      await record(page);
      const g = await nav.geometry();
      const y = g.contactY - 100;
      // about 0.4 to 0.7 of a page, then the finger rests: nothing is thrown, the wheel settles
      await touchDrag(
        page,
        { x: g.midX, y },
        { x: g.midX + 55 + attempt * 6, y },
        { steps: 8, restFrames: 20 },
      );
      const rec = await framesAfterUp(page, 0, 160 + 600);
      return judge(rec, 0, 0, (rec.ups[0] as number) - 1);
    });
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });
});
