// Shortcuts: pure assign/clear/resolve, and the text form that lets them survive a restart.
import { describe, expect, it } from 'vitest';
import { layoutOf } from '../../src/logic/ring.ts';
import {
  assign,
  tryAssign,
  cleanShortcuts,
  clear,
  fitLabel,
  hubTapAction,
  isEmpty,
  loadShortcuts,
  parseShortcuts,
  resolveShortcut,
  saveShortcuts,
  serializeShortcuts,
  type HubShortcuts,
  type StorageLike,
} from '../../src/logic/shortcuts.ts';
import { distributor } from '../../src/logic/tree.ts';
import { evenTree, smallTree } from './fixtures.ts';

/** A storage in memory, with switches for the failures real ones have. */
function fakeStorage(fail: { get?: boolean; set?: boolean; remove?: boolean } = {}) {
  const data = new Map<string, string>();
  const storage: StorageLike & { data: Map<string, string> } = {
    data,
    getItem: (k) => {
      if (fail.get) throw new Error('SecurityError');
      return data.get(k) ?? null;
    },
    setItem: (k, v) => {
      if (fail.set) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k) => {
      if (fail.remove) throw new Error('blocked');
      data.delete(k);
    },
  };
  return storage;
}

describe('shortcuts: assign, clear, resolve', () => {
  it('assigns and clears without touching the other hub or the old value', () => {
    const a: HubShortcuts = { top: 'a0/a0p0' };
    const b = assign(a, 'bottom', 'a1/a1p2');
    expect(b).toEqual({ top: 'a0/a0p0', bottom: 'a1/a1p2' });
    expect(a).toEqual({ top: 'a0/a0p0' });
    expect(assign(b, 'top', 'x')).toEqual({ top: 'x', bottom: 'a1/a1p2' });
    expect(clear(b, 'top')).toEqual({ bottom: 'a1/a1p2' });
    expect(clear({}, 'top')).toEqual({});
    expect(assign({ top: 'x' }, 'top', '')).toEqual({});
    expect(isEmpty({})).toBe(true);
    expect(isEmpty(b)).toBe(false);
  });

  it('finds the page of a node id in a layout; unset or stale ids give none', () => {
    const layout = layoutOf(evenTree());
    expect(resolveShortcut(layout, 'a0/a0p0')).toBe(0);
    expect(resolveShortcut(layout, 'a8/a8p2')).toBe(26);
    expect(resolveShortcut(layout, undefined)).toBeUndefined();
    expect(resolveShortcut(layout, '')).toBeUndefined();
    expect(resolveShortcut(layout, 'a99/gone')).toBeUndefined();
    // an area that is not a page of this level is not found either
    expect(resolveShortcut(layout, 'a0')).toBeUndefined();
  });

  it('an empty id is no shortcut, also where a container of the level has the empty id (wave 116)', () => {
    // `distributor('', ...)` is allowed (an empty id; here it is a container among the pages of area `a`);
    // as a piece of a ring it is a page piece like any container, so only the guard `if (!nodeId) return undefined;` keeps '' from resolving to it
    const leaf = (id: string) => ({ id, name: id, page: id });
    const box = distributor('', 'Box', [distributor('b', 'B', [leaf('q')])]);
    const layout = layoutOf(distributor('root', 'Root', [distributor('a', 'A', [leaf('p'), box])]));
    expect(layout.pages.map((s) => s.node.id)).toEqual(['p', '']); // the container is a piece of the level
    expect(resolveShortcut(layout, '')).toBeUndefined();
    expect(resolveShortcut(layout, 'p')).toBe(0); // control
  });

  it('a page standing in two areas is found by its own node id', () => {
    const layout = layoutOf(smallTree());
    const ids = layout.pages.map((s) => s.node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [k, id] of ids.entries()) expect(resolveShortcut(layout, id)).toBe(k);
  });
});

