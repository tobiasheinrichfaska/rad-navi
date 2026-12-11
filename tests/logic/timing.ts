// Timing helper for tests that guard against super-linear (ReDoS-like) runtime.
// A test never compares a time with a tight limit or with the time on another input size: both
// are unstable when several runs share a machine (audit wave 47: ratio checks failed in 8 of 24
// loaded runs although the code is linear). It only checks that a run does not hang, with a limit
// about 300 times the normal time; the inputs are sized so that a quadratic run takes minutes.
import { expect } from 'vitest';

/** Upper limit for one call: protects against endless loops and catastrophic backtracking. */
export const HANG_MS = 30000;

/** Runs `run` once and fails only when it takes longer than `HANG_MS`. */
export function expectNoHang(run: () => void, label = ''): void {
  const t = performance.now();
  run();
  expect(performance.now() - t, `${label} hangs`).toBeLessThan(HANG_MS);
}
