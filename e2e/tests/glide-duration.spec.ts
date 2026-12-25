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
// on its way then, 1400 ms is about half way). Mutants `glide(target, 290)`, 400, 600 and 1400 are red. Wave 98 added the lower
// bound for both (the frame 80 ms after the first moving one is not on the final place yet): the mutants 70 and 1 are red too.
import { expect, finger, stepFrame, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

interface Frame {
  t: number;
  x: number;
  y: number;
}

const FRAME_MS = 16;
const AVOCADO = 'Avocado';
const TARGET_AREA = 'Gamma';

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
      // Wave 98, the lower bound: 80 ms after the first moving frame (that frame is 16 ms into the glide, so this one is 96 ms into a
      // glide of 140 ms: (1 - 96/140)^3, about 3 per cent of the way left, about 4 px here) it is not there yet. A glide of 70 ms or less (a
      // mutant `glide(target, 70)` of the notch survived every test) stands on the final place by then.
      const early = frames.find((f) => f.t === (first as Frame).t + 80) as Frame;
      expect(
        Math.hypot(early.x - last.x, early.y - last.y),
        `${how}: still on its way`,
      ).toBeGreaterThan(1);
      // Wave 129 (A-B2 c): the upper side was pinned (the label stands on the final place 200 ms after the first moving
      // frame, 154 ms or more is red by `mouse-wheel.spec.ts`), the lower side not: `glide(target, 126)` survived the
      // whole suite. The ease-out is deterministic on the paused clock: the share of the way still to go
      // (distance to the final place over the distance at rest) 16, 32 and 48 ms after the first moving frame is
      // 0.463, 0.287 and 0.162 for 140 ms (126 ms: 0.419, 0.240, 0.121; 133: 0.442, 0.264, 0.141; 147: 0.483, 0.309,
      // 0.182; 154: 0.502, 0.330, 0.202), so a band of 0.005 (`toBeCloseTo(…, 2)`) tells 133 and 147 from 140 (a tolerance of about 2 ms).
      const total = Math.hypot(rest.x - last.x, rest.y - last.y);
      const firstAt = frames.indexOf(first as Frame);
      for (const [after, share] of [
        [1, 0.4632],
        [2, 0.2868],
        [3, 0.1618],
      ] as const) {
        const f = frames[firstAt + after] as Frame;
        expect(
          Math.hypot(f.x - last.x, f.y - last.y) / total,
          `${how}: ${after * FRAME_MS} ms after the first moving frame`,
        ).toBeCloseTo(share, 2);
      }
    });
  }
});

// Wave 77: the settle glide of 160 ms, in the three places of `position.ts` that call `glide(snap, 160)` after
// a hold of a wheel: the end of a flick's run-on (`coast`: the speed has run out), the lift of a touch on a
// turn zone that moved nothing (it settles a wheel that was running on), and the lift of a drag that rests.
// (Wave 109: `position.ts` has six such calls, lines 261 `coast`, 357 `end` of `useGrip`, 440 the lift on a turn zone,
// 453 the lift of a drag that rests, 461 `onPointerCancel`, 468 `onLostPointerCapture`; measured with 80 and 320 in
// place of 160, all twelve mutants are red. The three tests below cover those of this comment, 453 with 80 only
// by the rested-drag test of wave 107 at the end of this file; the other calls are pinned by `npm test`.)
// A wrong 1600 (a tenth of the speed) survived every test, as the end state is the same.
//
// Wave 97: on the paused `page.clock` like the short glides above (before: frames recorded in a real
// `requestAnimationFrame` loop and judged by their own timestamps, up to five attempts when a run could not
// tell; under one core with three busy loops two runs of the three tests hit the 30 s timeout of the test
// inside `waitForFunction`, as the frames that the wait needed came slowly). Now the frames that the verdict
// needs are read one 16 ms frame at a time (`stepFrame`), the rest of the run is one `runFor` (reading every
// frame of a 1.8 s run-on costs 115 round trips: too slow on that machine, too), so a run has as many frames
// as the test lets it have and no wait that depends on the machine. The page's event time stamps (`event.timeStamp`) follow that clock too (all
// events between two clock steps carry the same stamp; checked in Chromium), so the speed of a flick, which
// the page reads from them, is made by the test: `drag` lets the clock run `stepMs` before every move.
//   - for the touch and the rested drag the glide begins on the first frame after the lift, so a frame 160 ms
//     later (plus one frame) must stand on the final place;
//   - for the flick the run-on first has to run out: the speed falls by `exp(-0.004 * ms)` from at most `vMax`
//     to below the stop speed 0.0004 pages/ms, `tStar` = ln(vMax / 0.0004) / 0.004 after the first frame at
//     the latest (a slower flick runs out sooner), and then the glide begins on the next frame.
// A run has to be able to tell (the glide covers at least 20 px, else even 1600 ms would be near the end); with
// the frames fixed that is a fact of the test and not of the machine, so the test says so and does not repeat.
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

