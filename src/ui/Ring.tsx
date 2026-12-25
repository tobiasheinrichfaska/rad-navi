import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import type { NavNode } from '../logic/tree.ts';
import { wedgePath, type Wedge } from '../logic/wheel.ts';
import { fitBadge } from '../logic/badge.ts';
import { fontSizeForRay, rayTextRotation } from '../logic/ring.ts';
import { NO_BOX, type Surfaces } from './colors.ts';
import { DEFAULT_TEXTS } from './props.ts';
import { pointAt } from './wheelDrawing.ts';

/** A page growing out of its piece over the wheel, or shrinking back into it (no name, no taps). */
export function RingGhost({
  wedge,
  cx,
  cy,
  inner,
  outer,
  color,
  opacity,
}: {
  wedge: Wedge;
  cx: number;
  cy: number;
  inner: number;
  outer: number;
  color: string;
  opacity: number;
}) {
  return (
    <path
      transform={`translate(${cx} ${cy})`}
      d={wedgePath(wedge, outer, inner)}
      fill={color}
      opacity={opacity}
      style={{ pointerEvents: 'none' }}
    />
  );
}

export interface RingPiece {
  readonly id: string;
  readonly node: NavNode;
  readonly wedge: Wedge;
  readonly color: string;
  readonly opacity?: number | undefined;
  /** Opacity of the name (0 hides it). */
  readonly labelOpacity?: number | undefined;
  readonly marked?: boolean | undefined;
  /** Name for screen readers (none: the node's name); `WheelNav` sets it for every page (`Page · Area`). */
  readonly label?: string | undefined;
  /** The app's badge text for this piece (cleaned by `cleanBadge`: at most 64 code points); the pill shows it cut, the label the cleaned text. */
  readonly badge?: string | undefined;
  /** Keyboard and screen readers open it (pointer taps go through the wheel). */
  readonly choose?: (() => void) | undefined;
  /**
   * The keyboard (`:focus-visible`) focused the piece: the argument says whether its name lies outside the
   * wheel area, where no focus contour can be seen. The app may turn the wheel until the piece shows. Not called
   * for a mouse or touch focus, nor when the window gets the focus back that the piece had kept.
   */
  readonly reveal?: ((outOfSight: boolean) => void) | undefined;
}

/**
 * Does the name of this piece lie outside the area that the wheel's svg shows (and the window)? Then a focus
 * contour on it would not be seen. Without layout (no `ownerSVGElement`, no rectangles) nothing is out of sight.
 */
export function outOfSight(piece: Element): boolean {
  const svg = (piece as SVGElement).ownerSVGElement;
  if (!svg || typeof piece.getBoundingClientRect !== 'function') return false;
  const r = (piece.querySelector('text') ?? piece).getBoundingClientRect();
  const a = svg.getBoundingClientRect();
  const root = piece.ownerDocument?.documentElement;
  const x = (r.left + r.right) / 2;
  const y = (r.top + r.bottom) / 2;
  const left = Math.max(a.left, 0);
  const top = Math.max(a.top, 0);
  const right = root ? Math.min(a.right, root.clientWidth) : a.right;
  const bottom = root ? Math.min(a.bottom, root.clientHeight) : a.bottom;
  return x < left || x > right || y < top || y > bottom;
}

/**
 * One ring of a wheel drawn in pixels around (cx, cy): pieces with their names along the ray. Marked
 * pieces get their outline above the neighbours.
 */
