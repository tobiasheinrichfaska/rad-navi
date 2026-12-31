// Wave 84: nothing of the wheel is left running after it unmounts or while it works (`WheelNav.tsx`). The mutants
// `window.clearInterval(clock)` and `observer.disconnect()` in the cleanups as `void 0` survived tsc, vitest and
// every other e2e test. The counts are of objects (timers with the minute period, live observers), not of times.
import { expect, test } from './fixtures.ts';

declare global {
  interface Window {
    __minuteTimers: number;
    __liveObservers: number;
    __zoomListeners: number;
  }
}

test.describe('no leaked observers or timers', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__minuteTimers = 0;
      window.__liveObservers = 0;
      window.__zoomListeners = 0;
      const view = window.visualViewport!;
      const [on, off] = [view.addEventListener.bind(view), view.removeEventListener.bind(view)];
      const listeners = new Set<unknown>();
      const counted =
        (call: typeof on, what: 'add' | 'delete') => (type: string, listener: EventListener) => {
          call(type, listener);
          listeners[what](listener);
          window.__zoomListeners = listeners.size;
        };
      view.addEventListener = counted(on, 'add') as typeof on;
      view.removeEventListener = counted(off, 'delete') as typeof off;
      const ids = new Set<number>();
      const set = window.setInterval.bind(window);
      const clear = window.clearInterval.bind(window);
      window.setInterval = ((fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
        const id = set(fn, ms, ...rest);
        if (ms === 60000) {
          ids.add(id);
          window.__minuteTimers = ids.size;
        }
        return id;
      }) as typeof window.setInterval;
      window.clearInterval = ((id?: number) => {
        if (id !== undefined) ids.delete(id);
        window.__minuteTimers = ids.size;
        clear(id);
      }) as typeof window.clearInterval;
      const Original = window.ResizeObserver;
      window.ResizeObserver = class extends Original {
        private alive = false;
        override observe(target: Element, options?: ResizeObserverOptions) {
          if (!this.alive) {
            this.alive = true;
            window.__liveObservers++;
          }
          super.observe(target, options);
        }
        override disconnect() {
          if (this.alive) {
            this.alive = false;
            window.__liveObservers--;
          }
          super.disconnect();
        }
      };
    });
  });

  test('the minute tick of the jump target ends with the unmount', async ({ nav, page }) => {
    await nav.goto('jump=b/b2');
    expect(await page.evaluate(() => window.__minuteTimers)).toBe(1);
    await page.evaluate(() => window.__unmount());
    expect(await page.evaluate(() => window.__minuteTimers)).toBe(0);
  });

  test('no jump target, no minute tick', async ({ nav, page }) => {
    await nav.goto();
    expect(await page.evaluate(() => window.__minuteTimers)).toBe(0);
  });

  test('one size observer while the wheel runs, also after pages open and close, none after the unmount', async ({
    nav,
    page,
  }) => {
    await nav.goto();
    expect(await page.evaluate(() => window.__liveObservers)).toBe(1);
    for (let i = 0; i < 3; i++) {
      await nav.tapCurrent();
      await nav.expectOpen(true);
      await nav.entryReady();
      await page.goBack();
      await nav.settled();
    }
    expect(await page.evaluate(() => window.__liveObservers)).toBe(1);
    await page.evaluate(() => window.__unmount());
    expect(await page.evaluate(() => window.__liveObservers)).toBe(0);
  });

  // Wave 212: an open page follows the zoom, for `overscroll-behavior`.
  test('one listener for the zoom on an open page, also after the next page, none on the wheel', async ({
    nav,
    page,
  }) => {
    await nav.goto('start=a/a1');
    await nav.entryReady();
    const listeners = () => page.evaluate(() => window.__zoomListeners);
    expect(await listeners()).toBe(1);
    await page.getByRole('button', { name: /^Next page: / }).click();
    await nav.quiet();
    expect(await listeners()).toBe(1);
    await page.goBack();
    await nav.settled();
    expect(await listeners()).toBe(0);
  });
});
