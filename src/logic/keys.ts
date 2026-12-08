// What a key press does to the wheels (props `keyboardEscape`, `keyboardArrows`) as a pure decision:
// no DOM, no React. The caller says where the key went (`target`, a thing that answers `closest`), what
// is switched on and which view is shown; the answer is an action or `null` (the key stays untouched).

/**
 * What a key asks for: `back` (Esc: the way the back gesture goes, one level back), `previous` / `next`
 * (the page before / after: a neighbour page on an open page, one page of the wheel on the wheel view),
 * `areaPrevious` / `areaNext` (the area before / after, wheel view only).
 */
export type KeyAction = 'back' | 'previous' | 'next' | 'areaPrevious' | 'areaNext';

/** The element a key went to: anything that can tell whether it sits inside a selector. */
export interface KeyTarget {
  closest(selector: string): unknown;
  /** The document the element lives in (to find an open popover that is not around it). */
  readonly ownerDocument?: { querySelector(selector: string): unknown } | null | undefined;
  readonly isContentEditable?: boolean | undefined;
}

/** The parts of a keyboard event the decision reads (a `KeyboardEvent` fits). */
export interface KeyInput {
  readonly key: string;
  /** The key is held (auto-repeat). */
  readonly repeat?: boolean | undefined;
  readonly ctrlKey?: boolean | undefined;
  readonly metaKey?: boolean | undefined;
  readonly altKey?: boolean | undefined;
  readonly shiftKey?: boolean | undefined;
  /** Text composition (an input method) is running. */
  readonly isComposing?: boolean | undefined;
  /** Somebody handled the event already. */
  readonly defaultPrevented: boolean;
  /** Where the key went; `null`, `window`, `document` or a node without `closest` count as the page body. */
  readonly target: unknown;
  /**
   * The event's composed path (`composedPath()`), innermost first. The `target` a window listener sees
   * is the shadow host when the key went to something inside a shadow root; with the path every
   * element on the way counts (a field in a shadow root, a dialog around the host). Optional: without
   * it only `target` is looked at.
   */
  readonly path?: readonly unknown[] | undefined;
}

/** What the caller knows about the situation. */
export interface KeyContext {
  /** Prop `keyboardEscape`. */
  readonly escape: boolean;
  /** Prop `keyboardArrows`. */
  readonly arrows: boolean;
  /** An open page (`page`) or the wheels (`wheel`). */
  readonly view: 'wheel' | 'page';
  /** The key went to the page body or to something inside the navigation (not to another part of the app). */
  readonly inScope: boolean;
  /** Called last and only when the key would act: the target sits in something that handles keys or touch itself. */
  readonly ownGesture?: (() => boolean) | undefined;
}

/**
 * Things that use these keys themselves: fields, dialogs, menus, lists, sliders, tabs, toolbars,
 * switches, scrollbars, splitters (a focusable separator), media (an open popover is
 * `OPEN_ESC_POPOVER`, asked separately). A key
 * pressed inside one of them is theirs (Esc closes a dropdown, arrows move a caret or a choice).
 */
export const KEY_OWNERS = [
  'input',
  'textarea',
  'select',
  'dialog',
  'video',
  'audio',
  '[contenteditable]:not([contenteditable="false"])',
  '[aria-modal="true"]',
  ...[
    'dialog',
    'alertdialog',
    'listbox',
    'menu',
    'menubar',
    'combobox',
    'slider',
    'spinbutton',
    'textbox',
    'searchbox',
    'tab',
    'tablist',
    'radiogroup',
    'tree',
    'treegrid',
    'grid',
    'toolbar',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'switch',
    'scrollbar',
  ].map((role) => `[role="${role}"]`),
  // a separator is only a thing to use when it can be focused (a splitter moved by the arrows)
  '[role="separator"][tabindex]',
].join(', ');

/** An element that can tell whether it matches a selector (`Element.matches`). */
interface Matchable {
  matches(selector: string): unknown;
  readonly isContentEditable?: boolean | undefined;
}

/**
 * Is this very element one of `KEY_OWNERS` (a field, a slider, a tab list, an editable element, a
 * dialog ...) or an open popover that Esc closes? Asked of the element itself, never of its parents
 * (`matches`, not `closest`), so a caller walking up from a touch or key target can stop where it
 * likes. The page swipe uses it for the same set of things that keep the keys: a swipe that starts on
 * one of them stays theirs. Anything that cannot answer is not an owner.
 */
export function isKeyOwner(el: unknown): boolean {
  if (typeof el !== 'object' || el === null) return false;
  const t = el as Partial<Matchable>;
  if (t.isContentEditable === true) return true;
  if (typeof t.matches !== 'function') return false;
  const matches = t.matches.bind(t);
  return !!matches(KEY_OWNERS) || safely(() => matches(OPEN_ESC_POPOVER));
}

/**
 * Any open popover (the `popover` attribute), `manual` included. No longer asked by `ownsKeys` (a
 * `manual` popover is not a key owner, see `OPEN_ESC_POPOVER`); kept as an export.
 */
export const OPEN_POPOVER = '[popover]:popover-open';

