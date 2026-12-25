// The keyboard handlers of a Ring piece, called directly: `Ring` runs with React's state hooks replaced
// by a tiny recorder (no DOM), the returned element tree is searched for the pieces (role=button) and
// their handlers get fake events. Guards: a held key acts once, only keyboard focus draws the contour,
// only a keyboard-made click (detail 0) opens.
import { vi, describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';

const focusSets: unknown[] = [];
/** The effects that run once per mount (no deps to change), as the last `Ring` gave them. */
let onMount: Array<() => void | (() => void)> = [];
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (init: unknown) => [init, (v: unknown) => focusSets.push(v)],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: (run: () => void | (() => void), deps?: unknown[]) => {
    if (deps?.length === 0) onMount.push(run);
  },
}));

import { Ring, outOfSight, type RingPiece } from '../../src/ui/Ring.tsx';
import { fieldWedge } from '../../src/logic/wheel.ts';
import { surfaces } from '../../src/ui/colors.ts';

interface Props {
  role?: string;
  onKeyDown?: (e: unknown) => void;
  onFocus?: (e: unknown) => void;
  onBlur?: (e: unknown) => void;
  onClick?: (e: unknown) => void;
  children?: unknown;
}

/** Every element of the tree (a function component's output included, children walked). */
function walk(node: unknown, out: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === 'object' && 'props' in node) {
    const el = node as ReactElement<Props>;
    out.push(el);
    walk(el.props.children, out);
  }
  return out;
}

function piece(
  chosen: () => void,
  reveal?: (outOfSight: boolean) => void,
  /** The window of the document (none: the effects do not run). */
  view?: unknown,
): Props {
  const pieces: RingPiece[] = [
    {
      id: 'p',
      node: { id: 'p', name: 'Pea' },
      wedge: fieldWedge(0, 0, 2),
      color: '#123456',
      choose: chosen,
      reveal,
    },
  ];
  onMount = [];
  const tree = Ring({
    pieces,
    cx: 0,
    cy: 0,
    inner: 40,
    outer: 100,
    baseFont: 14,
    surfaces: surfaces(false),
  });
  if (view)
    (tree.props as { ref: { current: unknown } }).ref.current = {
      ownerDocument: { defaultView: view },
    };
  const found = walk(tree).find((el) => el.props.role === 'button');
  if (!found) throw new Error('no piece with a role');
  return found.props;
}

const key = (k: string, extra: Record<string, unknown> = {}) => {
  const calls: string[] = [];
  const e = {
    key: k,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    repeat: false,
    preventDefault: () => calls.push('prevent'),
    ...extra,
  };
  return { e, calls };
};

describe('Ring piece: keyboard', () => {
  it('Enter and Space choose once, cancel the key', () => {
    for (const k of ['Enter', ' ']) {
      let n = 0;
      const p = piece(() => n++);
      const { e, calls } = key(k);
      p.onKeyDown!(e);
      expect(n).toBe(1);
      expect(calls).toEqual(['prevent']);
    }
  });

  it('a held key (repeat) is cancelled but chooses nothing more', () => {
    let n = 0;
    const p = piece(() => n++);
    const { e, calls } = key('Enter', { repeat: true });
    p.onKeyDown!(e);
    expect(n).toBe(0);
    expect(calls).toEqual(['prevent']);
  });

  it('other keys and keys with Ctrl/Alt/Meta do nothing, not even cancelled', () => {
    let n = 0;
    const p = piece(() => n++);
    for (const e of [
      key('a'),
      key('Enter', { ctrlKey: true }),
      key('Enter', { altKey: true }),
      key('Enter', { metaKey: true }),
    ]) {
      p.onKeyDown!(e.e);
      expect(e.calls).toEqual([]);
    }
    expect(n).toBe(0);
  });
});