describe('shortcuts: the text form (restart survival)', () => {
  it('serialize then parse gives the same shortcuts, in every combination', () => {
    for (const s of [{}, { top: 'a' }, { bottom: 'b' }, { top: 'a/b', bottom: 'ä ö/ü "q"' }]) {
      expect(parseShortcuts(serializeShortcuts(s))).toEqual(s);
    }
    expect(serializeShortcuts({})).toBe('{"v":1}');
    expect(serializeShortcuts({ top: 'a', bottom: 'b' })).toBe('{"v":1,"top":"a","bottom":"b"}');
  });

  it('a stored id of a page that no longer exists survives the text and resolves to none', () => {
    const stored = parseShortcuts(serializeShortcuts({ top: 'a99/gone', bottom: 'a1/a1p1' }));
    const layout = layoutOf(evenTree());
    expect(resolveShortcut(layout, stored.top)).toBeUndefined();
    expect(resolveShortcut(layout, stored.bottom)).toBe(4);
  });

  it('garbage, other versions, unknown fields and wrong types give empty shortcuts and never throw', () => {
    const bad: unknown[] = [
      undefined,
      null,
      42,
      true,
      [],
      {},
      '',
      'not json',
      '{',
      'null',
      '[]',
      '"x"',
      '123',
      '{"v":2,"top":"a"}',
      '{"top":"a"}',
      '{"v":"1","top":"a"}',
      '{"v":1,"top":5}',
      '{"v":1,"top":""}',
      '{"v":1,"top":null}',
      '{"v":1,"top":["a"]}',
      '{"v":1,"top":"a","extra":1}',
      '{"v":1,"__proto__":{"top":"a"}}',
      `{"v":1,"top":"${'x'.repeat(1000)}"}`,
      '\u0000\uFFFF',
    ];
    for (const text of bad) expect(parseShortcuts(text), String(text)).toEqual({});
    // an invalid hub is dropped on its own; the valid one stays
    expect(parseShortcuts('{"v":1,"top":"a","bottom":3}')).toEqual({ top: 'a' });
    expect(parseShortcuts('{"v":1,"top":"a","bottom":{}}')).toEqual({ top: 'a' });
  });

  it('cleans what an app passes in (only top and bottom, only valid ids)', () => {
    expect(cleanShortcuts({ top: 'a', bottom: 'b' })).toEqual({ top: 'a', bottom: 'b' });
    expect(cleanShortcuts({ top: 'a', other: 1 })).toEqual({});
    expect(cleanShortcuts({ top: 3 })).toEqual({});
    expect(cleanShortcuts(null)).toEqual({});
    expect(cleanShortcuts(undefined)).toEqual({}); // wave 178: the `typeof` check, without it a throw
    expect(cleanShortcuts('x')).toEqual({});
    expect(cleanShortcuts([])).toEqual({});
  });

  it('reads own properties only (an inherited top or bottom is no shortcut)', () => {
    expect(cleanShortcuts(Object.create({ top: 'inh' }))).toEqual({});
    expect(cleanShortcuts(Object.create({ top: 'inh', bottom: 'inh2' }))).toEqual({});
    expect(serializeShortcuts(Object.create({ top: 'inh' }))).toBe('{"v":1}');
    const mixed = Object.create({ bottom: 'inh' }) as Record<string, unknown>;
    mixed.top = 'own';
    expect(cleanShortcuts(mixed)).toEqual({ top: 'own' });
  });
});

describe('shortcuts: the storage wrapper (no DOM needed)', () => {
  it('saves and loads under the key; two keys do not mix', () => {
    const storage = fakeStorage();
    expect(saveShortcuts(storage, 'k1', { top: 'a', bottom: 'b' })).toBe(true);
    expect(saveShortcuts(storage, 'k2', { top: 'z' })).toBe(true);
    expect(loadShortcuts(storage, 'k1')).toEqual({ top: 'a', bottom: 'b' });
    expect(loadShortcuts(storage, 'k2')).toEqual({ top: 'z' });
    expect(storage.data.get('k1')).toBe('{"v":1,"top":"a","bottom":"b"}');
  });

  it('a restart is a new load from the same storage', () => {
    const storage = fakeStorage();
    saveShortcuts(storage, 'k', { bottom: 'a3/a3p1' });
    // "restart": nothing of the old state, only the storage is still there
    expect(loadShortcuts(storage, 'k')).toEqual({ bottom: 'a3/a3p1' });
  });

  it('empty shortcuts remove the entry', () => {
    const storage = fakeStorage();
    saveShortcuts(storage, 'k', { top: 'a' });
    expect(saveShortcuts(storage, 'k', {})).toBe(true);
    expect(storage.data.has('k')).toBe(false);
  });

  it('no storage, blocked storage and quota errors are tolerated', () => {
    expect(loadShortcuts(undefined, 'k')).toEqual({});
    expect(saveShortcuts(undefined, 'k', { top: 'a' })).toBe(false);
    expect(loadShortcuts(fakeStorage({ get: true }), 'k')).toEqual({});
    expect(saveShortcuts(fakeStorage({ set: true }), 'k', { top: 'a' })).toBe(false);
    expect(saveShortcuts(fakeStorage({ remove: true }), 'k', {})).toBe(false);
  });

  it('garbage in the storage loads as empty', () => {
    const storage = fakeStorage();
    storage.data.set('k', '{"v":1,"top":');
    expect(loadShortcuts(storage, 'k')).toEqual({});
  });
});

