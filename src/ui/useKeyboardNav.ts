// The keyboard (props `keyboardEscape`, `keyboardArrows`): one `keydown` listener on `window` while at
// least one of them is on, none otherwise. The listener sits on the window and not on the pieces
// because focus falls back to the document when a page opens or closes. What a key means is decided
// by the pure `keyboardAction`; this hook only reads the event and hands the action on. Only
// useRef/useEffect, so it is tested with a tiny hook runner.
import { useEffect, useRef } from 'react';
import { keyboardAction, type KeyAction } from '../logic/keys.ts';

export interface KeyboardNav {
  /** Prop `keyboardEscape`. */
  readonly escape: boolean;
  /** Prop `keyboardArrows`. */
  readonly arrows: boolean;
  readonly view: 'wheel' | 'page';
  /** Does the action; true when something happened (then the key's own effect is cancelled). */
  readonly perform: (action: KeyAction) => boolean;
  /**
   * The key went to the page body or to something inside the navigation. `target` is where the key
   * really went (the innermost element of the composed path, so a field inside a shadow root, not its
   * host); `path` is the whole composed path, innermost first (empty when the event has none).
   */
  readonly inScope: (target: unknown, path: readonly EventTarget[]) => boolean;
  /** The target sits in something that handles keys or touch itself (optional extra check; same arguments). */
  readonly ownGesture?: ((target: unknown, path: readonly EventTarget[]) => boolean) | undefined;
}

/**
 * Listens for Esc and the arrow keys while `escape` or `arrows` is on; nothing is registered
 * otherwise. The latest options are read at every key, so new function props need no new listener.
 * The key is cancelled (`preventDefault`) only when `perform` says something happened.
 */
export function useKeyboardNav(options: KeyboardNav): void {
  const latest = useRef(options);
  latest.current = options;
  const on = options.escape || options.arrows;
  useEffect(() => {
    if (!on) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const o = latest.current;
      // A window listener sees `e.target` rewritten to the shadow host when the key went to something
      // inside a shadow root; the first entry of the composed path is the element itself.
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const target = path[0] ?? e.target;
      const action = keyboardAction(
        {
          key: e.key,
          repeat: e.repeat,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
          isComposing: e.isComposing,
          defaultPrevented: e.defaultPrevented,
          target,
          path,
        },
        {
          escape: o.escape,
          arrows: o.arrows,
          view: o.view,
          inScope: o.inScope(target, path),
          ownGesture: o.ownGesture ? () => o.ownGesture?.(target, path) === true : undefined,
        },
      );
      if (action !== null && o.perform(action)) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [on]);
}