describe('Ring piece: focus contour only for keyboard focus', () => {
  const focus = (matches: () => boolean) => {
    focusSets.length = 0;
    const p = piece(() => undefined);
    p.onFocus!({ currentTarget: { matches } });
    return [...focusSets];
  };

  it(':focus-visible matches: the piece gets the contour', () => {
    expect(focus(() => true)).toEqual(['p']);
  });

  it('a focus that is not :focus-visible (a mouse press) draws nothing', () => {
    expect(focus(() => false)).toEqual([]);
  });

  it('a browser without :focus-visible (matches throws) counts every focus as keyboard focus', () => {
    expect(
      focus(() => {
        throw new SyntaxError('not a valid selector');
      }),
    ).toEqual(['p']);
  });
});

describe('Ring piece: click', () => {
  it('a click made by the keyboard or a screen reader (detail 0) chooses; a pointer click does not', () => {
    let n = 0;
    const p = piece(() => n++);
    p.onClick!({ detail: 1 });
    p.onClick!({ detail: 2 });
    expect(n).toBe(0);
    p.onClick!({ detail: 0 });
    expect(n).toBe(1);
  });
});

describe('Ring pieces: the contour follows the focus from one piece to the next', () => {
  // The recorder keeps what was passed to `setFocusedId`; a value is applied, an updater function
  // is called with the current id (as React does).
  const settle = (start: string | undefined) =>
    focusSets.reduce<string | undefined>(
      (cur, v) =>
        typeof v === 'function'
          ? (v as (c?: string) => string | undefined)(cur)
          : (v as string | undefined),
      start,
    );
  const two = () => {
    const pieces: RingPiece[] = ['A', 'B'].map((id, i) => ({
      id,
      node: { id, name: id },
      wedge: fieldWedge(i, 0, 2),
      color: '#123456',
      choose: () => undefined,
    }));
    const tree = Ring({
      pieces,
      cx: 0,
      cy: 0,
      inner: 40,
      outer: 100,
      baseFont: 14,
      surfaces: surfaces(false),
    });
    const [a, b] = walk(tree).filter((el) => el.props.role === 'button');
    return { a: a!.props, b: b!.props };
  };
  const keyboard = { currentTarget: { matches: () => true } };
  const mouse = { currentTarget: { matches: () => false } };
  /** The focus goes elsewhere in the page: during the blur nothing has it. */
  const blur = { currentTarget: { getRootNode: () => ({ activeElement: null }) } };

  // mutants: `id === s.id ? undefined : id` as `id !== s.id ? ...` or as `() => undefined`
  it('Tab to A, then a mouse press on B: no contour is left standing', () => {
    focusSets.length = 0;
    const { a, b } = two();
    a.onFocus!(keyboard);
    expect(settle(undefined)).toBe('A');
    a.onBlur!(blur); // the press moves the focus away from A ...
    b.onFocus!(mouse); // ... to B, which is not keyboard focus: no contour of its own
    expect(settle(undefined)).toBeUndefined();
  });

  it('a blur of A does not take away the contour that already belongs to B', () => {
    focusSets.length = 0;
    const { a, b } = two();
    b.onFocus!(keyboard); // the focus event of the new piece comes first in some browsers
    a.onBlur!(blur);
    expect(settle(undefined)).toBe('B');
  });

  it('Tab from A to B: the contour moves, one is left', () => {
    focusSets.length = 0;
    const { a, b } = two();
    a.onFocus!(keyboard);
    a.onBlur!(blur);
    b.onFocus!(keyboard);
    expect(settle(undefined)).toBe('B');
  });
});

