import type { ReactNode } from 'react';
import type { NodeStorage } from '../logic/lastNode.ts';
import type { CanLeave } from '../logic/leave.ts';
import type { HubShortcuts } from '../logic/shortcuts.ts';
import type { NavNode, PageTable } from '../logic/tree.ts';

/** Every text the package shows. The app passes the ones it wants to change (any language). */
export interface WheelTexts {
  /** Label of the whole navigation (screen readers). */
  readonly navigation: string;
  /** Label of the way shown at the top (screen readers). */
  readonly path: string;
  /**
   * Label of the lower hub when it jumps to the jump target. The hub also shows the target's name, so
   * the screen reader label must contain that name (WCAG 2.5.3, label in name): it is built by
   * `jumpToTargetNamed`, whose default (and the fallback when only this text is set) is
   * `<this text>: Name`.
   */
  readonly jumpToTarget: string;
  /** Appended to the label of a planned piece (screen readers). */
  readonly planned: string;
  /**
   * Label of the button to the page beside this one (screen readers; `name` is the page's name in the
   * page table `pages`, without one the tree's `node.name`, which the rings and the path bar show).
   * `direction` says which button it is: `'previous'` (left) or `'next'` (right; the other way round
   * under `dir=rtl`). The default says it (`Previous page: Name`, `Next page: Name`); a text that
   * ignores the second argument, as every `(name) => …` written before it existed does, labels both
   * buttons alike.
   */
  readonly neighbour: (name: string, direction?: 'previous' | 'next') => string;
  /** Label of the small wheel that goes one level back. */
  readonly backTo: (name: string) => string;
  /** Placeholder of a planned page. */
  readonly placeholderPlanned: string;
  /** Placeholder of a page the app does not draw yet. */
  readonly placeholder: (name: string) => string;
  /**
   * Label of a hub that holds a shortcut to the page `name`. The second argument says which hub it is
   * (`'lower'` or `'upper'`), so the two hubs do not read alike; the default names it
   * (`Shortcut to Name (lower hub)`). A text that ignores the argument, as every `(name) => …` written
   * before it existed does, labels both hubs alike.
   */
  readonly shortcutFor: (name: string, hub?: 'lower' | 'upper') => string;
  /**
   * Label of a hub with nothing to do yet: a tap makes the page at the contact (the page piece where
   * the two wheels meet) its shortcut. The second argument says which hub it is, as for `shortcutFor`.
   */
  readonly shortcutAssign: (name: string, hub?: 'lower' | 'upper') => string;
  /**
   * Same without a page name (no page at the contact); also the fallback for an old action without a
   * label. A plain string (as before) labels both hubs alike; a function gets the hub (`'lower'` or
   * `'upper'`) and the default names it.
   */
  readonly shortcutEmpty: string | ((hub?: 'lower' | 'upper') => string);
  /** Shown on the idler gear (the small gear of the train between the two hub gears, which is no hub) while a hub gear is carried over it: drop to remove the shortcut. */
  readonly shortcutDelete: string;
  /**
   * Label of a ring piece that has a badge (`WheelNavProps.badge`), with the cleaned badge (`cleanBadge`: at most
   * 64 code points; also when the pill shows it cut or not at all). The default, `Name, 7`, does not say what the count is: set a
   * text that does (`Name, 7 unread`). Optional, so apps that type a complete `WheelTexts` keep compiling.
   */
  readonly badged?: (name: string, badge: string) => string;
  /**
   * Label of the lower hub that jumps to the jump target, with the name the hub shows (so the
   * accessible name contains the visible text, WCAG 2.5.3). The default is
   * `Jump to the suggested page: Name`; when an app sets only `jumpToTarget` (its own words), the label
   * is `<jumpToTarget>: Name`. Optional, so apps that type a complete `WheelTexts` keep compiling.
   */
  readonly jumpToTargetNamed?: (name: string) => string;
  /**
   * Announced (the top bar's status region, for a few seconds) when a hub got the page `name` as its
   * shortcut, by a tap, Shift+Enter or a drop: the lit gear is only visual. Replaces the app's `status`
   * line meanwhile; an empty text switches the announcement off. Optional, so apps that type a complete `WheelTexts` keep compiling.
   */
  readonly shortcutAssigned?: (name: string) => string;
  /**
   * Announced the same way when a hub's shortcut was removed (Delete/Backspace on a hub the keyboard
   * focused, or a drop on the idler gear). A fixed text for both hubs; `shortcutRemovedFrom` (which names the hub) wins when given.
   * An empty text switches this announcement off (the app's `status` stays).
   */
  readonly shortcutRemoved?: string;
  /**
   * Like `shortcutRemoved`, but told which hub it was (`'lower'` or `'upper'`), so the announcement
   * names it and two removals in a row do not read the same. Default: "Shortcut removed from the lower
   * hub". Without it, a `shortcutRemoved` of the app is used for both hubs. An empty text switches
   * the announcement off.
   */
  readonly shortcutRemovedFrom?: (hub: 'lower' | 'upper') => string;
}

