// Shortcuts on the two hub gears: each hub may point to one page (by node id). Pure and UI-free:
// assigning, clearing, finding the page in a layout, and a strict, versioned text form so the
// shortcuts survive a restart. Storage is passed in (`StorageLike`), never reached for here.

import type { Layout } from './ring.ts';
import type { Hub } from './zones.ts';
import { characterUnits, ELLIPSIS_UNITS, graphemes, NORMAL_UNITS } from './text.ts';

export interface HubShortcuts {
  readonly top?: string | undefined;
  readonly bottom?: string | undefined;
}

/** The parts of `Storage` used here, so a test (or an app) can pass its own. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const VERSION = 1;
/** Longest node id accepted from stored text. */
const MAX_ID = 300;

/** The shortcuts with `hub` pointing to `nodeId`. */
export function assign(shortcuts: HubShortcuts, hub: Hub, nodeId: string): HubShortcuts {
  return validId(nodeId) ? { ...shortcuts, [hub]: nodeId } : clear(shortcuts, hub);
}

/**
 * `assign` with the answer whether the id really became the hub's shortcut: not when it is the
 * shortcut already (nothing changes) and not when `assign` rejected it (too long: the hub is cleared
 * instead). The caller flashes and announces only on `assigned`.
 */
export function tryAssign(
  shortcuts: HubShortcuts,
  hub: Hub,
  nodeId: string,
): { readonly next: HubShortcuts; readonly assigned: boolean } {
  const next = assign(shortcuts, hub, nodeId);
  return { next, assigned: next[hub] === nodeId && shortcuts[hub] !== nodeId };
}

/** The shortcuts without the one of `hub`. */
export function clear(shortcuts: HubShortcuts, hub: Hub): HubShortcuts {
  const { [hub]: _gone, ...rest } = shortcuts;
  return rest;
}

/** Index (in `layout.pages`) of the page a shortcut points to, or none (unset, or no longer there). */
export function resolveShortcut(layout: Layout, nodeId: string | undefined): number | undefined {
  if (!nodeId) return undefined;
  const k = layout.pages.findIndex((s) => s.node.id === nodeId);
  return k >= 0 ? k : undefined;
}

/** What a tap on a hub does. */
export type HubTapAction = 'shortcut' | 'old' | 'assign';

/**
 * The fallback chain of a hub tap: a resolvable shortcut opens its page; else the hub's old action
 * (lower hub: a jump target on the level shown, else the extra action; upper hub: the extra action,
 * only when a jump target is given too) runs; a hub with none assigns the page at the contact.
 */
export function hubTapAction(hasShortcut: boolean, hasOldAction: boolean): HubTapAction {
  if (hasShortcut) return 'shortcut';
  return hasOldAction ? 'old' : 'assign';
}

export const isEmpty = (s: HubShortcuts): boolean => s.top === undefined && s.bottom === undefined;

const validId = (v: unknown): v is string =>
  typeof v === 'string' && v !== '' && v.length <= MAX_ID;

/**
 * Takes anything (an app's value, parsed text) and returns clean shortcuts: only `top` and `bottom`,
 * only valid ids (an invalid hub is left out, the other stays). A wrong type or an unknown field
 * gives empty shortcuts.
 */
export function cleanShortcuts(value: unknown): HubShortcuts {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'top' && key !== 'bottom') return {};
  }
  // own properties only: an inherited `top`/`bottom` (prototype) is no shortcut
  const own = (key: string): unknown => (Object.hasOwn(record, key) ? record[key] : undefined);
  const top = own('top');
  const bottom = own('bottom');
  // each hub on its own: an invalid one is left out, the other stays
  return {
    ...(validId(top) ? { top } : {}),
    ...(validId(bottom) ? { bottom } : {}),
  };
}

/** The shortcuts as versioned JSON text (`{"v":1,"top":…,"bottom":…}`). */
export function serializeShortcuts(shortcuts: HubShortcuts): string {
  const { top, bottom } = cleanShortcuts(shortcuts);
  return JSON.stringify({
    v: VERSION,
    ...(top !== undefined ? { top } : {}),
    ...(bottom !== undefined ? { bottom } : {}),
  });
}

/** Strict reverse of `serializeShortcuts`: garbage, another version, unknown fields → empty. Never throws. */
export function parseShortcuts(text: unknown): HubShortcuts {
  if (typeof text !== 'string') return {};
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
    const { v, ...fields } = data as Record<string, unknown>;
    return v === VERSION ? cleanShortcuts(fields) : {};
  } catch {
    return {};
  }
}

/** Loads shortcuts from `storage` under `key`; no storage, nothing stored, or any error → empty. */
export function loadShortcuts(storage: StorageLike | undefined, key: string): HubShortcuts {
  try {
    return parseShortcuts(storage?.getItem(key));
  } catch {
    return {};
  }
}

/** Saves shortcuts (empty ones remove the entry); false when there is no storage or it refused. */
export function saveShortcuts(
  storage: StorageLike | undefined,
  key: string,
  shortcuts: HubShortcuts,
): boolean {
  if (!storage) return false;
  try {
    if (isEmpty(shortcuts)) storage.removeItem(key);
    else storage.setItem(key, serializeShortcuts(shortcuts));
    return true;
  } catch {
    return false;
  }
}

/**
 * A name made to fit a hub of `width` px: the font shrinks down to `minSize`, then the text is cut
 * with an ellipsis. The width is estimated by `textWidthEm` (CJK 1.02 em, emoji 1.25, the ellipsis 1.02,
 * wide capitals 0.78 and more, the average letter 0.58 em); the cut falls on a character (grapheme) boundary, so a flag, a
 * joined emoji or a letter with its marks is never cut in half and no joiner stands before the ellipsis.
 */
export function fitLabel(
  name: string,
  width: number,
  size: number,
  minSize = 8,
): { readonly text: string; readonly size: number } {
  const letters = Array.from(graphemes(name));
  const widths = letters.map(characterUnits);
  const total = widths.reduce((sum, w) => sum + w, 0);
  const fitting = Math.min(size, width / (Math.max(NORMAL_UNITS, total) / 100));
  if (fitting >= minSize) return { text: name, size: fitting };
  const budget = (width / minSize) * 100;
  if (letters.length <= 1 || total <= budget) return { text: name, size: minSize };
  let kept = 0;
  let used = ELLIPSIS_UNITS;
  while (kept < letters.length - 1 && used + (widths[kept] ?? 0) <= budget) {
    used += widths[kept] ?? 0;
    kept += 1;
  }
  return { text: `${letters.slice(0, Math.max(1, kept)).join('')}…`, size: minSize };
}
