// Behaviour of useNavigateTo (nonce rule, queue while busy, last one wins) with React's hooks
// replaced by a tiny runner; the browser behaviour is in CLAUDE.md (Chromium checks), MT-10 and the
// e2e specs e2e/tests/navigate-to.spec.ts and e2e/tests/activity.spec.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  effects: [] as Array<{ deps?: unknown[] | undefined }>,
  ri: 0,
  ei: 0,
  pending: [] as Array<() => void>,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useEffect: (fn: () => void, deps?: unknown[]) => {
    const i = runner.ei++;
    const prev = runner.effects[i];
    const same =
      prev &&
      deps &&
      prev.deps &&
      deps.length === prev.deps.length &&
      deps.every((d, k) => Object.is(d, prev.deps![k]));
    if (same) return;
    runner.pending.push(() => {
      runner.effects[i] = { deps };
      fn();
    });
  },
}));

import { useNavigateTo } from '../../src/ui/useNavigateTo.ts';
import type { NavigateTo } from '../../src/ui/props.ts';

function setup(isKnown?: (node: string) => boolean) {
  const run = vi.fn();
  let request: NavigateTo | undefined;
  let busy = false;
  const render = () => {
    runner.ri = 0;
    runner.ei = 0;
    runner.pending = [];
    useNavigateTo(request, busy, run, isKnown);
    runner.pending.forEach((f) => f());
  };
  return {
    run,
    render,
    /** A render whose effects do not run (a hidden `<Activity>`): they run with the next `set`. */
    renderHidden(r: NavigateTo | undefined) {
      request = r;
      runner.ri = 0;
      runner.ei = 0;
      runner.pending = [];
      useNavigateTo(request, busy, run, isKnown);
      runner.pending = [];
    },
    set(r: NavigateTo | undefined, b = busy) {
      request = r;
      busy = b;
      render();
    },
  };
}

beforeEach(() => {
  runner.refs = [];
  runner.effects = [];
});

