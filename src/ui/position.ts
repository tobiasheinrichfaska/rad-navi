import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { NavNode } from '../logic/tree.ts';
import type { Plan, RouteStep } from '../logic/route.ts';
import { gesture, isPrimaryPress, TAP_MS } from '../logic/zones.ts';
import { throwOff, wheelAngle, angleDiff, momentum } from '../logic/wheel.ts';
import {
  layoutOf,
  hasChildren,
  neighbourMove,
  groupMiddle,
  snapToPage,
  pageAtPointer,
  positionForTurn,
  toGroup,
  type Layout,
  type Placement,
} from '../logic/ring.ts';

/** A step of the way: a level shown as rings, an area on it, or a page (the same type as `RouteStep`). */
export type Step = RouteStep;

/**
 * Where the wheel stands after `goTo`: the plan's own `t`; without one (the route to the root ring)
 * the place remembered in `stack` for the ring `target`, but only when the way comes up from a deeper
 * ring (`current` > `target`). Standing on that ring already, the wheel stays (none), else a stale
 * place from an earlier visit to a container would replace the position.
 */
export function planPosition(
  planT: number | undefined,
  stack: readonly (number | undefined)[],
  target: number,
  current: number,
): number | undefined {
  if (planT !== undefined) return planT;
  return current > target ? stack[target] : undefined;
}

/**
 * The way through a tree shown as rings: a tap opens a page of the ring shown (its area joins the
 * way, so the way at the top reads "Start › Training › Today"); a page with pages of its own is
 * shown as rings in turn. Back to an area shows its ring turned to it.
 */
export function useRingPath(
  tree: NavNode,
  position: ReturnType<typeof usePosition>,
  onStep: () => void,
  onPage: (page: string) => void,
  /** A page (index in the top ring's row) open from the start — where the app was. */
  startPage?: number,
  /** The way a first `navigateTo` request leads to: it is the start, no step is taken to get there. */
  initial?: Extract<Plan, { type: 'set' }>,
) {
  const [path, setPath] = useState<readonly Step[]>(() => {
    if (initial) return initial.path;
    const layout0 = layoutOf(tree);
    const s = startPage === undefined ? undefined : layout0.pages[startPage];
    if (!s || hasChildren(s.node)) return [{ node: tree, type: 'ring' }];
    const g = layout0.groups[s.group];
    return [
      { node: tree, type: 'ring' },
      ...(g && g.node !== s.node ? [{ node: g.node, type: 'group' as const }] : []),
      { node: s.node, type: 'page' },
    ];
  });
  // Where each ring was turned when a deeper one opened — back there it stands as it was.
  const tStack = useRef<number[]>([]);
  const seeded = useRef(false);
  if (!seeded.current) {
    seeded.current = true;
    for (const s of initial?.stack ?? []) tStack.current[s.index] = s.t;
  }
  let ringIndex = 0;
  path.forEach((s, i) => {
    if (s.type === 'ring') ringIndex = i;
  });
  const ring = path[ringIndex]?.node ?? tree;
  const layout = useMemo(() => layoutOf(ring), [ring]);
  const here = path[path.length - 1] ?? { node: tree, type: 'ring' as const };

  const open = (k: number) => {
    const s = layout.pages[k];
    if (!s) return;
    const g = layout.groups[s.group];
    const next: Step[] = path.slice(0, ringIndex + 1);
    if (g && g.node !== s.node) next.push({ node: g.node, type: 'group' });
    next.push({ node: s.node, type: hasChildren(s.node) ? 'ring' : 'page' });
    if (hasChildren(s.node)) {
      tStack.current[ringIndex] = snapToPage(position.now.current);
      position.setT(snapToPage(groupMiddle(layoutOf(s.node), 0)));
    }
    setPath(next);
    onStep();
    if (s.node.page) onPage(s.node.page);
  };

  /**
   * Back to step `i`; returns the page left behind when coming back from it to its own ring (it
   * shrinks into its piece).
   */
  const backTo = (i: number): number | undefined => {
    const target = path[i];
    if (!target || i >= path.length - 1) return undefined;
    const toRing = target.type === 'group' ? i - 1 : i;
    const newRing = path[toRing]?.node ?? tree;
    const layoutNew = layoutOf(newRing);
    if (toRing < ringIndex) {
      position.stop(); // the next frame of a glide or a run-on would replace the place set here
      position.setT(tStack.current[toRing] ?? snapToPage(groupMiddle(layoutNew, 0)));
    }
    const page =
      here.type === 'page' && toRing === ringIndex
        ? layoutNew.pages.findIndex((s) => s.node === here.node)
        : -1;
    setPath(path.slice(0, toRing + 1));
    onStep();
    if (target.type === 'group') {
      const gi = layoutNew.groups.findIndex((g) => g.node === target.node);
      const stands = layoutNew.pages[pageAtPointer(layoutNew, position.now.current)]?.group === gi;
      // The ring can have been left in another area: a hub's shortcut opens a container from anywhere.
      if (gi >= 0 && !stands)
        position.glide(snapToPage(toGroup(layoutNew, gi, position.now.current)));
    }
    return page >= 0 ? page : undefined;
  };

  /** Another page of the same area in place of the open one (a swipe); the wheel turns along. */
  const change = (node: NavNode) => {
    const target = neighbourMove(layout, node);
    if (!target || here.type !== 'page') return;
    // a neighbour with children is a ring, not a page: open it as a tap would
    // (the wheel stands on it first, so the way back to this ring finds the container at the contact)
    if (target.move === 'open') {
      position.setT(target.k);
      open(target.k);
      return;
    }
    const k = target.k;
    position.setT(k);
    setPath([...path.slice(0, -1), { node, type: 'page' }]);
    onStep();
    if (node.page) onPage(node.page);
  };

  /**
   * Shows a node from outside (`planGoTo` decided how): the way is replaced as a tap chain would have
   * built it, the wheels stand where the plan says. No animation of the page itself.
   */
  const goTo = (plan: Extract<Plan, { type: 'set' }>) => {
    for (const s of plan.stack) tStack.current[s.index] = s.t;
    position.stop();
    // the top ring (no `t` in the plan) stands as it did when a deeper ring was opened from it —
    // only when coming back up from a deeper ring; a ring that is shown already stays where it is
    const t = planPosition(plan.t, tStack.current, plan.path.length - 1, ringIndex);
    if (t !== undefined) {
      if (plan.glide) position.glide(t);
      else position.setT(t);
    }
    setPath(plan.path);
    if (plan.step) onStep();
    if (plan.page) onPage(plan.page);
  };

  return { path, here, ring, ringIndex, layout, open, backTo, change, goTo };
}

