import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useReducer,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useBackGesture, usePrerendering } from './useBackGesture.ts';
import { useNavigateTo } from './useNavigateTo.ts';
import { useKeyboardNav } from './useKeyboardNav.ts';
import { closeInnerLevel } from './innerLevels.ts';
import { isKeyOwner, type KeyAction } from '../logic/keys.ts';
import { ratioOf, gearTrain, tipRadius } from '../logic/gears.ts';
import { unfold, smooth } from '../logic/wheel.ts';
import {
  TOP,
  frictionSizes,
  layoutOf,
  groupMiddle,
  snapToPage,
  groupUnder,
  groupWedge,
  pageAtPointer,
  pageUnder,
  pageWidth,
  positionForTurn,
  pageWedge,
  toGroup,
  neighbour,
  swipe,
  type Placement,
  hasChildren,
} from '../logic/ring.ts';
import {
  restAfter,
  turnAngle,
  wheelIsSideways,
  wheelIsTaken,
  wheelIsZoom,
  wheelSteps,
} from '../logic/scroll.ts';
import type { NavNode } from '../logic/tree.ts';
import { isNewRequest, planGoTo, routeTo } from '../logic/route.ts';
import { createLeaveGate, type LeaveOutcome } from '../logic/leave.ts';
import {
  clear,
  fitLabel,
  hubTapAction,
  resolveShortcut,
  serializeShortcuts,
  tryAssign,
  type HubShortcuts,
} from '../logic/shortcuts.ts';
import {
  dropTarget,
  isHubKeyUse,
  isPrimaryPress,
  zoneAt,
  type Hub,
  type Zone,
  type ZoneGeometry,
} from '../logic/zones.ts';
import {
  FOCUS_CSS,
  NEIGHBOUR_FOCUS_CSS,
  focusColors,
  NO_BOX,
  colorOf,
  surfaces,
  gearColors,
  removeColors,
  useDark,
  useMedia,
  useReducedMotion,
  type Surfaces,
} from './colors.ts';
import { HubGears, GearsBehind, HubCopy, FADED } from './GearTrain.tsx';
import { useHubGrab } from './useHubGrab.ts';
import { loadLastNode, saveLastNode } from '../logic/lastNode.ts';
import { browserStorage, useShortcuts } from './useShortcuts.ts';
import { useGrip, useProgress, useRingPath, useWheelPosition, type GripWheel } from './position.ts';
import { MiniWheel } from './MiniWheel.tsx';
import { DEFAULT_TEXTS, mergeTexts, shortcutEmptyText, type WheelNavProps } from './props.ts';
import { badgeFor } from '../logic/badge.ts';
import { Ring, RingGhost, type RingPiece } from './Ring.tsx';
import { FadeIn, Frame, Placeholder } from './Frame.tsx';

const OPEN_MS = 260;
/** The glide that turns a wheel so that a keyboard-focused piece shows (see `reveal` below), ms. */
const REVEAL_MS = 200;
const CLOSE_MS = 280;
/** How long a hub gear stays lit after a tap gave it a shortcut. */
export const FLASH_MS = 500;
/** How long the announcement of a set or removed shortcut stays in the status region (ms). */
export const ANNOUNCE_MS = 4000;
/** The page wheel touches the area wheel with its bottom and turns the other way. */
const PAGE_WHEEL: Placement = { offset: Math.PI, direction: -1 };

type Transition = { readonly type: 'open' | 'close'; readonly k: number };

/**
 * Did the keyboard (not a mouse or a touch) bring the focus to this element? `:focus-visible` says so
 * when asked at the `focus` event; a browser that does not know the selector gets the old behaviour
 * (true), so Delete/Backspace still work there.
 */
function hasKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Two wheels coupled by friction: below the areas on a smaller wheel, above all pages; they touch
 * low on the screen. Turning the lower wheel brings the area's pages to the contact; the upper wheel
 * then turns page by page (and the lower one along). A tap on a page opens it, on an area brings it
 * to the contact. The tree, the pages and every text come in through the props.
 */