// Wave 98: a keyboard-focused piece that lies outside the wheel area asks the app to turn the wheel (`reveal`).
describe('Ring piece: reveal on keyboard focus (wave 98)', () => {
  const rect = (left: number, top: number, right: number, bottom: number) => ({
    left,
    top,
    right,
    bottom,
  });
  /** A fake focused piece: `matches` for :focus-visible, a name rectangle, the svg's rectangle, the window. */
  const target = (
    visible: boolean,
    name: ReturnType<typeof rect>,
    area = rect(0, 0, 390, 700),
    win = { clientWidth: 390, clientHeight: 700 },
  ) => ({
    matches: () => visible,
    ownerSVGElement: { getBoundingClientRect: () => area },
    ownerDocument: { documentElement: win },
    getBoundingClientRect: () => name,
    querySelector: (selector: string) =>
      selector === 'text' ? { getBoundingClientRect: () => name } : null,
  });

  it('keyboard focus on a name inside the area: reveal(false)', () => {
    const asked: boolean[] = [];
    piece(
      () => undefined,
      (o) => asked.push(o),
    ).onFocus!({ currentTarget: target(true, rect(100, 100, 140, 120)) });
    expect(asked).toEqual([false]);
  });

  it('keyboard focus on a name outside the area: reveal(true), on every side', () => {
    for (const name of [
      rect(100, -200, 140, -180), // above
      rect(100, 720, 140, 740), // below
      rect(-80, 100, -40, 120), // left
      rect(420, 100, 460, 120), // right
    ]) {
      const asked: boolean[] = [];
      piece(
        () => undefined,
        (o) => asked.push(o),
      ).onFocus!({ currentTarget: target(true, name) });
      expect(asked, JSON.stringify(name)).toEqual([true]);
    }
  });

  it('the area is cut by the window: a name below the window but inside a taller svg is out of sight', () => {
    const asked: boolean[] = [];
    piece(
      () => undefined,
      (o) => asked.push(o),
    ).onFocus!({
      currentTarget: target(true, rect(100, 650, 140, 670), rect(0, -100, 390, 800), {
        clientWidth: 390,
        clientHeight: 600,
      }),
    });
    expect(asked).toEqual([true]);
  });

  it('the window cuts the area on every side: a name inside a larger svg but outside the window is out of sight', () => {
    const big = rect(-100, -100, 800, 900);
    for (const name of [
      rect(-60, 300, -20, 320), // left of the window
      rect(300, -60, 340, -20), // above it
      rect(450, 300, 490, 320), // right of it
      rect(300, 720, 340, 740), // below it
    ]) {
      const asked: boolean[] = [];
      piece(
        () => undefined,
        (o) => asked.push(o),
      ).onFocus!({ currentTarget: target(true, name, big) });
      expect(asked, JSON.stringify(name)).toEqual([true]);
    }
  });

  // Wave 176: `Math.max(a.top, 0)` as `0` (and `a.left` alike) was green: the area of every test above began at 0
  // or outside the window. In the app the path bar lies above the svg, so its top is not 0.
  it('the area begins at the edge of the svg where that lies inside the window: a name in the path bar above it is out of sight', () => {
    const out = (name: ReturnType<typeof rect>, area: ReturnType<typeof rect>) =>
      outOfSight(target(true, name, area) as unknown as Element);
    const below = rect(0, 40, 390, 700); // 40 px of path bar above the svg
    expect(out(rect(100, 10, 140, 30), below), 'y = 20, above the svg').toBe(true);
    expect(out(rect(100, 30, 140, 50), below), 'y = 40, on its top edge').toBe(false);
    const beside = rect(40, 0, 390, 700); // 40 px of something else on the left of the svg
    expect(out(rect(10, 100, 30, 120), beside), 'x = 20, left of the svg').toBe(true);
    expect(out(rect(30, 100, 50, 120), beside), 'x = 40, on its left edge').toBe(false);
  });

  it('the name decides, not the box of the whole piece', () => {
    const asked: boolean[] = [];
    const t = target(true, rect(100, 100, 140, 120)); // the name is in sight ...
    t.getBoundingClientRect = () => rect(-300, -300, 100, 100); // ... the box of the wedge is mostly not
    piece(
      () => undefined,
      (o) => asked.push(o),
    ).onFocus!({ currentTarget: t });
    expect(asked).toEqual([false]);
  });

  it('a focus that is not :focus-visible (a mouse press) turns nothing', () => {
    const asked: boolean[] = [];
    piece(
      () => undefined,
      (o) => asked.push(o),
    ).onFocus!({ currentTarget: target(false, rect(100, -200, 140, -180)) });
    expect(asked).toEqual([]);
  });

  it('a browser without :focus-visible: every focus counts as keyboard focus and is judged by its place', () => {
    const asked: boolean[] = [];
    const t = target(true, rect(100, -200, 140, -180));
    t.matches = () => {
      throw new SyntaxError('not a valid selector');
    };
    piece(
      () => undefined,
      (o) => asked.push(o),
    ).onFocus!({ currentTarget: t });
    expect(asked).toEqual([true]);
  });

  it('without layout (no svg, no rectangles) nothing is out of sight', () => {
    expect(outOfSight({} as Element)).toBe(false);
    expect(outOfSight({ ownerSVGElement: {} } as unknown as Element)).toBe(false);
  });

  // Wave 99: `outOfSight` judges the middle of the name, not an edge, and the four sides count with `<` / `>`.
  it('the middle of the name decides on each axis, not the left, right, top or bottom edge (wave 99)', () => {
    const out = (name: ReturnType<typeof rect>) =>
      outOfSight(target(true, name) as unknown as Element);
    // the edge reaches in, the middle is outside
    expect(out(rect(380, 100, 420, 120)), 'right of the area, left edge inside').toBe(true);
    expect(out(rect(-30, 100, 10, 120)), 'left of the area, right edge inside').toBe(true);
    expect(out(rect(100, 690, 140, 730)), 'below the area, top edge inside').toBe(true);
    expect(out(rect(100, -30, 140, 10)), 'above the area, bottom edge inside').toBe(true);
    // the edge reaches out, the middle is inside
    expect(out(rect(-10, 100, 30, 120)), 'left edge outside, middle inside').toBe(false);
    expect(out(rect(360, 100, 400, 120)), 'right edge outside, middle inside').toBe(false);
    expect(out(rect(100, -10, 140, 30)), 'top edge outside, middle inside').toBe(false);
    expect(out(rect(100, 680, 140, 720)), 'bottom edge outside, middle inside').toBe(false);
  });

  it('a middle exactly on a side of the area is still in sight, one step further is not (wave 99)', () => {
    const out = (name: ReturnType<typeof rect>) =>
      outOfSight(target(true, name) as unknown as Element);
    expect(out(rect(-10, 100, 10, 120)), 'x = 0').toBe(false);
    expect(out(rect(380, 100, 400, 120)), 'x = 390').toBe(false);
    expect(out(rect(100, -10, 140, 10)), 'y = 0').toBe(false);
    expect(out(rect(100, 690, 140, 710)), 'y = 700').toBe(false);
    expect(out(rect(-12, 100, 8, 120)), 'x = -2').toBe(true);
    expect(out(rect(382, 100, 402, 120)), 'x = 392').toBe(true);
    expect(out(rect(100, -12, 140, 8)), 'y = -2').toBe(true);
    expect(out(rect(100, 692, 140, 712)), 'y = 702').toBe(true);
  });

  it('the same two rules hold on the sides where the window cuts the area (wave 99)', () => {
    const big = rect(-100, -100, 800, 900);
    const win = { clientWidth: 390, clientHeight: 700 };
    const out = (name: ReturnType<typeof rect>) =>
      outOfSight(target(true, name, big, win) as unknown as Element);
    expect(out(rect(-10, 100, 10, 120)), 'x = 0 on the window').toBe(false);
    expect(out(rect(380, 100, 400, 120)), 'x = 390 on the window').toBe(false);
    expect(out(rect(100, -10, 140, 10)), 'y = 0 on the window').toBe(false);
    expect(out(rect(100, 690, 140, 710)), 'y = 700 on the window').toBe(false);
    expect(out(rect(-12, 100, 8, 120)), 'x = -2 on the window').toBe(true);
    expect(out(rect(382, 100, 402, 120)), 'x = 392 on the window').toBe(true);
    expect(out(rect(100, -12, 140, 8)), 'y = -2 on the window').toBe(true);
    expect(out(rect(100, 692, 140, 712)), 'y = 702 on the window').toBe(true);
  });

  it('a piece with rectangles but without an `ownerSVGElement` is not out of sight and does not throw (wave 99)', () => {
    const lone = {
      getBoundingClientRect: () => rect(900, 900, 940, 920),
      querySelector: () => null,
    } as unknown as Element;
    expect(outOfSight(lone)).toBe(false);
  });

  it('a piece without `reveal` (the Ring used on its own) is focused as before', () => {
    focusSets.length = 0;
    piece(() => undefined).onFocus!({ currentTarget: target(true, rect(100, -200, 140, -180)) });
    expect(focusSets).toEqual(['p']);
  });

  // Wave 188: the window that comes back gives its focus to the piece that had it, `:focus-visible` as before; the wheel
  // may have been turned by a key or the mouse wheel since the piece was focused, and it turned back by itself.
  describe('the window loses the focus and gets it back', () => {
    /** A piece and what it asked for; `active` is what the root names as focused while the blur runs. */
    const setUp = (view?: unknown) => {
      const asked: boolean[] = [];
      const p = piece(
        () => undefined,
        (o) => asked.push(o),
        view,
      );
      const root = { activeElement: null as unknown };
      const el = { ...target(true, rect(100, -200, 140, -180)), getRootNode: () => root };
      const focus = (relatedTarget: unknown = null) =>
        p.onFocus!({ currentTarget: el, relatedTarget });
      const blur = (active: unknown) => {
        root.activeElement = active;
        p.onBlur!({ currentTarget: el });
      };
      return { asked, el, focus, blur };
    };

    it('the return is no new focus: the wheel is not asked to turn, the contour is drawn again', () => {
      const { asked, el, focus, blur } = setUp();
      focus();
      expect(asked).toEqual([true]);
      blur(el);
      focusSets.length = 0;
      focus();
      expect(asked).toEqual([true]);
      expect(focusSets).toEqual(['p']);
      blur(el); // and once more
      focus();
      expect(asked).toEqual([true]);
    });

    it('a new focus after such a return turns the wheel again', () => {
      const { asked, el, focus, blur } = setUp();
      focus();
      blur(el);
      focus();
      blur(null); // Tab to something else
      focus();
      expect(asked).toEqual([true, true]);
    });

    it('a blur within the page is forgotten: the next focus is a new one', () => {
      const { asked, focus, blur } = setUp();
      focus();
      blur(null);
      focus();
      expect(asked).toEqual([true, true]);
    });

    it('the focus moved on while the window was away (no blur tells it): a focus that comes from there is a new one', () => {
      const { asked, el, focus, blur } = setUp();
      focus();
      blur(el);
      focus({}); // Shift+Tab from the other element, which the event names
      expect(asked).toEqual([true, true]);
    });

    // Wave 190: a focus that something else took while the window was away tells the piece nothing (no blur), so the piece
    // stayed the one that had kept it, and the next real focus, given back by a dialog, did not turn the wheel.
    describe('the window comes back without giving the focus to the piece', () => {
      const setUpWindow = () => {
        const listeners = new Set<() => void>();
        const leaving = new Set<() => void>();
        const of = (type: string) =>
          type === 'focus' ? listeners : type === 'blur' ? leaving : undefined;
        const timers = new Map<number, () => void>();
        let last = 0;
        const view = {
          addEventListener: (type: string, l: () => void) => of(type)!.add(l),
          removeEventListener: (type: string, l: () => void) => of(type)!.delete(l),
          setTimeout: (run: () => void) => (timers.set(++last, run), last),
          clearTimeout: (id: number) => timers.delete(id),
        };
        const s = setUp(view);
        const cleanups = onMount.map((run) => run());
        return {
          ...s,
          listeners,
          leaving,
          timers,
          /** The window loses the focus: first the piece, if it has it, then the window. */
          windowGone: () => (s.blur(s.el), leaving.forEach((l) => l())),
          /** The window gets the focus back; the element's own focus event, if any, follows in the same task. */
          windowBack: () => listeners.forEach((l) => l()),
          nextTask: () => [...timers].forEach(([id, run]) => (timers.delete(id), run())),
          unmount: () => cleanups.forEach((c) => c?.()),
        };
      };

      it('a later focus is a new one and turns the wheel', () => {
        const { asked, el, focus, blur, windowBack, nextTask } = setUpWindow();
        focus();
        blur(el);
        windowBack(); // a dialog has the focus now
        nextTask();
        focus(); // it is closed and gives it back
        expect(asked).toEqual([true, true]);
      });

      it('the focus of the return itself comes right after that of the window: it is still none', () => {
        const { asked, el, focus, blur, windowBack, nextTask } = setUpWindow();
        focus();
        for (let i = 0; i < 2; i++) {
          blur(el);
          windowBack();
          focus();
          nextTask();
          expect(asked).toEqual([true]);
        }
      });

      // Wave 192: the timer of a return ran only after the window had gone again (a page busy in its own `focus` handler)
      // and forgot the piece that had just kept the focus, so the next return turned the wheel to it.
      it('gone again before the timer of the return has run: the piece is still the one that kept the focus', () => {
        const { asked, focus, windowGone, windowBack, nextTask, timers } = setUpWindow();
        focus();
        windowGone();
        windowBack();
        focus();
        windowGone();
        nextTask();
        windowBack();
        focus();
        expect(asked).toEqual([true]);
        expect(timers.size).toBe(1);
      });

      it('two focus events of the window in a row: one timer', () => {
        const { windowBack, timers } = setUpWindow();
        windowBack();
        windowBack();
        expect(timers.size).toBe(1);
      });

      it('an unmount takes the listeners and the timer off and forgets the piece', () => {
        const { asked, el, focus, blur, windowBack, listeners, leaving, timers, unmount } =
          setUpWindow();
        expect(leaving.size).toBe(1);
        expect(listeners.size).toBe(1);
        focus();
        blur(el);
        windowBack();
        expect(timers.size).toBe(1);
        unmount();
        expect(listeners.size).toBe(0);
        expect(leaving.size).toBe(0);
        expect(timers.size).toBe(0);
        focus(); // an `<Activity>` shows the ring again, and the piece is focused
        expect(asked).toEqual([true, true]);
      });
    });

    it('the focus came to another piece first: it is a new one there and, after that, here', () => {
      const asked: string[] = [];
      const pieces: RingPiece[] = ['A', 'B'].map((id, i) => ({
        id,
        node: { id, name: id },
        wedge: fieldWedge(i, 0, 2),
        color: '#123456',
        choose: () => undefined,
        reveal: () => asked.push(id),
      }));
      const tree = Ring({
        pieces,
        cx: 0,
        cy: 0,
        inner: 40,
        outer: 100,
        baseFont: 14,
        surfaces: surfaces(false),
      });
      const [a, b] = walk(tree)
        .filter((el) => el.props.role === 'button')
        .map((el) => el.props);
      const root = { activeElement: null as unknown };
      const [elA, elB] = [0, 1].map(() => ({
        ...target(true, rect(100, 100, 140, 120)),
        getRootNode: () => root,
      }));
      a!.onFocus!({ currentTarget: elA });
      root.activeElement = elA;
      a!.onBlur!({ currentTarget: elA }); // the window goes
      b!.onFocus!({ currentTarget: elB }); // it comes back with the focus on B
      expect(asked).toEqual(['A', 'B']);
      a!.onFocus!({ currentTarget: elA });
      expect(asked).toEqual(['A', 'B', 'A']);
    });
  });
});