export function Ring({
  pieces,
  cx,
  cy,
  inner,
  outer,
  baseFont,
  seeThrough = 1,
  plannedLabel = DEFAULT_TEXTS.planned,
  badgedLabel,
  surfaces,
  initialFocusedId,
}: {
  pieces: readonly RingPiece[];
  cx: number;
  cy: number;
  inner: number;
  outer: number;
  baseFont: number;
  /** Fill opacity of the pieces: below 1 something behind the ring shows through. */
  seeThrough?: number | undefined;
  plannedLabel?: string | undefined;
  /** Label of a piece with a badge: (name, badge); default `DEFAULT_TEXTS.badged`. */
  badgedLabel?: ((name: string, badge: string) => string) | undefined;
  surfaces: Surfaces;
  /** Start value of the keyboard-focused piece (for rendering checks). */
  initialFocusedId?: string | undefined;
}) {
  // the focused piece's contour is drawn after all pieces, so no neighbour covers it
  const [focusedId, setFocusedId] = useState<string | undefined>(initialFocusedId);
  // A focused piece that is rebuilt away (a page opens, the level changes) loses its focus without a
  // blur, and this ring may stay mounted: the contour would be drawn again later without any focus.
  // So after every render the contour is only kept while the focus is really inside this ring.
  const group = useRef<SVGGElement | null>(null);
  useEffect(() => {
    const g = group.current;
    if (!focusedId || !g) return;
    const root = g.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    if (!(active && g.contains(active))) setFocusedId(undefined);
  });
  // The piece that kept the focus when the whole window lost it: the focus event of the return is no new focus.
  const left = useRef<EventTarget | null>(null);
  useEffect(() => {
    // The window gets its focus event before the element does. If none follows for the piece, it has lost the focus while
    // the window was away (no blur tells that): its next focus is a new one.
    const view = group.current?.ownerDocument.defaultView;
    if (!view) return;
    let timer: number | undefined;
    const forget = () => (left.current = null);
    // The timer of a return is off as soon as the window goes again: late (a busy page), it would forget the piece that has
    // just kept the focus, and the next return would turn the wheel to it.
    const stop = () => view.clearTimeout(timer);
    const onReturn = () => {
      stop();
      timer = view.setTimeout(forget);
    };
    view.addEventListener('focus', onReturn);
    view.addEventListener('blur', stop);
    return () => {
      view.removeEventListener('focus', onReturn);
      view.removeEventListener('blur', stop);
      stop();
      forget();
    };
  }, []);
  const badged = badgedLabel ?? DEFAULT_TEXTS.badged;
  // where each badge pill sits (none: no badge, or no room); the name makes room for it
  const pills = new Map(
    pieces.map(
      (s) =>
        [
          s.id,
          fitBadge(s.badge, s.wedge, inner, outer, { text: s.node.name, base: baseFont }),
        ] as const,
    ),
  );
  return (
    <g ref={group} transform={`translate(${cx} ${cy})`}>
      {pieces.map((s) => {
        const pill = pills.get(s.id);
        const nameEnd = outer - (pill?.reserve ?? 0);
        const text = pointAt(s.wedge.middle, (inner + nameEnd) / 2);
        const baseName = `${s.label ?? s.node.name}${s.node.planned ? plannedLabel : ''}`;
        const keyboard = s.choose
          ? {
              role: 'button',
              tabIndex: 0,
              style: { ...NO_BOX, cursor: 'pointer' },
              'aria-label': s.badge ? badged(baseName, s.badge) : baseName,
              // the piece standing at the contact (the page that opens on a tap): no `aria-pressed`
              ...(s.marked ? { 'aria-current': 'true' as const } : {}),
              onKeyDown: (e: KeyboardEvent) => {
                // Ctrl/Alt/Meta belong to the browser and the system (IME switch, Alt+Space window menu)
                if (e.ctrlKey || e.altKey || e.metaKey) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!e.repeat) s.choose?.(); // a held key acts once
                }
              },
              onFocus: (e: FocusEvent) => {
                const returned = left.current === e.currentTarget && !e.relatedTarget;
                left.current = null;
                let visible = true;
                try {
                  visible = (e.currentTarget as Element).matches(':focus-visible');
                } catch {
                  // no :focus-visible support: treat every focus as keyboard focus
                }
                if (visible) {
                  setFocusedId(s.id);
                  if (!returned) s.reveal?.(outOfSight(e.currentTarget as Element));
                }
              },
              onBlur: (e: FocusEvent) => {
                const root = (e.currentTarget as Element).getRootNode() as Document | ShadowRoot;
                left.current = root.activeElement === e.currentTarget ? e.currentTarget : null;
                setFocusedId((id) => (id === s.id ? undefined : id));
              },
              onClick: (e: { detail: number }) => {
                if (e.detail === 0) s.choose?.();
              },
            }
          : {};
        return (
          <g key={s.id} {...keyboard} opacity={(s.opacity ?? 1) * (s.node.planned ? 0.5 : 1)}>
            <path
              d={wedgePath(s.wedge, outer, inner)}
              fill={s.color}
              fillOpacity={seeThrough}
              stroke={surfaces.ground}
              strokeWidth={s.wedge.width > 6.2 ? 0 : 1.5}
              strokeLinejoin="round"
            />
            {(s.labelOpacity ?? 1) > 0 && (
              <text
                x={text.x}
                y={text.y}
                transform={`rotate(${rayTextRotation(s.wedge.middle)} ${text.x} ${text.y})`}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#fff"
                opacity={s.labelOpacity ?? 1}
                fontSize={fontSizeForRay(s.node.name, nameEnd - inner, baseFont)}
                fontWeight={s.marked ? 700 : 600}
                style={{ pointerEvents: 'none' }}
              >
                {s.node.name}
              </text>
            )}
          </g>
        );
      })}
      {pieces.map((s) => {
        const pill = pills.get(s.id);
        if (!pill) return null;
        return (
          <g
            key={`badge-${s.id}`}
            data-badge={s.id}
            aria-hidden="true"
            transform={`translate(${pill.x} ${pill.y})`}
            opacity={(s.opacity ?? 1) * (s.node.planned ? 0.5 : 1) * (s.labelOpacity ?? 1)}
            style={{ pointerEvents: 'none' }}
          >
            <rect
              x={-pill.width / 2}
              y={-pill.height / 2}
              width={pill.width}
              height={pill.height}
              rx={pill.height / 2}
              fill={surfaces.text}
              stroke={surfaces.ground}
              strokeWidth={1.5}
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fill={surfaces.ground}
              fontSize={pill.fontSize}
              fontWeight={700}
              style={{ pointerEvents: 'none' }}
            >
              {pill.text}
            </text>
          </g>
        );
      })}
      {pieces
        .filter((s) => s.choose && s.id === focusedId)
        .map((s) => (
          <g
            key={`focus-${s.id}`}
            opacity={(s.opacity ?? 1) * (s.node.planned ? 0.5 : 1)}
            style={{ pointerEvents: 'none' }}
          >
            {['rn-focus rn-focus-out', 'rn-focus rn-focus-in'].map((cls) => (
              <path
                key={cls}
                className={`${cls} rn-focus-on`}
                d={wedgePath(s.wedge, outer, inner)}
                fill="none"
                strokeLinejoin="round"
                style={{ pointerEvents: 'none' }}
              />
            ))}
          </g>
        ))}
      {pieces
        .filter((s) => s.marked)
        .map((s) => (
          <path
            key={`outline-${s.id}`}
            d={wedgePath(s.wedge, outer, inner)}
            fill="none"
            stroke={surfaces.text}
            strokeWidth={2.5}
            strokeLinejoin="round"
            style={{ pointerEvents: 'none' }}
          />
        ))}
    </g>
  );
}