export function WheelNav({
  tree: treeProp,
  pages,
  pageFor,
  fullHeight,
  startArea,
  startNode,
  jumpTarget,
  onOpenChange,
  onStep,
  onPage,
  status,
  extraAction,
  ownGestureSelector,
  shortcuts: initialShortcuts,
  onShortcutsChange,
  shortcutsStorageKey,
  rememberKey,
  rememberStorage,
  navigateTo,
  badge,
  canLeave,
  keyboardEscape,
  keyboardArrows,
  texts: textOverrides,
}: WheelNavProps) {
  // `tree` is a start value only: the first one is used for everything (the way, the colours, the start
  // pages, the routes), so an app that builds a new tree on every render sees nothing change.
  const [tree] = useState(treeProp);
  const texts = useMemo(() => mergeTexts(textOverrides), [textOverrides]);
  const reducedMotion = useReducedMotion();
  const dark = useDark();
  // a mouse is there (a touch-only device has none): its wheel may turn the wheels
  const hasMouse = useMedia('(any-hover: hover) and (any-pointer: fine)');
  const f = surfaces(dark);
  const remove = removeColors(dark);
  const gears = gearColors(dark, f.ground);
  // The page the app was on, so a restarted app opens there.
  // Only a page of the top ring can be opened at the start: the same check for loading and saving.
  const startPageIds = useMemo(() => layoutOf(tree).pages.map((s) => s.node.id), [tree]);
  const isStartPage = useCallback((id: string) => startPageIds.includes(id), [startPageIds]);
  // The start by a way through the rings, not by a page of the top ring: a `navigateTo` request that is
  // there on the first render (it wins over `startNode` and the remembered page), else a `startNode`
  // that is a page deeper in the tree (a ring in a ring). The way and the wheels begin there, so the
  // app never sees another page open for a moment, and `rememberKey` never stores one. Only the
  // request counts as a step and a page; a start node is silent like any other start.
  const [firstWay] = useState(() => {
    const planFor = (id: string, onlyPage: boolean) => {
      const route = routeTo(tree, id);
      if (onlyPage && route?.kind !== 'page') return undefined;
      return route && planGoTo(route, [{ node: tree, type: 'ring' }], 0, false);
    };
    const setOnly = (plan: ReturnType<typeof planFor>) => (plan?.type === 'set' ? plan : undefined);
    // an invalid nonce (NaN, Infinity) is no request, here as later on
    const request =
      navigateTo && isNewRequest(undefined, navigateTo.nonce)
        ? planFor(navigateTo.node, false)
        : undefined;
    if (setOnly(request)) return { plan: setOnly(request), fromRequest: true, noStart: false };
    // a valid request that shows what is shown already (the root ring) is the start as well: it wins
    // over `startNode` and the remembered page, which then do not open for a moment first
    if (request?.type === 'none') return { plan: undefined, fromRequest: true, noStart: true };
    const deep =
      startNode !== undefined && !startPageIds.includes(startNode)
        ? setOnly(planFor(startNode, true))
        : undefined;
    return deep ? { plan: deep, fromRequest: false, noStart: false } : undefined;
  });
  const [startPage] = useState(() => {
    const remembered = rememberKey
      ? loadLastNode(rememberStorage ?? browserStorage(), rememberKey, isStartPage)
      : undefined;
    // a startNode the tree no longer has does not block the remembered page
    const k = startNode === undefined ? -1 : startPageIds.indexOf(startNode);
    const r = k >= 0 || remembered === undefined ? k : startPageIds.indexOf(remembered);
    return r >= 0 && !firstWay?.noStart ? r : undefined;
  });
  const initialPlan = firstWay?.plan;
  const initialFromRequest = firstWay?.fromRequest === true;
  // The first area stands whole at the pointer (the contact) on the start.
  const wheels = useWheelPosition(
    reducedMotion,
    (() => {
      if (initialPlan?.t !== undefined) return initialPlan.t;
      if (startPage !== undefined) return startPage;
      const start = layoutOf(tree);
      const i = start.groups.findIndex((g) => g.node.id === startArea);
      // an area with an even number of pages: settle on a page beside its middle
      return snapToPage(groupMiddle(start, Math.max(0, i)));
    })(),
  );
  // Where an arrow key or a mouse wheel notch has sent the wheel: the next one counts from there, however little
  // of the glide has been drawn (a slow device), so none is lost. Any other movement, and a stop, ends it.
  const heading = useRef<number | undefined>(undefined);
  const position = withMoved(wheels, () => {
    heading.current = undefined;
  });
  const sendTo = (target: number) => {
    position.glide(target, 140);
    heading.current = target;
  };
  // The lower hub jumps to the jump target when it is a page of the level shown, else it runs the extra action;
  // the upper one runs that only when a jump target is given too (`withJump`, wherever the target lies). A hub
  // without such an action assigns the page at the contact as its shortcut (`hubTapAction` gives 'assign').
  const withJump = !!jumpTarget;
  const runExtra = () => extraAction?.onActivate();
  // Read at every render; a tap acts on that same value (`targetId`, no fresh `jumpTarget()` call), so the hub's
  // label and a tap never disagree. A minute tick picks up a target that changed without any other render.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!withJump) return;
    const clock = window.setInterval(() => tick(), 60000);
    return () => window.clearInterval(clock);
  }, [withJump]);
  const targetId = withJump ? jumpTarget?.() : undefined;
  const { state: transition, start } = useProgress<Transition>(reducedMotion);
  const { path, here, ringIndex, layout, open, backTo, change, goTo } = useRingPath(
    tree,
    position,
    () => stepCalls.current.onStep?.(),
    (page) => stepCalls.current.onPage?.(page),
    initialPlan ? undefined : startPage,
    initialPlan,
  );
  // what the first request counts as: the step and the page, told once (not twice in StrictMode)
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current || !initialPlan || !initialFromRequest) return;
    announced.current = true;
    if (initialPlan.step) onStep?.();
    if (initialPlan.page) onPage?.(initialPlan.page);
  }, []);
  const openNode = here.type === 'page' ? here.node.id : null;
  // Read through refs: a new `onOpenChange` must not fire it again, and a late step tells the newest functions.
  const openChange = useRef(onOpenChange);
  const stepCalls = useRef({ onStep, onPage });
  // Only changes are told, not every set-up of the effect (`<Activity>`, StrictMode). undefined = nothing yet.
  const toldOpen = useRef<string | null | undefined>(undefined);
  // Block body: an effect must not hand the app callback's return value (e.g. a Promise) to React as cleanup.
  useEffect(() => {
    if (toldOpen.current === openNode) return;
    toldOpen.current = openNode;
    openChange.current?.(openNode);
  }, [openNode]);
  // Opt-in memory of the open page (the wheel, null, is not stored).
  // The storage is read through a ref: an object made inline on every render must not write the page again.
  const storageNow = useRef(rememberStorage);
  useLayoutEffect(() => {
    storageNow.current = rememberStorage;
    stepCalls.current = { onStep, onPage };
  });
  const prerendering = usePrerendering(); // never visited, it must not replace the page remembered by a visit
  useEffect(() => {
    // a page of an inner ring is not stored: the start could not open it (the last top page stays)
    if (rememberKey && !prerendering)
      saveLastNode(storageNow.current ?? browserStorage(), rememberKey, openNode, isStartPage);
  }, [openNode, rememberKey, isStartPage, prerendering]);
  const area = useRef<HTMLDivElement>(null);
  // The first server/render value is the default; the layout effect measures the element before the
  // first paint, so the wheel is never painted at the wrong size (the observer follows later changes).
  const [size, setSize] = useState({ w: 390, h: 700 });
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (box.width > 0 && box.height > 0)
      setSize((old) =>
        old.w === box.width && old.h === box.height ? old : { w: box.width, h: box.height },
      );
    // without ResizeObserver (test DOMs such as jsdom/happy-dom) the size read above is not followed
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [here.type]);

  const { rTop, rBottom, contact, topY, bottomY } = frictionSizes(size.w, size.h);
  const innerTop = rTop * 0.42;
  const topHubR = Math.max(18, rTop * 0.14);
  const innerBottom = rBottom * 0.42;
  const cx = size.w / 2;
  // The gear train from hub to hub (its geometry only changes with the screen).
  const train = useMemo(
    () => gearTrain({ x: cx, y: bottomY }, { x: cx, y: topY }),
    [cx, bottomY, topY],
  );
  const t = position.t;
  const pageNow = pageAtPointer(layout, t);
  // What each hub points to: the app's value or what was stored, changed by dropping a copy.
  const {
    shortcuts,
    current: shortcutsNow,
    set: setShortcuts,
  } = useShortcuts(initialShortcuts, shortcutsStorageKey, onShortcutsChange);
  // The hub that was just given a shortcut by a tap: lit for a moment (not with reduced motion).
  // An object, so a second tap on the same hub is a new value and restarts the 500 ms.
  const [flash, setFlash] = useState<{ hub: Hub } | null>(null);
  // When a tap last assigned a shortcut to each hub (`performance.now()`): the double-tap guard in `tapHub`.
  const tappedAssign = useRef<Partial<Record<Hub, number>>>({});
  // Is the hub in keyboard use? Starts as `:focus-visible` at the `focus` event (a key press later
  // makes every focused element match it, so a keydown cannot ask), then follows the last input on the
  // hub: a pointer press on the wheel screen makes it false (a click on a hub keeps the focus, and a
  // habit Backspace must not remove the shortcut), any key but Delete/Backspace makes it true (Enter,
  // Space, Shift+Enter, Tab-arrival is the focus event). Unknown counts as keyboard.
  const keyboardFocused = useRef<Partial<Record<Hub, boolean>>>({});
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(id);
  }, [flash]);
  // What a screen reader hears when a shortcut is set or removed (the lit gear is only visual): the
  // top bar's status region, for a few seconds, then the app's `status` is back.
  // An object, so the same text again is a new value that restarts the timer. A live region only
  // announces a change of its text: the same text twice in a row alternates a trailing no-break
  // space (`flip`), invisible and ignored by screen readers, so the second one is read as well.
  const [announcement, setAnnouncement] = useState<{ text: string; flip: boolean } | null>(null);
  useEffect(() => {
    if (!announcement) return;
    const id = window.setTimeout(() => setAnnouncement(null), ANNOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [announcement]);
  /** Announces `text`; an empty text switches the announcement off (the app's `status` stays). */
  const announce = (text: string) => {
    if (!text) {
      setAnnouncement(null); // a silent text also clears an announcement that is still showing
      return;
    }
    setAnnouncement((prev) => ({ text, flip: prev?.text === text ? !prev.flip : false }));
  };
  const statusShown = announcement
    ? announcement.text + (announcement.flip ? '\u00a0' : '')
    : status;
  /** True when the shortcuts really changed. */
  const commitShortcuts = (next: HubShortcuts): boolean => {
    if (serializeShortcuts(next) === serializeShortcuts(shortcutsNow.current)) return false;
    setShortcuts(next);
    return true;
  };
  const removeShortcut = (hub: Hub) => {
    delete tappedAssign.current[hub]; // the hub is empty again: the next tap assigns, whatever the window said
    if (commitShortcuts(clear(shortcutsNow.current, hub)))
      announce(texts.shortcutRemovedFrom(hub === 'bottom' ? 'lower' : 'upper'));
  };
  // The name of the hubs, the carried copy and the neighbour buttons: the page table's name wins over the
  // tree's. The rings and the path bar show `node.name` itself.
  // Own keys only: a page id like `constructor` or `toString` must not find an inherited member.
  const nameOf = (node: NavNode) =>
    (node.page && pages && Object.hasOwn(pages, node.page) ? pages[node.page]?.name : undefined) ??
    node.name;
  const shortcutNode = (hub: Hub) => {
    const k = resolveShortcut(layout, shortcuts[hub]);
    return k === undefined ? undefined : layout.pages[k]?.node;
  };

  const openPage = (k: number) => {
    const page = layout.pages[k];
    if (transition || !page) return;
    position.stop();
    if (hasChildren(page.node)) {
      open(k);
      return;
    }
    // The page turns to the contact while it grows — back from it, it stands there.
    const n = layout.pages.length;
    position.glide(k + Math.round((position.now.current - k) / n) * n, OPEN_MS);
    start({ type: 'open', k }, OPEN_MS, () => open(k));
  };
  // The jump target as a page of the level shown; -1 when there is none or it is not on this level
  // (inner ring, removed node): then the hub falls back as if there were no target.
  // It is the target of the last render, the one the hub's label names, so label and tap agree.
  const jumpIndex = (): number =>
    targetId ? layout.pages.findIndex((s) => s.node.id === targetId) : -1;
  const tapLowerHub = () => {
    const k = jumpIndex();
    if (k < 0) {
      runExtra();
      return;
    }
    openPage(k);
  };
  // "May I leave?" (`canLeave`): every way off an open page goes through `requestLeave`. The gate is
  // one per component; an answer that comes after an unmount or after the page changed is ignored.
  const [gate] = useState(createLeaveGate);
  const leaveCheck = useRef(canLeave);
  // `way` counts every change of the way: a "yes" that comes after the way changed (a forced request
  // left the page and another one came back to the same page) belongs to a page that is gone.
  const wayChanges = useRef(0);
  const live = useRef({ openNode, busy: !!transition, way: 0 });
  // The refs behind `canLeave`, `onOpenChange`, `onStep` and `onPage` (leaving a page, telling it) are
  // written when a render is committed (a layout effect), not while rendering: a render that React
  // starts and throws away (concurrent rendering) must not change what they read. The other "latest
  // value" refs (`onMouseWheel` here, `useKeyboardNav`, `useHubGrab`, `useShortcuts`, `position`) are
  // assigned during render on purpose: they only copy the latest props, so a thrown-away render at
  // worst leaves a newer prop for a handler that runs before the next commit.
  // The path last seen by this effect: `<Activity>` runs the effect again on show with the same path,
  // and then the way did not change (an open question stays open).
  const seenPath = useRef<typeof path | null>(null);
  useLayoutEffect(() => {
    if (seenPath.current === path) return;
    seenPath.current = path;
    wayChanges.current++;
    // a question about the page that was left is stale: its answer is ignored, and the gate is free
    // for the next question (Esc, the small wheel, back on the page that is open now)
    gate.invalidate();
  }, [path, gate]);
  useLayoutEffect(() => {
    openChange.current = onOpenChange;
    leaveCheck.current = canLeave;
    live.current = { openNode, busy: !!transition, way: wayChanges.current };
  });
  const requestLeave = (to: string | null, action: () => void): LeaveOutcome => {
    const from = openNode;
    const way = wayChanges.current;
    return gate.request(
      leaveCheck.current,
      { from, to },
      action,
      () => live.current.openNode === from && !live.current.busy && live.current.way === way,
    );
  };
  const back = (i: number) => {
    if (transition) return;
    const k = backTo(i);
    if (k !== undefined) start({ type: 'close', k }, CLOSE_MS);
  };
  const oneLevel = () => back(path.length - 2);
  // the path bar and the small wheel leave the page (back to the wheel); a neighbour changes it
  const goBack = (i: number) => requestLeave(null, () => back(i));
  const leaveOneLevel = () => requestLeave(null, oneLevel);
  const changeTo = (node: NavNode) => requestLeave(node.id, () => change(node));
  useBackGesture(openNode, oneLevel, canLeave ? (go) => requestLeave(null, go) : undefined);

  // Every point is in exactly one zone (hub, turn, piece, none), see `zoneAt`.
  const geometry: ZoneGeometry = {
    train,
    cx,
    contact,
    topY,
    bottomY,
    rTop,
    rBottom,
    innerTop,
    innerBottom,
    width: size.w,
    height: size.h,
  };
  const zoneOf = (x: number, y: number) => zoneAt(geometry, x, y);
  /** The wheel (or gear behind) a zone turns; a piece of a ring also has its tap. */
  const wheelFor = (z: Zone): GripWheel | undefined => {
    if (z.zone === 'none') return undefined;
    const kind = z.zone === 'piece' ? 'piece' : 'turn';
    const which = z.zone === 'hub' ? z.hub : z.wheel;
    if (which === 'behind') {
      const behind = train.gears.find((g) => g.name === (z.zone === 'turn' ? z.gear : undefined));
      if (!behind) return undefined;
      const w = pageWidth(layout);
      return {
        cx: behind.x,
        cy: behind.y,
        placement: TOP,
        zone: 'turn',
        // its turn → the lower hub gear's turn (−t·w) → t
        dt: (angle: number) => -angle / (ratioOf(behind.name) * w),
        snap: snapToPage,
        tap: () => undefined,
      };
    }
    return which === 'top'
      ? {
          cx,
          cy: topY,
          placement: PAGE_WHEEL,
          zone: kind,
          snap: snapToPage,
          tap: (angle: number) => {
            if (kind === 'piece')
              openPage(pageUnder(layout, angle, position.now.current, PAGE_WHEEL));
          },
        }
      : {
          cx,
          cy: bottomY,
          placement: TOP,
          zone: kind,
          // Both wheels settle on every page of the upper one, not only on the areas' middles.
          snap: snapToPage,
          tap: (angle: number) => {
            if (kind !== 'piece') return;
            const i = groupUnder(layout, angle, position.now.current);
            position.glide(snapToPage(toGroup(layout, i, position.now.current)));
          },
        };
  };
  // A hub never turns by hand (its drag grabs the gear): the grip takes the other zones only.
  const wheelAt = (x: number, y: number): GripWheel | undefined => {
    const z = zoneOf(x, y);
    return z.zone === 'hub' ? undefined : wheelFor(z);
  };

  const grip = useGrip(layout, position, wheelAt, !!transition, () => gestureEnded());

  const pageHere = () => layout.pages[pageAtPointer(layout, position.now.current)]?.node;
  /**
   * Makes the page at the contact the hub's shortcut. True only when it really became the shortcut:
   * false when there is no page, a transition runs, the id is rejected (too long) or it was the
   * shortcut already (so a tap flashes the gear only when something was assigned).
   */
  const assignHere = (hub: Hub): boolean => {
    const node = transition ? undefined : pageHere();
    if (!node) return false;
    const { next, assigned } = tryAssign(shortcutsNow.current, hub, node.id);
    commitShortcuts(next); // a rejected id removes the old shortcut (`assign`)
    // announce only when the assignment really took effect (not the same target again, not a
    // rejected id)
    if (assigned) announce(texts.shortcutAssigned(nameOf(node)));
    return assigned;
  };
  // A tap on a hub, see `hubTapAction`: its shortcut; else what the hub always did; with neither,
  // the page at the contact becomes its shortcut (lit for a moment).
  const tapHub = (hub: Hub) => {
    // A second tap while the assign window of this hub runs (a double tap: the first one assigned) is
    // ignored, else it would open the page the first one just made the shortcut. A timestamp, not the
    // flash: with reduced motion there is no flash and the window must be the same.
    const at = tappedAssign.current[hub];
    if (at !== undefined && performance.now() - at < FLASH_MS) return;
    const k = resolveShortcut(layout, shortcutsNow.current[hub]);
    const oldAction =
      hub === 'bottom' ? jumpIndex() >= 0 || !!extraAction : withJump && !!extraAction;
    const what = hubTapAction(k !== undefined, oldAction);
    if (what === 'shortcut') {
      if (k !== undefined) openPage(k);
    } else if (what === 'old') {
      if (hub === 'bottom') tapLowerHub();
      else runExtra();
    } else if (assignHere(hub)) {
      tappedAssign.current[hub] = performance.now();
      if (!reducedMotion) setFlash({ hub });
    }
  };
  const hubs = useHubGrab({
    zoneOf,
    locked: () => !!transition || grip.busy(),
    onIdle: () => gestureEnded(),
    onTap: tapHub,
    onDrop: (hub, x, y) => {
      const target = dropTarget(train, hub, x, y);
      if (target === 'delete') removeShortcut(hub);
      else if (target) assignHere(hub);
    },
  });

  // A request from outside (`navigateTo`): taken when the nonce differs from the last one taken, kept
  // while a transition runs or a finger (or the mouse) holds a wheel or a hub, the last one wins. A
  // request that comes during a gesture waits for its end: the gesture's own handlers and the wheel it holds belong to this view. The
  // route is built on the first tree. Leaving an open page for it is asked (`canLeave`) unless the
  // request says `force`; one that is there on the first render was applied as the start already.
  const showRequested = (id: string, initial: boolean, force: boolean) => {
    if (initial && initialFromRequest) return;
    const route = routeTo(tree, id);
    if (!route) return;
    const plan = planGoTo(route, path, position.now.current, !initial);
    if (plan.type === 'none') return;
    const apply = () => {
      if (plan.type === 'open') openPage(plan.k);
      else if (plan.type === 'set') goTo(plan);
    };
    if (initial || force || openNode === null) {
      // the way changes without a question: one that is open (or a "yes" parked while hidden) is stale
      gate.invalidate();
      apply();
    } else requestLeave(id, apply);
  };
  // an unknown or empty id is no request: it must not push a valid waiting one out
  const isKnown = (id: string) => routeTo(tree, id) !== undefined;
  useNavigateTo(navigateTo, !!transition || grip.busy() || hubs.held(), showRequested, isKnown);
  // The gate is connected AFTER `useNavigateTo` on purpose: effects of one component run in the order
  // they are written, and on show (`<Activity>`) `connect` applies a "yes" that was parked while
  // hidden. A request from outside that came meanwhile has to run first: a forced one invalidates the
  // parked "yes", an asking one drops it (`request`) and asks its own question.
  useEffect(() => {
    return gate.connect();
  }, [gate]);
  // A gesture that ends changes no state of its own (a lifted finger on a turn zone): this render
  // lets a request that waited for it run.
  const [, gestureEnded] = useReducer((n: number) => n + 1, 0);
  // The pointer-up of a gesture cannot reach a wheel that is gone (the view changed under the finger,
  // e.g. by the system's back): its hold would stay and keep the keys and the mouse wheel dead. From a
  // ring to a ring the wheel stays, but the hold belongs to the ring that was left: its tap would open a
  // page of that ring.
  useEffect(() => {
    const gripHeld = grip.release();
    const hubHeld = hubs.release();
    if (gripHeld || hubHeld) gestureEnded();
  }, [path]);

  // The mouse wheel turns the wheel under the pointer (or a gear), as a roller laid on from above:
  // scrolling down on a wheel's right half turns it anticlockwise. Not on the vertical middle line.
  const wheelState = useRef({ rest: 0, seen: 0 });
  const onMouseWheel = useRef<(e: WheelEvent) => void>(() => undefined);
  onMouseWheel.current = (e) => {
    const el = area.current;
    if (!el || transition || hubs.held() || grip.busy()) return;
    if (wheelIsZoom(e)) return; // Ctrl/Meta+wheel and pinch stay the browser's zoom
    if (wheelIsSideways(e)) return; // a sideways swipe stays the page's (and its small deltaY is no notch)
    const box = el.getBoundingClientRect();
    // over a hub the roller still turns its wheel (a hub only reacts to tap and drag)
    const wheel = wheelFor(zoneOf(e.clientX - box.left, e.clientY - box.top));
    if (!wheel) return;
    const dx = e.clientX - box.left - wheel.cx;
    // the wheel takes the event even when it only adds to the leftover of a touchpad (the page behind
    // must not scroll along); in the dead zone and without a vertical travel it stays the page's and
    // adds nothing to the leftover (it would be counted when the pointer leaves the dead zone)
    if (!wheelIsTaken(e.deltaY, dx)) return;
    const w = wheelState.current;
    const turn = wheelSteps(restAfter(w, e.timeStamp), e.deltaY, e.deltaMode);
    w.rest = turn.rest;
    w.seen = e.timeStamp;
    e.preventDefault();
    const angle = turnAngle(turn.steps, dx, pageWidth(layout));
    if (angle === 0) return; // nothing turns yet
    // notches (and keys) add up to the place already on its way; else from where the wheel is now
    const base = heading.current ?? position.now.current;
    const moved =
      base + (wheel.dt ? wheel.dt(angle) : positionForTurn(layout, angle, wheel.placement));
    let target = wheel.snap(moved);
    // Defensive, not reachable today (wave 78, checked): `steps` are whole, so a wheel without `dt` moves
    // whole pages and a compound gear two (ratio 0.5), and `snap` is `Math.round`, so `target` is never
    // the page `base` rounds to. Only a gear that turns by less than a page per notch could land here: the
    // idler (ratio 1.29, 0.78 page), and it lies under the upper wheel's disc at every size (measured at
    // ten viewports from 200 x 900 to 1920 x 1080), so it is no `behind` zone. Kept for a changed train.
    if (target === wheel.snap(base)) target = wheel.snap(base) + Math.sign(moved - base);
    sendTo(target);
  };
  useEffect(() => {
    const el = area.current;
    if (!el || !hasMouse) return;
    const handler = (e: WheelEvent) => onMouseWheel.current(e);
    // not passive: the page behind must not scroll along
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [hasMouse, here.type]);

  // The keyboard (opt-in, `keyboardEscape` / `keyboardArrows`): one window listener, see
  // `useKeyboardNav`; what a key means is decided by `keyboardAction`. A key counts as handled (and
  // loses its own effect) when something happened or the leave check was asked.
  const root = useRef<HTMLDivElement>(null);
  const neighbourOf = (direction: -1 | 1): NavNode | undefined =>
    here.type === 'page'
      ? neighbour(path[ringIndex + 1]?.node ?? here.node, here.node, direction)
      : undefined;
  const performKey = (action: KeyAction): boolean => {
    if (transition || hubs.held() || grip.busy()) return false;
    if (action === 'back') {
      // as the back gesture: a view inside the page first, then one level
      if (openNode !== null && closeInnerLevel()) return true;
      if (path.length < 2) return false;
      return requestLeave(null, oneLevel) !== 'dropped';
    }
    if (here.type === 'page') {
      if (action !== 'previous' && action !== 'next') return false;
      const target = neighbourOf(action === 'next' ? 1 : -1);
      return target !== undefined && changeTo(target) !== 'dropped';
    }
    // on the wheels: as the notches above
    const base = heading.current ?? snapToPage(position.now.current);
    let target: number;
    if (action === 'previous' || action === 'next') {
      if (layout.pages.length < 2) return false;
      target = base + (action === 'next' ? 1 : -1);
    } else {
      const groups = layout.groups.length;
      if (groups < 2) return false;
      const standing = layout.pages[pageAtPointer(layout, base)]?.group ?? 0;
      const i = (standing + (action === 'areaNext' ? 1 : groups - 1)) % groups;
      target = snapToPage(toGroup(layout, i, base));
      if (target === base) return false;
    }
    sendTo(target);
    return true;
  };
  useKeyboardNav({
    escape: keyboardEscape === true,
    arrows: keyboardArrows === true,
    view: here.type === 'page' ? 'page' : 'wheel',
    perform: performKey,
    // the page body or something inside the navigation; a key in another part of the app is not ours
    // `target` is the innermost element of the composed path (a field in a shadow root, not its host),
    // so containment is asked of the path as well: `contains` does not cross a shadow boundary
    // no key at all while the navigation is not displayed: some routers keep the screens left behind with `display: none`
    // (the method is missing in Safari before 17.4 and in some test DOMs, which then count it as displayed)
    inScope: (target, path) =>
      root.current?.checkVisibility?.() !== false &&
      (!(target instanceof Node) ||
        target === document.body ||
        target === document.documentElement ||
        !!root.current?.contains(target) ||
        (!!root.current && path.includes(root.current))),
    ownGesture: (target, path) =>
      target instanceof Element &&
      !!root.current &&
      (root.current.contains(target) || path.includes(root.current)) &&
      ownGesture(target, root.current, ownGestureSelector, path),
  });

  if (here.type === 'page') {
    const level = path[ringIndex]?.node ?? tree;
    const areaNode = path[ringIndex + 1]?.node ?? here.node;
    const real = here.node.page ? pageFor?.(here.node.page) : undefined;
    const whole = !!here.node.page && !!fullHeight?.(here.node.page);
    // a chat divides the height itself: messages scrolling, the field at the bottom
    const sheetSize: CSSProperties = whole
      ? { height: '100%', overflow: 'hidden' }
      : { minHeight: '100%', padding: '12px 12px 112px' };
    const previous = neighbourOf(-1);
    const next = neighbourOf(1);
    return (
      <Frame
        path={path.map((s) => s.node)}
        onJump={goBack}
        status={statusShown}
        texts={texts}
        rootRef={root}
      >
        <SwipeArea
          key={here.node.id}
          ownGestureSelector={ownGestureSelector}
          onSwipe={(direction) => {
            const target = direction === 1 ? next : previous;
            if (target) changeTo(target);
          }}
        >
          <Neighbours
            previous={previous}
            next={next}
            onChange={changeTo}
            f={f}
            focus={focusColors(dark)}
            texts={texts}
            nameOf={nameOf}
          />
          <div style={{ flex: 1, minHeight: 0 }}>
            <FadeIn>
              {real ? (
                // The real page scrolls inside; room at the bottom for the small wheel. Pages may be
                // drawn for light only (white rows, inherited text): they stand on a light sheet so
                // their text stays readable in dark mode.
                <div
                  data-page-scroll=""
                  style={{
                    height: '100%',
                    overflowY: whole ? 'hidden' : 'auto',
                    // the scroll container: scrolling to its end does not scroll the app behind (see `SwipeArea`)
                    overscrollBehavior: 'var(--rn-overscroll, contain)',
                    // as on the swipe area: the claim of the horizontal pan does not pass a scroller
                    touchAction: 'pan-y pinch-zoom',
                    WebkitOverflowScrolling: 'touch',
                  }}
                >
                  <div
                    data-sheet="light"
                    style={{
                      maxWidth: 680,
                      boxSizing: 'border-box',
                      margin: '0 auto',
                      background: '#fff',
                      color: '#1d232a',
                      colorScheme: 'light',
                      borderRadius: '12px 12px 0 0',
                      ...sheetSize,
                    }}
                  >
                    {real}
                  </div>
                </div>
              ) : (
                <Placeholder node={here.node} color={colorOf(tree, here.node)} texts={texts} />
              )}
            </FadeIn>
          </div>
        </SwipeArea>
        <MiniWheel
          tree={tree}
          parent={level}
          here={areaNode}
          onBack={leaveOneLevel}
          texts={texts}
        />
      </Frame>
    );
  }

  const q = transition ? smooth(transition.p) : 1;
  const moving = transition?.move.k;
  const cover = transition ? (transition.move.type === 'open' ? 1 - q : q) : 1;
  // The keyboard focused a piece (`:focus-visible`, `Ring` asks) that lies outside the wheel area, or the wheel is
  // still on its way (then the place of the piece cannot be judged): the wheel turns until the piece shows at the
  // contact, so the focus contour is seen (WCAG 2.4.7). A mouse or touch focus never gets here (no `:focus-visible`), nor
  // the return of the window's focus; nothing turns while a page opens or closes, a hub is carried or a finger holds a wheel.
  const reveal = (target: number, outOfSight: boolean) => {
    if (transition || hubs.held() || grip.busy()) return;
    // `moving`, not the place drawn: a wheel that was just sent on its way stands on a page until the next frame is
    // drawn. The target can be that very page: the glide to it ends the way.
    if (outOfSight || position.moving()) position.glide(target, REVEAL_MS);
  };
  const areas: RingPiece[] = layout.groups.map((g, i) => ({
    id: `area-${g.node.id}`,
    node: g.node,
    wedge: groupWedge(layout, i, t),
    color: colorOf(tree, g.node),
    opacity: cover,
    badge: badgeFor(badge, g.node),
    choose: () => position.glide(snapToPage(toGroup(layout, i, position.now.current))),
    reveal: (outOfSight) =>
      reveal(snapToPage(toGroup(layout, i, position.now.current)), outOfSight),
  }));
  const pagePieces: RingPiece[] = layout.pages.map((s, k) => ({
    id: `page-${s.node.id}`,
    node: s.node,
    wedge: pageWedge(layout, k, t, PAGE_WHEEL),
    color: colorOf(tree, s.node),
    opacity: k === moving ? 0 : cover,
    marked: !transition && k === pageNow,
    choose: () => openPage(k),
    reveal: (outOfSight) => {
      const n = layout.pages.length;
      reveal(k + Math.round((position.now.current - k) / n) * n, outOfSight);
    },
    // a page standing in two areas: say which one (not when the page is its own area)
    label: pageLabel(s.node, layout.groups[s.group]?.node),
    badge: badgeFor(badge, s.node),
  }));
  const ghost = (() => {
    if (!transition || moving === undefined) return undefined;
    const s = layout.pages[moving];
    if (!s) return undefined;
    const a = transition.move.type === 'open' ? q : 1 - q;
    const wedge = pageWedge(layout, moving, t, PAGE_WHEEL);
    return {
      wedge: unfold(wedge, 1, wedge.middle, a)[0] ?? wedge,
      inner: innerTop * (1 - a),
      color: colorOf(tree, s.node),
    };
  })();
  const targetNode = targetId ? layout.pages.find((s) => s.node.id === targetId)?.node : undefined;
  const targetName = targetNode ? nameOf(targetNode) : undefined;
  const lowerDiscR = Math.max(16, rBottom * 0.14);
  const hubDiscR = (hub: Hub) => (hub === 'bottom' ? lowerDiscR : topHubR);
  // What a hub shows and says: its shortcut, else what it did before shortcuts; with neither, it
  // says what a tap does now (assign the page at the contact). Every hub has an action, so every
  // hub is a button for the keyboard and screen readers.
  const hubLook = (hub: Hub) => {
    const position = hub === 'bottom' ? 'lower' : 'upper'; // what the texts call the hub
    const node = shortcutNode(hub);
    if (node) {
      const name = nameOf(node);
      return { label: name, aria: texts.shortcutFor(name, position), fitted: true };
    }
    const atContact = pageHere();
    const empty = shortcutEmptyText(texts, position);
    const assignAria = atContact ? texts.shortcutAssign(nameOf(atContact), position) : empty;
    if (hub === 'bottom') {
      const old = !!targetNode || !!extraAction;
      // the hub shows the target's name: the label says it too (label in name)
      const aria = targetNode ? texts.jumpToTargetNamed(targetName ?? '') : extraAction?.label;
      return {
        label: targetName ?? extraAction?.label,
        aria: old ? aria || empty : assignAria,
        fitted: false,
      };
    }
    const label = withJump ? extraAction?.label : undefined;
    return {
      label,
      aria: label || (withJump && extraAction ? empty : assignAria),
      fitted: false,
    };
  };
  const dragging = hubs.drag;
  const dragTarget = dragging ? dropTarget(train, dragging.hub, dragging.x, dragging.y) : undefined;
  const gearOf = (name: string) => train.gears.find((g) => g.name === name);
  const hubKeys = (hub: Hub) => (e: KeyboardEvent) => {
    // a held key repeats keydown: it still must not scroll (Space), but it acts once, not once per repeat
    // (a held Enter would assign and then open the new shortcut, or fire `extraAction` again and again)
    // Ctrl/Alt/Meta belong to the browser and the system (Alt+Backspace = back, Cmd+Backspace = delete word)
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // a key that does something on the hub is keyboard use (`isHubKeyUse`: not a pure modifier, not
    // Delete/Backspace)
    if (isHubKeyUse(e)) keyboardFocused.current[hub] = true;
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) assignHere(hub);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) tapHub(hub);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      // Only a hub the keyboard focused: after a tap or a click the focus stays on the hub, and a
      // habit Backspace (or Delete) must not remove the shortcut it just used (no confirmation).
      if (keyboardFocused.current[hub] === false) return;
      e.preventDefault();
      if (!e.repeat) removeShortcut(hub);
    }
  };
  /** One hub: a round label over the gear, a button for screen readers and the keyboard. */
  const hubButton = (hub: Hub) => {
    const look = hubLook(hub);
    const gear = gearOf(hub);
    if (!gear) return null;
    const r = hubDiscR(hub);
    const base = hub === 'bottom' ? Math.max(12, rBottom * 0.09) : Math.max(12, topHubR * 0.6);
    const fit = look.fitted && look.label ? fitLabel(look.label, r * 1.7, base) : undefined;
    const shown = look.label !== undefined;
    return (
      <g
        key={hub}
        role="button"
        tabIndex={0}
        aria-label={look.aria}
        onKeyDown={hubKeys(hub)}
        onFocus={(e) => {
          if (e.target === e.currentTarget)
            keyboardFocused.current[hub] = hasKeyboardFocus(e.currentTarget);
        }}
        onClick={(e) => {
          if (e.detail === 0) tapHub(hub);
        }}
        data-hub={hub}
        style={{ ...NO_BOX, cursor: 'pointer' }}
        opacity={cover * (dragging?.hub === hub ? FADED : 1)}
      >
        <circle className="rn-focus rn-focus-out" cx={gear.x} cy={gear.y} r={r + 2} fill="none" />
        <circle className="rn-focus rn-focus-in" cx={gear.x} cy={gear.y} r={r + 2} fill="none" />
        {(hub === 'bottom' || shown) && (
          <circle cx={gear.x} cy={gear.y} r={r} fill={f.ground} opacity={0.9} />
        )}
        {shown && (
          <text
            x={gear.x}
            y={gear.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={f.text}
            fontSize={fit?.size ?? base}
            fontWeight={700}
            style={{ pointerEvents: 'none' }}
          >
            {fit?.text ?? look.label}
          </text>
        )}
      </g>
    );
  };
  // While a gear is carried: the gear it is over lights up, the idler waits to delete. The tint
  // lies under the carried copy, the outline and the mark (the idler is covered by the rings and
  // may be smaller than the copy) on top of everything.
  const highlight = (
    name: string,
    strong: boolean,
    color: string,
    layer: 'tint' | 'mark',
    source: 'drag' | 'flash',
    x?: string,
    labelColor: string = color,
  ) => {
    const gear = gearOf(name);
    if (!gear) return null;
    const tip = tipRadius(gear, train.module);
    return (
      <g
        // the drag marks and the tap flash may light the same gear at once: one key each
        key={`${source}-${name}-${layer}`}
        data-drop={name}
        data-lit={strong ? '' : undefined}
        style={{ pointerEvents: 'none' }}
      >
        {layer === 'tint' ? (
          <circle cx={gear.x} cy={gear.y} r={tip} fill={color} fillOpacity={strong ? 0.28 : 0.08} />
        ) : (
          <>
            <circle
              cx={gear.x}
              cy={gear.y}
              r={tip}
              fill="none"
              stroke={color}
              strokeWidth={strong ? 4 : 2}
              strokeDasharray={strong ? undefined : '6 5'}
              opacity={strong ? 1 : 0.6}
            />
            {x && (
              <text
                x={gear.x}
                y={gear.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={color}
                fontSize={strong ? 64 : 48}
                fontWeight={700}
                opacity={strong ? 1 : 0.5}
                stroke={strong ? f.ground : undefined}
                strokeWidth={strong ? 3 : undefined}
                paintOrder="stroke"
              >
                {x}
              </text>
            )}
            {x && strong && (
              <text
                x={gear.x}
                y={gear.y + 46}
                textAnchor="middle"
                fill={labelColor}
                fontSize={13}
                fontWeight={700}
                stroke={f.ground}
                strokeWidth={3}
                paintOrder="stroke"
              >
                {texts.shortcutDelete}
              </text>
            )}
          </>
        )}
      </g>
    );
  };
  const otherHub: Hub | undefined = dragging
    ? dragging.hub === 'bottom'
      ? 'top'
      : 'bottom'
    : undefined;
  const copyGear = dragging ? gearOf(dragging.hub) : undefined;
  const copyNode = dragging ? pageHere() : undefined;

  return (
    <Frame
      path={path.map((s) => s.node)}
      onJump={goBack}
      status={statusShown}
      texts={texts}
      rootRef={root}
      current="location"
    >
      <div ref={area} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="rn-wheel"
          style={{
            display: 'block',
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            // a hub is carried: the pointer is captured by the svg, so the cursor is its
            cursor: dragging ? 'grabbing' : undefined,
            ['--rn-focus-out' as string]: focusColors(dark).outer,
            ['--rn-focus-in' as string]: focusColors(dark).inner,
          }}
          // where the wheels stand, for the local checks
          data-contact={contact}
          data-bottom-y={bottomY}
          data-bottom-r={rBottom}
          data-top-y={topY}
          data-top-r={rTop}
          data-hub-bottom-r={lowerDiscR}
          data-hub-top-r={topHubR}
          onPointerDown={(e) => {
            // an accepted mouse or touch press (a hub keeps the focus after it) ends the keyboard use of
            // the hubs; a press that is ignored (right click, Ctrl+click) does not. A press during a
            // transition still counts: it is a primary press, only the wheel is locked.
            if (isPrimaryPress(e)) keyboardFocused.current = { top: false, bottom: false };
            if (!hubs.onPointerDown(e)) grip.onPointerDown(e);
          }}
          onPointerMove={(e) => {
            if (!hubs.onPointerMove(e)) grip.onPointerMove(e);
          }}
          onPointerUp={(e) => {
            if (!hubs.onPointerUp(e)) grip.onPointerUp(e);
            gestureEnded();
          }}
          onPointerCancel={(e) => {
            if (!hubs.onPointerCancel(e)) grip.onPointerCancel(e);
            gestureEnded();
          }}
          onLostPointerCapture={(e) => {
            hubs.onLostPointerCapture(e);
            grip.onLostPointerCapture(e);
            gestureEnded();
          }}
        >
          <style>{FOCUS_CSS}</style>
          {/* the works behind the wheels, seen through the rings */}
          <GearsBehind
            train={train}
            bottom={-t * pageWidth(layout)}
            colors={gears}
            opacity={cover}
          />
          <Ring
            pieces={areas}
            cx={cx}
            cy={bottomY}
            inner={innerBottom}
            outer={rBottom}
            baseFont={15}
            seeThrough={0.84}
            plannedLabel={texts.planned}
            badgedLabel={texts.badged}
            surfaces={f}
          />
          <Ring
            pieces={pagePieces}
            cx={cx}
            cy={topY}
            inner={innerTop}
            outer={rTop}
            baseFont={16}
            seeThrough={0.84}
            plannedLabel={texts.planned}
            badgedLabel={texts.badged}
            surfaces={f}
          />
          {/* the hub gears, different in size; the train between them makes the ratio right */}
          <HubGears
            train={train}
            bottom={-t * pageWidth(layout)}
            colors={gears}
            opacity={cover}
            faded={dragging?.hub ?? undefined}
          />
          {/* the hubs: the upper middle (shortcut, or the extra action when the lower one jumps) and the
              lower middle (shortcut, or the jump target, or without one the extra action) */}
          {hubButton('top')}
          {hubButton('bottom')}
          {/* where the wheels touch: the page there and its area are the chosen ones */}
          <path
            d={`M${cx - 10} ${contact}h20M${cx} ${contact - 10}v20`}
            stroke={f.text}
            strokeWidth={2}
            opacity={transition ? 0 : 0.5}
            style={{ pointerEvents: 'none' }}
          />
          {dragging &&
            otherHub &&
            highlight(otherHub, dragTarget === otherHub, '#2563c9', 'tint', 'drag')}
          {dragging && highlight('idler', dragTarget === 'delete', remove.mark, 'tint', 'drag')}
          {flash && highlight(flash.hub, true, '#2563c9', 'tint', 'flash')}
          {ghost && (
            <RingGhost
              wedge={ghost.wedge}
              cx={cx}
              cy={topY}
              inner={ghost.inner}
              outer={rTop}
              color={ghost.color}
              opacity={1}
            />
          )}
          {/* the carried copy of a hub gear: on top of everything */}
          {dragging && copyGear && (
            <HubCopy
              gear={copyGear}
              module={train.module}
              x={dragging.x}
              y={dragging.y}
              colors={gears}
              name={copyNode ? nameOf(copyNode) : ''}
              ground={f.ground}
              text={f.text}
              hubRadius={hubDiscR(dragging.hub)}
            />
          )}
          {dragging &&
            otherHub &&
            highlight(otherHub, dragTarget === otherHub, '#2563c9', 'mark', 'drag')}
          {dragging &&
            highlight(
              'idler',
              dragTarget === 'delete',
              remove.mark,
              'mark',
              'drag',
              '×',
              remove.text,
            )}
          {flash && highlight(flash.hub, true, '#2563c9', 'mark', 'flash')}
        </svg>
      </div>
    </Frame>
  );
}

/** Accessible name of a page piece: with its area when that is a different node with another name. */
function pageLabel(page: NavNode, area: NavNode | undefined): string {
  if (!area || area.id === page.id || area.name === page.name) return page.name;
  return `${page.name} · ${area.name}`;
}

/** Has the user zoomed in with two fingers? The browser's own zoom (Ctrl and +) leaves `scale` at 1. */
const isZoomed = (): boolean => (window.visualViewport?.scale ?? 1) >= 1.01;

/**
 * A page's area for swiping to the page beside it. Not when the finger starts on something that
 * scrolls sideways itself (a wide table) or takes text.
 */
function SwipeArea({
  onSwipe,
  ownGestureSelector,
  children,
}: {
  onSwipe: (direction: -1 | 1) => void;
  ownGestureSelector: string | undefined;
  children: ReactNode;
}) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  // While the page is zoomed in, its scroll container lets a finger go on at its end: the browser then moves what it shows.
  useEffect(() => {
    const view = window.visualViewport;
    const fit = () =>
      area.current?.style.setProperty('--rn-overscroll', isZoomed() ? 'auto' : 'contain');
    fit();
    view?.addEventListener?.('resize', fit);
    return () => view?.removeEventListener?.('resize', fit);
  }, []);
  return (
    <div
      ref={area}
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        // the page claims the horizontal pan for its swipe: a full Chromium would take a rightward drag
        // for its history swipe ("back") and close the page; a box that scrolls sideways inside keeps
        // its own scroll, and pinch zoom stays
        touchAction: 'pan-y pinch-zoom',
      }}
      onTouchStart={(e) => {
        const p = e.touches[0];
        // `e.target` is the shadow host when the touch began inside a shadow root: the first entry of
        // the composed path is the element itself (as in `useKeyboardNav`)
        const path = e.nativeEvent.composedPath?.() ?? [];
        const target = path[0] ?? e.target;
        start.current =
          e.touches.length === 1 &&
          p &&
          !ownGesture(target, e.currentTarget, ownGestureSelector, path)
            ? { x: p.clientX, y: p.clientY, t: e.timeStamp }
            : null;
      }}
      onTouchMove={(e) => {
        if (e.touches.length > 1) start.current = null; // the second finger may be outside this area
      }}
      onTouchEnd={(e) => {
        const s = start.current;
        const p = e.changedTouches[0];
        start.current = null;
        if (!s || !p) return;
        const r = swipe(p.clientX - s.x, p.clientY - s.y, e.timeStamp - s.t);
        if (r !== 0 && !isZoomed()) onSwipe(r); // one finger is to move a page that is zoomed in
      }}
    >
      {children}
    </div>
  );
}