/**
 * An animation loop that survives the cleanup of its effects. React 19.2 `<Activity mode="hidden">`
 * cleans every effect up on hide and runs it again on show, with state and refs kept: a loop that
 * the cleanup cancelled would never run again, and what it was to end (the transition's `after`,
 * the settling of a wheel) would stay open for good. So the cleanup only cancels the pending frame
 * and keeps the step; the next setup asks for a frame again, and the step (which counts from its own
 * start time) finishes what it was doing. StrictMode's simulated cleanup/setup right after mount
 * costs one frame and changes nothing; an unmount has no setup, so nothing runs on afterwards.
 */
function useFrameLoop() {
  const frame = useRef<number | undefined>(undefined);
  const step = useRef<((time: number) => void) | undefined>(undefined);
  useEffect(() => {
    if (step.current && frame.current === undefined) {
      frame.current = requestAnimationFrame(step.current);
    }
    return () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, []);
  return {
    /** True from the start of the loop to its end, also before its first frame and while hidden. */
    running: () => step.current !== undefined,
    /** Runs `next` on the coming frame; it is the loop to resume after a hide. */
    request: (next: (time: number) => void) => {
      step.current = next;
      frame.current = requestAnimationFrame(next);
    },
    /** The loop ended by itself: nothing to resume. */
    end: () => {
      step.current = undefined;
      frame.current = undefined;
    },
    /** Stops for good (a new start, a touch): nothing to resume. */
    stop: () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      step.current = undefined;
      frame.current = undefined;
    },
  };
}

/**
 * Position `t` (in pages) of the wheels with two rings: glide to a place, run on after a flick and
 * settle. One position turns both rings — and both coupled wheels.
 */
export function usePosition(reducedMotion: boolean, initial = 0) {
  const { moving: _, ...position } = useWheelPosition(reducedMotion, initial);
  return position;
}

