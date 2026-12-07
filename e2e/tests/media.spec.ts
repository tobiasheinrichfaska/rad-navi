import { expect, test, type Nav } from './fixtures.ts';

declare global {
  interface Window {
    __seen: { sheet?: number; wheel?: number };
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

/**
 * Starts timing in the page: when the page sheet / the wheel (re)appears, the time since the last
 * pointerup / popstate.
 */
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

async function watchTransitions(nav: Nav): Promise<void> {
  await nav.page.evaluate(() => {
    window.__seen = {};
    let from = 0;
    const mark = () => (from = performance.now());
    window.addEventListener('pointerup', mark, true);
    window.addEventListener('popstate', mark, true);
    new MutationObserver(() => {
      const sheet = !!document.querySelector('[data-sheet="light"]');
      const wheel = !!document.querySelector('svg.rn-wheel');
      if (sheet && window.__seen.sheet === undefined) {
        window.__seen.sheet = performance.now() - from;
      }
      if (wheel && window.__seen.sheet !== undefined && window.__seen.wheel === undefined) {
        window.__seen.wheel = performance.now() - from;
      }
    }).observe(document.body, { childList: true, subtree: true });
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
  await nav.page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())), 50),
      ),
  );
}

test.describe('reduced motion', () => {
  test('opening and closing a page happen without animation', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await countAnimateCalls(nav);
    await nav.goto();
    await watchTransitions(nav);
    await nav.tapCurrent();
    await nav.expectOpen(true);
    expect(await page.evaluate(() => window.__animateCalls)).toBe(0);
    expect(await page.evaluate(() => window.__seen.sheet)).toBeLessThan(200);
    await page.goBack();
    await expect(nav.wheel).toBeVisible();
    expect(await page.evaluate(() => window.__seen.wheel)).toBeLessThan(200);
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
    expect(await page.evaluate(() => window.__seen.sheet)).toBeGreaterThanOrEqual(240);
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
    expect(await page.evaluate(() => window.__seen.sheet)).toBeLessThan(200);
  });

  test('a hub assigned by a tap does not flash', async ({ nav, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav.goto();
    const g = await nav.gearCentre('bottom');
    await page.mouse.click(g.x, g.y);
    await expect(nav.hub('bottom')).toHaveAttribute('aria-label', 'Shortcut to Avocado');
    await expect(page.locator('g[data-drop]')).toHaveCount(0);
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
