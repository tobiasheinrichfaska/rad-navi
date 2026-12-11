// Which popstate is a real step back out of the page's history entry (pure, no DOM). A fragment
// navigation inside the open page (`<a href="#x">`, `location.hash = …`) fires popstate too, but it
// moves forward to a new entry that differs from the page's entry only by the hash; going back from
// that new entry lands on the page's entry itself again (state still ENTRY). Neither closes the page.

/** The state object the page's history entry carries. */
export const ENTRY = { radNavi: 'page' };

export function isEntryState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { radNavi?: unknown }).radNavi === ENTRY.radNavi
  );
}

function withoutHash(href: string): string {
  const i = href.indexOf('#');
  return i < 0 ? href : href.slice(0, i);
}

/** The part of the Navigation API the back gesture reads (Chromium, recent Safari; not everywhere). */
export interface NavigationLike {
  currentEntry: { key: string; index: number } | null;
  entries(): Array<{ key: string; index: number; url: string | null }>;
}

/** The Navigation API of this window, or undefined where the browser has none. */
export function browserNavigation(): NavigationLike | undefined {
  return (globalThis as { navigation?: NavigationLike }).navigation;
}

/** The key of the current history entry (stays the same when the app replaces its state or url). */
export function currentEntryKey(nav: NavigationLike | undefined): string | undefined {
  return nav?.currentEntry?.key;
}

/**
 * Where the page's entry (found by its key) is now: its current url (also after the app's
 * `replaceState`) and how many entries the current one lies after it (negative: before it).
 * Undefined without the Navigation API, when the entry is gone (e.g. dropped by the browser) or
 * when reading the API throws.
 */
export function locateEntry(
  nav: NavigationLike | undefined,
  key: string | undefined,
): { url: string; steps: number } | undefined {
  try {
    const current = nav?.currentEntry;
    if (!nav || !current || key === undefined) return undefined;
    const entry = nav.entries().find((e) => e.key === key);
    if (!entry || entry.url === null) return undefined;
    return { url: entry.url, steps: current.index - entry.index };
  } catch {
    // the API throws (a document that is not fully active): as if it were not there
    return undefined;
  }
}

/**
 * True when the popstate came from moving between the page's own entry and fragment entries of the
 * same document, so it is not the back gesture. `entryHref` is the page entry's url (`location.href`
 * at the push, or its current url from `locateEntry`). `stepsFromEntry` (from `locateEntry`, when the
 * Navigation API exists) tells the position exactly: before the page's entry is always a real back,
 * even onto an earlier entry of the same document that differs only by its hash (`history.go(-2)`);
 * on the entry itself is always inside the page. Without it the url decides, which cannot tell
 * those entries apart.
 */
export function isFragmentStep(
  entryHref: string,
  href: string,
  state: unknown,
  stepsFromEntry?: number,
): boolean {
  if (stepsFromEntry !== undefined) {
    if (stepsFromEntry < 0) return false;
    if (stepsFromEntry === 0) return true;
  }
  if (isEntryState(state)) return true; // landed on the page's entry itself: still inside the page
  return href !== entryHref && withoutHash(href) === withoutHash(entryHref);
}
