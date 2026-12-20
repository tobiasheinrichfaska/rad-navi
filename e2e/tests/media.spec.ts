import { expect, test, touchDrag, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __transitionStates: number;
    __animateCalls: number;
  }
}

/** Luminance (0..1) of the computed background colour of an element. */
async function lightness(nav: Nav): Promise<number> {
  return nav.frame.evaluate((el) => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(el).backgroundColor);
    if (!m) throw new Error('no colour');
    return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
  });
}

/** Counts calls of `element.animate` (the fade-in of a page): deterministic, unlike sampling running animations. */
async function countAnimateCalls(nav: Nav): Promise<void> {
  await nav.page.addInitScript(() => {
    window.__animateCalls = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args: Parameters<Element['animate']>) {
      window.__animateCalls++;
      return original.apply(this, args);
    };
  });
}

/**
 * Counts the states of the DOM in which a transition shows: the wheel is there but no piece is the
 * marked (bold) one, which only holds while a page grows out of or shrinks into its piece. With
 * reduced motion there is no such state; without it there is one at least: the first frame of the
 * animation is rendered before the last one. A count of states, not a time, so the load of the
 * machine cannot change it.
 */
async function watchTransitions(nav: Nav): Promise<void> {
  await nav.page.evaluate(() => {
    window.__transitionStates = 0;
    new MutationObserver(() => {
      const wheel = !!document.querySelector('svg.rn-wheel');
      const marked = !!document.querySelector(
        'svg g[role="button"]:not([data-hub]) text[font-weight="700"]',
      );
      if (wheel && !marked) window.__transitionStates++;
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
}

/**
 * Switches reduced motion while the app runs and waits until the page has taken it over: the media
 * query's change event fired, then React flushed the state it set (a macro task) and painted.
 */
async function switchReducedMotion(nav: Nav, value: 'reduce' | 'no-preference'): Promise<void> {
  // register the listener first, so the change cannot be missed
  await nav.page.evaluate(() => {
    (window as unknown as { __mediaChanged: Promise<void> }).__mediaChanged = new Promise<void>(
      (resolve) =>
        matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => resolve(), {
          once: true,
        }),
    );
  });
  await nav.page.emulateMedia({ reducedMotion: value });
  await nav.page.evaluate(
    () => (window as unknown as { __mediaChanged: Promise<void> }).__mediaChanged,
  );
  // React's own listener ran first (it was registered at mount) and queued its render as a task; a
  // message posted now runs after that task, then two frames paint what it rendered
  await nav.page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        channel.port2.postMessage(0);
      }),
  );
}

/**
 * How many animation frames out of the next `frames` show a different position of the wheels (the
 * `transform` attributes inside the svg) than the frame before. A wheel that runs on or glides changes in
 * about every frame; one that is put at its place at once changes in one frame at most. It counts frames,
 * not milliseconds, so a slow machine cannot change the verdict of the original.
 */