interface Run extends Recording {
  /** The clock's own time since the start of the run, ms (what the frames' `t` is made of). */
  now: number;
  /** `n` frames of 16 ms, the label read after each of them. */
  step: (n: number) => Promise<void>;
  /** `ms` of clock without reading the label: the frames in between run, the test does not look at them. */
  skip: (ms: number) => Promise<void>;
  /** Where the label stands now, without a frame (the clock does not move): what a drag has made of it. */
  mark: () => Promise<void>;
}

/** The page on a paused clock at rest on Avocado, and a recording of what the test reads from it. */
async function paused(nav: Nav, page: Page): Promise<Run> {
  await page.clock.install({ time: 0 });
  await nav.goto();
  // relative to the clock as it stands: under CPU load the page may already be past 1000 ms ("Cannot fast-forward to the past")
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.clock.runFor(3000); // the first layout and its transitions are over
  await nav.expectCurrent(AVOCADO);
  const run: Run = {
    frames: [],
    ups: [],
    now: 0,
    // Reading the label costs two round trips to the page, which a loaded machine pays slowly: a test that
    // read every frame of a 1.8 s run-on (115 frames) ran into its 30 s timeout under one core with three
    // busy loops. So only the frames that the verdict needs are read (a dozen at the end of each run, the
    // rest is skipped); the clock is the same either way.
    step: async (n) => {
      for (let i = 0; i < n; i++) {
        run.now += FRAME_MS;
        run.frames.push({ t: run.now, ...(await stepFrame(page, AVOCADO)) });
      }
    },
    skip: async (ms) => {
      await page.clock.runFor(ms);
      run.now += ms;
    },
    mark: async () => {
      run.frames.push({ t: run.now, ...(await stepFrame(page, AVOCADO, 0)) });
    },
  };
  return run;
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
  const last = frames[frames.length - 1] as Sample;
  const from = rec.frames[before] as Sample;
  const covered = dist(from, last);
  const judgedFrom = anchor.t + beginsAfter + 160 + FRAME_MS;
  const late = frames.filter((f) => f.t >= judgedFrom);
  const standing = late.every((f) => dist(f, last) < 0.5);
  return { tells: covered >= 20 && late.length > 10, standing, covered, late: late.length };
}

/**
 * A straight finger drag on the paused clock: the clock runs `stepMs` before every move (and `restMs` before the
 * lift), which is the only time the page's events have, so the speed that the page reads is `distance / (steps *
 * stepMs)` on every machine. (The frames that the clock fires in between are not recorded; `stepFrame` only
 * runs the clock when it is called.)
 */