describe('shortcuts: label fitting', () => {
  it('keeps a short name, shrinks a longer one, cuts the longest', () => {
    expect(fitLabel('Ok', 40, 14)).toEqual({ text: 'Ok', size: 14 });
    const mid = fitLabel('Page 0.1', 40, 14);
    expect(mid.text).toBe('Page 0.1');
    expect(mid.size).toBeLessThan(14);
    const cut = fitLabel('A very long page name', 40, 14);
    expect(cut.text.endsWith('…')).toBe(true);
    expect(cut.size).toBe(8);
    expect(fitLabel('', 40, 14).text).toBe('');
  });

  it('never cuts a surrogate pair in half', () => {
    for (const width of [10, 20, 40, 60, 100]) {
      const { text } = fitLabel('\u{1F4C5}'.repeat(10), width, 12);
      expect(text).not.toMatch(
        /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/,
      );
    }
    expect(fitLabel('\u{1F4C5}'.repeat(10), 40, 12).text.endsWith('\u2026')).toBe(true);
  });
});

describe('hubTapAction: the fallback chain of a hub tap', () => {
  it('a resolvable shortcut wins, even with an old action', () => {
    expect(hubTapAction(true, false)).toBe('shortcut');
    expect(hubTapAction(true, true)).toBe('shortcut');
  });
  it('without a shortcut the old action runs', () => {
    expect(hubTapAction(false, true)).toBe('old');
  });
  it('with neither, a tap assigns the page at the contact', () => {
    expect(hubTapAction(false, false)).toBe('assign');
  });
});

describe('tryAssign (when a tap may flash and announce)', () => {
  it('assigned: a new id, also replacing another one', () => {
    expect(tryAssign({}, 'top', 'p')).toEqual({ next: { top: 'p' }, assigned: true });
    expect(tryAssign({ top: 'q' }, 'top', 'p')).toEqual({ next: { top: 'p' }, assigned: true });
  });
  it('not assigned: the same id again (nothing changes)', () => {
    expect(tryAssign({ top: 'p' }, 'top', 'p')).toEqual({ next: { top: 'p' }, assigned: false });
  });
  it('not assigned: an id that is too long is rejected (the hub is cleared instead)', () => {
    const long = 'x'.repeat(301);
    expect(tryAssign({}, 'top', long)).toEqual({ next: {}, assigned: false });
    expect(tryAssign({ top: 'old', bottom: 'b' }, 'top', long)).toEqual({
      next: { bottom: 'b' },
      assigned: false,
    });
    expect(tryAssign({}, 'top', 'x'.repeat(300)).assigned).toBe(true);
  });
  it('not assigned: an empty id; the other hub is never touched', () => {
    expect(tryAssign({ bottom: 'b' }, 'top', '')).toEqual({
      next: { bottom: 'b' },
      assigned: false,
    });
    expect(tryAssign({ bottom: 'p' }, 'top', 'p').next).toEqual({ bottom: 'p', top: 'p' });
  });
});

describe('edge cases (assign, cleanShortcuts)', () => {
  it('assign with an id too long to be stored clears the hub instead', () => {
    expect(assign({ top: 'a', bottom: 'b' }, 'top', 'x'.repeat(301))).toEqual({ bottom: 'b' });
    expect(assign({}, 'top', 'x'.repeat(300))).toEqual({ top: 'x'.repeat(300) });
  });
  it('assign with a non-string id clears the hub', () => {
    expect(assign({ top: 'a' }, 'top', 42 as unknown as string)).toEqual({});
  });
  it('cleanShortcuts drops only the invalid hub and keeps the valid one', () => {
    expect(cleanShortcuts({ top: 'a', bottom: 5 })).toEqual({ top: 'a' });
    expect(cleanShortcuts({ top: '', bottom: 'b' })).toEqual({ bottom: 'b' });
    expect(cleanShortcuts({ top: 'x'.repeat(301), bottom: 'b' })).toEqual({ bottom: 'b' });
  });
  it('cleanShortcuts stays strict about unknown fields', () => {
    expect(cleanShortcuts({ top: 'a', other: 1 })).toEqual({});
  });
});