/** ` (lower hub)` / ` (upper hub)`: what tells the two hubs apart in a label; nothing without a hub. */
const hubSuffix = (hub: 'lower' | 'upper' | undefined) => (hub ? ` (${hub} hub)` : '');

/** The text of `shortcutEmpty` for a hub (the text may be a plain string). */
export function shortcutEmptyText(
  texts: Pick<WheelTexts, 'shortcutEmpty'>,
  hub?: 'lower' | 'upper',
): string {
  const t = texts.shortcutEmpty;
  return typeof t === 'function' ? t(hub) : t;
}

const DEFAULT_JUMP_TO_TARGET = 'Jump to the suggested page';

export const DEFAULT_TEXTS: Required<WheelTexts> = {
  navigation: 'Navigation',
  path: 'Path',
  jumpToTarget: DEFAULT_JUMP_TO_TARGET,
  planned: ' (planned)',
  neighbour: (name, direction) =>
    direction === 'previous'
      ? `Previous page: ${name}`
      : direction === 'next'
        ? `Next page: ${name}`
        : `Next to: ${name}`,
  backTo: (name) => `Back to ${name}`,
  placeholderPlanned: 'This page is planned and will come later.',
  placeholder: (name) => `The page “${name}” will go here.`,
  shortcutFor: (name, hub) => `Shortcut to ${name}${hubSuffix(hub)}`,
  shortcutAssign: (name, hub) => `Set shortcut to ${name}${hubSuffix(hub)}`,
  shortcutEmpty: (hub) => `Set shortcut to the current page${hubSuffix(hub)}`,
  shortcutDelete: 'Remove shortcut',
  badged: (name, badge) => `${name}, ${badge}`,
  jumpToTargetNamed: (name) => `${DEFAULT_JUMP_TO_TARGET}: ${name}`,
  shortcutAssigned: (name) => `Shortcut set to ${name}`,
  shortcutRemoved: 'Shortcut removed',
  shortcutRemovedFrom: (hub) => `Shortcut removed from the ${hub} hub`,
};

/**
 * The defaults with the app's overrides on top. A value that is `undefined` is no override (an app
 * that passes `texts={{ neighbour: cond ? f : undefined }}` keeps the default). Only `jumpToTarget` set
 * (without `jumpToTargetNamed`) makes the named label `<jumpToTarget>: Name`, so an app's own words
 * are not lost.
 */
export function mergeTexts(overrides: WheelNavProps['texts']): Required<WheelTexts> {
  const merged: Record<string, unknown> = { ...DEFAULT_TEXTS };
  // Only the package's own text names are taken: an own key such as `__proto__` or `constructor` (a
  // `texts` object from JSON.parse has such an own key) must not reach the result.
  for (const [key, value] of Object.entries(overrides ?? {}))
    if (value !== undefined && Object.hasOwn(DEFAULT_TEXTS, key)) merged[key] = value;
  const own = overrides?.jumpToTarget;
  if (own !== undefined && overrides?.jumpToTargetNamed === undefined)
    merged['jumpToTargetNamed'] = (name: string) => `${own}: ${name}`;
  const removed = overrides?.shortcutRemoved;
  if (removed !== undefined && overrides?.shortcutRemovedFrom === undefined)
    merged['shortcutRemovedFrom'] = () => removed;
  return merged as unknown as Required<WheelTexts>;
}

