// The keyboard handlers of a Ring piece, called directly: `Ring` runs with React's state hooks replaced
// by a tiny recorder (no DOM), the returned element tree is searched for the pieces (role=button) and
// their handlers get fake events. Guards: a held key acts once, only keyboard focus draws the contour,
// only a keyboard-made click (detail 0) opens.
import { vi, describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';

const focusSets: unknown[] = [];
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (init: unknown) => [init, (v: unknown) => focusSets.push(v)],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => undefined,
}));

import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { fieldWedge } from '../../src/logic/wheel.ts';
import { surfaces } from '../../src/ui/colors.ts';

interface Props {
  role?: string;
  onKeyDown?: (e: unknown) => void;
  onFocus?: (e: unknown) => void;
  onBlur?: () => void;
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

function piece(chosen: () => void): Props {
  const pieces: RingPiece[] = [
    {
      id: 'p',
      node: { id: 'p', name: 'Pea' },
      wedge: fieldWedge(0, 0, 2),
      color: '#123456',
      choose: chosen,
    },
  ];
  const tree = Ring({
    pieces,
    cx: 0,
    cy: 0,
    inner: 40,
    outer: 100,
    baseFont: 14,
    surfaces: surfaces(false),
  });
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

  // mutants: `id === s.id ? undefined : id` as `id !== s.id ? ...` or as `() => undefined`
  it('Tab to A, then a mouse press on B: no contour is left standing', () => {
    focusSets.length = 0;
    const { a, b } = two();
    a.onFocus!(keyboard);
    expect(settle(undefined)).toBe('A');
    a.onBlur!(); // the press moves the focus away from A ...
    b.onFocus!(mouse); // ... to B, which is not keyboard focus: no contour of its own
    expect(settle(undefined)).toBeUndefined();
  });

  it('a blur of A does not take away the contour that already belongs to B', () => {
    focusSets.length = 0;
    const { a, b } = two();
    b.onFocus!(keyboard); // the focus event of the new piece comes first in some browsers
    a.onBlur!();
    expect(settle(undefined)).toBe('B');
  });

  it('Tab from A to B: the contour moves, one is left', () => {
    focusSets.length = 0;
    const { a, b } = two();
    a.onFocus!(keyboard);
    a.onBlur!();
    b.onFocus!(keyboard);
    expect(settle(undefined)).toBe('B');
  });
});
