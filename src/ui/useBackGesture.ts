// The system's back (Android's back gesture or button, a swipe in the iPhone app, the browser's Back) while a page of
// the wheel is open: one level back, not out of the app. The history holds one entry of ours for the open page and one for
// every view open inside it (innerLevels), added when they open. So one step back takes one entry and closes one level,
// the view opened last first and the page last.
//
// A level closed in the app goes back in the history only with the page, to the entry below ours. A view leaves its entry
// (`spare`) for the next one that opens: a step back is asynchronous and would undo what the app does in the same click
// (a route change, `?tab=2`) or what an iframe has loaded. So a step back can land on or among spare entries; it closes
// the level opened last all the same, or undoes what the app or a link has added above it (`stepsToUndo`).
//
// All of it is one comparison (`balance`): how many entries there should be (`page` and the open views) and how many are
// in use (`own`). No step begins while one of ours is under way (`target`): until its popstate the browser stands on the
// old entry.
//
// Chromium's Back button skips every entry of the document, and so leaves the app, once an entry was added without an
// input of the user (`isTouch`) since the last step back. So after one an entry that is missing (a view that opened, or
// refused to close, by the step itself) waits for the next input (`untouched`); until then a step back takes the entry
// below, and closes the view opened last all the same. Only when none of ours is left one is added at once: a step back
// would leave the app without it as well. So does the entry of a page that `canLeave` keeps open.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { closeInnerLevels, onLevels, openLevels } from './innerLevels.ts';
import {
  browserNavigation,
  depthNow,
  depthOf,
  isStep,
  isTouch,
  onTop,
  keyBelow,
  keyUnder,
  stateAt,
  stepsToUndo,
  type NavigationLike,
  type OwnEntry,
} from './backEntry.ts';

/** The browser renders the document ahead of a visit (prerendering; Chromium): it may never be shown. */
const isPrerendering = (): boolean =>
  typeof document !== 'undefined' &&
  (document as Document & { prerendering?: boolean }).prerendering === true;

/** Calls `change` when the visit begins. A document that is shown is never prerendered again. */
function onVisit(change: () => void): () => void {
  if (!isPrerendering()) return () => {};
  document.addEventListener('prerenderingchange', change);
  return () => document.removeEventListener('prerenderingchange', change);
}

/** Is the document still waiting for its visit? Renders again when the visit begins. */
export const usePrerendering = (): boolean =>
  useSyncExternalStore(onVisit, isPrerendering, () => false);

/** The events that can be an input of the user (`isTouch`); listened to before the app, which may stop them. */
const TOUCHES = ['pointerdown', 'pointerup', 'click', 'keydown'];

/** How long the browser calls the user active after an input. */
const ACTIVE_MS = 5000;

/** Was there an input within that time, also in an iframe of the page? */
const isActive = (): boolean => navigator.userActivation?.isActive === true;