/** `usePosition` and whether the wheel is on its way (`moving`), for `WheelNav`; not part of the public entry. */
export function useWheelPosition(reducedMotion: boolean, initial: number) {
  const [t, setTState] = useState(initial);
  const now = useRef(initial);
  const loop = useFrameLoop();
  const setT = useCallback((value: number) => {
    now.current = value;
    setTState(value);
  }, []);
  const stop = loop.stop;

  const glide = (target: number, ms = 200) => {
    stop();
    if (reducedMotion) {
      setT(target);
      return;
    }
    const from = now.current;
    let begin: number | undefined;
    const step = (time: number) => {
      begin ??= time;
      const share = Math.min(1, (time - begin) / ms);
      setT(from + (target - from) * (1 - (1 - share) ** 3));
      if (share < 1) loop.request(step);
      else loop.end();
    };
    loop.request(step);
  };

  /** Runs on with `v` (pages/ms, at most `vMax`), then settles where `snap` says. */
  const coast = (v: number, vMax: number, snap: (t: number) => number) => {
    stop();
    if (reducedMotion) {
      glide(snap(now.current));
      return;
    }
    let speed = Math.max(-vMax, Math.min(vMax, v));
    let last: number | undefined;
    const step = (time: number) => {
      const s = momentum(now.current, speed, last === undefined ? 16 : time - last);
      last = time;
      speed = s.v;
      setT(s.turn);
      if (speed === 0) glide(snap(now.current), 160);
      else loop.request(step);
    };
    loop.request(step);
  };

  return { t, now, setT, stop, glide, coast, moving: loop.running };
}

/** A change between page and wheel in progress: what `move` describes, how far (`p`, 0 … 1). */
export function useProgress<M>(reducedMotion: boolean) {
  const [state, setState] = useState<{ move: M; p: number } | null>(null);
  const loop = useFrameLoop();
  const start = (move: M, ms: number, after?: () => void) => {
    loop.stop();
    if (reducedMotion) {
      setState(null);
      after?.();
      return;
    }
    setState({ move, p: 0 });
    let begin: number | undefined;
    const step = (time: number) => {
      begin ??= time;
      const p = Math.min(1, (time - begin) / ms);
      if (p < 1) {
        setState({ move, p });
        loop.request(step);
        return;
      }
      loop.end();
      setState(null);
      after?.();
    };
    loop.request(step);
  };
  return { state, start };
}

/** One wheel a finger may hold: centre, how it lies, where it settles, what a tap does. */
export interface GripWheel {
  readonly cx: number;
  readonly cy: number;
  readonly placement: Placement;
  /** `piece`: a short touch is a tap on it; `turn`: it only turns (no tap action, no grab). */
  readonly zone: 'turn' | 'piece';
  readonly snap: (t: number) => number;
  /**
   * What a tap does (a `turn` zone has none): called with the angle of the touch seen from the
   * wheel's centre and its distance from it (`WheelNav` only needs the angle).
   */
  readonly tap: (angle: number, distance: number) => void;
  /** How far t moves for a turn of the finger by `angle` (a gear behind turns at its ratio). */
  readonly dt?: ((angle: number) => number) | undefined;
}

interface Grip {
  readonly id: number;
  readonly wheel: GripWheel;
  /** The finger's angle at the last move; until the turn starts, the angle at pointer-down. */
  last: number;
  readonly x: number;
  readonly y: number;
  readonly since: number;
  far: boolean;
  samples: { t: number; turn: number }[];
}

/**
 * Pointer handling for wheels in one SVG drawn in pixels: `wheelAt` says which wheel a finger at
 * (x, y) holds. Turning moves t with the finger, a short touch is a tap. One finger holds a wheel
 * at a time: a new press takes the hold over (so a hold whose up never came is dropped at the next
 * press, as with the hubs); the first finger's up is then ignored.
 *
 * Safety net, as for the hubs: if the holding pointer's up/cancel never reaches the wheel, a pointer
 * cancel of the window, the window losing focus or the document being left (`pagehide`: the browser may
 * keep it and show it again on Back) ends the hold (the wheel settles) and `onIdle` says so, so that
 * nothing stays held that would block the keys, the mouse wheel and `navigateTo`.
 */
