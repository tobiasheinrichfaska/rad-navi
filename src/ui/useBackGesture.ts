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
// below, and closes the view opened last all the same. So that a page that stays open (such a view was missing its entry,
// or `canLeave` says no) never runs out of entries, the browser goes forward again to the entry that the step back has
// left. Only where it cannot, one is added at once: a step back would leave the app without it as well (`onBack`).
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { closeInnerLevels, newestLevel, onLevels, openLevels } from './innerLevels.ts';
import {
  browserNavigation,
  depthNow,
  depthOf,
  isStep,
  isTouch,
  onTop,
  keyBelow,
  keyUnder,
  onRoute,
  topmostOfApp,
  shapeOf,
  stateAt,
  stepsToUndo,
  told,
  toldBy,
  urlBelow,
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

/** So long a step of ours may take: Firefox tells nothing of one that a `pushState` of the app has cut short. */
const STEP_MS = 1000;

/** So many entries of ours at most lie above each other for a changed address alone: browsers keep about 50 in all. */
const MOST = 40;

/** Was there an input within that time, also in an iframe of the page? */
const isActive = (): boolean => navigator.userActivation?.isActive === true;

export function useBackGesture(
  open: string | null,
  back: () => void,
  /**
   * Asks whether the page may close; gets the closing as `go`. Without it (the default) the page
   * closes at once. The history stands on an entry of the page again before the question, so a "no" (or a
   * pending answer) leaves the page with one; a "yes" closes it like any closing in the app, which
   * goes back from it. The views inside the page are not asked about.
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
    /** A step of ours is under way, to the entry with this key (undefined: the browser cannot tell). */
    target: undefined as { key: string | undefined; over: () => void } | undefined,
    /** What a step back still has to close, or to ask the guard about: once the history stands on an entry of the page
     * again and the wheel is shown. */
    closing: undefined as (() => boolean) | undefined,
    /** The same once more, for a view that has gone with the address and comes back with it, whenever the router renders. */
    late: undefined as (() => boolean) | undefined,
    /** A `back` that goes back itself has come to its end: nothing is added before the next step or touch. */
    ended: false,
    /** The user has gone a step back or forward and not touched the page since. */
    untouched: false,
    /** Address and state at the last input, or when the last entry was added. */
    seen: '',
    /** After a reload: the place among ours of the topmost one on an entry of the app's, with the address there and the one
     * below. While a view with that route is there nobody can tell which view lies on which entry. */
    route: undefined as { depth: number; to: string; from: string | undefined } | undefined,
    /** The views, each with the run of `balance` that saw it first. */
    since: new Map<number, object>(),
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

  const spot = () => location.href + shapeOf(history.state);
  const moved = () => track.seen !== spot();
  /** Adds an entry. When the browser does not let it (WebKit throws at too many calls), the next input tries again. */
  const push = (again: boolean) => {
    const nav = browserNavigation();
    const entry: OwnEntry = {
      key: undefined,
      href: location.href,
      onOwn: onTop(own, nav),
      again,
      bound: moved(),
    };
    const state = { ...stateAt(own.length + 1, history.state), ...told([...own, entry], nav) };
    // nuqs drops the updates it has not written yet at every `pushState` that it hears of in the App Router of Next.js
    const { nuqs } = history as { nuqs?: { adapters?: string[] } };
    const from = nuqs?.adapters?.includes('next/app') ? History.prototype : history;
    try {
      from.pushState.call(history, state, '');
    } catch {
      return; // thrown on, React would take the whole tree of the app down
    }
    const [key, place, shape] = [keyBelow(nav), history.length, shapeOf(history.state)];
    own.push({ ...entry, key, place, shape });
    track.seen = spot();
  };
  /** Our entries whose level is open; the others have stayed when a view was closed in the app. */
  const inUse = () => own.filter((e) => !e.spare);
  /** The user has gone a step back or forward. */
  const stepped = () => {
    track.untouched = true;
    track.late = undefined;
    track.settled = performance.now() + (isActive() ? ACTIVE_MS : 0);
  };
  /** One step to the entry with this key; without the Navigation API that many entries back. */
  const goTo = (
    nav: NavigationLike | undefined,
    key: string | undefined,
    steps: number,
    landed = () => {},
  ) => {
    const over = () => {
      if (track.target !== target) return;
      track.target = undefined;
      landed();
      balance();
      setTimeout(() => close('closing')); // the app has taken up the address of this entry: it may have a view in it
    };
    const target = (track.target = { key, over });
    // its popstate ends the step (`onBack`); this does when that found nobody (hidden meanwhile) or never comes (the app
    // has cancelled the step, or the entry is gone: a Back while hidden went below it)
    const late = () => setTimeout(over);
    if (nav) {
      const { committed, finished } = nav.traverseTo(key!);
      committed.then(late, late);
      finished.catch(() => {});
      setTimeout(over, STEP_MS);
    } else {
      window.addEventListener('popstate', late, { once: true });
      history.go(-steps);
    }
  };
  /** Closes what waits for it, or asks; not while a step is under way, nor before a hidden wheel is shown again. */
  const close = (what: 'closing' | 'late') => {
    if (!track.listening || track.target) return;
    const closing = track[what];
    track[what] = undefined;
    if (closing?.()) track.late = closing;
  };
  /** Gives the open page and every view open inside it an entry; without a page takes all of them away. */
  const balance = () => {
    if (!track.listening || track.target) return;
    const levels = [0, ...openLevels()]; // 0: the page
    const wanted = track.page === null ? 0 : levels.length;
    const nav = browserNavigation();
    if (wanted === 0) {
      if (own.length === 0) return;
      // to the entry below the lowest one, over all that the app or a link has added since
      const [lowest, ...others] = own.splice(0);
      return goTo(nav, keyUnder(nav, lowest!.key), 1 + others.length);
    }
    // an entry of ours that has survived (a reload, a step forward) is taken over with those below it
    const [had, survived] = [own.length, depthOf(history.state)];
    const known = had < survived ? toldBy(history.state, nav) : [];
    if (nav && known.length > 0) stepped(); // an input from before the reload or the way back no longer counts
    for (let i = had; i < survived; i++)
      own.push({
        key: keyBelow(nav, survived - 1 - i),
        href: urlBelow(nav, survived - i) ?? location.href,
        onOwn: i > 0,
        again: true,
        ...known[i],
        shape: shapeOf(stateAt(i + 1, history.state)),
      });
    // a touch inside an iframe of the page sends no event here
    if (isActive() && performance.now() >= track.settled) track.untouched = false;
    // An entry is not used again once the app has changed the address (a Back from it brings that of the one below back) or
    // the state in it: a view whose state stands there would go with it, unasked.
    const fits = (e: OwnEntry) => e.href === location.href || own.length >= MOST;
    const kept = () => own.at(-1)!.shape === shapeOf(history.state) || own.length >= MOST;
    let used = inUse().length;
    if (known.length > 0) {
      const depth = topmostOfApp(own);
      const from = urlBelow(nav, survived - depth + 1) ?? own[depth - 1]?.href;
      track.route = { depth, to: own[depth]!.href, from };
    }
    const { depth = 0, to, from } = track.route ?? {};
    const there = to !== undefined && onRoute(location.href, to, from, !nav);
    if (!there) track.route = undefined;
    // Too many: the topmost becomes spare. After a reload, while a view with a route of its own is there, one of ours below
    // that route, and that also when nothing of ours lies above it any more: the view needs an entry up there, or the next
    // step back takes it along unasked.
    for (; ; used--) {
      const alone = there && own.slice(depth + 1).every((e) => e.spare); // else one opened since then has gone
      const lost = own.find((e) => alone && e.onOwn && !e.spare);
      if (used < wanted || (used === wanted && !(lost && own.length <= depth))) break;
      (lost ?? inUse().at(-1)!).spare = true;
    }
    // those that have come since the last time came together
    const now = {};
    track.since = new Map(levels.map((view) => [view, track.since.get(view) ?? now]));
    const since = (level: number) => track.since.get(levels[level]!);
    for (; used < wanted; used++) {
      let i = onTop(own, nav) && kept() && fits(own.at(-1)!) ? own.length - 1 : -1;
      while (own[i]?.onOwn && own[i - 1]?.spare && fits(own[i - 1]!)) i--;
      const again = since(used) === since(used - 1);
      if (own[i]?.spare) Object.assign(own[i]!, { spare: false, again, bound: moved() });
      else if (track.untouched && (own.length > 0 || track.ended)) return;
      else push(again);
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
    // The views open before a popstate: a router that listens earlier may have closed one whose state stands in the address.
    let views = openLevels();
    let before = { event: undefined as Event | undefined, views };
    queueMicrotask(() => (views = openLevels())); // in their order by then
    // What the last step back was to close, what of it is left, and the newest component when one of these was last seen to
    // go: one that stands in for it is newer.
    let last = { asked: [] as number[], left: [] as number[], newest: 0 };
    // The steps since the user's last step or input, how many in a row have found the same view open once more, and how many
    // of these may. Chromium tells the user's steps from those of a script; Firefox does so for a click on a link only.
    let [steps, repeats, most] = [0, -1, 5];
    // The page touched last without a view in it: in any other a view may be older than our entries (a reload, its own address).
    let touched: string | null = null;
    const onNavigate = (e: Event & { userInitiated?: boolean; navigationType?: string }) => {
      if (e.userInitiated && e.navigationType === 'traverse') [steps, repeats, most] = [0, -1, 0];
    };
    const onBack = (e: PopStateEvent) => {
      if (e.isTrusted === false) return; // some routers dispatch one of their own after a `pushState`
      const nav = browserNavigation();
      // as the browser hands it over: a router that listens earlier may replace it (happy-dom does not tell whose an event is)
      const { state = history.state } = e.isTrusted ? e : history;
      const { target } = track;
      if (target && (!nav || keyBelow(nav) === target.key)) return target.over();
      const at = depthNow(own, location.href, state, nav);
      if (at < own.length || isStep(nav, state)) stepped();
      if (target) return; // a step of the user's that was faster: ours is still on its way
      if (at >= own.length) return balance(); // a step inside the page: a fragment link or an entry of the app's
      // each entry in use closes its level
      let levels = own.slice(at).filter((e) => !e.spare).length;
      // Only spare ones have gone, and none was missing: what the app or a link has added above the level opened last is
      // undone first, or else that level closes. A step back always does something.
      const opened = before.event === e ? before.views : openLevels();
      const enough = inUse().length > opened.length; // else one that the step before has opened has no entry yet
      const more = levels === 0 && enough ? stepsToUndo(own, at, nav) : 0;
      const gone = own.slice(at);
      own.length = more > 0 ? at - more + 1 : at;
      if (more > 0) return goTo(nav, keyBelow(nav, more), more);
      levels ||= 1;
      queueMicrotask(balance); // once the views have closed, or have not
      const stay = Math.max(0, opened.length - levels);
      const leaves = levels > opened.length; // the page as well
      const { page } = track;
      // Steps that find the same view open again and again are those of its own `back` (`history.back()`), which ours would
      // answer for ever: it closes from here then. Or it has many stages: the page's entry, the last of the app's, goes late.
      repeats = opened.slice(stay).some((view) => last.asked.includes(view)) ? repeats + 1 : 0;
      track.ended = ++steps > 99 || repeats > (at > 0 ? most : most || touched === page ? 20 : 1);
      if (steps > 199) return; // a blocker of the app's goes forward again after each step of such a `back`
      const asked: number[] = [];
      const step = (last = { asked, left: opened.slice(stay), newest: newestLevel() });
      /**
       * Closes these very views. `here`: the history stays on this entry, so one that was closed in the app and is there
       * again, because the entry still has its address, closes as well.
       * True: one has gone with the address and may come back, or the router does not show this entry yet.
       */
      const closing = (here = false) => {
        if (track.page !== page) return false;
        const now = openLevels();
        const missing = (view: number) => !now.includes(view);
        const others = now.filter((view) => !opened.includes(view));
        // a component mounted anew stands in for one that is missing, first of all for one that stays
        const anew = others.filter((view) => here || view > step.newest);
        const from = opened.slice(0, stay).filter(missing).length;
        const left = step.left.filter(missing);
        const again = here ? anew : anew.slice(0, from + left.length);
        // Any other is in the entry below, on the screen for a moment only. Until it has gone nothing closes and nobody is
        // asked: the app would write the state of that entry into this one, or take its going for the answer.
        if (others.length > again.length) return true;
        const instead = again.slice(from);
        closeInnerLevels((step.asked = [...step.left, ...instead]));
        step.left = left.slice(instead.length);
        if (!leaves) return step.left.length > 0;
        if (guarding.current) {
          // a question that is a view gets an entry like any other, not that of a view that has just closed
          for (const e of own.slice(1)) e.spare = true;
          guarding.current(() => current.current());
        } else {
          track.page = null; // it closes now, whenever React renders it
          current.current();
        }
        return false;
      };
      if (track.ended || (leaves ? !guarding.current : enough)) return void closing(true);
      // The page stays, or may stay, and has too few entries. If the history stands just below ours the browser first goes
      // forward again: address and state are still there, and nothing is added, so its Back button finds an entry every
      // time. After a longer step, or without the Navigation API, the page gets a new one.
      if (nav && keyBelow(nav, -1) === gone[0]!.key) {
        track.closing = closing;
        own.push(...gone);
        return goTo(nav, own.at(-1)!.key, 0, () => {
          if (!track.listening || onTop(own, nav)) return;
          own.length = at; // the step was cancelled, or the entry is gone (`balance` adds what is missing)
          own.length = depthNow(own, location.href, history.state, nav); // or a Back came meanwhile
        });
      }
      if (at === 0) push(false);
      closing(true);
    };
    const onTouch = (e: Event) => {
      // a `back` may click its own button; happy-dom does not tell, so there the limit of all steps stays
      if (e.isTrusted !== false) [steps, repeats] = [e.isTrusted ? 0 : steps, -1];
      track.seen = spot();
      if (!isTouch(e)) return;
      track.untouched = false;
      if (openLevels().length === 0) touched = track.page;
      // Alt+Left, Cmd+[, the keyboard's own Back or Forward key: the step itself is on its way, an entry added now could come
      // before or after it
      const { altKey, metaKey, key } = e as KeyboardEvent;
      if (!altKey && !metaKey && key !== 'BrowserBack' && key !== 'BrowserForward') balance();
    };
    const off = onLevels(() => {
      const { event } = window;
      const stepping = event?.type === 'popstate';
      if (stepping && before.event !== event) before = { event, views };
      queueMicrotask(() => {
        const were = views;
        views = openLevels(); // in their order by then
        const gone = (view: number) => were.includes(view) && !views.includes(view);
        if (last.left.some(gone)) last.newest = newestLevel();
      });
      const settle = () => {
        balance();
        if (track.untouched) close('late');
      };
      // the changes of one commit together: a view replaced by another one changes nothing; those of a step once `onBack` has
      // seen it
      if (stepping) setTimeout(settle);
      else queueMicrotask(settle);
    });
    window.addEventListener('popstate', onBack);
    const nav = browserNavigation();
    nav?.addEventListener?.('navigate', onNavigate);
    for (const type of TOUCHES) window.addEventListener(type, onTouch, true);
    return () => {
      track.listening = false;
      off();
      window.removeEventListener('popstate', onBack);
      nav?.removeEventListener?.('navigate', onNavigate);
      for (const type of TOUCHES) window.removeEventListener(type, onTouch, true);
    };
  }, []);
  useEffect(() => {
    track.page = page;
    track.since.clear();
    track.late = undefined;
    balance();
    close('closing');
  }, [page]);
}