describe('useNavigateTo', () => {
  // Wave 65: an unknown or empty id is no request, it must not push out a valid one that waits
  it('an unknown id does not replace a valid request that waits for the end of a transition', () => {
    const t = setup((id) => id !== 'zzz' && id !== '');
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'zzz', nonce: 2 }, true);
    t.set({ node: '', nonce: 3 }, true);
    t.set({ node: '', nonce: 3 }, false);
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
  });

  // Wave 66: the nonce is taken before the isKnown check, so A (1), B unknown (2), A (1) is a new request
  it('an unknown id uses up its nonce: A, B unknown, A again is a new request', () => {
    const t = setup((id) => id !== 'zzz');
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'zzz', nonce: 2 });
    t.set({ node: 'a', nonce: 1 });
    expect(t.run.mock.calls).toEqual([
      ['a', true, false],
      ['a', false, false],
    ]);
  });

  it('A on the first render waiting, B unknown, A again: the last A is a new request, not initial', () => {
    const t = setup((id) => id !== 'zzz');
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'zzz', nonce: 2 }, true);
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'a', nonce: 1 }, false);
    expect(t.run.mock.calls).toEqual([['a', false, false]]);
  });

  it('an unknown id with the nonce of the last request is no request either', () => {
    const t = setup((id) => id !== 'zzz');
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'zzz', nonce: 1 });
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
  });

  it('without a request nothing runs', () => {
    const t = setup();
    t.set(undefined);
    t.render();
    expect(t.run).not.toHaveBeenCalled();
  });

  it('a request on the first render runs once, also over re-renders and the StrictMode double effect', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 });
    t.render();
    t.render();
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
    // StrictMode: the effects of the first mount run again with the same refs
    runner.effects = [];
    t.render();
    expect(t.run).toHaveBeenCalledTimes(1);
  });

  it('says whether the request was there on the first render', () => {
    const early = setup();
    early.set({ node: 'a', nonce: 1 });
    expect(early.run.mock.calls).toEqual([['a', true, false]]);
    runner.refs = [];
    runner.effects = [];
    const late = setup();
    late.set(undefined);
    late.set({ node: 'a', nonce: 1 });
    expect(late.run.mock.calls).toEqual([['a', false, false]]);
  });

  it('the same nonce does not act again, even with another node', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'b', nonce: 1 });
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
  });

  it('a new nonce with the same node acts again', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'a', nonce: 2 });
    expect(t.run.mock.calls).toEqual([
      ['a', true, false],
      ['a', false, false],
    ]);
  });

  it('nonce 0 is a request like any other', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 0 });
    expect(t.run).toHaveBeenCalledWith('a', true, false);
  });

  it('while busy it waits, the last request wins, it runs once when free', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'b', nonce: 2 }, true);
    t.set({ node: 'c', nonce: 3 }, true);
    expect(t.run).not.toHaveBeenCalled();
    t.set({ node: 'c', nonce: 3 }, false);
    expect(t.run.mock.calls).toEqual([['c', false, false]]);
    t.render();
    expect(t.run).toHaveBeenCalledTimes(1);
  });

  it('while busy, a newer request replaces the waiting one: only the newer node runs afterwards', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'b', nonce: 2 }, true);
    t.set({ node: 'b', nonce: 2 }, false);
    expect(t.run.mock.calls).toEqual([['b', false, false]]);
  });

  it('a request that is not a number is ignored', () => {
    const t = setup();
    t.set({ node: 'a', nonce: Number.NaN });
    expect(t.run).not.toHaveBeenCalled();
  });

  it('hands the force flag of the request on (true or false as given, none counts as false)', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1, force: true });
    t.set({ node: 'b', nonce: 2, force: false });
    t.set({ node: 'c', nonce: 3 });
    expect(t.run.mock.calls).toEqual([
      ['a', true, true],
      ['b', false, false],
      ['c', false, false],
    ]);
  });

  it('a truthy force that is not exactly true counts as no force', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1, force: 1 as never });
    t.set({ node: 'b', nonce: 2, force: 'yes' as never });
    expect(t.run.mock.calls).toEqual([
      ['a', true, false],
      ['b', false, false],
    ]);
  });

  it('a queued request keeps its own force flag when it runs later', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1, force: true }, true);
    t.set({ node: 'b', nonce: 2 }, true); // replaces a: a's flag is gone with it
    t.set({ node: 'c', nonce: 3, force: true }, true);
    t.set({ node: 'c', nonce: 3, force: true }, false);
    expect(t.run.mock.calls).toEqual([['c', false, true]]);
  });

  // Wave 63 (mutant: `initial` is "first effect run" again): mounted hidden, the first effects run at
  // the show, with a request that came while hidden; that one is not the first render's request
  it("mounted hidden: a later request (another nonce) is a new one, the first render's one is initial", () => {
    const t = setup();
    t.renderHidden({ node: 'a', nonce: 1 });
    t.set({ node: 'b', nonce: 2 }); // the show: the first effect run, with nonce 2
    expect(t.run.mock.calls).toEqual([['b', false, false]]);
  });

  it('mounted hidden: the request of the first render alone is still initial at the show', () => {
    const t = setup();
    t.renderHidden({ node: 'a', nonce: 1 });
    t.set({ node: 'a', nonce: 1 });
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
  });

  it('mounted hidden without a request: the first one that comes is not initial', () => {
    const t = setup();
    t.renderHidden(undefined);
    t.set({ node: 'a', nonce: 1 });
    expect(t.run.mock.calls).toEqual([['a', false, false]]);
  });

  it("the first render's request waiting behind a busy wheel is still initial when it runs", () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 }, true);
    expect(t.run).not.toHaveBeenCalled();
    t.set({ node: 'a', nonce: 1 }, false);
    expect(t.run.mock.calls).toEqual([['a', true, false]]);
  });

  // Wave 64 (mutant: `initial` told by the nonce alone): a nonce that comes back after other ones is a
  // new request (isNewRequest only compares with the last one) and runs like any other, never initial
  it('A, B, A: the returning nonce is a new request and not initial', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'b', nonce: 2 });
    t.set({ node: 'c', nonce: 1 });
    expect(t.run.mock.calls).toEqual([
      ['a', true, false],
      ['b', false, false],
      ['c', false, false],
    ]);
  });

  it('A, B, A, B, A: only the very first is initial', () => {
    const t = setup();
    for (const [node, nonce] of [
      ['a', 1],
      ['b', 2],
      ['c', 1],
      ['d', 2],
      ['e', 1],
    ] as const)
      t.set({ node, nonce });
    expect(t.run.mock.calls.map((c) => c[1])).toEqual([true, false, false, false, false]);
    expect(t.run).toHaveBeenCalledTimes(5);
  });

  it('undefined, A, B, A: none is initial (nothing was there on the first render)', () => {
    const t = setup();
    t.set(undefined);
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'b', nonce: 2 });
    t.set({ node: 'c', nonce: 1 });
    expect(t.run.mock.calls.map((c) => c[1])).toEqual([false, false, false]);
  });

  it('the same nonce twice in a row is never acted on twice (also after a round)', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'a', nonce: 1 });
    t.set({ node: 'b', nonce: 2 });
    t.set({ node: 'c', nonce: 2 });
    t.set({ node: 'd', nonce: 1 });
    t.set({ node: 'e', nonce: 1 });
    expect(t.run.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'd']);
  });

  it('A, B, A with the second one waiting behind a busy wheel: the last wins and is not initial', () => {
    const t = setup();
    t.set({ node: 'a', nonce: 1 }, true);
    t.set({ node: 'b', nonce: 2 }, true);
    t.set({ node: 'c', nonce: 1 }, true);
    t.set({ node: 'c', nonce: 1 }, false);
    expect(t.run.mock.calls).toEqual([['c', false, false]]);
  });
});
