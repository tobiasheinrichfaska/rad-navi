// Timing helpers for tests that guard against super-linear (ReDoS-like) runtime.
// Wall-clock limits of a few seconds are unstable when several test runs share a machine, so a
// test never compares a time with a tight limit. It checks (a) that a run does not hang, with a
// limit about 300 times the normal time, and (b) that the time grows about linearly with the
// input: a run on 16 times the input may take at most 100 times as long (linear: 16, quadratic: 256,
// and a loaded machine may blur the ratio by a factor of 2 to 3, which the margin takes).
// The ratio uses the fastest of several runs on both sizes, so a pause by a busy machine does not
// count.
import { expect } from 'vitest';

/** Upper limit for one call: protects against endless loops and catastrophic backtracking. */
export const HANG_MS = 30000;

/** Fastest of `reps` runs in ms; stops early once one run took longer than `HANG_MS`. */
export function fastest(run: () => void, reps = 5): number {
  let best = Infinity;
  for (let i = 0; i < reps; i += 1) {
    const t = performance.now();
    run();
    best = Math.min(best, performance.now() - t);
    if (best > HANG_MS) break;
  }
  return best;
}

/**
 * `run(n)` works on an input of size n. Fails when it hangs on the large input or when its time
 * grows faster than linearly (ratio above 100 for 16 times the size, checked once the large run
 * takes more than 20 ms, below that the clock resolution and the start-up dominate).
 */
export function expectLinear(run: (n: number) => void, small: number, label = ''): void {
  const large = small * 16;
  run(small); // warm-up
  const tSmall = fastest(() => run(small));
  const tLarge = fastest(() => run(large));
  expect(tLarge, `${label} hangs on ${large}`).toBeLessThan(HANG_MS);
  if (tLarge > 20) {
    expect(tLarge / Math.max(tSmall, 0.5), `${label} grows faster than linear`).toBeLessThan(100);
  }
}

/** Runs `run` once and fails only when it takes longer than `HANG_MS`. */
export function expectNoHang(run: () => void, label = ''): void {
  const t = performance.now();
  run();
  expect(performance.now() - t, `${label} hangs`).toBeLessThan(HANG_MS);
}
