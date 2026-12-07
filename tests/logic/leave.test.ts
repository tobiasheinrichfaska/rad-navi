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

  it('an answer after the unmount is ignored; a remount works again', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const d = deferred();
    const go = vi.fn();
    gate.request(() => d.promise, change, go);
    disconnect();
    expect(gate.pending).toBe(false);
    d.resolve(true);
    await flush();
    expect(go).not.toHaveBeenCalled();
    // StrictMode: connect, disconnect, connect, then a new request is answered normally
    gate.connect();
    expect(gate.request(() => true, change, go)).toBe('passed');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('an old answer after unmount and remount does not release a newer request', async () => {
    const gate = createLeaveGate();
    const disconnect = gate.connect();
    const old = deferred();
    const go1 = vi.fn();
    gate.request(() => old.promise, change, go1);
    disconnect();
    gate.connect();
    const fresh = deferred();
    const go2 = vi.fn();
    expect(gate.request(() => fresh.promise, change, go2)).toBe('waiting');
    old.resolve(true);
    await flush();
    expect(go1).not.toHaveBeenCalled();
    expect(gate.pending).toBe(true); // the old answer did not free the new request's wait
    fresh.resolve(true);
    await flush();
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
});
