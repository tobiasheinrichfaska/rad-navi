// Where the browser's history stands among the entries that the back gesture has added (pure, no DOM): one for the
// open page and one for every view open inside it, one above the other. The number of them that lie at or below the
// current entry is called the depth: 0 the wheel, 1 the page, 2 its first view. A fragment navigation inside the page
// (`<a href="#x">`, `location.hash = …`) fires popstate too, but it moves on to an entry above; the depth stays.

/** What marks the state of the page's history entry as ours; that of a view carries its number as well. */
export const ENTRY = { radNavi: 'page' };

/**
 * The state of the entry of this depth (1: the page) above the one with the state `current`, whose fields it keeps: a
 * router looks there for its own (React Router the `key` of the scroll position and the `idx` a blocker needs). A new
 * object each time, because the caller of `pushState` may find it changed (Next.js writes its route into it).
 */
export function stateAt(depth: number, current?: unknown): object {
  const kept = typeof current === 'object' && !Array.isArray(current) ? current : null;
  const state: Record<string, unknown> = { ...kept, ...ENTRY };
  if (depth > 1) state.level = depth - 1;
  else delete state.level;
  delete state.radNaviOwn;
  return state;
}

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
  /** The url of the entry below it, which was also its own until the app replaced that. */
  href: string;
  /** The entry below it is one of ours, too. */
  onOwn: boolean;
  /** Its view opened together with the one below: after a reload it is open again if that one is, closed before or not. */
  again?: boolean;
  /** The address or the state changed as its view opened: a reload brings it back. */
  bound?: boolean;
  /** Its place in the history: it was the newest entry when it was added (undefined: it has survived a reload). */
  place?: number;
  /** Its view was closed in the app; the entry has stayed and is there for the next one. */
  spare?: boolean;
  /** That of the state it was given (`shapeOf`): ours with the fields of the entry below. */
  shape?: string;
}

/** A state as text without its strings, to tell whether the app has changed it: routers renew a key at every `replaceState`. */
export function shapeOf(state: unknown): string {
  try {
    return JSON.stringify(state, (name, value) =>
      name === 'radNaviOwn' ? undefined : typeof value === 'string' ? '' : value,
    );
  } catch {
    return ''; // a state may hold what JSON does not know
  }
}

function withoutHash(href: string): string {
  const i = href.indexOf('#');
  return i < 0 ? href : href.slice(0, i);
}

