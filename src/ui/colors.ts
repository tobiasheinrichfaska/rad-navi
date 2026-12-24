import { useEffect, useState } from 'react';
import { areaOf, pathTo, type NavNode } from '../logic/tree.ts';

// Light or dark follows the device. Server rendering has no window: then light, no motion reduction.
// Test stubs of `matchMedia` (a bare `vi.fn()` that returns nothing, a classic Jest stub with only
// `addListener`/`removeListener`) are tolerated: no list or no `addEventListener` means "does not match" and no
// subscription, never a TypeError. A real `MediaQueryList` behaves as before.
export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(
    () => (typeof window !== 'undefined' && window.matchMedia?.(query)?.matches) || false,
  );
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const change = (event: MediaQueryListEvent) => setMatch(event.matches);
    list.addEventListener?.('change', change);
    // A hidden `<Activity>` misses the change events while its effects are cleaned up: read the
    // current value again after subscribing (React skips a render when it did not change).
    setMatch(Boolean(list.matches));
    return () => list.removeEventListener?.('change', change);
  }, [query]);
  return match;
}

export const useDark = () => useMedia('(prefers-color-scheme: dark)');
export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');

/**
 * One colour per area (nine), in the order of the tree. Neighbours on the wheel differ, also where
 * the ring closes, when `areaColor` is told how many areas there are (see there).
 */
const AREAS = [
  '#e0481f',
  '#2563c9',
  '#7a4fc9',
  '#1a7f37',
  '#b45309',
  '#0e7490',
  '#a21caf',
  '#4d7c0f',
  '#4338ca',
] as const;

/**
 * The colour of the last area when it would repeat the first one (10, 19, 28, ... areas): the green
 * (index 3), which is far from the first colour (OKLab distance x100: 29.4) and from the ninth, the
 * area before the last one (32.9). The earlier choice, index 4, was the worst pair of the palette next
 * to the first colour (8.6; the closest regular neighbours are 11.1 apart).
 */
const WRAP_COLOR = AREAS[3];

/**
 * Colour of the area at `index`. With `count` (the number of areas), the last area of 10, 19, 28 ...
 * areas, whose index falls on the first colour again and so touches area 0 where the ring closes, gets
 * another colour (neither that of area 0 nor that of the area before it). Without `count`, and for
 * every other count, the colours are the plain cycle of nine.
 */
export function areaColor(index: number, count?: number): string {
  const wraps =
    count !== undefined && count > 1 && index === count - 1 && (count - 1) % AREAS.length === 0;
  if (wraps) return WRAP_COLOR;
  return AREAS[((index % AREAS.length) + AREAS.length) % AREAS.length] ?? AREAS[0];
}

/** Fields below an area: the area's colour at 100, 84 and 70 % in turn (the fourth field is as light as the first). */
export function fieldColor(color: string, index: number): string {
  const share = [100, 84, 70][index % 3] ?? 100;
  return share === 100 ? color : `color-mix(in srgb, ${color} ${share}%, black)`;
}

export interface Surfaces {
  readonly ground: string;
  readonly line: string;
  readonly empty: string;
  readonly back: string;
  readonly text: string;
  readonly quiet: string;
}

export function surfaces(dark: boolean): Surfaces {
  return dark
    ? {
        ground: '#0d1117',
        line: '#0d1117',
        empty: '#161b22',
        back: '#30363d',
        text: '#e6edf3',
        quiet: '#9da7b3',
      }
    : {
        ground: '#f6f8fa',
        line: '#f6f8fa',
        empty: '#e9edf1',
        back: '#d5dbe1',
        text: '#1d232a',
        quiet: '#5b6672',
      };
}

/** Colour of a node: its area's colour, the fields below it in the shades of `fieldColor`. */
export function colorOf(tree: NavNode, node: NavNode): string {
  const area = areaOf(tree, node.id);
  const areas = tree.children ?? [];
  const base = areaColor(areas.indexOf(area), areas.length);
  if (area === node || area === tree) return base;
  const parent = pathTo(tree, node.id).at(-2);
  return fieldColor(base, (parent?.children ?? []).indexOf(node));
}

/**
 * Fields are shapes, not boxes: Safari's tap highlight and the focus ring both draw the element's
 * box — a rectangle around a wheel piece. Both off; a field reached by keyboard shows it in its own
 * outline instead.
 */
export const NO_BOX = { WebkitTapHighlightColor: 'transparent', outline: 'none' } as const;

/**
 * Colours of the two-line focus contour: the inner line sits on the piece (white: at least 3:1 on
 * every area and field colour), the outer line on the ground around it (dark on the light sheet,
 * light on the dark one: at least 3:1 on every ground). Whatever lies behind, one of the two shows.
 */
export function focusColors(dark: boolean): { readonly inner: string; readonly outer: string } {
  return { inner: '#ffffff', outer: dark ? '#e6edf3' : '#1d232a' };
}

/**
 * Keyboard focus without a box: the piece's own outline (a wedge, or the hub's circle), drawn twice
 * (wide outer line, narrow inner line) on `:focus-visible` only, in the `--rn-focus-out` and
 * `--rn-focus-in` colours the wheel sets for light or dark. No animation.
 */
export const FOCUS_CSS =
  '.rn-wheel .rn-focus{stroke-width:2;stroke-opacity:0;pointer-events:none}' +
  '.rn-wheel .rn-focus-out{stroke:var(--rn-focus-out,#1d232a);stroke-width:6}' +
  '.rn-wheel .rn-focus-in{stroke:var(--rn-focus-in,#ffffff)}' +
  '.rn-wheel .rn-focus-on{stroke-opacity:1}' +
  '.rn-wheel [role="button"]:focus-visible>.rn-focus{stroke-opacity:1}';

/**
 * Keyboard focus of the neighbour buttons (real `<button>`s on the page sheet, not shapes of the
 * wheel): a contour on `:focus-visible` only, never a box in the normal state or after a tap. Two
 * lines as on the wheel (outer line `--rn-focus-out`, inner line `--rn-focus-in`), so one of them
 * always stands out from the ground.
 */
export const NEIGHBOUR_FOCUS_CSS =
  '.rn-neighbour{outline:none}' +
  '.rn-neighbour:focus-visible{outline:3px solid var(--rn-focus-out,#1d232a);outline-offset:-1px;' +
  'box-shadow:inset 0 0 0 2px var(--rn-focus-in,#ffffff)}';

export interface GearColors {
  readonly light: string;
  readonly middle: string;
  readonly dark: string;
  /** The background the shaft fades into behind the wheels. */
  readonly mist: string;
}

/**
 * Red of the idler's "remove shortcut" drop target. The cross and the ring keep `mark` (large, 3:1 is
 * enough); the 13 px hint text needs 4.5:1 on its ground, so on the dark ground it is a lighter red.
 */
export function removeColors(dark: boolean): { readonly mark: string; readonly text: string } {
  return { mark: '#d1242f', text: dark ? '#ff7b72' : '#d1242f' };
}

/** Steel greys for the gears and the shaft of the wheels, light or dark. */
export function gearColors(dark: boolean, ground: string): GearColors {
  return dark
    ? { light: '#8b949e', middle: '#484f58', dark: '#21262d', mist: ground }
    : { light: '#eef1f4', middle: '#a3acb6', dark: '#57606a', mist: ground };
}
