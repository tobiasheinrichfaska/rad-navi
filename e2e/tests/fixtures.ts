// Shared helpers: the harness is served from a fake origin (no dev server), the console must stay clean.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface NavWindow {
  navigation: { currentEntry: { index: number } };
}

export const ORIGIN = 'http://harness.test';

export interface Geometry {
  /** Wheel area in client coordinates. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Where the two wheels touch (client y), the horizontal middle (client x). */
  contactY: number;
  midX: number;
  /** Gear centres (client coordinates). */
  top_: { x: number; y: number; hubR: number };
  bottom: { x: number; y: number; hubR: number };
}

export class Nav {
  /** Console errors, warnings and page errors seen so far (the fixture fails a test that has any left over). */
  readonly problems: string[] = [];
  constructor(readonly page: Page) {}

  /**
   * Takes the problems that match out of the list (a test that makes the app throw on purpose says
   * so here, with a pattern per message; what it does not name still fails the test). Returns them.
   */
  expectProblems(...patterns: RegExp[]): string[] {
    const taken: string[] = [];
    for (const pattern of patterns) {
      const at = this.problems.findIndex((p) => pattern.test(p));
      if (at < 0)
        throw new Error(
          `expected a problem matching ${String(pattern)}, saw ${JSON.stringify(this.problems)}`,
        );
      taken.push(...this.problems.splice(at, 1));
    }
    return taken;
  }

  async goto(query = ''): Promise<void> {
    await this.page.goto(`${ORIGIN}/${query ? `?${query}` : ''}`);
    await this.frame.waitFor(); // the wheel, or an open page when the app starts on one
    if (await this.isOpen()) await this.entryReady();
  }

  /**
   * Waits until the open page's history entry is in place. The page (the DOM) is committed before the
   * passive effect of `useBackGesture` pushes (or reuses) the entry and starts to listen, so a test
   * that reads `history.length` / `entryIndex` or goes back right after the page showed would race it.
   * Ready means: the current entry carries the page state (`{ radNavi: 'page' }`) AND the app has been
   * told that a page is open (`onOpenChange` runs in the same effect flush as the hook, so after that
   * the hook listens; after a reload the old entry is reused and its state alone proves nothing).
   * Only for a moment when a page is open and its entry is the current one (not while a fragment entry
   * of a hash link is current).
   */
  async entryReady(): Promise<void> {
    await expect
      .poll(() =>
        this.page.evaluate(() => {
          const state = history.state as { radNavi?: string } | null;
          const opens = window.__log.filter((l) => l.startsWith('open:'));
          const last = opens[opens.length - 1];
          return state?.radNavi === 'page' && last !== undefined && last !== 'open:null';
        }),
      )
      .toBe(true);
  }