/** The part of the Navigation API the back gesture uses (Chromium, recent Safari and Firefox; not everywhere). */
export interface NavigationLike extends Partial<EventTarget> {
  currentEntry: { key: string; index: number } | null;
  entries(): Array<{ key: string; index: number; url?: string | null }>;
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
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

/** The Navigation API of this window; undefined where there is none, or it tells nothing (a sandboxed document). */
export const browserNavigation = (): NavigationLike | undefined =>
  read((globalThis as { navigation?: NavigationLike }).navigation, (nav) => nav);

/** The entry `below` places below the current one (0: the current one, -1: the next one forward). */
const entryBelow = (nav: NavigationLike | undefined, below: number) =>
  read(nav, (n, index) => n.entries().find((e) => e.index === index - below));

/** Its key. */
export const keyBelow = (nav: NavigationLike | undefined, below = 0): string | undefined =>
  entryBelow(nav, below)?.key;

/** Its url (null: the browser does not tell). */
export const urlBelow = (nav: NavigationLike | undefined, below: number) =>
  entryBelow(nav, below)?.url;

/** The key of the entry just below the one with this key; undefined when the history does not stand at or above that one. */
export const keyUnder = (
  nav: NavigationLike | undefined,
  key: string | undefined,
): string | undefined =>
  read(nav, (n, index) => {
    const entry = n.entries().find((e) => e.key === key);
    return entry && entry.index <= index ? n.entries()[entry.index - 1]?.key : undefined;
  });

/**
 * Does the history stand on the topmost of our entries, and not on one that the app or a link has added since? The state
 * alone does not tell: an app may copy ours to an entry of its own (`{ ...history.state, … }`). The Navigation API knows
 * by the key; without it the url must be that of our entry or, where the app has replaced it, ours must still be the newest.
 */
export function onTop(own: readonly OwnEntry[], nav: NavigationLike | undefined): boolean {
  const top = own.at(-1);
  if (nav || !top) return top !== undefined && keyBelow(nav) === top.key;
  return (
    depthOf(history.state) === own.length &&
    (top.href === location.href || top.place === history.length)
  );
}

/**
 * How many steps back it takes to undo the entry that the app or a link has added inside the page, when nothing but spare
 * entries lies above it; 0 when there is none. The history stands on the entry of this depth or on such a one above it.
 */
export function stepsToUndo(
  own: readonly OwnEntry[],
  depth: number,
  nav: NavigationLike | undefined,
): number {
  for (let i = depth, steps = 1; i > 0; i--, steps++) {
    const [below, above] = [own[i - 1]!, own[i]!];
    const between = nav ? keyBelow(nav, steps - 1) !== below.key : above.place! > below.place! + 1;
    if (between) return steps;
    if (!below.spare) return 0;
  }
  return 0;
}

/**
 * Did a popstate that is not our own come from a step back or forward? A fragment link fires one, too, but it stands on
 * the newest entry of all, and that has no state yet.
 */
export const isStep = (nav: NavigationLike | undefined, state: unknown): boolean =>
  state !== null || read(nav, (n, index) => index < n.entries().length - 1) === true;

const NO_TOUCH = 'Escape Shift Control Alt AltGraph Meta CapsLock NumLock ScrollLock'.split(' ');

/**
 * Does the browser count this event as an input of the user? The HTML standard's list (a key, a mouse button pressed, a
 * finger or a pen lifted, not one that scrolls) without the keys that Chromium leaves out, and a click, which can come
 * without any of them (a screen reader); that of a mouse always comes after its button. Measured with Chromium's Back
 * button.
 */
export const isTouch = (e: {
  type: string;
  isTrusted: boolean;
  key?: string;
  pointerType?: string;
}): boolean => {
  if (!e.isTrusted) return false;
  if (e.type === 'keydown') return !NO_TOUCH.includes(e.key!);
  return (e.type === 'pointerdown') === (e.pointerType === 'mouse');
};

/**
 * What the state of a new entry has to tell besides where entries of the app's lie between ours, the new one the last:
 * which are ours. After a reload the browser shows the current state only, and that counts ours as if nothing lay between.
 * Their addresses only without the Navigation API: an app may have taken something private out of one since.
 */
export const told = (
  own: readonly OwnEntry[],
  nav: NavigationLike | undefined,
): { radNaviOwn?: Partial<OwnEntry>[] } =>
  own.slice(1).every((e) => e.onOwn)
    ? {}
    : { radNaviOwn: own.map(({ shape: _, href, ...e }) => (nav ? e : { ...e, href })) };

/**
 * The entries that the state of the current one tells of; none when one of them is gone or its key another by now. Spare
 * are those below an entry of the app's whose view stood in React and was opened later than the one below: it has gone
 * with the reload.
 */
export function toldBy(state: unknown, nav: NavigationLike | undefined): OwnEntry[] {
  const { radNaviOwn: list = [] } = state as { radNaviOwn?: OwnEntry[] };
  const own: OwnEntry[] = [];
  for (const [i, e] of list.entries()) {
    const key = i < list.length - 1 ? e.key : keyBelow(nav);
    const steps = stepsAfter(nav, key);
    if (nav && steps === undefined) return [];
    own.push({ ...e, key, href: urlBelow(nav, steps! + 1) ?? e.href ?? location.href });
  }
  const app = topmostOfApp(own);
  for (const [i, e] of own.entries())
    if (i < app && e.onOwn && !e.bound) e.spare = !e.again || !!own[i - 1]!.spare;
  return own;
}

/** The place among ours of the topmost one that lies on an entry of the app's. */
export const topmostOfApp = (own: readonly OwnEntry[]) =>
  own.map((e) => e.onOwn).lastIndexOf(false);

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

const partsOf = (url: string) => {
  const { pathname, hash, searchParams } = new URL(url);
  return new Map([['', pathname + hash], ...searchParams]);
};

/**
 * Is the view still there whose route has led `from` one address `to` another? Only what differs between the two counts,
 * the path or else the parameters: a tab inside the view, a filter of the page or what the view adds when it closes
 * (`?saved=1`) changes something else.
 * `guess`: nobody tells the address below (no Navigation API), so its parameters may be others.
 */
export function onRoute(now: string, to: string, from: string | undefined, guess: boolean) {
  if (now === to || !from) return now === to;
  const [here, there, before] = [partsOf(now), partsOf(to), partsOf(from)];
  const led = [...there.keys()].filter((k) => there.get(k) !== before.get(k));
  return (led.includes('') || guess ? [''] : led).some((k) => here.get(k) !== before.get(k));
}
