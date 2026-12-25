// innerLevels: the stack of views open inside a page. React's hooks are replaced by a tiny runner
// (as in back-gesture-hook.test.ts) so useInnerLevel can run without a DOM. Hand-checked mutants,
// each of which turns a test red: `open.at(0)` instead of `open.at(-1)` in `closeInnerLevel` (the view opened first),
// `++renders` without the `++` in `registerLevel` or in the hook, `if (i < 0) return` removed (a second unregister takes
// the last level), the effect that refreshes `level.back` removed (a stale `back`), `[]` for the
// deps of `useMemo`, and in `settle` each of the comparisons turned round, `kept` left empty or filled with every view that
// was hidden before. No clocks, no randomness.
// Wave 184: the order is the order of the openings, not of the effects (React runs a child's effects before its
// parent's, and an `<Activity>` shown again runs them once more); real React: e2e/tests/inner-levels.spec.ts.
// Wave 186: nor is it the order of the rendering alone (a view in a hidden `<Activity>` is rendered before it opens).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  effects: [] as Array<{
    deps?: unknown[] | undefined;
    cleanup?: (() => void) | void | undefined;
    /** The effect of the last render, which React runs at a show, also when its deps had not changed. */
    run?: () => void | (() => void);
  }>,
  memos: [] as Array<{ deps: unknown[]; value: unknown }>,
  ri: 0,
  mi: 0,
  ei: 0,
  pending: [] as Array<() => void>,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useMemo: (fn: () => unknown, deps: unknown[]) => {
    const i = runner.mi++;
    const prev = runner.memos[i];
    if (!prev || !deps.every((d, k) => Object.is(d, prev.deps[k])))
      runner.memos[i] = { deps, value: fn() };
    return runner.memos[i]!.value;
  },
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const i = runner.ei++;
    const prev = runner.effects[i];
    const same =
      prev &&
      deps &&
      prev.deps &&
      deps.length === prev.deps.length &&
      deps.every((d, k) => Object.is(d, prev.deps![k]));
    if (same) {
      prev.run = fn;
      return;
    }
    runner.pending.push(() => {
      if (prev && typeof prev.cleanup === 'function') prev.cleanup();
      runner.effects[i] = { deps, cleanup: fn(), run: fn };
    });
  },
}));

import { closeInnerLevel, registerLevel, useInnerLevel } from '../../src/ui/innerLevels.ts';

/** One render of the hook, then its effects in call order (like React after a commit). */
function render(isOpen: boolean, back: () => void) {
  runner.ri = 0;
  runner.ei = 0;
  runner.mi = 0;
  useInnerLevel(isOpen, back);
  flush();
}
function flush() {
  const run = runner.pending;
  runner.pending = [];
  run.forEach((f) => f());
}
function unmount() {
  runner.effects.forEach((e) => typeof e.cleanup === 'function' && e.cleanup());
  runner.effects = [];
  runner.refs = [];
  runner.memos = [];
}

/** What an `<Activity>` does: every effect is cleaned up at the hide and set up again at the show, memos and refs stay. */
function hide() {
  runner.effects.forEach((e) => typeof e.cleanup === 'function' && e.cleanup());
}
function show() {
  runner.effects.forEach((e) => (e.cleanup = e.run?.()));
}
/** Another task of the browser: what runs in one task belongs to one commit. */
const nextTask = () => new Promise<void>((resolve) => setImmediate(resolve));

const undo: Array<() => void> = [];
const reg = (back: () => void) => {
  const off = registerLevel(back);
  undo.push(off);
  return off;
};

beforeEach(() => {
  runner.refs = [];
  runner.effects = [];
  runner.memos = [];
  runner.pending = [];
});
afterEach(() => {
  unmount();
  undo.splice(0).forEach((off) => off());
  expect(closeInnerLevel()).toBe(false); // nothing is left behind for the next test
});

describe('innerLevels: registerLevel / closeInnerLevel', () => {
  it('without an open view nothing is closed', () => {
    expect(closeInnerLevel()).toBe(false);
  });

  it('two open views: the one opened last closes first, then the outer one', () => {
    const calls: string[] = [];
    const offOuter = reg(() => calls.push('outer'));
    const offInner = reg(() => calls.push('inner'));
    expect(closeInnerLevel()).toBe(true);
    expect(calls).toEqual(['inner']);
    // the view only closes through its own back: it stays registered until it unregisters
    expect(closeInnerLevel()).toBe(true);
    expect(calls).toEqual(['inner', 'inner']);
    offInner();
    expect(closeInnerLevel()).toBe(true);
    expect(calls).toEqual(['inner', 'inner', 'outer']);
    offOuter();
    expect(closeInnerLevel()).toBe(false);
  });

  it('an inner view that unregisters first leaves the outer one in place', () => {
    const calls: string[] = [];
    reg(() => calls.push('outer'));
    const offInner = reg(() => calls.push('inner'));
    offInner();
    closeInnerLevel();
    expect(calls).toEqual(['outer']);
  });

  it('an outer view that unregisters first leaves the inner one in place', () => {
    const calls: string[] = [];
    const offOuter = reg(() => calls.push('outer'));
    reg(() => calls.push('inner'));
    offOuter();
    closeInnerLevel();
    expect(calls).toEqual(['inner']);
  });

  it.each([false, true])(
    'unregistering twice does not remove another view (a task later: %s)',
    async (later) => {
      const calls: string[] = [];
      const offOuter = reg(() => calls.push('outer'));
      reg(() => calls.push('inner'));
      if (later) await nextTask();
      offOuter();
      offOuter();
      expect(closeInnerLevel()).toBe(true);
      expect(calls).toEqual(['inner']);
    },
  );

  it('the same function registered twice is two views, each with its own unregister', () => {
    let n = 0;
    const back = () => n++;
    const off1 = reg(back);
    reg(back);
    off1();
    expect(closeInnerLevel()).toBe(true);
    expect(n).toBe(1);
  });
});

