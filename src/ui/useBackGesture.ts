// The system's back (Android's back gesture or button, a swipe in the iPhone app, the browser's Back) while a page of
// the wheel is open: one level back, not out of the app. The history holds one entry of ours for the open page and one for
// every view open inside it (innerLevels), added when they open. So one step back takes one entry and closes one level,
// the view opened last first and the page last; closing a level in the app takes its entry away again.
//
// All of it is one comparison (`balance`): how many entries there should be (`page` and the open views) and how many there
// are (`own`). Too few: one is added; too many: one `history.go` back. No step begins while one of ours is under way
// (`target`): it is asynchronous, and until its popstate the browser stands on the old entry.
//
// Chromium's Back button skips every entry of the document, and so leaves the app, once an entry was added without the
// user having touched the page since the last step back. So after one an entry that is missing (a view that opened, or
// refused to close, by the step itself) waits for the next click or key (`untouched`); until then a step back takes
// the entry below, and closes the view opened last all the same. Only when none of ours is left one is added at once:
// a step back would leave the app without it as well. So does the entry of a page that `canLeave` keeps open.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { closeInnerLevels, onLevels, openLevels } from './innerLevels.ts';
import {
  browserNavigation,
  depthNow,
  depthOf,
  indexNow,
  keyBelow,
  stateAt,
  stepsAfter,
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
    /** A step back of ours is under way, to this place (NaN: the browser cannot tell the place). */
    target: undefined as number | undefined,
    /** The user has gone a step back and not touched the page since. */
    untouched: false,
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
    const onOwn = depthOf(history.state) > 0;
    history.pushState(stateAt(own.length + 1), '');
    own.push({ key: keyBelow(browserNavigation()), href: location.href, onOwn });
  };
  /** Brings our entries to their number: one for the open page and one for every view open inside it. */
  const balance = () => {
    if (!track.listening || track.target !== undefined) return;
    const wanted = track.page === null ? 0 : 1 + openLevels();
    const nav = browserNavigation();
    if (own.length < wanted) {
      // an entry of ours that has survived (a reload, a step forward) is taken over with those below it
      const survived = depthOf(history.state);
      for (let i = own.length; i < survived; i++)
        own.push({ key: keyBelow(nav, survived - 1 - i), href: location.href, onOwn: i > 0 });
    }
    while (own.length < wanted && !(track.untouched && own.length > 0)) push();
    if (own.length <= wanted) return;
    // to the entry below the lowest one that goes, over all that the app or a fragment link has added since
    const after = stepsAfter(nav, own[wanted]!.key);
    const steps = after === undefined ? own.length - wanted : after + 1;
    own.length = wanted;
    if (steps <= 0) return; // the history stands below it already (a Back while hidden)
    track.target = (indexNow(nav) ?? NaN) - steps;
    history.go(-steps);
  };

  useEffect(() => {
    // Set up again with a page open (React 19.2 `<Activity mode="hidden">` cleans the effects up and runs them again on
    // show; the state stays): a Back that came while nobody listened took entries away without anyone noticing. They are
    // added again (`balance`), so the next Back closes a level and Esc does not leave the app. Only the Navigation API can
    // tell an entry that is gone from one whose state the app replaced (a router's `replaceState`), so without it nothing
    // is added (a second entry would be worse than the missed one); nor on another url (the app went elsewhere).
    track.listening = true;
    const nav = browserNavigation();
    // our own step back may have arrived unnoticed as well, or (StrictMode) not at all yet
    if (nav && indexNow(nav)! <= Number(track.target)) track.target = undefined;
    if (nav) {
      const at = depthNow(own, location.href, history.state, nav);
      if (at < own.length && own[at]!.href === location.href) {
        own.length = at;
        track.untouched = true;
      }
    }
    const onBack = () => {
      const nav = browserNavigation();
      if (indexNow(nav)! > track.target!) return; // a step of the user's that was faster: ours is still on its way
      const ours = track.target !== undefined;
      track.target = undefined;
      const at = depthNow(own, location.href, history.state, nav);
      const steps = own.length - at;
      if (steps <= 0) {
        // our own step back, or a fragment navigation inside the page: a link adds an entry, but a step back off that of
        // a link leads onto one of ours again
        if (!ours && depthOf(history.state) > 0) track.untouched = true;
        return balance();
      }
      own.length = at;
      track.untouched = true;
      queueMicrotask(balance); // once the views have closed, or have not
      const views = closeInnerLevels(steps);
      if (steps <= views) return;
      const ask = guarding.current;
      if (ask) {
        push();
        ask(() => current.current());
        return;
      }
      track.page = null; // it closes now, whenever React renders it
      current.current();
    };
    const onTouch = (e: Event) => {
      if ((e as KeyboardEvent).key === 'Escape') return; // Esc does not count for the browser
      track.untouched = false;
      balance();
    };
    // the changes of one commit together: a view replaced by another one changes nothing
    const off = onLevels(() => queueMicrotask(balance));
    window.addEventListener('popstate', onBack);
    window.addEventListener('click', onTouch, true);
    window.addEventListener('keydown', onTouch, true);
    return () => {
      track.listening = false;
      off();
      window.removeEventListener('popstate', onBack);
      window.removeEventListener('click', onTouch, true);
      window.removeEventListener('keydown', onTouch, true);
    };
  }, []);
  useEffect(() => {
    track.page = page;
    balance();
  }, [page]);
}
