/** Pixels of mouse-wheel travel that turn the wheels by one page (a usual notch is 100). */
export const PIXELS_PER_PAGE = 100;

const LINE_PIXELS = 34; // 3 lines (a notch in Firefox) just reach one page
/** Most pages one event may turn, whatever its delta says (a synthetic 1e300 must not break the position). */
export const MAX_STEPS_PER_EVENT = 100;
const PAGE_PIXELS = 800; // one screen; clamped to one page of the wheels per event, see `wheelSteps`

/**
 * Adds a wheel event's travel to what is left over from before and returns the whole pages to turn
 * (positive = forward) and the rest. Fine touchpad deltas add up; a mouse notch (an event of 100 px or more, e.g. 120) is its whole pages
 * and drops the leftover. One notch is one page: an event in page mode (`deltaMode` 2, a "scroll one
 * screen" step) is one page at most, whatever its delta says; any other event turns at most `MAX_STEPS_PER_EVENT` pages.
 * `mode` is `WheelEvent.deltaMode` (0 pixels, 1 lines, 2 pages).
 */
export function wheelSteps(
  rest: number,
  delta: number,
  mode: number,
): { readonly steps: number; readonly rest: number } {
  // page mode: at most one page per event (a delta of 1 screen would be 8 pages of the wheel)
  const raw = delta * (mode === 1 ? LINE_PIXELS : mode === 2 ? PAGE_PIXELS : 1);
  if (!Number.isFinite(rest)) rest = 0;
  if (!Number.isFinite(raw)) return { steps: 0, rest };
  const limit = mode === 2 ? PIXELS_PER_PAGE : MAX_STEPS_PER_EVENT * PIXELS_PER_PAGE;
  const pixels = Math.max(-limit, Math.min(limit, raw));
  // an event of a whole notch or more (any size: 100, 120 ...) stands alone: whole pages, no leftover,
  // so a 120 px notch never drifts; only smaller touchpad deltas add up
  if (Math.abs(pixels) >= PIXELS_PER_PAGE) {
    return { steps: Math.trunc(pixels / PIXELS_PER_PAGE) + 0, rest: 0 };
  }
  // a change of direction drops the leftover of the other direction
  const sum = (Math.sign(rest) === -Math.sign(pixels) ? 0 : rest) + pixels;
  const steps = Math.trunc(sum / PIXELS_PER_PAGE) + 0; // + 0: no negative zero
  return { steps, rest: sum - steps * PIXELS_PER_PAGE };
}

/** A pause between wheel events longer than this (ms) drops the leftover travel. */
export const WHEEL_PAUSE_MS = 400;

/**
 * The leftover travel (px) to carry into the next wheel event: the previous rest, or 0 after a
 * pause. `prev.seen` is the time of the previous wheel event (any event, not only one that turned),
 * `t` that of the current one, so slow touchpad deltas keep adding up.
 */
export function restAfter(
  prev: { readonly rest: number; readonly seen: number },
  t: number,
): number {
  return t - prev.seen > WHEEL_PAUSE_MS ? 0 : prev.rest;
}

/** Pointer closer than this (px, on either side) to a wheel's vertical middle line turns nothing. */
export const DEAD_ZONE = 6;

/**
 * The visual turn (radians, clockwise positive) of a wheel for `steps` notches forward, the mouse
 * wheel laid on from above: scrolling down on the right half turns it anticlockwise, on the left
 * half clockwise. `dx` is the pointer's distance right of the wheel's centre; `pageAngle` the turn
 * of one notch. Zero on the middle line.
 */
export function turnAngle(steps: number, dx: number, pageAngle: number): number {
  if (steps === 0 || Math.abs(dx) < DEAD_ZONE) return 0;
  return -Math.sign(dx) * steps * pageAngle;
}

/**
 * Does the wheel under the pointer take this wheel event (the page behind must not scroll along)?
 * Yes for every event with a vertical travel off the middle line, also when it only adds to the
 * leftover of a touchpad and turns nothing yet. No for `deltaY` 0 (or a non-finite one) and in the
 * dead zone around the middle line: those stay the page's. Zoom and sideways events are decided
 * before (`wheelIsZoom`, `wheelIsSideways`).
 */
export function wheelIsTaken(deltaY: number, dx: number): boolean {
  return Number.isFinite(deltaY) && deltaY !== 0 && Math.abs(dx) >= DEAD_ZONE;
}

/**
 * Wheel events with Ctrl or Meta held are the browser's zoom (also a touchpad pinch, which arrives
 * as Ctrl+wheel): the wheel navigation must neither turn on them nor block them.
 */
export function wheelIsZoom(e: { readonly ctrlKey: boolean; readonly metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey;
}

/**
 * A mostly horizontal wheel event (a touchpad's sideways swipe, often with a small vertical rest, or
 * Shift+wheel): it belongs to the page or the browser (sideways scrolling, the history swipe), so it
 * neither turns a wheel nor adds its small `deltaY` to the leftover. A diagonal one counts as vertical.
 * With Shift held (`shiftKey`) every event is sideways, whatever its deltas: Chromium on Linux and
 * Windows reports Shift+wheel as `deltaX` 0 and `deltaY` 120, only the browser turns it into a
 * sideways scroll afterwards.
 */
export function wheelIsSideways(e: {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly shiftKey?: boolean | undefined;
}): boolean {
  return e.shiftKey === true || Math.abs(e.deltaX) > Math.abs(e.deltaY);
}

/**
 * Notches closer together than this (ms) follow each other quickly (`followsQuickly`). `WheelNav` does not ask it:
 * its notches and arrow keys add up for as long as nothing else moves the wheel, however slowly it is drawn.
 */
export const QUICK_MS = 250;

/** The time of the previous notch before the first one: no earlier notch, so the first one is never "quick". */
export const NO_NOTCH_YET = -Infinity;

/**
 * Does a notch at time `t` follow the previous one (at `at`) quickly? With `NO_NOTCH_YET` it never
 * does. A plain 0 would count a notch within 250 ms of the page load as a follow-up and start from
 * a target that was never set.
 */
export function followsQuickly(at: number, t: number): boolean {
  return t - at < QUICK_MS;
}