/**
 * An open popover that owns the keys: `auto` (also `popover` without a value or with an unknown value,
 * which count as `auto`) and `hint`. Kept out of `KEY_OWNERS` on purpose: a browser that does not know
 * `:popover-open` (before Safari 17, Firefox 125) throws on the whole selector list, which would kill
 * the keys everywhere, so it is asked on its own, inside a try/catch. A `popover="manual"` (a toast, a
 * tooltip the app manages itself) is not closed by Esc and holds no keys back, whether the focus sits
 * outside it or inside it (a real widget inside it is a key owner by its own element or role).
 */
export const OPEN_ESC_POPOVER = '[popover]:not([popover="manual" i]):popover-open';

/** `fn` for a selector the browser may not know: an unknown selector counts as no match. */
function safely(fn: () => unknown): boolean {
  try {
    return !!fn();
  } catch {
    return false;
  }
}

/**
 * True when the target is (inside) a thing of `KEY_OWNERS`, or inside an open `auto`/`hint` popover.
 * Targets without `closest` (window, document) are not. With `path` (the event's composed path), every
 * element on it is asked too, so a key that went into a shadow root is judged by what is in there and
 * around its host.
 */
export function ownsKeys(target: unknown, path?: readonly unknown[]): boolean {
  if (ownsKeysAt(target)) return true;
  return path !== undefined && path.some((el) => el !== target && ownsKeysAt(el));
}

function ownsKeysAt(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const t = target as Partial<KeyTarget>;
  if (t.isContentEditable === true) return true;
  if (typeof t.closest !== 'function') return false;
  const closest = t.closest.bind(t);
  return !!closest(KEY_OWNERS) || safely(() => closest(OPEN_ESC_POPOVER));
}

/**
 * Is any popover open that Esc closes (`OPEN_ESC_POPOVER`; not `manual`)? Esc closes it (light
 * dismiss) even when the focus sits outside it, e.g. on the button that opened it, so this Esc is the
 * popover's, not the navigation's. Asked in the target's document and in every shadow root around the
 * target (a popover and its button in a shadow root are invisible to the document's `querySelector`);
 * `path` (the composed path) adds the shadow roots on it. Each question runs on its own inside a
 * try/catch (a browser without `:popover-open` throws and counts as no match).
 */
function popoverOpenFor(target: unknown, path?: readonly unknown[]): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const roots = new Set<unknown>();
  const doc = (target as Partial<KeyTarget>).ownerDocument;
  if (doc) roots.add(doc);
  // up through the shadow roots the target sits in: its root, then its host's root, ...
  let node: unknown = target;
  for (let i = 0; i < 32 && typeof node === 'object' && node !== null; i++) {
    const n = node as { getRootNode?: () => unknown };
    let root: unknown;
    try {
      root = typeof n.getRootNode === 'function' ? n.getRootNode() : undefined;
    } catch {
      break;
    }
    if (typeof root !== 'object' || root === null || root === node) break;
    roots.add(root);
    node = (root as { host?: unknown }).host;
  }
  for (const el of path ?? []) {
    // a shadow root on the composed path (nodeType 11)
    if (typeof el === 'object' && el !== null && (el as { nodeType?: unknown }).nodeType === 11)
      roots.add(el);
  }
  for (const root of roots) {
    const r = root as { querySelector?: (s: string) => unknown };
    if (typeof r.querySelector !== 'function') continue;
    if (safely(() => r.querySelector?.(OPEN_ESC_POPOVER))) return true;
  }
  return false;
}

/**
 * The action for a key press, or `null`. Always `null` when: the matching prop is off, the event was
 * handled already, the key is held (`repeat`), a text composition runs, Ctrl/Meta/Alt/Shift is down,
 * the target lies outside the navigation, or the target (or something around it) uses the key itself.
 * Esc: `back` in both views. Left/Right: `previous`/`next` in both views. Up/Down: `areaPrevious` /
 * `areaNext` on the wheel view only; on an open page they stay free to scroll it.
 */
export function keyboardAction(input: KeyInput, context: KeyContext): KeyAction | null {
  const action = actionFor(input.key, context);
  if (action === null) return null;
  if (input.defaultPrevented || input.repeat === true || input.isComposing === true) return null;
  if (input.ctrlKey === true || input.metaKey === true || input.altKey === true) return null;
  if (input.shiftKey === true) return null;
  if (!context.inScope) return null;
  if (ownsKeys(input.target, input.path)) return null;
  if (input.key === 'Escape' && popoverOpenFor(input.target, input.path)) return null;
  if (context.ownGesture?.() === true) return null;
  return action;
}

function actionFor(key: string, context: KeyContext): KeyAction | null {
  if (key === 'Escape') return context.escape ? 'back' : null;
  if (!context.arrows) return null;
  switch (key) {
    case 'ArrowLeft':
      return 'previous';
    case 'ArrowRight':
      return 'next';
    case 'ArrowUp':
      return context.view === 'wheel' ? 'areaPrevious' : null;
    case 'ArrowDown':
      return context.view === 'wheel' ? 'areaNext' : null;
    default:
      return null;
  }
}
