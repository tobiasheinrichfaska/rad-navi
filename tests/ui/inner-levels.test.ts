// innerLevels: the stack of views open inside a page. React's hooks are replaced by a tiny runner
// (as in back-gesture-hook.test.ts) so useInnerLevel can run without a DOM. No clocks, no randomness.
// Wave 184: the order is the order of the openings, not of the effects (React runs a child's effects before its
// parent's, and an `<Activity>` shown again runs them once more); real React: e2e/tests/inner-levels.spec.ts.
// Wave 186: nor is it the order of the rendering alone (a view in a hidden `<Activity>` is rendered before it opens).
// Wave 188: one commit is what lies between two runs of the layout effects, not one task; the runner keeps React's order:
// of a commit first all layout effects, then all others, each time the cleanups before the new runs, a child's before its
// parent's. Wave 190: the insertion effects come before both, also those of a hidden `<Activity>`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** In the order in which React runs them in a commit; the insertion effects also run in a hidden `<Activity>`. */
type Kind = 'insertion' | 'layout' | 'passive';
interface Effect {
  kind: Kind;
  deps?: unknown[] | undefined;
  cleanup?: (() => void) | void | undefined;
  /** The effect of the last render, which React runs at a show, also when its deps had not changed. */
  run: () => void | (() => void);
  /** The last render gave new deps (or none): the effect runs in the next commit. */
  due: boolean;
}
/** One component: its hooks by their place in the calls. */
interface Component {
  states: unknown[];
  memos: Array<{ deps: unknown[]; value: unknown }>;
  effects: Effect[];
  next: { state: number; memo: number; effect: number };
}
const component = (): Component => ({
  states: [],
  memos: [],
  effects: [],
  next: { state: 0, memo: 0, effect: 0 },
});
let runner = component();

const sameDeps = (a?: unknown[], b?: unknown[]) =>
  !!a && !!b && a.length === b.length && a.every((d, k) => Object.is(d, b[k]));

vi.mock('react', () => {
  const effect = (kind: Kind) => (run: Effect['run'], deps?: unknown[]) => {
    const i = runner.next.effect++;
    const prev = runner.effects[i];
    runner.effects[i] = {
      kind,
      deps,
      run,
      cleanup: prev?.cleanup,
      due: prev?.due || !sameDeps(deps, prev?.deps),
    };
  };
  return {
    useState: (init: unknown) => {
      const i = runner.next.state++;
      if (!(i in runner.states)) runner.states[i] = typeof init === 'function' ? init() : init;
      return [runner.states[i]];
    },
    useMemo: (fn: () => unknown, deps: unknown[]) => {
      const i = runner.next.memo++;
      if (!sameDeps(deps, runner.memos[i]?.deps)) runner.memos[i] = { deps, value: fn() };
      return runner.memos[i]!.value;
    },
    useInsertionEffect: effect('insertion'),
    useLayoutEffect: effect('layout'),
    useEffect: effect('passive'),
  };
});

import {
  closeInnerLevel,
  closeInnerLevels,
  openLevels,
  registerLevel,
  useInnerLevel,
} from '../../src/ui/innerLevels.ts';

/** A render of the component that `runner` is; `views` in the order of their hooks. */
function renderHooks(...views: ReadonlyArray<readonly [isOpen: boolean, back: () => void]>): void {
  runner.next = { state: 0, memo: 0, effect: 0 };
  for (const [isOpen, back] of views) useInnerLevel(isOpen, back);
}
/** Cleans up and runs again what `which` picks, one kind of effects after the other. */
function effects(of: Component[], which: (e: Effect) => boolean, cleanup: boolean, run: boolean) {
  for (const kind of ['insertion', 'layout', 'passive'] as const) {
    const now = of.flatMap((c) => c.effects.filter((e) => e.kind === kind && which(e)));
    if (cleanup) now.forEach((e) => (e.cleanup?.(), (e.cleanup = undefined)));
    if (run) now.forEach((e) => ((e.cleanup = e.run()), (e.due = false)));
  }
}
/** The commit after a render, of several components in the order of their effects (a child before its parent). */
const flush = (...of: Component[]) => effects(of.length ? of : [runner], (e) => e.due, true, true);
/** One render of the hook and its commit. */
function render(isOpen: boolean, back: () => void) {
  renderHooks([isOpen, back]);
  flush();
}
function unmount() {
  effects([runner], () => true, true, false);
  runner = component();
}

/** What an `<Activity>` does: every effect is cleaned up at the hide and set up again at the show, memos and states stay. */
const hide = (...of: Component[]) =>
  effects(of.length ? of : [runner], (e) => e.kind !== 'insertion', true, false);