async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  { steps, stepMs, restMs = 0 }: { steps: number; stepMs: number; restMs?: number },
): Promise<void> {
  const f = await finger(page);
  await f.down(from);
  for (let i = 1; i <= steps; i++) {
    await page.clock.runFor(stepMs);
    await f.move({
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
  }
  if (restMs > 0) await page.clock.runFor(restMs);
  await f.up();
  await f.done();
}

/** A quick drag of the upper wheel that is let go while moving (the run-on): 200 px in 12 ms. */
async function flick(nav: Nav, page: Page): Promise<void> {
  const g = await nav.geometry();
  const y = g.contactY - 100;
  await drag(page, { x: g.midX - 100, y }, { x: g.midX + 100, y }, { steps: 6, stepMs: 2 });
}

/**
 * Reads what the verdict needs after a lift: the first frame after it (the anchor, `step(1)`), a dozen frames from
 * `afterMs` after the anchor on and, when `beforeMs` is given, the place that long after the anchor, read without a
 * frame of its own (the index in `run.frames` is returned).
 */
async function readAfterLift(
  run: Run,
  afterMs: number,
  beforeMs?: number,
): Promise<number | undefined> {
  run.ups.push(run.frames.length);
  await run.step(1);
  const anchor = run.now;
  let before: number | undefined;
  if (beforeMs !== undefined) {
    await run.skip(Math.floor(beforeMs / FRAME_MS) * FRAME_MS);
    await run.mark();
    before = run.frames.length - 1;
  }
  await run.skip(Math.ceil((afterMs - (run.now - anchor)) / FRAME_MS) * FRAME_MS - FRAME_MS);
  await run.step(14);
  return before;
}

test.describe('the settle glide after a hold lasts 160 ms', () => {
  test('the end of a flick: the speed has run out, the wheel settles in 160 ms', async ({
    nav,
    page,
  }) => {
    const run = await paused(nav, page);
    expect(await nav.wheel.locator('g[role="button"]:not([data-hub])').count()).toBe(
      3 + PAGES_IN_WHEEL,
    ); // areas and pages, so the run-on limit above is the one of this tree
    await flick(nav, page);
    // the place at 100 ms before the latest end of the run-on: the speed is then at most a pixel a frame
    const begins = T_STAR + 2 * FRAME_MS; // the frame that sees the speed at 0, and the next one, which begins the glide
    const before = await readAfterLift(run, begins + 160 + FRAME_MS, T_STAR - 100);
    const result = judge(run, 0, begins, before as number);
    expect(result.tells, JSON.stringify(result)).toBe(true);
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });

  test('a touch on a turn zone that moves nothing settles a running wheel in 160 ms', async ({
    nav,
    page,
  }) => {
    const run = await paused(nav, page);
    await flick(nav, page); // the wheel runs on ...
    await run.skip(96);
    const g = await nav.geometry();
    const f = await finger(page);
    // ... a touch on the upper wheel stops it where it is: inside the ring of its pieces (`rTop * 0.42`, the
    // `innerTop` of `WheelNav.tsx`) and outside the hub, so the zone is a turn zone and not a piece or a hub
    const rTop = await nav.wheel.evaluate((svg) => Number(svg.getAttribute('data-top-r')));
    expect(rTop * 0.42).toBeGreaterThan(g.top_.hubR + 20);
    await f.down({ x: g.midX, y: g.top_.y + (g.top_.hubR + rTop * 0.42) / 2 });
    await run.skip(96);
    await run.mark(); // where the touch stopped it
    await f.up(); // no move: the wheel settles on the nearest page
    await f.done();
    const stopped = run.frames.length - 1;
    await readAfterLift(run, 160 + FRAME_MS);
    const result = judge(run, 0, 0, stopped);
    expect(result.tells, JSON.stringify(result)).toBe(true);
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });

  test('the lift of a drag that rests on the way settles in 160 ms', async ({ nav, page }) => {
    const run = await paused(nav, page);
    const g = await nav.geometry();
    const y = g.contactY - 100;
    // about 0.4 to 0.7 of a page in 8 steps of 16 ms, then the finger rests for 200 ms (more than the 100 ms
    // window of the speed): nothing is thrown, the wheel settles
    await drag(
      page,
      { x: g.midX, y },
      { x: g.midX + 55, y },
      { steps: 8, stepMs: 16, restMs: 200 },
    );
    await run.mark();
    const before = run.frames.length - 1;
    await readAfterLift(run, 160 + FRAME_MS);
    const result = judge(run, 0, 0, before);
    expect(result.tells, JSON.stringify(result)).toBe(true);
    expect(result.standing, JSON.stringify(result)).toBe(true);
  });
});

// Wave 107, the default glide of 200 ms (`glide = (target, ms = 200)` in `position.ts`: a tap on an area piece, the
// back step to an area, `goTo` and the other calls without a duration). The mutants `ms = 100` and `ms = 400` survived
// vitest and the whole e2e suite: `glide-duration` only looked at the 140 ms glides and the 160 ms settle. A tap on an
// area piece (`tap` of the lower wheel in `WheelNav.tsx`) turns both wheels to that area with the default duration.
// On the paused `page.clock`, frame by frame: the frame 80 ms after the first moving one still has a share of the way
// left (the first moving frame is 16 ms into the glide, so the frame 80 ms later is 96 ms in: the glide of 200 ms has
// (1 - 96/200)^3 = about 14 per cent left there, a glide of 100 ms none), and a frame 260 ms after the first moving one
// (288 ms in) stands on the final place (a glide of 400 ms has (1 - 288/400)^3 = about 2.2 per cent left, which is more than
// the 0.5 px that the test allows on a way of over 40 px). (Wave 107 said about 12 and about 4 per cent: wrong, see wave 108.)
test.describe('the default glide lasts 200 ms', () => {
  test('a tap on an area piece: still on its way after 80 ms, there after 260 ms', async ({
    nav,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await nav.goto();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectCurrent(AVOCADO);
    const rest = await stepFrame(page, AVOCADO);
    expect(await stepFrame(page, AVOCADO)).toEqual(rest); // it stands still
    await nav.clickPiece(TARGET_AREA); // the tap: pointer down and up of the page's own mouse, no clock step in between
    const frames: Sample[] = [{ t: 0, ...rest }];
    for (let t = FRAME_MS; t <= 600; t += FRAME_MS)
      frames.push({ t, ...(await stepFrame(page, AVOCADO)) });
    const first = frames.find((f) => dist(f, frames[0] as Sample) > 0) as Sample;
    expect(first, 'the label moved').toBeDefined();
    const last = frames[frames.length - 1] as Sample;
    const total = dist(frames[0] as Sample, last);
    expect(total, 'the glide has a way long enough to tell').toBeGreaterThan(40);
    // 260 ms after the first moving frame: there (a glide of 400 ms has about 2.2 per cent of the way left)
    const late = frames.filter((f) => f.t >= first.t + 260);
    expect(late.length).toBeGreaterThan(10);
    for (const f of late) expect(dist(f, last)).toBeLessThan(0.5);
    // 80 ms after it: a share of the way is left (about 14 per cent; a glide of 100 ms or less has none)
    const early = frames.find((f) => f.t === first.t + 80) as Sample;
    expect(dist(early, last) / total, 'still on its way').toBeGreaterThan(0.05);
  });
});

// Wave 108, the same duration through the other caller of the default: `goTo` in `position.ts` (`if (plan.glide)
// position.glide(t)`, 200 ms). A request from outside (`navigateTo`) for the area that is shown already turns the wheel
// to the middle of that area with a glide (`planSet(..., same, !same)` in `route.ts`). The mutants `position.glide(t, 2000)`
// and `position.glide(t, 20)` survived tsc, vitest and the whole e2e suite. The harness' `window.__app.navigate` is that request.
// The frame 80 ms after the first moving one is 96 ms into the glide: a glide of 200 ms has (1 - 96/200)^3 = about 14 per
// cent of the way left there, a glide of 20 ms none. The frame 260 ms after it is 288 ms in: a glide of 400 ms has
// (1 - 288/400)^3 = about 2.2 per cent left (more than the 0.5 px that the test allows on a way of over 40 px).
test.describe('the glide of navigateTo to the area that is shown lasts 200 ms', () => {
  test('still on its way after 80 ms, there after 260 ms', async ({ nav, page }) => {
    await page.clock.install({ time: 0 });
    await nav.goto('keys=1');
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.clock.runFor(3000);
    await nav.expectCurrent(AVOCADO);
    await page.keyboard.press('ArrowRight'); // one page away from where the area's middle is ...
    await page.clock.runFor(1000); // ... and the glide of the key is over
    const rest = await stepFrame(page, AVOCADO);
    expect(await stepFrame(page, AVOCADO)).toEqual(rest); // it stands still
    await nav.app('navigate', 'a'); // the area that is shown: the wheel glides back to its middle
    const frames: Sample[] = [{ t: 0, ...rest }];
    for (let t = FRAME_MS; t <= 600; t += FRAME_MS)
      frames.push({ t, ...(await stepFrame(page, AVOCADO)) });
    const first = frames.find((f) => dist(f, frames[0] as Sample) > 0) as Sample;
    expect(first, 'the label moved').toBeDefined();
    const last = frames[frames.length - 1] as Sample;
    const total = dist(frames[0] as Sample, last);
    expect(total, 'the glide has a way long enough to tell').toBeGreaterThan(40);
    const late = frames.filter((f) => f.t >= first.t + 260);
    expect(late.length).toBeGreaterThan(10);
    for (const f of late) expect(dist(f, last)).toBeLessThan(0.5);
    const early = frames.find((f) => f.t === first.t + 80) as Sample;
    expect(dist(early, last) / total, 'still on its way').toBeGreaterThan(0.05);
  });
});

// Wave 107, the lower bound of the settle glide after a drag that rests (`position.glide(g.wheel.snap(...), 160)` in the
// release of `useGrip`): the mutant `160` to `80` survived, as the test above only demands that the wheel stands on its
// place 160 ms plus a frame after the lift, and a glide of 80 ms does that too. 80 ms after the first frame after the lift a
// glide of 160 ms has 12.5 per cent of its way left, one of 80 ms none.
test.describe('the settle glide after a rested drag does not end early', () => {
  test('80 ms after the lift the wheel is still on its way', async ({ nav, page }) => {
    const run = await paused(nav, page);
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await drag(
      page,
      { x: g.midX, y },
      { x: g.midX + 55, y },
      { steps: 8, stepMs: 16, restMs: 200 },
    );
    await run.mark();
    const before = run.frames[run.frames.length - 1] as Sample;
    await run.step(1); // the first frame after the lift: the glide begins
    const clockAtAnchor = await page.evaluate(() => Date.now()); // the page's own clock, not the test's counter
    await run.step(5); // 80 ms later
    const early = run.frames[run.frames.length - 1] as Sample;
    expect((await page.evaluate(() => Date.now())) - clockAtAnchor).toBe(80);
    await run.skip(160 + FRAME_MS);
    await run.step(1);
    const last = run.frames[run.frames.length - 1] as Sample;
    const total = dist(before, last);
    expect(total, 'the settle has a way long enough to tell').toBeGreaterThanOrEqual(20);
    expect(dist(early, last) / total, 'still on its way').toBeGreaterThan(0.05);
  });
});