  get wheel(): Locator {
    return this.page.locator('svg.rn-wheel');
  }
  get sheet(): Locator {
    return this.page.locator('[data-sheet="light"]');
  }
  get frame(): Locator {
    return this.page.getByRole('region', { name: 'Navigation', exact: true });
  }
  /** A piece of a ring by the start of its accessible name. */
  piece(name: string): Locator {
    return this.page.locator(`svg g[role="button"][aria-label^="${name}"]:not([data-hub])`);
  }
  hub(which: 'top' | 'bottom'): Locator {
    return this.page.locator(`svg g[data-hub="${which}"]`);
  }
  /** Calls the app hook: window.__app.<method>(...args). */
  async app<K extends 'navigate' | 'request' | 'setBadges' | 'setLeave' | 'resolve'>(
    method: K,
    ...args: Parameters<AppApi[K]>
  ): Promise<void> {
    await this.page.evaluate(
      ([m, a]) => (window.__app[m as K] as (...x: unknown[]) => void)(...(a as unknown[])),
      [method, args] as const,
    );
  }
  get storeWrites(): Promise<number> {
    return this.page.evaluate(() => window.__storeWrites);
  }
  get leaveCalls(): Promise<string[]> {
    return this.page.evaluate(() => window.__leaveCalls.slice());
  }
  get log(): Promise<string[]> {
    return this.page.evaluate(() => window.__log.slice());
  }
  get historyLength(): Promise<number> {
    return this.page.evaluate(() => history.length);
  }
  /** Position in the session history (history.length alone does not shrink on going back). */
  get entryIndex(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as NavWindow).navigation.currentEntry.index);
  }
  get href(): Promise<string> {
    return this.page.evaluate(() => location.href);
  }
  /** The page at the contact (the bold piece of the upper ring). */
  get marked(): Locator {
    return this.page.locator('svg g[role="button"]:not([data-hub]) text[font-weight="700"]');
  }
  async current(): Promise<string> {
    // no bold piece while a transition runs or a page is open
    return (await this.marked.count()) === 0
      ? ''
      : ((await this.marked.first().textContent()) ?? '');
  }
  /**
   * For a check that something does NOT happen: there is no event to wait for, so this waits for a
   * number of animation frames (a glide takes about 10, a page transition about 17, the app's slow
   * answers are awaited by their own signal). Unlike a timer it cannot run out before the page has
   * rendered, and it needs no guess in milliseconds.
   */
  async quiet(frames = 30): Promise<void> {
    await this.page.evaluate(
      (n) =>
        new Promise<void>((resolve) => {
          let i = 0;
          const step = () => (++i >= n ? resolve() : requestAnimationFrame(step));
          requestAnimationFrame(step);
        }),
      frames,
    );
  }
  /** Real time in the page (`performance.now()`, ms): for windows that are defined in milliseconds. */
  now(): Promise<number> {
    return this.page.evaluate(() => performance.now());
  }
  /**
   * Waits until `ms` of real time have passed since `since` (a value of `now()`). Unlike `quiet`,
   * which counts animation frames (a frame is 8 ms at 120 Hz, 17 ms at 60 Hz), this is a time.
   */
  async untilElapsed(since: number, ms: number): Promise<void> {
    await this.page.evaluate(
      ([t0, wait]) =>
        new Promise<void>((resolve) => {
          const step = () =>
            performance.now() - (t0 as number) >= (wait as number)
              ? resolve()
              : requestAnimationFrame(step);
          step();
        }),
      [since, ms] as const,
    );
  }
  /** Waits until the app's canLeave has answered `n` held or slow questions (see the harness). */
  async answered(n: number): Promise<void> {
    await expect.poll(() => this.page.evaluate(() => window.__leaveAnswers)).toBe(n);
  }
  /** Waits until the wheel has settled on this page. */
  async expectCurrent(name: string): Promise<void> {
    await expect.poll(() => this.current()).toBe(name);
  }

  async geometry(): Promise<Geometry> {
    return this.wheel.evaluate((svg) => {
      const r = svg.getBoundingClientRect();
      const n = (k: string) => Number(svg.getAttribute(k));
      return {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        contactY: r.top + n('data-contact'),
        midX: r.left + r.width / 2,
        top_: { x: r.left + r.width / 2, y: r.top + n('data-top-y'), hubR: n('data-hub-top-r') },
        bottom: {
          x: r.left + r.width / 2,
          y: r.top + n('data-bottom-y'),
          hubR: n('data-hub-bottom-r'),
        },
      };
    });
  }

  /** Centre of a gear in client coordinates (the gear train from hub to hub). */
  async gearCentre(
    name: 'top' | 'bottom' | 'idler' | 'compoundLarge' | 'compoundSmall',
  ): Promise<{ x: number; y: number }> {
    return this.wheel.evaluate((svg, which) => {
      const r = svg.getBoundingClientRect();
      const g = svg.querySelector(`g[data-gear="${which}"]`);
      if (!g) throw new Error(`no gear ${which}`);
      return {
        x: r.left + Number(g.getAttribute('data-x')),
        y: r.top + Number(g.getAttribute('data-y')),
      };
    }, name);
  }

  /** Press on a hub, carry the gear to a point and drop it (mouse). */
  async dragHubTo(hub: 'top' | 'bottom', to: { x: number; y: number }): Promise<void> {
    const from = await this.gearCentre(hub);
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps: 14 });
    await this.page.mouse.up();
  }

  /** Click a piece of a ring where its name is written (the middle of its field). */
  async clickPiece(name: string): Promise<void> {
    const box = await this.piece(name).locator('text').boundingBox();
    if (!box) throw new Error(`piece ${name} has no label box`);
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  /** Tap the piece of the upper ring that stands at the contact. */
  async tapCurrent(): Promise<void> {
    await this.settled();
    const g = await this.geometry();
    await this.page.mouse.click(g.midX, g.contactY - 14);
  }

  /**
   * Waits until the wheel stands still on a page: no transition, no page open (a bold piece is
   * there) and the rings and gears have not moved for 4 animation frames in a row.
   */
  async settled(): Promise<void> {
    await this.marked.first().waitFor();
    await this.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const look = () =>
            [...document.querySelectorAll('svg [transform]')]
              .map((el) => el.getAttribute('transform'))
              .join('|');
          let last = look();
          let still = 0;
          const step = () => {
            const now = look();
            still = now === last ? still + 1 : 0;
            last = now;
            if (still >= 4) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
  }

  /** Is the page sheet (an open page) shown? */
  async isOpen(): Promise<boolean> {
    return (await this.sheet.count()) > 0;
  }
  async expectOpen(open: boolean): Promise<void> {
    await expect.poll(() => this.isOpen()).toBe(open);
  }
}

/** One finger through the DevTools protocol (real touchstart/move/end and pointer events). */
export async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    at?: { x: number; y: number },
  ): Promise<unknown> =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
  return {
    down: (at: { x: number; y: number }) => send('touchStart', at),
    move: (at: { x: number; y: number }) => send('touchMove', at),
    up: () => send('touchEnd'),
    done: () => cdp.detach(),
  };
}