const show = (...of: Component[]) =>
  effects(of.length ? of : [runner], (e) => e.kind !== 'insertion' || e.due, false, true);
/** Another task of the browser. */
const nextTask = () => new Promise<void>((resolve) => setImmediate(resolve));

const undo: Array<() => void> = [];
const reg = (back: () => void) => {
  const off = registerLevel(back);
  undo.push(off);
  return off;
};

beforeEach(() => {
  runner = component();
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
  it('once the effects of a commit have run, the open views stand in their order, the innermost last', async () => {
    const calls: string[] = [];
    const [outer, inner] = [component(), component()];
    for (const [name, c] of Object.entries({ outer, inner })) {
      runner = c;
      renderHooks([true, () => calls.push(name)]);
    }
    flush(inner, outer); // a child's effects before its parent's
    await Promise.resolve();
    expect(closeInnerLevels(openLevels().slice(-1))).toBe(true);
    expect(calls).toEqual(['inner']);
    effects([outer, inner], () => true, true, false);
  });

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
    const third = vi.fn();
    render(true, first);
    render(true, second);
    render(true, third); // neither the first nor the one before the last (wave 188: it ended with `first` again)
    closeInnerLevel();
    expect(third).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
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
    renderHooks([true, () => calls.push('parent')]);
    const [insertion, layout, passive] = runner.effects;
    insertion!.run();
    layout!.cleanup = layout!.run();
    const child = reg(() => calls.push('child')); // opened after the parent's render, before its effect
    passive!.cleanup = passive!.run();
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

  describe('two views of one page, the chat inside the list, the effects in the order of React (the chat first)', () => {
    let calls: string[];
    let list: Component;
    let chat: Component;
    const back = (name: string) => () => calls.push(name);
    beforeEach(() => {
      calls = [];
      list = component();
      chat = component();
    });
    afterEach(() => hide(chat, list));

    /** A component renders its hook. */
    function draw(of: Component, isOpen: boolean, name: string) {
      runner = of;
      renderHooks([isOpen, back(name)]);
    }
    /** Both render, the list before the chat. */
    function renderBoth(listOpen: boolean, chatOpen: boolean) {
      draw(list, listOpen, 'list');
      draw(chat, chatOpen, 'chat');
    }
    /** ... and are committed. */
    function both(listOpen: boolean, chatOpen: boolean) {
      renderBoth(listOpen, chatOpen);
      flush(chat, list);
    }

    it('opened in one commit: the one rendered later closes first', () => {
      both(true, true);
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it('opened in two commits of one task: the one opened last closes first (wave 188)', () => {
      both(false, false);
      both(false, true);
      both(true, true);
      closeInnerLevel();
      expect(calls).toEqual(['list']);
    });

    it('opened one after the other, hidden and shown together, also twice: the order stays', async () => {
      both(false, true);
      await nextTask();
      both(true, true); // the list, opened last, closes first
      await nextTask();
      for (let i = 1; i <= 2; i++) {
        hide(chat, list);
        await nextTask();
        expect(closeInnerLevel()).toBe(false);
        show(chat, list);
        await nextTask();
        closeInnerLevel();
        expect(calls).toEqual(Array(i).fill('list'));
      }
    });

    it('hidden together and shown with a view opened meanwhile: that one is the last', async () => {
      const news = component(); // stands before both, so neither the rendering nor the effects put it above them
      draw(news, false, 'meanwhile');
      flush(news);
      both(false, true);
      await nextTask();
      both(true, true);
      await nextTask();
      hide(chat, list);
      await nextTask();
      draw(news, true, 'meanwhile');
      show(news, chat, list);
      closeInnerLevel();
      hide(news);
      closeInnerLevel();
      expect(calls).toEqual(['meanwhile', 'list']);
    });

    it('closed and opened again, both in one commit: the order of the rendering, not that of the opening before', async () => {
      for (const [l, c] of [
        [false, true],
        [true, true],
        [false, false],
        [true, true],
      ] as const) {
        both(l, c);
        await nextTask();
      }
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it.each([true, false])(
      'hidden one after the other (in one task: %s) and shown together: as opened anew, in the order of the rendering',
      async (inOneTask) => {
        both(false, true);
        await nextTask();
        both(true, true);
        await nextTask();
        for (const c of [list, chat]) {
          hide(c);
          if (!inOneTask) await nextTask();
        }
        await nextTask();
        show(chat, list);
        closeInnerLevel();
        expect(calls).toEqual(['chat']);
      },
    );

    it('one of them hidden and shown again before both are hidden: the place it had last counts (wave 188)', async () => {
      both(false, true);
      both(true, true);
      hide(chat);
      await nextTask();
      show(chat); // now the chat lies above the list
      await nextTask();
      hide(chat, list);
      await nextTask();
      show(chat, list);
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it('a chat that is not rendered again when it is shown, opened with the list: the chat closes first (wave 188)', async () => {
      both(false, true);
      hide(chat); // rendered, but not shown
      await nextTask();
      draw(list, true, 'list'); // rendered after the chat's last rendering, but its component is the older one
      effects(
        [chat, list],
        (e) => e.due || (e.kind !== 'insertion' && chat.effects.includes(e)),
        false,
        true,
      );
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it.each([false, true])(
      'both hidden with the panel around them and shown when it opens again: it is the last to close (the list opened last: %s; wave 188)',
      async (listLast) => {
        const panel = component();
        draw(panel, true, 'panel');
        renderBoth(!listLast, listLast);
        flush(chat, list, panel);
        both(true, true);
        await nextTask();
        const close = () => {
          draw(panel, false, 'panel');
          hide(chat, list);
          flush(panel);
        };
        close();
        await nextTask();
        draw(panel, true, 'panel');
        show(chat, list, panel);
        const order = listLast ? ['list', 'chat'] : ['chat', 'list'];
        for (const name of [...order, 'panel']) {
          closeInnerLevel();
          expect(calls.splice(0)).toEqual([name]);
          hide({ list, chat, panel }[name]!);
        }
        expect(closeInnerLevel()).toBe(false);
      },
    );

    it('StrictMode takes each of two views off and puts it back on its own: the order stays (wave 188)', async () => {
      both(true, false);
      both(true, true); // the chat closes first, but its effects run first, too
      await nextTask();
      hide(chat, list);
      await nextTask();
      show(chat, list);
      for (const c of [chat, list]) {
        hide(c);
        show(c);
      }
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
      hide(chat);
      closeInnerLevel();
      expect(calls).toEqual(['chat', 'list']);
      hide(list);
      expect(closeInnerLevel()).toBe(false); // each stood there once
    });

    it('a view that was there closed and opened again in one task: it is the last now (wave 188)', async () => {
      both(false, true);
      both(true, true);
      await nextTask();
      hide(chat);
      show(chat);
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
    });

    it('a view opened inside the list while both are hidden, the chat beside it opened before the list: shown, it closes first (wave 188)', async () => {
      // the numbers alone say "the list, the new one, the chat", the order kept says "the chat, the list"
      const news = component();
      draw(list, false, 'list');
      draw(news, false, 'new');
      draw(chat, true, 'chat');
      flush(chat, news, list);
      await nextTask();
      draw(list, true, 'list');
      flush(list);
      await nextTask();
      hide(chat, news, list);
      draw(news, true, 'new');
      await nextTask();
      show(chat, news, list);
      for (const [name, c] of Object.entries({ new: news, list, chat })) {
        closeInnerLevel();
        expect(calls.splice(0)).toEqual([name]);
        hide(c);
      }
    });

    it('a view beside them all opened as they are shown, the rules contradict each other: the kept order stays (wave 188)', async () => {
      // the new view was rendered before the panel and the chat and has its effect after them, as if it were around them
      const news = component();
      const panel = component();
      draw(list, false, 'list');
      draw(news, false, 'new');
      draw(panel, true, 'panel');
      draw(chat, true, 'chat');
      flush(chat, panel, news, list);
      draw(list, true, 'list'); // around all of them, but opened last
      flush(list);
      await nextTask();
      hide(chat, panel, news, list);
      await nextTask();
      draw(news, true, 'new');
      show(chat, panel, news, list);
      for (const [name, c] of Object.entries({ new: news, list, chat, panel })) {
        closeInnerLevel();
        expect(calls.splice(0)).toEqual([name]);
        hide(c);
      }
    });

    // Wave 190: of two views side by side the later one in the page closes first, as in v0.2.0. Since wave 188 it was the
    // earlier one when its component was the younger of the two, which made the other look as if it were around it.
    describe('side by side, the list before the dialog, both opened in one update: the dialog closes first (wave 190)', () => {
      let dialog: Component;
      beforeEach(() => (dialog = component()));
      afterEach(() => hide(dialog));

      const expectOrder = (...names: string[]) => {
        for (const name of names) {
          closeInnerLevel();
          expect(calls.splice(0)).toEqual([name]);
          hide({ list, chat, dialog }[name]!);
        }
        expect(closeInnerLevel()).toBe(false);
      };

      it('the list is mounted open', () => {
        draw(dialog, false, 'dialog');
        flush(dialog);
        draw(list, true, 'list');
        draw(dialog, true, 'dialog');
        flush(list, dialog);
        expectOrder('dialog', 'list');
      });

      it('the list came into the page later, closed', () => {
        draw(dialog, false, 'dialog');
        flush(dialog);
        draw(list, false, 'list');
        flush(list);
        draw(list, true, 'list');
        draw(dialog, true, 'dialog');
        flush(list, dialog);
        expectOrder('dialog', 'list');
      });

      it('the list stood in an <Activity> hidden at first and is rendered again when it is shown', () => {
        draw(dialog, false, 'dialog');
        flush(dialog);
        draw(list, true, 'list');
        effects([list], (e) => e.kind === 'insertion', false, true); // React renders it ahead, hidden
        draw(list, true, 'list');
        draw(dialog, true, 'dialog');
        show(list, dialog);
        expectOrder('dialog', 'list');
      });

      it('with a chat inside the list: the dialog, the chat, the list', () => {
        draw(dialog, false, 'dialog');
        flush(dialog);
        renderBoth(true, true);
        draw(dialog, true, 'dialog');
        flush(chat, list, dialog);
        expectOrder('dialog', 'chat', 'list');
      });

      it('one of them rendered once more before anything closes: the commit in which they appeared counts', () => {
        draw(dialog, false, 'dialog');
        flush(dialog);
        draw(list, true, 'list');
        draw(dialog, true, 'dialog');
        flush(list, dialog);
        draw(list, true, 'list'); // a layout effect of its own has changed its state
        flush(list);
        expectOrder('dialog', 'list');
      });
    });

    it('a view shown again without a render, right after another one was opened: it is the last one (wave 190)', async () => {
      // the chat is the older component, so in one commit with the new view it would lie below it
      const news = component();
      draw(chat, true, 'chat');
      flush(chat);
      await nextTask();
      hide(chat);
      draw(news, true, 'new');
      flush(news);
      show(chat);
      closeInnerLevel(); // none before it here: that alone would have put the new view in its place
      expect(calls).toEqual(['chat']);
      hide(news);
    });

    it('a chat that was open and hidden on its own, then shown in the update that opens a list before it: the chat closes first (wave 192)', async () => {
      // hidden alone it has no order to keep; as if it had been hidden together with others (`a.hidden > 0` for `kept` in
      // `settle`, a mutant that survived everything) it would go below the list
      draw(list, false, 'list');
      draw(chat, true, 'chat');
      flush(list, chat);
      await nextTask();
      hide(chat);
      await nextTask();
      draw(list, true, 'list');
      draw(chat, true, 'chat');
      effects([list, chat], (e) => e.due || e.kind !== 'insertion', true, true);
      closeInnerLevel();
      expect(calls).toEqual(['chat']);
      hide(chat);
      closeInnerLevel();
      expect(calls).toEqual(['chat', 'list']);
    });

    describe('opened, hidden and shown again, all in one task: shown as anew, not at its old place (wave 190)', () => {
      it('the chat opened in the list, then both hidden and shown: the chat closes first', async () => {
        both(true, false);
        await nextTask();
        both(true, true);
        hide(chat, list);
        renderBoth(true, true);
        show(chat, list);
        closeInnerLevel();
        expect(calls).toEqual(['chat']);
      });

      it('another view opened while it was hidden: it closes before that one', () => {
        const news = component();
        draw(chat, true, 'chat');
        flush(chat);
        hide(chat);
        draw(news, true, 'new');
        flush(news);
        show(chat);
        closeInnerLevel();
        hide(news);
        expect(calls).toEqual(['chat']);
      });
    });

    it('unmounted right after the opening, before anything has put it in its place: nothing is left (wave 188)', () => {
      both(true, true);
      hide(chat, list);
      expect(closeInnerLevel()).toBe(false);
      expect(calls).toEqual([]);
    });
  });

  it('a render that React throws away opens nothing: the view counts from the commit that shows it (wave 184)', () => {
    // the view opened between the thrown-away render and that commit lies below it
    const calls: string[] = [];
    const back = () => calls.push('hook');
    render(false, back);
    const { memos, effects } = runner;
    runner.memos = [...memos];
    runner.effects = [...effects];
    renderHooks([true, back]); // rendered, never committed: its memos and effects are dropped
    Object.assign(runner, { memos, effects });
    reg(() => calls.push('meanwhile'));
    render(true, back);
    closeInnerLevel();
    expect(calls).toEqual(['hook']);
  });
});