/**
 * The target scrolls sideways itself or is a field to type in: its own gesture. Used by the page
 * swipe and, as the last question, by the keys. "A thing that handles touch itself" is the same set
 * the keys leave alone (`isKeyOwner`: fields, `contenteditable`, sliders, tab lists, dialogs ...), a
 * `canvas`, a box that scrolls sideways and what `ownGestureSelector` names. Only the elements from
 * the target up to `until` count (the app's own wrapper around the navigation does not).
 */
function ownGesture(
  target: EventTarget,
  until: Element,
  extra: string | undefined,
  path: readonly EventTarget[] = [],
): boolean {
  // `video` is named here and in `KEY_OWNERS` (asked by `isKeyOwner` below): either alone keeps its swipe (wave 75)
  const selector = extra
    ? `input, textarea, select, canvas, video, ${extra}`
    : 'input, textarea, select, canvas, video';
  // The way up from the target: the composed path when it leads to `until` (it crosses shadow roots,
  // `parentElement` does not), else the parents.
  const end = path.indexOf(until);
  const chain: Iterable<Element> =
    end >= 0
      ? path.slice(0, end).filter((n): n is Element => n instanceof Element)
      : parents(target, until);
  for (const el of chain) {
    if (el.matches(selector) || isKeyOwner(el)) return true;
    // the page's own scroll box scrolls up and down only
    if (el.hasAttribute('data-page-scroll')) continue;
    const x = getComputedStyle(el).overflowX;
    if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

function* parents(target: EventTarget, until: Element): Generator<Element> {
  for (
    let el = target instanceof Element ? target : null;
    el && el !== until;
    el = el.parentElement
  )
    yield el;
}

/** The arrow of a neighbour button. `flex-shrink: 0` is defensive (a flex item with content does not shrink below it anyway; no test depends on it). */
const ARROW: CSSProperties = { flexShrink: 0 };
/** The name on a neighbour button: the only part that is cut with an ellipsis (`overflow` and `text-overflow` do it, `min-width: 0` is defensive). */
const NEIGHBOUR_NAME: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

/** The pages beside this one in its area, to tap as well as to swipe to. */
function Neighbours({
  previous,
  next,
  onChange,
  f,
  focus,
  texts,
  nameOf,
}: {
  previous: NavNode | undefined;
  next: NavNode | undefined;
  onChange: (node: NavNode) => void;
  f: Surfaces;
  /** The two lines of the keyboard focus contour (`focusColors`). */
  focus: ReturnType<typeof focusColors>;
  texts: Pick<typeof DEFAULT_TEXTS, 'neighbour'>;
  /** The name the buttons show and say (the page table's name wins; the wheels' rings show `node.name`). */
  nameOf: (node: NavNode) => string;
}) {
  if (!previous && !next) return null;
  const button = (node: NavNode | undefined, right: boolean, direction: 'previous' | 'next') => (
    <button
      type="button"
      className="rn-neighbour"
      disabled={!node}
      aria-hidden={node ? undefined : true}
      aria-label={node ? texts.neighbour(nameOf(node), direction) : undefined}
      onClick={() => node && onChange(node)}
      style={{
        // the focus contour comes from NEIGHBOUR_FOCUS_CSS (:focus-visible only), not from NO_BOX
        WebkitTapHighlightColor: NO_BOX.WebkitTapHighlightColor,
        background: 'none',
        border: 'none',
        color: node ? f.text : 'transparent',
        fontSize: 14,
        padding: '6px 4px',
        // the arrow is a span of its own that never shrinks, only the name is cut with an ellipsis,
        // so the arrow that shows the direction stays visible next to a long name
        display: 'flex',
        alignItems: 'center',
        justifyContent: right ? 'flex-end' : 'flex-start',
        gap: 4,
        flex: 1,
        minWidth: 0,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
      }}
    >
      {node && !right && <span style={ARROW}>‹</span>}
      <span style={NEIGHBOUR_NAME}>{node ? nameOf(node) : ''}</span>
      {node && right && <span style={ARROW}>›</span>}
    </button>
  );
  return (
    <div
      style={{
        display: 'flex',
        maxWidth: 680,
        width: '100%',
        margin: '0 auto',
        flexShrink: 0,
        ['--rn-focus-out' as string]: focus.outer,
        ['--rn-focus-in' as string]: focus.inner,
      }}
    >
      <style>{NEIGHBOUR_FOCUS_CSS}</style>
      {button(previous, false, 'previous')}
      {button(next, true, 'next')}
    </div>
  );
}

/**
 * `position` with `moved` called before every `glide` and every `stop`: any other movement than a key or a notch
 * begins with one of the two (a press, a page or a ring opened, a way back to an outer ring). From an open page to its
 * neighbour there is only a `setT`, and nothing left to forget: the page was opened with a glide or a stop.
 */
function withMoved(position: ReturnType<typeof useWheelPosition>, moved: () => void) {
  return {
    ...position,
    glide: (target: number, ms?: number) => {
      moved();
      position.glide(target, ms);
    },
    stop: () => {
      moved();
      position.stop();
    },
  };
}
