import { useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { NavNode } from '../logic/tree.ts';
import { NO_BOX, surfaces, useDark, useReducedMotion } from './colors.ts';
import { DEFAULT_TEXTS, type WheelTexts } from './props.ts';

const borderless: CSSProperties = {
  border: 'none',
  background: 'transparent',
  font: 'inherit',
  color: 'inherit',
  padding: '6px 4px',
  cursor: 'pointer',
};

/**
 * One line that is cut with an ellipsis when it does not fit (a path entry with a very long name).
 * No `min-width`/`max-width` here: a flex item with `overflow: hidden` has an automatic minimum size
 * of 0 and shrinks inside its wrapper, which carries the `max-width: 100%` (see the path bar).
 */
const ellipsis: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

/** The navigation over the whole screen: the way from the start at the top (each step tappable). */
export function Frame({
  path,
  onJump,
  status,
  texts = DEFAULT_TEXTS,
  rootRef,
  current = 'page',
  children,
}: {
  path: readonly NavNode[];
  onJump: (index: number) => void;
  /** One short line at the right of the way (for example a sync in the background). */
  status?: string | undefined;
  texts?: Pick<WheelTexts, 'navigation' | 'path'> | undefined;
  /** Gets the outer element (no markup of its own; the keyboard hook asks whether a key went inside). */
  rootRef?: Ref<HTMLDivElement> | undefined;
  /**
   * What the last entry of the way is for a screen reader: `page` (a page is open, default) or
   * `location` (the wheels are shown, no page is open: the entry is where the wheels are, not a page).
   */
  current?: 'page' | 'location' | undefined;
  children: ReactNode;
}) {
  const f = surfaces(useDark());
  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={texts.navigation}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        background: f.ground,
        color: f.text,
        fontFamily: 'system-ui, sans-serif',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
        // Inherited by every field: no tap box (see NO_BOX).
        WebkitTapHighlightColor: NO_BOX.WebkitTapHighlightColor,
      }}
    >
      <nav
        aria-label={texts.path}
        style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 4px 4px 10px' }}
      >
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            fontSize: 16,
          }}
        >
          {path.map((k, i) => (
            // `maxWidth` + `minWidth: 0`: an entry never grows past the bar; a long name is cut with an
            // ellipsis (visually only: the accessible name is the full text, `title` shows it on hover)
            <span
              key={k.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                maxWidth: '100%',
                minWidth: 0,
              }}
            >
              {i > 0 && <span style={{ color: f.quiet, padding: '0 2px', flexShrink: 0 }}>›</span>}
              {i < path.length - 1 ? (
                <button
                  type="button"
                  title={k.name}
                  style={{ ...borderless, ...ellipsis, textDecoration: 'underline' }}
                  onClick={() => onJump(i)}
                >
                  {k.name}
                </button>
              ) : (
                <strong
                  aria-current={current}
                  title={k.name}
                  style={{ padding: '6px 4px', ...ellipsis }}
                >
                  {k.name}
                </strong>
              )}
            </span>
          ))}
        </div>
        {/* always in the page (empty without a status): a screen reader only announces a change of
            a live region that was there before the change */}
        <span
          role="status"
          title={status || undefined}
          style={{
            fontSize: 12,
            color: f.quiet,
            maxWidth: '45%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            padding: status ? '0 6px' : 0,
          }}
        >
          {status}
        </span>
      </nav>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>{children}</div>
    </div>
  );
}

/** A page appears out of the field that grew over the screen: it fades in, a little from below. */
export function FadeIn({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  // Once per appearance: `<Activity>` sets every effect up again at a show (StrictMode does too), and
  // the page that was open all along must not fade in again. Like `toldOpen` and `announced` in WheelNav.
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    if (reducedMotion) return;
    // `animate` is missing in some environments (test DOMs such as jsdom/happy-dom): then the page just appears
    ref.current?.animate?.(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'ease-out' },
    );
    // once, when the page appears
  }, []);
  return (
    <div ref={ref} style={{ height: '100%' }}>
      {children}
    </div>
  );
}

/** A page the app does not draw (yet): its name on its area's colour. */
export function Placeholder({
  node,
  color,
  texts = DEFAULT_TEXTS,
}: {
  node: NavNode;
  color: string;
  texts?: Pick<WheelTexts, 'placeholder' | 'placeholderPlanned'> | undefined;
}) {
  return (
    <div
      data-placeholder=""
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '0 12px 12px',
        boxSizing: 'border-box',
        // a scroll container like the real page's: a wheel or a drag over it does not scroll the app
        // behind (the same rule as `data-page-scroll` in WheelNav)
        overflowY: 'auto',
        // never a sideways scroller: with `overflow-y: auto` the computed `overflow-x` is `auto` too, and
        // an own-gesture check would then take a long name for a box that scrolls sideways
        overflowX: 'hidden',
        overscrollBehavior: 'var(--rn-overscroll, contain)',
        // the swipe area's horizontal pan claim must reach the touch inside this scroll container (see
        // `SwipeArea` in WheelNav): touch-action stops being inherited at a scroller
        touchAction: 'pan-y pinch-zoom',
      }}
    >
      <div
        style={{
          background: color,
          color: '#fff',
          borderRadius: 14,
          padding: '28px 18px',
          fontSize: 30,
          fontWeight: 700,
          opacity: node.planned ? 0.6 : 1,
          // a long unbreakable name wraps inside the card instead of running out of it
          overflowWrap: 'anywhere',
          minWidth: 0,
        }}
      >
        {node.name}
      </div>
      <p style={{ margin: 0, fontSize: 17, overflowWrap: 'anywhere' }}>
        {node.planned ? texts.placeholderPlanned : texts.placeholder(node.name)}
      </p>
    </div>
  );
}
