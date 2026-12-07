// The system's back (Android's back gesture or button, a swipe in the iPhone app) while a page of the
// wheel is open: one level back, not out of the app. Opening a page leaves one entry in the
// browser's history; closing it by the app's own "Back" takes that entry away again. A view open
// inside the page (innerLevels) closes first. With a `guard` (prop `canLeave`) the entry is pushed
// back first and the page only closes when the guard lets it.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { closeInnerLevel } from './innerLevels.ts';
import {
  ENTRY,
  browserNavigation,
  currentEntryKey,
  isEntryState,
  isFragmentStep,
  locateEntry,
} from './backEntry.ts';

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
  const entry = useRef(false);
  const ownBack = useRef(false);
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
    if (open && !entry.current) {
      // after a reload with the page open (rememberKey) the entry is still there: reuse it
      if (!isEntryState(history.state)) history.pushState(ENTRY, '');
      entryHref.current = location.href;
      entryKey.current = currentEntryKey(browserNavigation());
      entry.current = true;
    } else if (!open && entry.current) {
      // closed in the app: the entry goes, the popstate it causes is ours
      entry.current = false;
      ownBack.current = true;
      history.back();
    }
  }, [open]);
  useEffect(() => {
    const onBack = () => {
      if (ownBack.current) {
        ownBack.current = false;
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