async function changedFrames(nav: Nav, frames = 40): Promise<number> {
  return nav.page.evaluate(
    (n) =>
      new Promise<number>((resolve) => {
        const look = () =>
          [...document.querySelectorAll('svg [transform]')]
            .map((el) => el.getAttribute('transform'))
            .join('|');
        let last = look();
        let changed = 0;
        let i = 0;
        const step = () => {
          const now = look();
          if (now !== last) changed++;
          last = now;
          if (++i >= n) resolve(changed);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frames,
  );
}

test.describe('reduced motion', () => {
  // wave 84 (`position.ts`, `coast`): `if (reducedMotion)` as `if (false)` made a flick run on and glide with the
  // preference set (39 of 40 frames moved); the documented behaviour is that everything is immediate.
  // The control shows that the counter does see the wheel move when the preference is not set.
  test('a flick with the mouse does not run on: the wheel changes in at most 2 of the next 40 frames', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX - 100, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 100, y, { steps: 8 });
    await page.mouse.up();
    expect(await changedFrames(nav)).toBeLessThanOrEqual(2);
  });

  test('the same flick without the preference moves the wheel (control)', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await nav.goto();
    await nav.settled();
    const g = await nav.geometry();
    const y = g.contactY - 100;
    await page.mouse.move(g.midX - 100, y);
    await page.mouse.down();
    await page.mouse.move(g.midX + 100, y, { steps: 8 });
    await page.mouse.up();
    // at least one frame: how many depends on the load (the run-on and the glide are counted in milliseconds),
    // the test only shows that the counter can see a moving wheel. It does NOT show that the run-on itself
    // runs: a glide to the snapped place (`coast` replaced by `glide(snap(now.current), 200)`) moves it too, and
    // telling the two apart would need a frame count or a distance that depends on the speed of the flick,
    // i.e. on the timestamps of the events (wave 85: looked at, not made deterministic, so left as it is). A
    // control for the finger's flick was tried too: it saw no moving frame in 1 of 20 runs under load, so it was dropped.
    expect(await changedFrames(nav)).toBeGreaterThan(0);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });

    test('a flick with the finger does not run on: the wheel changes in at most 2 of the next 40 frames', async ({
      nav,
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await nav.goto();
      await nav.settled();
      const g = await nav.geometry();
      const y = g.contactY - 100;
      await touchDrag(page, { x: g.midX - 100, y }, { x: g.midX + 100, y }, { steps: 6 });
      expect(await changedFrames(nav)).toBeLessThanOrEqual(2);
    });
  });

  test('opening and closing a page happen without animation', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await countAnimateCalls(nav);
    await nav.goto();
    await watchTransitions(nav);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await page.evaluate(() => window.__animateCalls)).toBe(0);
    expect(await page.evaluate(() => window.__transitionStates)).toBe(0);
    await nav.entryReady();
    await page.goBack();
    await nav.settled();
    expect(await page.evaluate(() => window.__transitionStates)).toBe(0);
  });

  test('the same without the preference: the page grows in and fades in (control)', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await countAnimateCalls(nav);
    await nav.goto();
    await watchTransitions(nav);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await page.evaluate(() => window.__transitionStates)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__animateCalls)).toBeGreaterThan(0);
  });

  test('switching the preference while the app runs is taken over', async ({ nav, page }) => {
    await countAnimateCalls(nav);
    await nav.goto();
    await switchReducedMotion(nav, 'reduce');
    await watchTransitions(nav);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await page.evaluate(() => window.__animateCalls)).toBe(0);
    expect(await page.evaluate(() => window.__transitionStates)).toBe(0);
  });

  test('a hub assigned by a tap does not flash', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto();
    const g = await nav.gearCentre('bottom');
    await page.evaluate(() => {
      const seen: boolean[] = [];
      (window as unknown as { __lit: boolean[] }).__lit = seen;
      const check = () => {
        const lit = !!document.querySelector('g[data-drop="bottom"][data-lit]');
        if (seen[seen.length - 1] !== lit) seen.push(lit);
      };
      check();
      new MutationObserver(check).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });
    await page.mouse.click(g.x, g.y);
    await expect(nav.hub('bottom')).toHaveAttribute(
      'aria-label',
      'Shortcut to Avocado (lower hub)',
    );
    // the lit state is recorded from the first mutation on (a `toHaveCount(0)` would pass at once and
    // miss a flash of 500 ms): with reduced motion it is never lit
    expect(await page.evaluate(() => (window as unknown as { __lit: boolean[] }).__lit)).toEqual([
      false,
    ]);
  });
});

test.describe('dark mode', () => {
  test('the background follows the colour scheme, also when it changes while running', async ({
    nav,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await nav.goto();
    expect(await lightness(nav)).toBeGreaterThan(0.85);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => lightness(nav)).toBeLessThan(0.25);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => lightness(nav)).toBeGreaterThan(0.85);
  });

  test('a real page stays on its light sheet in dark mode', async ({ nav, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await nav.goto();
    expect(await lightness(nav)).toBeLessThan(0.25);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    const sheet = await nav.sheet.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color };
    });
    expect(sheet.bg).toBe('rgb(255, 255, 255)');
    expect(sheet.color).toBe('rgb(29, 35, 42)'); // dark text on it, readable
  });
});

// `<Activity mode="hidden">` cleans the media listeners up: a change during the hide fires no event.
// After the show the wheel must read the current value again (harness option `activity=1`).
test.describe('hidden in an <Activity>', () => {
  const setHidden = (page: Page, hidden: boolean) =>
    page.evaluate((h) => window.__app.setHidden(h), hidden);

  test('a colour scheme change while hidden shows after the show', async ({ nav, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await nav.goto('activity=1');
    expect(await lightness(nav)).toBeGreaterThan(0.85);
    await setHidden(page, true);
    await page.emulateMedia({ colorScheme: 'dark' });
    await nav.quiet(5);
    await setHidden(page, false);
    await expect.poll(() => lightness(nav)).toBeLessThan(0.25);
    // and the other way round
    await setHidden(page, true);
    await page.emulateMedia({ colorScheme: 'light' });
    await nav.quiet(5);
    await setHidden(page, false);
    await expect.poll(() => lightness(nav)).toBeGreaterThan(0.85);
  });

  test('reduced motion set while hidden is taken over after the show', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await countAnimateCalls(nav);
    await nav.goto('activity=1');
    await setHidden(page, true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.quiet(5);
    await setHidden(page, false);
    await nav.quiet(5);
    await watchTransitions(nav);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await page.evaluate(() => window.__animateCalls)).toBe(0);
    expect(await page.evaluate(() => window.__transitionStates)).toBe(0);
  });
});
