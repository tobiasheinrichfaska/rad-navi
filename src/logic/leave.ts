// The "may I leave?" check (`WheelNavProps.canLeave`) as a pure state machine: no DOM, no React.
// One request at a time; a second one while an answer is awaited is dropped. A "no", a thrown error
// and a rejected promise all mean: stay. The check never touches the wheels' own lock.

/** What is about to change: the open page and where it goes (a node id), or `null` = back to the wheel. */
export interface LeaveChange {
  /** The id of the open page (nothing is asked when no page is open, so there is always one). */
  readonly from: string;
  /** The node that comes next (a page, or a container whose ring opens); `null` = back to the wheel. */
  readonly to: string | null;
}

/** The app's check: `true` leaves, anything else stays. May answer later (a dialog). */
export type CanLeave = (change: LeaveChange) => boolean | Promise<boolean>;

/**
 * What `request` did: `passed` (the change ran now: no check, or an immediate yes), `stayed` (an
 * immediate no or an error), `waiting` (the app answers later), `dropped` (another answer is awaited).
 */
export type LeaveOutcome = 'passed' | 'stayed' | 'waiting' | 'dropped';

export interface LeaveGate {
  /**
   * Asks `canLeave` whether the change may happen and calls `proceed` if so. Without a check, or
   * with no page open (`from` null: the caller has no page to leave), it proceeds at once. An answer that arrives later only counts
   * while the gate is connected and `stillValid()` holds (the same page is open, nothing else is
   * running); otherwise it is ignored.
   */
  request(
    canLeave: CanLeave | undefined,
    change: { readonly from: string | null; readonly to: string | null },
    proceed: () => void,
    stillValid?: () => boolean,
  ): LeaveOutcome;
  /** An answer is awaited now. */
  readonly pending: boolean;
  /**
   * The way changed without the gate (a forced `navigateTo` left the page, or any other change of the
   * path): an awaited answer is stale. It is forgotten (when it comes, it is ignored) and the gate is
   * free again, so the next question about the new page is asked and not dropped.
   */
  invalidate(): void;
  /**
   * The component is mounted (or shown again): answers count. Returns the function that disconnects
   * (unmount, or hidden in `<Activity>`). Disconnecting keeps an awaited question: an answer that
   * comes while disconnected waits and is applied at the next `connect` (if the way did not change
   * meanwhile); after an unmount there is no next `connect`, so it is never applied.
   */
  connect(): () => void;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

export function createLeaveGate(): LeaveGate {
  let waiting = false;
  let connected = true;
  // a "yes" that came while disconnected (hidden): applied when the gate is connected again
  let parked: (() => void) | undefined;
  // a number per request: an answer of an older one (after a disconnect and reconnect) is stale
  let serial = 0;
  return {
    get pending() {
      return waiting;
    },
    invalidate() {
      waiting = false;
      parked = undefined;
      serial++;
    },
    connect() {
      connected = true;
      const late = parked;
      parked = undefined;
      late?.();
      return () => {
        connected = false;
      };
    },
    request(canLeave, change, proceed, stillValid) {
      const from = change.from;
      parked = undefined; // a new request: an older answer that waits for the show is obsolete
      if (!canLeave || from === null) {
        proceed();
        return 'passed';
      }
      if (waiting) return 'dropped';
      let answer: unknown;
      try {
        answer = canLeave({ from, to: change.to });
      } catch {
        return 'stayed';
      }
      if (!isPromiseLike(answer)) {
        if (answer !== true) return 'stayed';
        proceed();
        return 'passed';
      }
      waiting = true;
      const mine = ++serial;
      const done = (yes: boolean) => {
        if (mine !== serial) return; // the way changed meanwhile: ignore
        waiting = false;
        if (!yes) return;
        if (!connected) {
          // hidden (or unmounted: then no `connect` follows and this never runs)
          parked = () => {
            if (stillValid?.() ?? true) proceed();
          };
          return;
        }
        if (stillValid?.() ?? true) proceed();
      };
      try {
        answer.then(
          (v) => done(v === true),
          () => done(false),
        );
      } catch {
        done(false); // a broken thenable: stay
      }
      return 'waiting';
    },
  };
}
