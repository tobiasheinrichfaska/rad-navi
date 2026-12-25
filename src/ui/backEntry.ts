// Where the browser's history stands among the entries that the back gesture has added (pure, no DOM): one for the
// open page and one for every view open inside it, one above the other. The number of them that lie at or below the
// current entry is called the depth: 0 the wheel, 1 the page, 2 its first view. A fragment navigation inside the page
// (`<a href="#x">`, `location.hash = …`) fires popstate too, but it moves on to an entry above; the depth stays.

/** The state object the page's history entry carries; that of a view carries its number as well. */
export const ENTRY = { radNavi: 'page' };

/** The state of the entry of this depth (1: the page). */
export const stateAt = (depth: number): object =>
  depth === 1 ? ENTRY : { ...ENTRY, level: depth - 1 };

/** The depth that the state of an entry tells; 0 when the entry is not one of ours. */
export function depthOf(state: unknown): number {
  if (typeof state !== 'object' || state === null) return 0;
  const { radNavi, level } = state as { radNavi?: unknown; level?: unknown };
  if (radNavi !== ENTRY.radNavi) return 0;
  return typeof level === 'number' && level > 0 ? 1 + level : 1;
}

/** One of our entries, as it was when it was added. */
export interface OwnEntry {
  /** Its key in the Navigation API (stays the same when the app replaces its state or url). */
  key: string | undefined;
  /** Its url, which is also that of the entry below it. */
  href: string;
  /** The entry below it is one of ours, too. */
  onOwn: boolean;
}

function withoutHash(href: string): string {
  const i = href.indexOf('#');
  return i < 0 ? href : href.slice(0, i);
}

/** The part of the Navigation API the back gesture reads (Chromium, recent Safari and Firefox; not everywhere). */
export interface NavigationLike {
  currentEntry: { key: string; index: number } | null;
  entries(): Array<{ key: string; index: number }>;
}

/** The Navigation API of this window, or undefined where the browser has none. */
export function browserNavigation(): NavigationLike | undefined {
  return (globalThis as { navigation?: NavigationLike }).navigation;
}

/** Reads the Navigation API; undefined where it is missing or throws (a document that is not fully active). */
function read<T>(
  nav: NavigationLike | undefined,
  what: (nav: NavigationLike, index: number) => T,
): T | undefined {
  try {
    const current = nav?.currentEntry;
    return nav && current ? what(nav, current.index) : undefined;
  } catch {
    return undefined;
  }
}

/** The place of the current entry in the history. */
export const indexNow = (nav: NavigationLike | undefined): number | undefined =>
  read(nav, (_, index) => index);

/** The key of the entry `below` places below the current one (0: its own). */
export const keyBelow = (nav: NavigationLike | undefined, below = 0): string | undefined =>
  read(nav, (n, index) => n.entries().find((e) => e.index === index - below)?.key);

/**
 * How many entries the current one lies after the one with this key (negative: before it). Undefined without the
 * Navigation API and when the entry is gone (e.g. dropped by the browser).
 */
export function stepsAfter(
  nav: NavigationLike | undefined,
  key: string | undefined,
): number | undefined {
  return read(nav, (n, index) => {
    const entry = key === undefined ? undefined : n.entries().find((e) => e.key === key);
    return entry && index - entry.index;
  });
}

/**
 * The depth of the current entry (its `href` and `state`), `own` being our entries from the bottom up. With the
 * Navigation API their places decide. Without it the state does, and on an entry without ours the url: that of the entry
 * below one of ours is that one, another fragment of the same document is a step inside the page, and any other url lies
 * below them all. That cannot tell an earlier entry which differs by the fragment only from a step inside the page
 * (`history.go(-2)`), nor one of ours whose state the app has replaced from the entry below it.
 */
export function depthNow(
  own: readonly OwnEntry[],
  href: string,
  state: unknown,
  nav: NavigationLike | undefined,
): number {
  const steps = own.map((e) => stepsAfter(nav, e.key));
  if (!steps.includes(undefined)) return steps.filter((s) => s! >= 0).length;
  if (depthOf(state) > 0) return depthOf(state);
  for (let i = own.length - 1; i >= 0; i--) if (!own[i]!.onOwn && own[i]!.href === href) return i;
  return withoutHash(own.at(-1)!.href) === withoutHash(href) ? own.length : 0;
}