describe('innerLevels: useInnerLevel', () => {
  it('registers while open and unregisters when closed', () => {
    const back = vi.fn();
    render(false, back);
    expect(closeInnerLevel()).toBe(false);
    render(true, back);
    expect(closeInnerLevel()).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    render(false, back);
    expect(closeInnerLevel()).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('a new `back` on a later render is the one called (no stale closure), without registering twice', () => {
    const first = vi.fn();
    const second = vi.fn();
    render(true, first);
    render(true, second);
    expect(closeInnerLevel()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    unmount();
    expect(closeInnerLevel()).toBe(false); // exactly one level had been registered
  });

  it('the registered function reads the latest `back` at call time, not at registration', () => {
    const first = vi.fn();
    const second = vi.fn();
    render(true, first);
    render(true, second);
    render(true, first);
    closeInnerLevel();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('a hook view opened after a manual one closes first; unmount removes only its own', () => {
    const calls: string[] = [];
    reg(() => calls.push('manual'));
    render(true, () => calls.push('hook'));
    closeInnerLevel();
    expect(calls).toEqual(['hook']);
    unmount();
    closeInnerLevel();
    expect(calls).toEqual(['hook', 'manual']);
  });

  it('the number of a view is given while it renders, not when its effect runs (wave 184)', () => {
    // a parent and a child open in one commit: the parent renders first, its effect runs last
    const calls: string[] = [];
    runner.ri = runner.ei = runner.mi = 0;
    useInnerLevel(true, () => calls.push('parent'));
    const child = reg(() => calls.push('child')); // opened after the parent's render, before its effect
    flush();
    closeInnerLevel();
    expect(calls).toEqual(['child']);
    child();
    closeInnerLevel();
    expect(calls).toEqual(['child', 'parent']);
  });

  it('a view shown again alone (an `<Activity>` around it only) is the last one, and so is a new opening (wave 186)', async () => {
    const calls: string[] = [];
    const back = () => calls.push('hook');
    render(true, back);
    const later = reg(() => calls.push('later'));
    await nextTask();
    hide();
    await nextTask();
    closeInnerLevel();
    expect(calls).toEqual(['later']);
    show();
    closeInnerLevel();
    expect(calls).toEqual(['later', 'hook']);
    later();
    reg(() => calls.push('last'));
    render(false, back);
    render(true, back);
    closeInnerLevel();
    expect(calls).toEqual(['later', 'hook', 'hook']);
  });

  describe('two views of one page, the effects in the order of React (the later view first)', () => {
    /** Both hooks render, `list` before `chat`; their effects wait. */
    function renderBoth(calls: string[], list: boolean, chat: boolean) {
      runner.ri = runner.ei = runner.mi = 0;
      useInnerLevel(list, () => calls.push('list'));
      useInnerLevel(chat, () => calls.push('chat'));
      runner.pending.reverse();
    }

    it('opened in one commit: the one rendered later closes first', () => {
      const calls: string[] = [];
      renderBoth(calls, true, true);
      flush();
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it('opened one after the other, hidden and shown together, also twice: the order stays', async () => {
      const calls: string[] = [];
      renderBoth(calls, false, true);
      flush();
      await nextTask();
      renderBoth(calls, true, true); // the list, opened last, closes first
      flush();
      await nextTask();
      for (let i = 1; i <= 2; i++) {
        hide();
        await nextTask();
        expect(closeInnerLevel()).toBe(false);
        show();
        await nextTask();
        closeInnerLevel();
        expect(calls).toEqual(Array(i).fill('list'));
      }
    });

    it('hidden together and shown with a view opened meanwhile: that one is the last', async () => {
      const calls: string[] = [];
      renderBoth(calls, false, true);
      flush();
      await nextTask();
      renderBoth(calls, true, true);
      flush();
      await nextTask();
      hide();
      await nextTask();
      const off = reg(() => calls.push('meanwhile'));
      show();
      closeInnerLevel();
      off();
      closeInnerLevel();
      expect(calls).toEqual(['meanwhile', 'list']);
    });

    it('closed and opened again, both in one commit: the order of the rendering, not that of the opening before', async () => {
      const calls: string[] = [];
      for (const [list, chat] of [
        [false, true],
        [true, true],
        [false, false],
        [true, true],
      ] as const) {
        renderBoth(calls, list, chat);
        flush();
        await nextTask();
      }
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it('hidden one after the other and shown together: as opened anew, in the order of the rendering', async () => {
      const calls: string[] = [];
      renderBoth(calls, false, true);
      flush();
      await nextTask();
      renderBoth(calls, true, true);
      flush();
      await nextTask();
      for (const e of runner.effects) {
        if (typeof e.cleanup === 'function') e.cleanup();
        await nextTask();
      }
      show();
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });
  });

  it('a render that React throws away gives no number: the view counts from the render that is shown (wave 184)', () => {
    // a number kept in a ref would stay from the thrown-away render, before the view opened meanwhile
    const calls: string[] = [];
    const back = () => calls.push('hook');
    render(false, back);
    const kept = [...runner.memos];
    runner.ri = runner.ei = runner.mi = 0;
    useInnerLevel(true, back); // rendered, never committed: its memos and effects are dropped, refs are not
    runner.memos = kept;
    runner.pending = [];
    reg(() => calls.push('meanwhile'));
    render(true, back);
    closeInnerLevel();
    expect(calls).toEqual(['hook']);
  });
});
