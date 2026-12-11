// Navigation from outside (`WheelNavProps.navigateTo`): from a node id to the way through the rings
// that a tap would have built, and what the wheels do to get there. UI-free and pure, so every case
// is tested without a DOM; `useRingPath.goTo` and `WheelNav` only apply the result.
import { groupMiddle, hasChildren, layoutOf, snapToPage, toGroup } from './ring.ts';
import { pathTo, type NavNode } from './tree.ts';

/** A step of the way, as `useRingPath` keeps it: a level shown as rings, an area on it, or a page. */
export interface RouteStep {
  readonly node: NavNode;
  readonly type: 'ring' | 'group' | 'page';
}

/** Where a node is, as the way a tap chain would have built it. */
export interface Route {
  /** The way from the root ring to the node (same shape as the path of `useRingPath`). */
  readonly path: readonly RouteStep[];
  /** Index in `path` of the ring the node is shown on (the last ring step). */
  readonly ringIndex: number;
  /** `page`: shown open; `ring`: the node's own ring is shown; `area`: its ring turned to the area. */
  readonly kind: 'page' | 'ring' | 'area';
  /**
   * For every ring left on the way down (index in `path`): the page coordinate its wheel stood at,
   * so that going back there shows it as after a tap.
   */
  readonly stack: readonly { readonly index: number; readonly t: number }[];
  /** `page`: the page's index in the layout of its ring. */
  readonly k?: number | undefined;
  /** `area`: the area's index in the layout of its ring. */
  readonly group?: number | undefined;
  /** `ring`: where the new ring's wheel stands (its first area, settled on a page). */
  readonly t?: number | undefined;
}

/**
 * The route to the node with this id; none for an empty or unknown id. A page or a container deep
 * in the tree gets the areas and rings above it on its way, an area of a level is turned to, the
 * root is the top ring itself.
 */
export function routeTo(tree: NavNode, id: string): Route | undefined {
  if (id === '') return undefined;
  const nodes = pathTo(tree, id);
  if (nodes.length === 0) return undefined;
  const path: RouteStep[] = [{ node: tree, type: 'ring' }];
  const stack: { index: number; t: number }[] = [];
  if (nodes.length === 1) return { path, ringIndex: 0, kind: 'ring', stack };
  let ringNode = tree;
  let ringIndex = 0;
  for (let i = 1; i < nodes.length;) {
    const area = nodes[i];
    if (!area) return undefined;
    const layout = layoutOf(ringNode);
    const last = i === nodes.length - 1;
    // an area without children is its own page piece
    if (!hasChildren(area)) {
      path.push({ node: area, type: 'page' });
      const k = layout.pages.findIndex((s) => s.node === area);
      return k < 0 ? undefined : { path, ringIndex, kind: 'page', stack, k };
    }
    if (last) {
      const group = layout.groups.findIndex((g) => g.node === area);
      return group < 0 ? undefined : { path, ringIndex, kind: 'area', stack, group };
    }
    const piece = nodes[i + 1];
    if (!piece) return undefined;
    const k = layout.pages.findIndex((s) => s.node === piece);
    if (k < 0) return undefined;
    path.push({ node: area, type: 'group' });
    if (!hasChildren(piece)) {
      path.push({ node: piece, type: 'page' });
      return { path, ringIndex, kind: 'page', stack, k };
    }
    path.push({ node: piece, type: 'ring' });
    stack.push({ index: ringIndex, t: snapToPage(k) });
    ringIndex = path.length - 1;
    ringNode = piece;
    if (i + 1 === nodes.length - 1) {
      const t = snapToPage(groupMiddle(layoutOf(piece), 0));
      return { path, ringIndex, kind: 'ring', stack, t };
    }
    i += 2;
  }
  return undefined;
}

/** What to do for a route from where the wheels are now. */
export type Plan =
  | { readonly type: 'none' }
  /** The wheel of the same ring is shown and the page is on it: exactly a tap on page `k`. */
  | { readonly type: 'open'; readonly k: number }
  | {
      readonly type: 'set';
      readonly path: readonly RouteStep[];
      readonly stack: Route['stack'];
      /** Where the wheels stand afterwards (none: unchanged). */
      readonly t?: number | undefined;
      /** Turn there in an animation (the wheel is shown and stays on its ring), else at once. */
      readonly glide: boolean;
      /** The way changed: counts as a step. */
      readonly step: boolean;
      /** A page is shown now: its page id for `onPage`. */
      readonly page?: string | undefined;
    };

const sameWay = (a: readonly RouteStep[], b: readonly RouteStep[]): boolean =>
  a.length === b.length && a.every((s, i) => s.node === b[i]?.node && s.type === b[i]?.type);

/**
 * What the wheels do to show `route` when the way is `path` and the position is `now`. Nothing when
 * it is already shown (a page already open does not push another history entry, and no step counts).
 * A page on the ring that is shown opens by a tap (`open`, with the opening animation) when `animate`.
 */
export function planGoTo(
  route: Route,
  path: readonly RouteStep[],
  now: number,
  /** False on the very first render: no opening animation is started there (see `useNavigateTo`). */
  animate = true,
): Plan {
  const same = sameWay(route.path, path);
  const finalRing = route.path[route.ringIndex]?.node;
  const lastRingIndex = path.map((s) => s.type).lastIndexOf('ring');
  const currentRing = path[lastRingIndex]?.node;
  if (!finalRing) return { type: 'none' };
  if (route.kind === 'page') {
    if (same || route.k === undefined) return { type: 'none' };
    const wheelShown = lastRingIndex === path.length - 1;
    if (
      animate &&
      wheelShown &&
      lastRingIndex === route.ringIndex &&
      sameWay(route.path.slice(0, route.ringIndex + 1), path)
    ) {
      return { type: 'open', k: route.k };
    }
    return planSet(route, route.k, false, true);
  }
  if (route.kind === 'ring') {
    if (same) return { type: 'none' };
    return planSet(route, route.t, false, true);
  }
  // an area: the wheel turns to it
  const gi = route.group ?? 0;
  const layout = layoutOf(finalRing);
  const t =
    currentRing === finalRing
      ? snapToPage(toGroup(layout, gi, now))
      : snapToPage(groupMiddle(layout, gi));
  return planSet(route, t, same, !same);
}

function planSet(route: Route, t: number | undefined, glide: boolean, step: boolean): Plan {
  const page = route.path.at(-1)?.node.page;
  return {
    type: 'set',
    path: route.path,
    stack: route.stack,
    ...(t === undefined ? {} : { t }),
    glide,
    step,
    ...(route.kind === 'page' && page ? { page } : {}),
  };
}

/** A request from outside acts when its nonce differs from the last one taken (a number, not NaN). */
export function isNewRequest(last: number | undefined, nonce: number): boolean {
  return Number.isFinite(nonce) && !Object.is(last, nonce);
}