/**
 * A straight finger drag in equal steps. `restFrames`: animation frames the finger rests before it
 * lifts (the wheel is then not thrown, so where it settles does not depend on the speed of the drag,
 * which depends on the load of the machine). `restMs`: the same in milliseconds of real time (a swipe
 * that is too slow, wave 75; it only ever makes the touch longer, so load cannot turn it into a quick one).
 */
export async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  {
    steps = 8,
    restFrames = 0,
    restMs = 0,
  }: { steps?: number; restFrames?: number; restMs?: number } = {},
): Promise<void> {
  const f = await finger(page);
  await f.down(from);
  for (let i = 1; i <= steps; i++) {
    await f.move({
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
  }
  if (restFrames > 0) {
    await page.evaluate(
      (n) =>
        new Promise<void>((resolve) => {
          let i = 0;
          const step = () => (++i >= n ? resolve() : requestAnimationFrame(step));
          requestAnimationFrame(step);
        }),
      restFrames,
    );
  }
  if (restMs > 0)
    await page.evaluate((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)), restMs);
  await f.up();
  await f.done();
}

export const test = base.extend<{ nav: Nav }>({
  nav: async ({ page, context }, use) => {
    const dir = process.env['RAD_NAVI_E2E_BUNDLE'];
    if (!dir) throw new Error('RAD_NAVI_E2E_BUNDLE missing: the global setup did not run');
    await context.route(`${ORIGIN}/**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('.js')) {
        await route.fulfill({
          body: readFileSync(join(dir, 'main.js')),
          contentType: 'text/javascript',
        });
      } else {
        await route.fulfill({
          body: readFileSync(join(dir, 'index.html')),
          contentType: 'text/html',
        });
      }
    });
    const nav = new Nav(page);
    const problems = nav.problems;
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning')
        problems.push(`console ${m.type()}: ${m.text()}`);
    });
    await use(nav);
    expect(problems, 'no console errors, warnings or page errors').toEqual([]);
  },
});

export { expect };

/** The harness' app hooks (see e2e/harness/main.tsx). */
export interface AppApi {
  navigate: (node: string, force?: boolean) => void;
  request: (node: string, nonce: number, force?: boolean) => void;
  setBadges: (badges: Record<string, string>) => void;
  setLeave: (mode: 'yes' | 'no' | 'async-yes' | 'async-no' | 'held-yes') => void;
  resolve: () => void;
}
