// The canLeave state machine (no DOM, no React): sync and async answers, errors, a second request
// while one is awaited, unmount, a changed page.
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createLeaveGate, type CanLeave, type LeaveChange } from '../../src/logic/leave.ts';

const change = { from: 'a', to: 'b' };
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function deferred() {
  let resolve!: (v: boolean) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<boolean>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createLeaveGate', () => {
  it('without a check the change runs at once (default behaviour)', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    expect(gate.request(undefined, change, go)).toBe('passed');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('with no page open (from null) nothing is asked', () => {
    const gate = createLeaveGate();
    const ask = vi.fn(() => false);
    const go = vi.fn();
    expect(gate.request(ask, { from: null, to: null }, go)).toBe('passed');
    expect(ask).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('LeaveChange.from is a string: an open page is always there when the app is asked', () => {
    expectTypeOf<LeaveChange['from']>().toEqualTypeOf<string>();
    expectTypeOf<LeaveChange['to']>().toEqualTypeOf<string | null>();
    // @ts-expect-error `from` is never null
    const none: LeaveChange = { from: null, to: null };
    expect(none.to).toBeNull();
    // the app's check can use `from` as a string without a null test
    const ask: CanLeave = ({ from }) => from.length > 0;
    expect(createLeaveGate().request(ask, { from: 'a', to: null }, () => undefined)).toBe('passed');
  });

  it('the check gets { from, to } exactly', () => {
    const gate = createLeaveGate();
    const ask = vi.fn(() => true);
    gate.request(ask, { from: 'a', to: null }, () => undefined);
    expect(ask).toHaveBeenCalledWith({ from: 'a', to: null });
  });

  it('a synchronous yes runs now, a synchronous no stays', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    expect(gate.request(() => true, change, go)).toBe('passed');
    expect(go).toHaveBeenCalledTimes(1);
    expect(gate.request(() => false, change, go)).toBe('stayed');
    expect(go).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  it('only exactly true leaves (truthy values do not)', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    for (const v of [1, 'yes', {}, undefined, null, 0, '']) {
      expect(gate.request((() => v) as unknown as CanLeave, change, go)).toBe('stayed');
    }
    expect(go).not.toHaveBeenCalled();
  });

  it('a throw stays and leaves the gate free', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    const bad: CanLeave = () => {
      throw new Error('boom');
    };
    expect(gate.request(bad, change, go)).toBe('stayed');
    expect(gate.pending).toBe(false);
    expect(gate.request(() => true, change, go)).toBe('passed');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('an asynchronous yes runs when it arrives, not before', async () => {
    const gate = createLeaveGate();
    const d = deferred();
    const go = vi.fn();
    expect(gate.request(() => d.promise, change, go)).toBe('waiting');
    expect(gate.pending).toBe(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    d.resolve(true);
    await flush();
    expect(go).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  it('an asynchronous no, a reject and a non-true value stay and free the gate', async () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    for (const settle of [
      (d: ReturnType<typeof deferred>) => d.resolve(false),
      (d: ReturnType<typeof deferred>) => d.reject(new Error('x')),
      (d: ReturnType<typeof deferred>) => d.resolve(undefined as unknown as boolean),
    ]) {
      const d = deferred();
      expect(gate.request(() => d.promise, change, go)).toBe('waiting');
      settle(d);
      await flush();
      expect(gate.pending).toBe(false);
    }
    expect(go).not.toHaveBeenCalled();
  });

  it('a thenable that throws in then stays', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    const evil = {
      then() {
        throw new Error('no');
      },
    };
    expect(gate.request((() => evil) as unknown as CanLeave, change, go)).toBe('waiting');
    expect(gate.pending).toBe(false);
    expect(go).not.toHaveBeenCalled();
  });

  it('a second request while one is awaited is dropped, the first decides', async () => {
    const gate = createLeaveGate();
    const d = deferred();
    const first = vi.fn();
    const second = vi.fn();
    const ask = vi.fn(() => d.promise);
    gate.request(ask, change, first);
    expect(gate.request(ask, { from: 'a', to: 'c' }, second)).toBe('dropped');
    expect(ask).toHaveBeenCalledTimes(1);
    d.resolve(true);
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    // free again afterwards
    expect(gate.request(() => true, change, second)).toBe('passed');
  });

  it('a dropped request also holds while the check is a sync one', async () => {
    const gate = createLeaveGate();
    const d = deferred();
    gate.request(
      () => d.promise,
      change,
      () => undefined,
    );
    const go = vi.fn();
    expect(gate.request(() => true, change, go)).toBe('dropped');
    expect(go).not.toHaveBeenCalled();
    d.resolve(false);
    await flush();
  });

  it('an answer after the page changed is ignored (stillValid false)', async () => {
    const gate = createLeaveGate();
    const d = deferred();
    const go = vi.fn();
    let valid = true;
    gate.request(
      () => d.promise,
      change,
      go,
      () => valid,
    );
    valid = false;
    d.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    expect(gate.pending).toBe(false);
  });

  it('an answer after the unmount is not applied: no connect follows', async () => {
    // after an unmount nothing connects the gate again; after a hide something does, and then the answer is
    // applied on purpose (next tests)
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    disconnect();
    d.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    expect(gate.pending).toBe(false);
  });

  it('a hide keeps the open question: a second request is dropped and its "yes" counts', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    disconnect(); // hidden
    gate.connect(); // shown again
    const ask = vi.fn(() => true);
    expect(gate.request(ask, change, go)).toBe('dropped');
    expect(ask).not.toHaveBeenCalled();
    expect(gate.pending).toBe(true);
    d.resolve(true);
    await flush();
    expect(go).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  it('a "yes" that comes while hidden is applied when shown again, not before', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    disconnect();
    d.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    gate.connect();
    expect(go).toHaveBeenCalledTimes(1);
    gate.connect(); // a further show applies nothing twice
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('a "no" while hidden stays; a late "yes" is dropped when the page is no longer valid', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const no = deferred();
    const go = vi.fn();
    gate.request(() => no.promise, change, go);
    disconnect();
    no.resolve(false);
    await flush();
    gate.connect();
    expect(go).not.toHaveBeenCalled();
    expect(gate.pending).toBe(false);
    let valid = true;
    const yes = deferred();
    const disconnect2 = gate.connect();
    gate.request(
      () => yes.promise,
      change,
      go,
      () => valid,
    );
    disconnect2();
    yes.resolve(true);
    await flush();
    valid = false;
    gate.connect();
    expect(go).not.toHaveBeenCalled();
  });

  it('an answer that comes after invalidate, with no newer request, is ignored', async () => {
    const gate = createLeaveGate();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    gate.invalidate();
    d.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
  });

  it('invalidate while hidden drops the parked "yes" and frees the gate', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    disconnect();
    d.resolve(true);
    await flush();
    gate.invalidate();
    gate.connect();
    expect(go).not.toHaveBeenCalled();
    expect(gate.request(() => true, change, go)).toBe('passed');
  });

  it('a new request drops the parked answer of an older one', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const old = deferred();
    const go1 = vi.fn();
    gate.request(() => old.promise, change, go1);
    disconnect();
    old.resolve(true);
    await flush();
    const go2 = vi.fn();
    expect(gate.request(() => true, change, go2)).toBe('passed');
    gate.connect();
    expect(go1).not.toHaveBeenCalled();
    expect(go2).toHaveBeenCalledTimes(1);
  });

  it('is pure: no DOM, no React, no history in the source', async () => {
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(new URL('../../src/logic/leave.ts', import.meta.url), 'utf8');
    expect(text).not.toMatch(/\bwindow\b|\bdocument\b|\bhistory\b|from 'react'/);
  });

  it('invalidate: the awaited answer is ignored and a new question is asked at once', async () => {
    const gate = createLeaveGate();
    const old = deferred();
    const go = vi.fn();
    expect(
      gate.request(
        () => old.promise,
        change,
        go,
        () => true,
      ),
    ).toBe('waiting');
    expect(gate.pending).toBe(true);
    // the way changed without the gate (a forced navigateTo): the gate is free again
    gate.invalidate();
    expect(gate.pending).toBe(false);
    const fresh = deferred();
    const goFresh = vi.fn();
    expect(gate.request(() => fresh.promise, { from: 'c', to: null }, goFresh)).toBe('waiting');
    // the old answer comes now: ignored, and it must not free the gate under the new question
    old.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    expect(gate.pending).toBe(true);
    expect(gate.request(() => true, change, vi.fn())).toBe('dropped');
    fresh.resolve(true);
    await flush();
    expect(goFresh).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  it('invalidate with nothing awaited changes nothing', () => {
    const gate = createLeaveGate();
    gate.invalidate();
    const go = vi.fn();
    expect(gate.request(() => true, change, go)).toBe('passed');
    expect(go).toHaveBeenCalledTimes(1);
  });

  // Wave 62: only the boolean `true` counts for a promise too (a mutant `done(!!v)` let 1 and 'yes' leave)
  it('an asynchronous answer that is truthy but not true stays, like the synchronous one', async () => {
    for (const v of [1, 'yes', {}, [], -1]) {
      const gate = createLeaveGate();
      const go = vi.fn();
      expect(gate.request((() => Promise.resolve(v)) as unknown as CanLeave, change, go)).toBe(
        'waiting',
      );
      await flush();
      expect(go).not.toHaveBeenCalled();
      expect(gate.pending).toBe(false);
    }
  });

  it('a thenable that answers more than once counts the first answer only', () => {
    const gate = createLeaveGate();
    const go = vi.fn();
    const twice = {
      then(onYes: (v: unknown) => void) {
        onYes(true);
        onYes(true);
      },
    };
    expect(gate.request((() => twice) as unknown as CanLeave, change, go)).toBe('waiting');
    expect(go).toHaveBeenCalledTimes(1);
    // a first "no" is not overturned by a later "yes" either
    const noThenYes = {
      then(onYes: (v: unknown) => void) {
        onYes(false);
        onYes(true);
      },
    };
    const go2 = vi.fn();
    expect(gate.request((() => noThenYes) as unknown as CanLeave, change, go2)).toBe('waiting');
    expect(go2).not.toHaveBeenCalled();
    expect(gate.pending).toBe(false);
  });

  // Wave 63: the title said "parked", but this thenable answers inside `request`, while the gate is
  // still connected: the first yes is applied at once and only the repeat comes while hidden
  it('a repeated answer while hidden is ignored (the first one was applied at once)', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const go = vi.fn();
    let again: (v: unknown) => void = () => undefined;
    const twice = {
      then(onYes: (v: unknown) => void) {
        again = onYes;
        onYes(true);
      },
    };
    gate.request((() => twice) as unknown as CanLeave, change, go);
    expect(go).toHaveBeenCalledTimes(1);
    disconnect();
    again(true);
    gate.connect();
    expect(go).toHaveBeenCalledTimes(1);
  });

  // mutant (leave.ts, `if (settled) return;` removed): the second yes of a thenable replaces nothing
  // and the parked one would run twice
  it('a "yes" parked while hidden is applied once even if the answer is repeated', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const go = vi.fn();
    let answer: (v: unknown) => void = () => undefined;
    const late = {
      then(onYes: (v: unknown) => void) {
        answer = onYes; // answers later, not inside `request`
      },
    };
    gate.request((() => late) as unknown as CanLeave, change, go);
    disconnect(); // hidden
    answer(true); // the first yes: parked, nothing runs while hidden
    answer(true); // the repeat: ignored
    expect(go).not.toHaveBeenCalled();
    gate.connect(); // shown: the parked yes is applied
    expect(go).toHaveBeenCalledTimes(1);
    answer(true); // a repeat after the show: ignored too
    disconnect();
    gate.connect();
    expect(go).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  // Wave 62: replaces the wave-60 test "an old answer after unmount and remount does not release a
  // newer request" for the semantics of wave 61 (a hide keeps the question, a show re-connects)
  it('an old answer after a hide, a show and a changed way does not release a newer request', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const old = deferred();
    const goOld = vi.fn();
    gate.request(() => old.promise, change, goOld);
    disconnect(); // hidden
    gate.connect(); // shown again: the question is still open
    expect(gate.pending).toBe(true);
    gate.invalidate(); // the way changed
    const fresh = deferred();
    const goFresh = vi.fn();
    expect(gate.request(() => fresh.promise, { from: 'c', to: null }, goFresh)).toBe('waiting');
    old.resolve(true); // the old answer, a "yes", frees and starts nothing
    await flush();
    expect(gate.pending).toBe(true); // the newer request is still awaited
    expect(goOld).not.toHaveBeenCalled();
    expect(gate.request(() => true, change, vi.fn())).toBe('dropped');
    fresh.resolve(true);
    await flush();
    expect(goFresh).toHaveBeenCalledTimes(1);
    expect(gate.pending).toBe(false);
  });

  it('a parked "yes" of a request that was replaced while hidden never runs, also not at a later show', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const old = deferred();
    const goOld = vi.fn();
    gate.request(() => old.promise, change, goOld);
    disconnect();
    old.resolve(true);
    await flush(); // parked
    const next = deferred();
    const goNext = vi.fn();
    expect(gate.request(() => next.promise, change, goNext)).toBe('waiting'); // asks anew, drops the parked one
    gate.connect();
    gate.connect();
    expect(goOld).not.toHaveBeenCalled();
    next.resolve(true);
    await flush();
    expect(goNext).toHaveBeenCalledTimes(1);
  });
});