/**
 * An extra round button: the old action of the upper hub (only when `jumpTarget` is given too) and
 * of the lower hub (when `jumpTarget` names no page of the level shown).
 */
export interface ExtraAction {
  /** Its visible text and screen reader label. */
  readonly label: string;
  readonly onActivate: () => void;
}

/**
 * A request from the app to show a node (`WheelNavProps.navigateTo`). The same node again needs a
 * new `nonce`. A request acts when its `nonce` differs from the last one taken, so the same `nonce`
 * twice in a row is acted on once; a `nonce` that comes back after others is a new request and runs
 * like any other (also with `canLeave`).
 */
export interface NavigateTo {
  /** Node id of a page (opens it), of an area (the wheel turns to it) or of a container (its ring opens). */
  readonly node: string;
  /** Any number; the request acts when it differs from the last one taken (count up, or `Date.now()`). */
  readonly nonce: number;
  /**
   * `true` skips the `canLeave` check for this request (the app knows that leaving is fine, for
   * example because it has just saved). Without `canLeave`, or when no page is open, it changes nothing.
   */
  readonly force?: boolean | undefined;
}

/** What the wheel navigation takes. Everything of the app comes in here; nothing is imported. */
export interface WheelNavProps {
  /**
   * The tree: root, its children are the areas, theirs the pages (see `distributor`/`areaNode`).
   * A start value only: the first tree is used for everything (the way through the rings, the
   * colours, the start pages, the routes of `navigateTo`); a later tree prop is ignored. An app that
   * builds an equal tree on every render therefore sees nothing change. To show a new tree, remount
   * the component with a new `key`.
   */
  readonly tree: NavNode;
  /**
   * The app's pages by id; used for the names of the jump target and of the shortcuts on the hubs (and
   * on the copy carried by a drag) and of the neighbour buttons beside an open page (also in their
   * labels): the page table's name wins over the tree's there. The rings and the path bar show the
   * tree's `node.name`.
   */
  readonly pages?: PageTable | undefined;
  /** The real page for a page id, or none (then a placeholder shows). */
  readonly pageFor?: ((page: string) => ReactNode | undefined) | undefined;
  /**
   * The page divides the whole height itself (a chat): no margins, no scrolling of the sheet. The
   * small wheel (84 × 84 px, 14 px from the right and the bottom edge) stays on top of the page and
   * no room is reserved for it: keep the bottom right corner of such a page free (a send button
   * there would lie under it), e.g. with padding on the page's own bottom row.
   */
  readonly fullHeight?: ((page: string) => boolean) | undefined;
  /** Id of the area the wheels open on. Default: the first. */
  readonly startArea?: string | undefined;
  /**
   * Node id of a page open from the start (where the app was); wins over `startArea`. A page of the
   * top ring or a deeper one (a ring in a ring: the way through the rings is the one a tap chain
   * would have built, going back shows the inner ring); an area or an unknown id is ignored. A
   * container of the top ring (a piece with an inner ring) opens no page: the wheel only turns to it
   * (the ring opens on a tap or `navigateTo`). Like every start it is no step and fires no `onPage`; `rememberKey` only stores pages of the top ring.
   */
  readonly startNode?: string | undefined;
  /**
   * Node id of the page the lower hub jumps to now; none = no jump. A hub's own shortcut that still
   * resolves wins over the jump target (a tap opens the shortcut); only without one the hub jumps. With
   * no target (or one that is not on the level shown) the hub falls back to `extraAction`, or assigns
   * the page at the contact (the page piece where the two wheels meet) on a tap. Read at every render: the hub's label and a tap use the same value.
   */
  readonly jumpTarget?: (() => string | undefined) | undefined;
  /**
   * The open page changed (node id, null = the wheel): keep it so a restarted app opens there. It is
   * also called once on mount with the starting state: `null` when the wheel shows, the page's id when
   * the app starts on a page (`startNode`, `rememberKey`, or a `navigateTo` request on the first render).
   * Only changes are reported: the same page is not told twice in a row (not again when a hidden
   * `<Activity>` is shown, not twice in StrictMode).
   * It runs in a React effect: a throw removes the whole tree (an error boundary of the app above
   * `WheelNav` catches it; none inside the package does), so the callback must still not throw
   * (callbacks of the app are the app's responsibility).
   */
  readonly onOpenChange?: ((node: string | null) => void) | undefined;
  /** Every way forward or back. */
  readonly onStep?: (() => void) | undefined;
  /** A page at the end of the tree is shown. */
  readonly onPage?: ((page: string) => void) | undefined;
  /** A short line in the top bar (for example a sync in the background). */
  readonly status?: string | undefined;
  /**
   * An extra hub button: the upper hub runs it only when `jumpTarget` is given too; the lower hub
   * runs it when `jumpTarget` names no page of the level shown (none, or one off the level).
   */
  readonly extraAction?: ExtraAction | undefined;
  /**
   * CSS selector of fields on a page that handle touch themselves: no page swipe starts on them (and
   * with `keyboardEscape` / `keyboardArrows` the keys rest inside them). Not needed for a `canvas`,
   * `video`, a box that scrolls sideways itself (`overflow-x: auto|scroll` and wider than shown) or
   * anything that uses the keys itself (the exported `KEY_OWNERS`: `input`, `textarea`, `select`,
   * `contenteditable`, `dialog`, `[aria-modal]`, the roles `slider`, `tab`, `tablist`, `textbox`,
   * `listbox`, `menu`, `toolbar`, `switch` ...; also inside a shadow root, judged by the element
   * touched): the swipe leaves those alone anyway, the same set the keys leave alone.
   */
  readonly ownGestureSelector?: string | undefined;
  /**
   * Shortcuts on the two hub gears (node ids), the start value. Drag a hub gear onto the other one to
   * point it to the page at the contact, onto the idler gear to remove it; a tap opens the page.
   * Without one a hub does what it always did (lower hub: a `jumpTarget` on the level shown, else
   * `extraAction`; upper hub: `extraAction`, only when `jumpTarget` is given too); a hub with no such
   * action takes the page at the contact (the page piece where the two wheels meet) as its shortcut on a tap. A node id longer than 300 characters is
   * never assigned as a shortcut (silently: the hub is cleared instead) and is dropped from stored or
   * given shortcuts.
   */
  readonly shortcuts?: HubShortcuts | undefined;
  /**
   * Called with the new shortcuts on every user change (to keep them in the app's own storage); not
   * for the load on mount and not for a reset by a change of `shortcutsStorageKey`.
   */
  readonly onShortcutsChange?: ((shortcuts: HubShortcuts) => void) | undefined;
  /**
   * With a key the package keeps the shortcuts itself in localStorage under it (and loads them on
   * start, unless `shortcuts` is given). Blocked or missing storage is tolerated. A change replaces
   * only the hub it touched in what is stored at that moment, so two tabs do not overwrite each
   * other's other hub. A key that changes later loads that key's shortcuts, or, when it holds
   * nothing, goes back to the start value (`shortcuts` or empty); the same when the key is removed.
   * With an app-given `shortcuts` that reset discards what the session changed.
   */
  readonly shortcutsStorageKey?: string | undefined;
  /**
   * Opt-in: with a key the package remembers the page that was open (only its node id) in
   * localStorage and opens there on the next start if the page still exists in the tree; else no page
   * is open and the wheel stands on the middle page of the first area (or of `startArea`).
   * `startNode` wins over it when the tree has it. Only pages of the top ring are stored. Blocked or
   * missing storage is tolerated. Without a key nothing is stored. A node id longer than 300
   * characters is neither stored nor read back (silently). A page is written when it changes, not on
   * every render.
   */
  readonly rememberKey?: string | undefined;
  /**
   * Where `rememberKey` keeps the node id. Default: the browser's localStorage. Only for the remembered
   * page: the hub shortcuts use localStorage under `shortcutsStorageKey` (or your own store through
   * `shortcuts` / `onShortcutsChange`).
   */
  readonly rememberStorage?: NodeStorage | undefined;
  /**
   * Show a node from outside (a link, a notification, a search hit): a page opens, an area or a
   * container turns/opens its ring, the way through the rings is the one a tap chain would have built.
   * An unknown or empty id is ignored without an error (it also does not replace a valid request that is still waiting). A request acts when its `nonce` differs from the
   * last one taken (once per nonce in a row; the same node again needs a new `nonce`); one that arrives during an open/close animation waits for its
   * end, the last one wins; the same holds while a pointer gesture runs (a wheel, a gear or a hub is
   * held by a finger or the mouse): it is carried out when the gesture is over, also when that gesture
   * itself opens a page (a tap on a piece): the request comes after it, the last one wins. A page already open
   * stays (no step, no history entry); page to page adds no history entry, opening from the wheel
   * adds one like a tap. Remembered like a normal open (`rememberKey`); `onStep`, `onPage` and
   * `onOpenChange` fire as for a tap. A request that is there on the first render is the start
   * itself: it wins over `startNode` and the remembered page, the way and the wheels begin there
   * (the app is never told about another page first, nothing else is stored). For such a first-render
   * request `onStep`/`onPage` fire once from a mount effect only when a PAGE is requested (a container
   * fires `onStep`; the root or an area of the top ring fires neither, only `onOpenChange` with `null`; an area inside a container's ring fires `onStep`), and
   * `onOpenChange` reports the target. A valid first-render request for the root ring or an area (it only
   * turns the wheel, or nothing is to do) opens neither `startNode` nor the remembered page. While a `canLeave` answer is awaited a request is
   * dropped like any other way off the page, and its nonce is used up: send it again with a new
   * nonce when the answer is in (`force` goes through). With reduced motion everything is immediate.
   * Without the prop nothing changes.
   */
  readonly navigateTo?: NavigateTo | undefined;
  /**
   * A short text per node shown as a small upright pill on the outer rim of its ring piece (pages
   * above, areas below), for example a count of open items: `(node) => count > 0 ? String(count) : undefined`.
   * `undefined`, an empty text or one that draws nothing (see `cleanBadge`) = no badge; icon-font glyphs
   * (private use) are dropped; use real characters or emoji. The pill shows at most 3 characters (graphemes: a flag or a
   * family emoji counts as one; longer: cut, ending with `…`); the cleaned text (at most 64 code points) always goes into the piece's screen reader label (`WheelTexts.badged`),
   * also where the piece is too narrow for a pill. The pill takes no taps. The function runs on every
   * render of the wheels (also while they turn): keep it cheap and pure, and give it the app's current
   * state (a new function or new data re-renders the wheels). One that throws gives no badge. Planned
   * pieces show it dimmed like their name. The page view (path bar, small wheel, neighbour buttons)
   * shows none. The hubs show and say the name of their page only, no badge. The default label is
   * `Name, 7`, which does not say what the 7 counts: set your own text with `texts.badged`, for
   * example `(name, badge) => name + ', ' + badge + ' unread'`. Without the prop nothing changes.
   */
  readonly badge?: ((node: NavNode) => string | undefined) | undefined;
  /**
   * "May I leave this page?" (unsaved input, a running upload): asked whenever an open page would be
   * left for something else: the system's back gesture or button (Android back, iPhone swipe), the
   * path bar, the small wheel, a neighbour button or swipe, and `navigateTo` (unless `force`). It
   * gets `{ from, to }`: `from` the open page's node id, `to` the node that comes next (a page, a
   * container whose ring opens, or the area or root that `navigateTo` names) or `null` when the system's
   * back, Esc (`keyboardEscape`), the path bar or the small wheel goes back to the wheel. Answer `true` to
   * leave; `false` stays; a `Promise<boolean>` lets the app ask first (its own dialog). A throw, a rejected
   * promise or any answer other than `true` stays. Not asked: opening a page from the wheel, turning
   * the wheels, closing a view inside the page (`useInnerLevel`), a `navigateTo` that changes nothing.
   *
   * While an answer is awaited another request to leave is dropped (the first dialog decides; this
   * includes a `navigateTo` request without `force`, whose nonce is then used up, so ask again with
   * a new one); the open page stays shown and nothing is locked, and an answer that arrives after the
   * way changed (a `force` request, even one that came back to the same page) or after an unmount is
   * ignored; a `force` request that leaves the page also ends the wait for that answer, so a question
   * about the new page (Esc, the small wheel, back) is asked at once and not dropped. Inside
   * `<Activity mode="hidden">` an open question stays open and its answer counts; a "yes" that comes
   * while the wheel is hidden is kept and applied at the show if the same page is still open. A
   * `navigateTo` request made while hidden runs at the show before that: with `force` the page changes
   * and the kept "yes" is dropped; without `force` the app is asked again about the page that is still
   * open (`from` is that page) and the kept "yes" is dropped, so the app sees a second question and must
   * answer it. There is no timeout: a promise that never settles blocks leaving, so the
   * app's dialog must always end. After "yes" `onStep`, `onPage` and `onOpenChange` fire as for any
   * change. The system's back: the history goes forward again to the page's entry
   * first, then the app is asked, so after a "no" the address and the state are those of the page, and every further
   * Back asks again (without the Navigation API the page gets a new entry there; README, "Known limits").
   * Closing the tab or reloading is not covered (`beforeunload` is the app's). After a "no" to a jump (`history.go(-n)`) past the
   * entry of the wheel the page stays, with a new entry after the one jumped to. Without the prop nothing changes.
   */
  readonly canLeave?: CanLeave | undefined;
  /**
   * Opt-in: the Esc key goes back like the back gesture does: first it closes a view open inside
   * the page (`useInnerLevel`), else it leaves the open page for the wheel, or an inner ring for the
   * ring above it. On the top wheel without a page nothing happens. It is asked through `canLeave`
   * like any other way off an open page. Esc is left alone when the key is held, when Ctrl, Meta, Alt
   * or Shift is down, when something handled it already (`defaultPrevented`), while a transition or
   * a drag runs, and inside fields, dialogs, menus, lists and the like (`input`, `textarea`,
   * `select`, `contenteditable`, `dialog`, `[aria-modal]`, the roles `dialog`, `listbox`, `menu`,
   * `combobox`, `slider`, `tab`, `toolbar`, `menuitem*`, `switch`, `scrollbar`, a focusable
   * `separator` and a few more: the full list is the exported `KEY_OWNERS`), inside a `canvas`,
   * `video` or a box that scrolls sideways itself
   * (`overflow-x: auto|scroll` and wider than it is shown: the keys rest there, as the swipe to the
   * page beside does), inside `ownGestureSelector`, and while the navigation is hidden with
   * `display: none` (Safari from 17.4 on). Esc also stays the popover's while a
   * `popover` that Esc closes is open (`auto`, the default, or `hint`; it closes it, the page stays
   * open). A `popover="manual"` (a toast or tooltip the app manages itself) holds neither Esc nor
   * the arrows back, whether the focus sits outside or inside it. Keys inside a shadow root are
   * judged by the element they went to (the composed path), not by its host. The key is only
   * cancelled (`preventDefault`) when it did something. One listener on `window` (the window React
   * runs in: inside an iframe or a portal into another document the keys do not reach it), removed on
   * unmount; without the prop (or `false`) none is registered and nothing changes.
   */
  readonly keyboardEscape?: boolean | undefined;
  /**
   * Opt-in: the arrow keys move through the pages. On an open page Left/Right show the page before or
   * after it in its area (like the neighbour buttons and the swipe, asked through `canLeave`), Up/Down
   * stay free to scroll the page. On the wheels Left/Right turn the wheels one page back or forward,
   * Up/Down to the area before or after (pressed quickly in a row they add up; with reduced motion
   * they act at once). Nothing happens, and the key keeps its own effect, where there is no such page
   * or area. The key is left alone in the same cases as `keyboardEscape`. The directions follow the
   * order of the tree, not the screen's writing direction (no mirroring for right-to-left).
   * Screen readers in browse mode keep the arrows for themselves. One listener on `window` (the
   * window React runs in, as for `keyboardEscape`), removed on unmount; without the prop (or
   * `false`) none is registered and nothing changes.
   */
  readonly keyboardArrows?: boolean | undefined;
  /** Texts; missing ones (and ones set to `undefined`) come from `DEFAULT_TEXTS`. */
  readonly texts?: { readonly [K in keyof WheelTexts]?: WheelTexts[K] | undefined } | undefined;
}
