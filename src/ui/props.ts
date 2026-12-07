import type { ReactNode } from 'react';
import type { NodeStorage } from '../logic/lastNode.ts';
import type { HubShortcuts } from '../logic/shortcuts.ts';
import type { NavNode, PageTable } from '../logic/tree.ts';

/** Every text the package shows. The app passes the ones it wants to change (any language). */
export interface WheelTexts {
  /** Label of the whole navigation (screen readers). */
  readonly navigation: string;
  /** Label of the way shown at the top (screen readers). */
  readonly path: string;
  /** Label of the lower hub when it jumps to the jump target. */
  readonly jumpToTarget: string;
  /** Appended to the label of a planned piece (screen readers). */
  readonly planned: string;
  /** Label of the button to the page beside this one. */
  readonly neighbour: (name: string) => string;
  /** Label of the small wheel that goes one level back. */
  readonly backTo: (name: string) => string;
  /** Placeholder of a planned page. */
  readonly placeholderPlanned: string;
  /** Placeholder of a page the app does not draw yet. */
  readonly placeholder: (name: string) => string;
  /** Label of a hub that holds a shortcut to the page `name`. */
  readonly shortcutFor: (name: string) => string;
  /** Label of a hub with nothing to do yet: a tap makes the page at the contact its shortcut. */
  readonly shortcutAssign: (name: string) => string;
  /** Same without a page name (no page at the contact); also the fallback for an old action without a label. */
  readonly shortcutEmpty: string;
  /** Shown on the idler gear while a hub gear is carried over it: drop to remove the shortcut. */
  readonly shortcutDelete: string;
  /**
   * Label of a ring piece that has a badge (`WheelNavProps.badge`), with the badge in full (also when
   * the pill shows it cut or not at all). Optional, so apps that type a complete `WheelTexts` keep compiling.
   */
  readonly badged?: (name: string, badge: string) => string;
}

export const DEFAULT_TEXTS: Required<WheelTexts> = {
  navigation: 'Navigation',
  path: 'Path',
  jumpToTarget: 'Jump to the suggested page',
  planned: ' (planned)',
  neighbour: (name) => `Next to: ${name}`,
  backTo: (name) => `Back to ${name}`,
  placeholderPlanned: 'This page is planned and will come later.',
  placeholder: (name) => `The page “${name}” will go here.`,
  shortcutFor: (name) => `Shortcut to ${name}`,
  shortcutAssign: (name) => `Set shortcut to ${name}`,
  shortcutEmpty: 'Set shortcut to the current page',
  shortcutDelete: 'Remove shortcut',
  badged: (name, badge) => `${name}, ${badge}`,
};

/** An extra round button in the upper hub (and, without a jump target, the lower one). */
export interface ExtraAction {
  /** Its visible text and screen reader label. */
  readonly label: string;
  readonly onActivate: () => void;
}

/**
 * A request from the app to show a node (`WheelNavProps.navigateTo`). The same node again needs a
 * new `nonce`; the same `nonce` is never acted on twice.
 */
export interface NavigateTo {
  /** Node id of a page (opens it), of an area (the wheel turns to it) or of a container (its ring opens). */
  readonly node: string;
  /** Any number; the request acts when it differs from the last one taken (count up, or `Date.now()`). */
  readonly nonce: number;
  /**
   * Reserved for a later "may I leave?" check: it will skip it. No effect in this version, so apps
   * may already pass it.
   */
  readonly force?: boolean | undefined;
}