export function useGrip(
  layout: Layout,
  position: ReturnType<typeof usePosition>,
  wheelAt: (x: number, y: number) => GripWheel | undefined,
  locked: boolean,
  /** The window ended a hold (blur, pagehide, a pointer cancel that did not reach the wheel). */
  onIdle?: () => void,
) {
  const grip = useRef<Grip | null>(null);
  const latest = useRef({ position, onIdle });
  latest.current = { position, onIdle };
  useEffect(() => {
    const end = () => {
      const g = grip.current;
      if (!g) return;
      grip.current = null;
      const { position: p, onIdle: idle } = latest.current;
      p.glide(g.wheel.snap(p.now.current), 160);
      idle?.();
    };
    const cancel = (e: Event) => {
      if (grip.current?.id === (e as globalThis.PointerEvent).pointerId) end();
    };
    window.addEventListener('blur', end);
    window.addEventListener('pagehide', end);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('blur', end);
      window.removeEventListener('pagehide', end);
      window.removeEventListener('pointercancel', cancel);
    };
  }, []);
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  return {
    /** True while a finger holds a wheel. */
    busy: () => grip.current !== null,
    /** Drops a grip whose pointer can no longer report (the wheel view was left). */
    release: (): boolean => {
      const held = grip.current !== null;
      grip.current = null;
      return held;
    },
    onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
      if (locked || !isPrimaryPress(e)) return;
      const { x, y } = point(e);
      const wheel = wheelAt(x, y);
      if (!wheel) return;
      position.stop();
      const g: Grip = {
        id: e.pointerId,
        wheel,
        last: wheelAngle(x, y, wheel.cx, wheel.cy),
        x,
        y,
        since: e.timeStamp,
        far: false,
        samples: [{ t: e.timeStamp, turn: position.now.current }],
      };
      grip.current = g;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // the pointer is already gone: no capture, but the grip still ends on up/cancel
      }
    },
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
      const g = grip.current;
      if (!g || g.id !== e.pointerId) return;
      const { x, y } = point(e);
      if (!g.far && gesture(g.wheel.zone, Math.hypot(x - g.x, y - g.y)) === 'active') g.far = true;
      if (g.far) {
        // The turn counts from the angle at pointer-down: nothing of the first pixels is lost.
        const angle = wheelAngle(x, y, g.wheel.cx, g.wheel.cy);
        // Near a centre the angle jumps: turn only with the finger well away from it.
        if (Math.hypot(x - g.wheel.cx, y - g.wheel.cy) > 30) {
          const d = angleDiff(g.last, angle);
          position.setT(
            position.now.current +
              (g.wheel.dt ? g.wheel.dt(d) : positionForTurn(layout, d, g.wheel.placement)),
          );
        }
        g.last = angle;
      }
      g.samples = [
        ...g.samples.filter((p) => e.timeStamp - p.t < 100),
        { t: e.timeStamp, turn: position.now.current },
      ];
    },
    onPointerUp: (e: PointerEvent<SVGSVGElement>) => {
      const g = grip.current;
      // the up of a pointer that does not hold the wheel (a finger whose press was taken over by a
      // later one, or one that never held it): ignored, the holding pointer goes on and settles later
      if (!g || g.id !== e.pointerId) return;
      grip.current = null;
      const { x, y } = point(e);
      if (!g.far && g.wheel.zone === 'turn') {
        // a touch on the turn zone: no action, but a wheel that was running on settles
        position.glide(g.wheel.snap(position.now.current), 160);
        return;
      }
      if (!g.far && e.timeStamp - g.since < TAP_MS) {
        g.wheel.tap(
          wheelAngle(x, y, g.wheel.cx, g.wheel.cy),
          Math.hypot(x - g.wheel.cx, y - g.wheel.cy),
        );
        return;
      }
      const v = throwOff(g.samples, e.timeStamp);
      const w = (2 * Math.PI) / Math.max(1, layout.pages.length);
      // At most about half a turn of running on: a menu, not a game of chance.
      if (Math.abs(v) * w < 0.0008) position.glide(g.wheel.snap(position.now.current), 160);
      else position.coast(v, 0.015 / w, g.wheel.snap);
    },
    /** Only the holding pointer's cancel ends the grip; another finger's is ignored. */
    onPointerCancel: (e: PointerEvent<SVGSVGElement>) => {
      const g = grip.current;
      if (!g || g.id !== e.pointerId) return;
      grip.current = null;
      position.glide(g.wheel.snap(position.now.current), 160);
    },
    /** The holding pointer lost its capture without up/cancel: settle like a cancel. */
    onLostPointerCapture: (e: PointerEvent<SVGSVGElement>) => {
      const g = grip.current;
      if (!g || g.id !== e.pointerId) return;
      grip.current = null;
      position.glide(g.wheel.snap(position.now.current), 160);
    },
  };
}
