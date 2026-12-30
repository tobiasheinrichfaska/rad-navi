import { useCallback, useEffect, useRef, useState } from 'react';
import {
  assign,
  clear,
  cleanShortcuts,
  isEmpty,
  loadShortcuts,
  parseShortcuts,
  saveShortcuts,
  type HubShortcuts,
  type StorageLike,
} from '../logic/shortcuts.ts';

/** The browser's localStorage, or none (server rendering, blocked storage: reaching it may throw). */
export function browserStorage(): StorageLike | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

const HUBS = ['top', 'bottom'] as const;

/** The stored text under `key`: null = nothing stored, undefined = storage missing or it refused. */
function readRaw(storage: StorageLike | undefined, key: string): string | null | undefined {
  try {
    return storage?.getItem(key);
  } catch {
    return undefined;
  }
}

/**
 * The hubs' shortcuts as state. Start: the app's `initial` value, else what the package stored under
 * `storageKey`. Every change goes to `onChange` and, with a key, to the storage. Without storage
 * (or when it refuses) everything still works, the shortcuts just do not survive a restart.
 *
 * Several tabs share the stored value: a change is merged into what is stored at that moment (only
 * the hub that changed is replaced, the other one keeps the value another tab stored), so two tabs do
 * not overwrite each other's hub (not with an app-given `initial`: then the app owns the value and
 * nothing is merged or loaded). The merge starts from this tab's own state when the stored value is
 * missing, unreadable (garbage, another version) or empty: the other hub is then kept, only the
 * changed hub is replaced. The same after a change that could not be stored (a full storage): what is
 * stored is older than this tab's state then.
 * A new `storageKey` at runtime loads that key's shortcuts, or, when it holds nothing, goes back to the
 * start value (`initial` or empty), never carrying the old key's shortcuts over; the same when the key
 * goes away (becomes `undefined`): the old key's shortcuts leave the state and nothing is saved.
 * The effect also runs again with an unchanged key when `<Activity>` shows the hidden wheel again (React
 * cleans every effect up at the hide and sets it up again at the show, the state stays): then nothing is
 * reset, so shortcuts set at runtime survive. With a key the storage stays the truth (loaded again, it
 * holds what this tab wrote); without a key, or when the storage is empty, blocked or could not take the last
 * change, the state stays.
 * Decided limitation: there is no `storage` event listener. A hub cleared in another tab (the last
 * shortcut removed deletes the key, and a missing key looks like "nothing stored") comes back with
 * this tab's next change, and a hub set in another tab only shows here at the next change or load.
 */
export function useShortcuts(
  initial: HubShortcuts | undefined,
  storageKey: string | undefined,
  onChange: ((shortcuts: HubShortcuts) => void) | undefined,
  storage: StorageLike | undefined = undefined,
) {
  const [shortcuts, setState] = useState<HubShortcuts>(() =>
    initial ? cleanShortcuts(initial) : {},
  );
  const current = useRef(shortcuts);
  const change = useRef(onChange);
  change.current = onChange;
  const given = initial !== undefined;
  const start = useRef(shortcuts); // the start value, as of the first render
  // The key the effect last ran with (null = it never ran). Only a key that really differs from it resets
  // the state: the effect also runs again with the same key when `<Activity>` shows the wheel again.
  const seen = useRef<{ key: string | undefined } | null>(null);
  /** The last change could not be stored. */
  const unsaved = useRef(false);
  // Loading waits for the mount: for the shortcuts, server rendering and the first client render agree
  // (not for the whole wheel: dark mode and `rememberKey` read the browser while rendering, see
  // CLAUDE.md, Known Limitations, client-side rendering only).
  useEffect(() => {
    const changed = seen.current !== null && seen.current.key !== storageKey;
    seen.current = { key: storageKey };
    if (!changed && unsaved.current) return; // shown again: what is stored is older than the state
    unsaved.current = false;
    if (!storageKey) {
      if (changed) {
        // the key went away: back to the start value, the old key's shortcuts are not kept
        current.current = start.current;
        setState(start.current);
      }
      return;
    }
    const stored = given ? {} : loadShortcuts(storage ?? browserStorage(), storageKey);
    if (!isEmpty(stored)) {
      current.current = stored;
      setState(stored);
    } else if (changed) {
      // a new key that holds nothing: back to the start value, not the old key's shortcuts
      current.current = start.current;
      setState(start.current);
    }
    // load once per key (`initial` and `storage` are start values)
  }, [storageKey]);
  const set = useCallback(
    (next: HubShortcuts) => {
      let merged = next;
      if (storageKey && !given) {
        // another tab may have changed the other hub: replace only the hubs this change touched; with
        // nothing usable stored (missing, garbage, another version) start from this tab's own state
        const stored = parseShortcuts(readRaw(storage ?? browserStorage(), storageKey));
        merged = isEmpty(stored) || unsaved.current ? current.current : stored;
        for (const hub of HUBS) {
          if (next[hub] !== current.current[hub])
            merged = next[hub] === undefined ? clear(merged, hub) : assign(merged, hub, next[hub]);
        }
      }
      current.current = merged;
      setState(merged);
      if (storageKey)
        unsaved.current = !saveShortcuts(storage ?? browserStorage(), storageKey, merged);
      change.current?.(merged);
    },
    [storageKey, storage, given],
  );
  return { shortcuts, current, set };
}