/** What the wheel navigation takes. Everything of the app comes in here; nothing is imported. */
export interface WheelNavProps {
  /**
   * The tree: root, its children are the areas, theirs the pages (see `distributor`/`areaNode`).
   * A start value only: the way through the rings keeps the first tree, so a later new tree is not
   * fully taken over. To show a new tree, remount the component with a new `key`.
   */
  readonly tree: NavNode;
  /** The app's pages by id; used for the name of the jump target on the lower hub. */
  readonly pages?: PageTable | undefined;
  /** The real page for a page id, or none (then a placeholder shows). */
  readonly pageFor?: ((page: string) => ReactNode | undefined) | undefined;
  /** The page divides the whole height itself (a chat): no margins, no scrolling of the sheet. */
  readonly fullHeight?: ((page: string) => boolean) | undefined;
  /** Id of the area the wheels open on. Default: the first. */
  readonly startArea?: string | undefined;
  /** Node id of a page open from the start (where the app was); wins over `startArea`. */
  readonly startNode?: string | undefined;
  /** Node id of the page the lower hub jumps to now; none = no jump (the hub then falls back to its shortcut, `extraAction`, or assigns the page at the contact on a tap). */
  readonly jumpTarget?: (() => string | undefined) | undefined;
  /** The open page changed (node id, null = the wheel): keep it so a restarted app opens there. */
  readonly onOpenChange?: ((node: string | null) => void) | undefined;
  /** Every way forward or back. */
  readonly onStep?: (() => void) | undefined;
  /** A page at the end of the tree is shown. */
  readonly onPage?: ((page: string) => void) | undefined;
  /** A short line in the top bar (for example a sync in the background). */
  readonly status?: string | undefined;
  /** An extra hub button (the upper hub; the lower one too while there is no jump target). */
  readonly extraAction?: ExtraAction | undefined;
  /** CSS selector of fields on a page that handle touch themselves: no page swipe starts on them. */
  readonly ownGestureSelector?: string | undefined;
  /**
   * Shortcuts on the two hub gears (node ids), the start value. Drag a hub gear onto the other one to
   * point it to the page at the contact, onto the idler gear to remove it; a tap opens the page.
   * Without one a hub does what it always did (jump target, extra action); a hub with neither
   * takes the page at the contact as its shortcut on a tap.
   */
  readonly shortcuts?: HubShortcuts | undefined;
  /** Called with the new shortcuts on every change (to keep them in the app's own storage). */
  readonly onShortcutsChange?: ((shortcuts: HubShortcuts) => void) | undefined;
  /**
   * With a key the package keeps the shortcuts itself in localStorage under it (and loads them on
   * start, unless `shortcuts` is given). Blocked or missing storage is tolerated.
   */
  readonly shortcutsStorageKey?: string | undefined;
  /**
   * Opt-in: with a key the package remembers the page that was open (only its node id) in
   * localStorage and opens there on the next start if the page still exists in the tree, else on the
   * first page. `startNode` wins over it when the tree has it. Only pages of the top ring are stored. Blocked or missing storage is tolerated. Without a key
   * nothing is stored.
   */
  readonly rememberKey?: string | undefined;
  /** Where `rememberKey` keeps the node id. Default: the browser's localStorage. */
  readonly rememberStorage?: NodeStorage | undefined;
  /**
   * Show a node from outside (a link, a notification, a search hit): a page opens, an area or a
   * container turns/opens its ring, the way through the rings is the one a tap chain would have built.
   * An unknown or empty id is ignored without an error. A request acts once per `nonce` (the same
   * node again needs a new `nonce`); one that arrives during an open/close animation waits for its
   * end, the last one wins. A page already open stays (no step, no history entry); page to page adds
   * no history entry, opening from the wheel adds one like a tap. Remembered like a normal open
   * (`rememberKey`); `onStep`, `onPage` and `onOpenChange` fire as for a tap. Set on the first render it
   * wins over `startNode` and the remembered page. With reduced motion everything is immediate.
   * Without the prop nothing changes.
   */
  readonly navigateTo?: NavigateTo | undefined;
  /**
   * A short text per node shown as a small upright pill on the outer rim of its ring piece (pages
   * above, areas below), for example a count of open items: `(node) => count > 0 ? String(count) : undefined`.
   * `undefined` or an empty text = no badge. The pill shows at most 3 characters (longer: cut, ending
   * with `…`); the full text always goes into the piece's screen reader label (`WheelTexts.badged`),
   * also where the piece is too narrow for a pill. The pill takes no taps. The function runs on every
   * render of the wheels (also while they turn): keep it cheap and pure, and give it the app's current
   * state (a new function or new data re-renders the wheels). One that throws gives no badge. Planned
   * pieces show it dimmed like their name. The page view (path bar, small wheel, neighbour buttons)
   * shows none. Without the prop nothing changes.
   */
  readonly badge?: ((node: NavNode) => string | undefined) | undefined;
  /** Texts; missing ones come from `DEFAULT_TEXTS`. */
  readonly texts?: Partial<WheelTexts> | undefined;
}
