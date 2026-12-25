// The system's back (Android's back gesture or button, a swipe in the iPhone app) while a page of the
// wheel is open: one level back, not out of the app. Opening a page leaves one entry in the
// browser's history; closing it by the app's own "Back" takes that entry away again. A view open
// inside the page (innerLevels) closes first. With a `guard` (prop `canLeave`) the entry is pushed
// back first and the page only closes when the guard lets it.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { closeInnerLevel } from './innerLevels.ts';
import {
  ENTRY,
  browserNavigation,
  currentEntryKey,
  isEntryState,
  isFragmentStep,
  locateEntry,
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

export function useBackGesture(
  open: string | null,
  back: () => void,
  /**
   * Asks whether the page may close; gets the closing as `go`. Without it (the default) the page
   * closes at once. The page's entry is pushed again before the question, so a "no" (or a pending
   * answer) leaves the history as it was; a "yes" closes through the usual path (`history.back()`
   * for the entry just pushed).
   */
  guard?: (go: () => void) => void,
): void {
  // While it prerenders, the browser takes a `pushState` for a `replaceState`: a page open from the start would have no
  // entry of its own, and Back or Esc would leave the app. So until the visit begins no page counts as open here; the
  // one that is open then gets its entry.
  const prerendering = useSyncExternalStore(onVisit, isPrerendering, () => false);
  const page = prerendering ? null : open;
  const entry = useRef(false);
  const ownBack = useRef(false);
  // a page opened while our own `history.back()` (from the close before) is still on its way: its
  // entry is pushed when that popstate arrives, not before (see the effect below)
  const pushWhenBack = useRef(false);
  const entryHref = useRef('');
  const entryKey = useRef<string | undefined>(undefined);
  const current = useRef(back);
  const guarding = useRef(guard);
  // A layout effect, not a passive one: `back` and `guard` close over the open page, so they are renewed
  // when the render is committed, not a frame later. A popstate between the commit and the passive
  // effects would otherwise ask the guard about the page that was open before.
  useLayoutEffect(() => {
    current.current = back;
    guarding.current = guard;
  });
  useEffect(() => {
    if (page && !entry.current) {
      if (ownBack.current) {
        // The page before was closed in the app and its `history.back()` has not arrived yet, so
        // the browser still stands on that old entry (state ENTRY): reusing it would let the
        // pending back move away from it with the page open. Push the entry once that popstate
        // came (onBack below). The page is open and owns the entry from here on.
        pushWhenBack.current = true;
        entry.current = true;
        return;
      }
      // after a reload with the page open (rememberKey) the entry is still there: reuse it
      if (!isEntryState(history.state)) history.pushState(ENTRY, '');
      entryHref.current = location.href;
      entryKey.current = currentEntryKey(browserNavigation());
      entry.current = true;
    } else if (!page && entry.current) {
      entry.current = false;
      if (pushWhenBack.current) {
        // opened and closed again before our pending back arrived: nothing was pushed, that
        // back already takes the old entry away
        pushWhenBack.current = false;
        return;
      }
      // closed in the app: the entry goes, the popstate it causes is ours
      ownBack.current = true;
      history.back();
    }
  }, [page]);
  useEffect(() => {
    // Set up again with a page open (React 19.2 `<Activity mode="hidden">` cleans the effects
    // up and runs them again on show; the state stays): a back that came while the listener was
    // gone took the page's entry away without anyone noticing. Only the Navigation API can tell
    // a missing entry (gone) from an entry whose state the app replaced (a router's
    // `replaceState`): the entry is missing when the history stands on the same url, the
    // current entry does not carry the page state, and the page's entry (found by its key) lies
    // ahead of the current one (we went back past it). Then it is pushed again, so the next
    // Back closes the page and Esc does not leave the app. Without the Navigation API nothing
    // is pushed (a second entry after a state replacement would be worse than the missed one).
    // Not while a pending own back is on its way (`ownBack`; `pushWhenBack` is only ever set
    // while it is, so it needs no check of its own; no test can tell that check from the
    // others, it stays as a guard), not on another url (a fragment step or the app's own
    // navigation), and never when the entry is there (first mount, StrictMode's second run, a
    // reload that reused the entry).
    if (
      entry.current &&
      !ownBack.current &&
      !isEntryState(history.state) &&
      location.href === entryHref.current &&
      (locateEntry(browserNavigation(), entryKey.current)?.steps ?? 0) < 0
    ) {
      history.pushState(ENTRY, '');
      entryKey.current = currentEntryKey(browserNavigation());
    }
    const onBack = () => {
      if (ownBack.current) {
        ownBack.current = false;
        if (pushWhenBack.current) {
          // the page opened meanwhile: now the history is at the wheel's entry, the page gets its own
          pushWhenBack.current = false;
          history.pushState(ENTRY, '');
          entryHref.current = location.href;
          entryKey.current = currentEntryKey(browserNavigation());
        }
        return;
      }
      if (!entry.current) return;
      // a fragment navigation inside the open page is not a back gesture
      // (with the Navigation API the position and the entry's current url decide, else the url)
      const at = locateEntry(browserNavigation(), entryKey.current);
      if (isFragmentStep(at?.url ?? entryHref.current, location.href, history.state, at?.steps)) {
        return;
      }
      if (closeInnerLevel()) {
        // a view inside the page closed — the page stays, and so does its entry
        history.pushState(ENTRY, '');
        entryKey.current = currentEntryKey(browserNavigation());
        return;
      }
      const ask = guarding.current;
      if (ask) {
        // the entry the gesture popped comes back before anything is asked: a "no" leaves the
        // history as it was; a "yes" closes the page, and the effect above removes this entry again
        history.pushState(ENTRY, '');
        entryKey.current = currentEntryKey(browserNavigation());
        ask(() => current.current());
        return;
      }
      entry.current = false;
      current.current();
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);
}