export function useBackGesture(
  open: string | null,
  back: () => void,
  /**
   * Asks whether the page may close; gets the closing as `go`. Without it (the default) the page
   * closes at once. The page's entry is added again before the question, so a "no" (or a pending
   * answer) leaves the page with an entry; a "yes" closes it like any closing in the app, which
   * takes that entry away. The views inside the page are not asked about.
   */
  guard?: (go: () => void) => void,
): void {
  // While it prerenders, the browser takes a `pushState` for a `replaceState`: a page open from the start would have no
  // entry of its own, and Back or Esc would leave the app. So until the visit begins no page counts as open here; the
  // one that is open then gets its entry.
  const page = usePrerendering() ? null : open;
  const track = useRef({
    page: null as string | null,
    /** Our entries at and below the one where the history stands, or is about to arrive, from the bottom up. */
    own: [] as OwnEntry[],
    /** A step back of ours is under way, to the entry with this key (undefined: the browser cannot tell). */
    target: undefined as { key: string | undefined } | undefined,
    /** The user has gone a step back or forward and not touched the page since. */
    untouched: false,
    /** From this time on, an activation that the browser tells of is newer than that step. */
    settled: 0,
    listening: false,
  }).current;
  const { own } = track;
  const current = useRef(back);
  const guarding = useRef(guard);
  // A layout effect, not a passive one: `back` and `guard` close over the open page, so they are renewed
  // when the render is committed, not a frame later. A popstate between the commit and the passive
  // effects would otherwise ask the guard about the page that was open before.
  useLayoutEffect(() => {
    current.current = back;
    guarding.current = guard;
  });

  /** Adds an entry. */
  const push = () => {
    const onOwn = onTop(own, browserNavigation());
    history.pushState(stateAt(own.length + 1, history.state), '');
    own.push({
      key: keyBelow(browserNavigation()),
      href: location.href,
      onOwn,
      place: history.length,
    });
  };
  /** Our entries whose level is open; the others have stayed when a view was closed in the app. */
  const inUse = () => own.filter((e) => !e.spare);
  /** The user has gone a step back or forward. */
  const stepped = () => {
    track.untouched = true;
    track.settled = performance.now() + (isActive() ? ACTIVE_MS : 0);
  };
  /** One step back to the entry with this key; without the Navigation API that many entries back. */
  const goBack = (nav: NavigationLike | undefined, key: string | undefined, steps: number) => {
    const target = (track.target = { key });
    // its popstate ends the step (`onBack`); this does when that found nobody (hidden meanwhile) or never comes (the app
    // has cancelled the step, or the entry is gone: a Back while hidden went below it)
    const over = () =>
      setTimeout(() => {
        if (track.target !== target) return;
        track.target = undefined;
        balance();
      });
    if (nav) {
      const { committed, finished } = nav.traverseTo(key!);
      committed.then(over, over);
      finished.catch(() => {});
    } else {
      window.addEventListener('popstate', over, { once: true });
      history.go(-steps);
    }
  };
  /** Gives the open page and every view open inside it an entry; without a page takes all of them away. */
  const balance = () => {
    if (!track.listening || track.target) return;
    const wanted = track.page === null ? 0 : 1 + openLevels();
    const nav = browserNavigation();
    if (wanted === 0) {
      if (own.length === 0) return;
      // to the entry below the lowest one, over all that the app or a link has added since
      const [lowest, ...others] = own.splice(0);
      return goBack(nav, keyUnder(nav, lowest!.key), 1 + others.length);
    }
    // an entry of ours that has survived (a reload, a step forward) is taken over with those below it
    const survived = depthOf(history.state);
    for (let i = own.length; i < survived; i++)
      own.push({ key: keyBelow(nav, survived - 1 - i), href: location.href, onOwn: i > 0 });
    // a touch inside an iframe of the page sends no event here
    if (isActive() && performance.now() >= track.settled) track.untouched = false;
    let used = inUse().length;
    for (; used > wanted; used--) inUse().at(-1)!.spare = true;
    for (; used < wanted; used++) {
      let i = onTop(own, nav) ? own.length - 1 : -1;
      while (own[i]?.onOwn && own[i - 1]?.spare) i--;
      if (own[i]?.spare) own[i]!.spare = false;
      else if (track.untouched && own.length > 0) return;
      else push();
    }
  };

  useEffect(() => {
    // Set up again with a page open (React 19.2 `<Activity mode="hidden">` cleans the effects up and runs them again on
    // show; the state stays): a Back that came while nobody listened took entries away without anyone noticing. They are
    // added again (`balance`), so the next Back closes a level and Esc does not leave the app. Only the Navigation API can
    // tell an entry that is gone from one whose state the app replaced (a router's `replaceState`), so without it nothing
    // is added (a second entry would be worse than the missed one); nor on another url (the app went elsewhere).
    track.listening = true;
    if (browserNavigation()) {
      const at = depthNow(own, location.href, history.state, browserNavigation());
      if (at < own.length && own[at]!.href === location.href) {
        own.length = at;
        stepped();
      }
    }
    const onBack = (e: Event) => {
      const nav = browserNavigation();
      const { target } = track;
      if (target && (!nav || keyBelow(nav) === target.key)) {
        track.target = undefined;
        return balance();
      }
      const at = depthNow(own, location.href, history.state, nav);
      // (some routers dispatch a popstate of their own)
      if (e.isTrusted && (at < own.length || isStep(nav, history.state))) stepped();
      if (target) return; // a step of the user's that was faster: ours is still on its way
      if (at >= own.length) return balance(); // a step inside the page: a fragment link or an entry of the app's
      // each entry in use closes its level
      let levels = own.slice(at).filter((e) => !e.spare).length;
      // Only spare ones have gone, and none was missing: what the app or a link has added above the level opened last is
      // undone first, or else that level closes. A step back always does something.
      const more = levels === 0 && inUse().length > openLevels() ? stepsToUndo(own, at, nav) : 0;
      own.length = more > 0 ? at - more + 1 : at;
      if (more > 0) return goBack(nav, keyBelow(nav, more), more);
      levels ||= 1;
      queueMicrotask(balance); // once the views have closed, or have not
      if (levels <= closeInnerLevels(levels)) return;
      const ask = guarding.current;
      if (ask) {
        if (at === 0) push();
        ask(() => current.current());
        return;
      }
      track.page = null; // it closes now, whenever React renders it
      current.current();
    };
    const onTouch = (e: Event) => {
      if (!isTouch(e)) return;
      track.untouched = false;
      // Alt+Left, Cmd+[, the keyboard's own Back or Forward key: the step itself is on its way, an entry added now could come
      // before or after it
      const { altKey, metaKey, key } = e as KeyboardEvent;
      if (!altKey && !metaKey && key !== 'BrowserBack' && key !== 'BrowserForward') balance();
    };
    // the changes of one commit together: a view replaced by another one changes nothing
    const off = onLevels(() => queueMicrotask(balance));
    window.addEventListener('popstate', onBack);
    for (const type of TOUCHES) window.addEventListener(type, onTouch, true);
    return () => {
      track.listening = false;
      off();
      window.removeEventListener('popstate', onBack);
      for (const type of TOUCHES) window.removeEventListener(type, onTouch, true);
    };
  }, []);
  useEffect(() => {
    track.page = page;
    balance();
  }, [page]);
}
