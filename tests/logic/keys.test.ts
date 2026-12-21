// The keyboard decision (props keyboardEscape / keyboardArrows): pure, tested with fake targets.
import { describe, expect, it } from 'vitest';
import {
  KEY_OWNERS,
  OPEN_ESC_POPOVER,
  OPEN_POPOVER,
  isKeyOwner,
  keyboardAction,
  ownsKeys,
  type KeyContext,
  type KeyInput,
  type KeyTarget,
} from '../../src/logic/keys.ts';

/** A fake element: `closest(selector)` answers from a list of the ancestors' own selectors it matches. */
function el(...matches: string[]): KeyTarget {
  return {
    closest: (selector: string) => {
      // the selector list is split the way a browser reads it: any one part may match
      const parts = selector.split(/,\s*(?![^[]*\])/);
      return matches.some((m) => parts.includes(m)) ? {} : null;
    },
  };
}
const body = el();

const base: KeyContext = { escape: true, arrows: true, view: 'wheel', inScope: true };
const press = (key: string, extra: Partial<KeyInput> = {}): KeyInput => ({
  key,
  defaultPrevented: false,
  target: body,
  ...extra,
});
const act = (key: string, ctx: Partial<KeyContext> = {}, extra: Partial<KeyInput> = {}) =>
  keyboardAction(press(key, extra), { ...base, ...ctx });

describe('keyboardAction: the keys', () => {
  it('Esc is back in both views', () => {
    expect(act('Escape', { view: 'wheel' })).toBe('back');
    expect(act('Escape', { view: 'page' })).toBe('back');
  });

  it('Left/Right are previous/next in both views', () => {
    for (const view of ['wheel', 'page'] as const) {
      expect(act('ArrowLeft', { view })).toBe('previous');
      expect(act('ArrowRight', { view })).toBe('next');
    }
  });

  it('Up/Down change the area on the wheels only; on a page they stay free to scroll', () => {
    expect(act('ArrowUp', { view: 'wheel' })).toBe('areaPrevious');
    expect(act('ArrowDown', { view: 'wheel' })).toBe('areaNext');
    expect(act('ArrowUp', { view: 'page' })).toBeNull();
    expect(act('ArrowDown', { view: 'page' })).toBeNull();
  });

  it('every other key is left alone', () => {
    for (const key of [
      'Enter',
      ' ',
      'Tab',
      'a',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'Esc',
      'Left',
    ])
      expect(act(key)).toBeNull();
  });
});

describe('keyboardAction: the switches', () => {
  it('each prop switches only its own keys', () => {
    expect(act('Escape', { escape: false })).toBeNull();
    expect(act('Escape', { arrows: false })).toBe('back');
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(act(key, { arrows: false })).toBeNull();
      expect(act(key, { escape: false })).not.toBeNull();
    }
  });

  it('both off: nothing at all', () => {
    for (const key of ['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
      expect(act(key, { escape: false, arrows: false })).toBeNull();
  });
});

describe('keyboardAction: events that are not ours', () => {
  const keys = ['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp'];

  it('a held key (repeat) is ignored', () => {
    for (const key of keys) expect(act(key, {}, { repeat: true })).toBeNull();
    for (const key of keys) expect(act(key, {}, { repeat: false })).not.toBeNull();
  });

  it('an event somebody handled already is ignored', () => {
    for (const key of keys) expect(act(key, {}, { defaultPrevented: true })).toBeNull();
  });

  it('a text composition is ignored', () => {
    for (const key of keys) expect(act(key, {}, { isComposing: true })).toBeNull();
  });

  it('every modifier cancels the key', () => {
    for (const key of keys)
      for (const mod of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const)
        expect(act(key, {}, { [mod]: true })).toBeNull();
  });

  it('a key outside the navigation (another part of the app) is ignored', () => {
    for (const key of keys) expect(act(key, { inScope: false })).toBeNull();
  });

  it('a target that handles the keys itself keeps them', () => {
    const owners = [
      'input',
      'textarea',
      'select',
      'dialog',
      'video',
      'audio',
      '[contenteditable]:not([contenteditable="false"])',
      '[aria-modal="true"]',
      '[role="dialog"]',
      '[role="alertdialog"]',
      '[role="listbox"]',
      '[role="menu"]',
      '[role="combobox"]',
      '[role="slider"]',
      '[role="tab"]',
      '[role="tablist"]',
      '[role="radiogroup"]',
      '[role="textbox"]',
    ];
    for (const owner of owners)
      for (const key of keys)
        expect(act(key, {}, { target: el(owner) }), `${key} in ${owner}`).toBeNull();
  });

  it('a content-editable element answers by its property too', () => {
    const editable: KeyTarget = { closest: () => null, isContentEditable: true };
    expect(act('Escape', {}, { target: editable })).toBeNull();
    expect(
      act('ArrowLeft', {}, { target: { closest: () => null, isContentEditable: false } }),
    ).toBe('previous');
  });

  it('the app’s own check is asked last and only when the key would act', () => {
    let asked = 0;
    const ownGesture = () => {
      asked++;
      return true;
    };
    expect(act('ArrowLeft', { ownGesture })).toBeNull();
    expect(asked).toBe(1);
    // keys the decision drops earlier never reach it
    act('Enter', { ownGesture });
    act('ArrowLeft', { ownGesture }, { repeat: true });
    act('ArrowLeft', { ownGesture, inScope: false });
    act('Escape', { ownGesture, escape: false });
    act('ArrowLeft', { ownGesture }, { target: el('input') });
    expect(asked).toBe(1);
    expect(act('ArrowLeft', { ownGesture: () => false })).toBe('previous');
  });
});

describe('keyboardAction: targets that are not elements', () => {
  it('null, undefined, plain objects, strings, numbers and a non-function closest count as the page body', () => {
    for (const target of [null, undefined, {}, 'x', 3, { closest: 5 }])
      expect(act('Escape', {}, { target })).toBe('back');
  });
});

describe('ownsKeys and KEY_OWNERS', () => {
  it('the selector names the usual users of Esc and the arrows', () => {
    for (const part of ['input', 'textarea', 'select', 'dialog', '[aria-modal="true"]'])
      expect(KEY_OWNERS).toContain(part);
    // the exact list: every rename, removal or addition of a single role turns this red
    const parts = KEY_OWNERS.split(', ');
    expect(parts).toEqual([
      'input',
      'textarea',
      'select',
      'dialog',
      'video',
      'audio',
      '[contenteditable]:not([contenteditable="false"])',
      '[aria-modal="true"]',
      ...[
        'dialog',
        'alertdialog',
        'listbox',
        'menu',
        'menubar',
        'combobox',
        'slider',
        'spinbutton',
        'textbox',
        'searchbox',
        'tab',
        'tablist',
        'radiogroup',
        'tree',
        'treegrid',
        'grid',
        'toolbar',
        'menuitem',
        'menuitemcheckbox',
        'menuitemradio',
        'switch',
        'scrollbar',
      ].map((role) => `[role="${role}"]`),
      '[role="separator"][tabindex]',
    ]);
    expect(
      parts.filter((part) => part.startsWith('[role="') && !part.includes('separator')),
    ).toHaveLength(22);
    // only a focusable separator (a splitter) is one; a plain rule is not
    expect(KEY_OWNERS).toContain('[role="separator"][tabindex]');
    expect(KEY_OWNERS).not.toContain('[role="separator"],');
    expect(KEY_OWNERS).toContain('[contenteditable]:not([contenteditable="false"])');
  });

  it('answers false for no target and for things that cannot say', () => {
    expect(ownsKeys(null)).toBe(false);
    expect(ownsKeys(undefined)).toBe(false);
    expect(ownsKeys({})).toBe(false);
    expect(ownsKeys(7)).toBe(false);
    expect(ownsKeys(body)).toBe(false);
  });

  it('asks closest with the whole selector', () => {
    const seen: string[] = [];
    ownsKeys({
      closest: (s: string) => {
        seen.push(s);
        return null;
      },
    });
    expect(seen).toEqual([KEY_OWNERS, OPEN_ESC_POPOVER]);
  });

  it('an open popover owns the keys; a browser that does not know :popover-open does not break the rest', () => {
    const inPopover = { closest: (s: string) => (s === OPEN_ESC_POPOVER ? {} : null) };
    expect(ownsKeys(inPopover)).toBe(true);
    expect(act('Escape', {}, { target: inPopover })).toBeNull();
    expect(act('ArrowRight', {}, { target: inPopover })).toBeNull();
    // focus INSIDE an open popover="manual" (a toast): it matches OPEN_POPOVER but not OPEN_ESC_POPOVER,
    // so it holds neither Esc nor the arrows back, as with the focus outside it
    const inManual = { closest: (s: string) => (s === OPEN_POPOVER ? {} : null) };
    expect(ownsKeys(inManual)).toBe(false);
    expect(act('Escape', {}, { target: inManual })).toBe('back');
    expect(act('ArrowRight', {}, { target: inManual })).toBe('next');
    // an old browser: the popover selector throws, everything else still answers
    const old = {
      closest: (s: string) => {
        if (s === OPEN_ESC_POPOVER) throw new SyntaxError('not a valid selector');
        return s === KEY_OWNERS ? null : {};
      },
    };
    expect(ownsKeys(old)).toBe(false);
    expect(act('Escape', {}, { target: old })).toBe('back');
    expect(KEY_OWNERS).not.toContain('popover');
  });

  it("Esc with a popover open elsewhere in the document is the popover's", () => {
    const open = (isOpen: boolean) => ({
      closest: () => null,
      ownerDocument: {
        querySelector: (s: string) => (isOpen && s === OPEN_ESC_POPOVER ? {} : null),
      },
    });
    expect(act('Escape', {}, { target: open(true) })).toBeNull();
    expect(act('Escape', {}, { target: open(false) })).toBe('back');
    // arrows are not the popover's
    expect(act('ArrowRight', {}, { target: open(true) })).toBe('next');
    // the document-wide question skips `popover="manual"`: Esc does not close those
    expect(OPEN_ESC_POPOVER).toContain(':not([popover="manual" i])');
    // wave 78: and only an OPEN one (a closed popover in the document holds nothing back): the selector
    // ends in `:popover-open`, and `OPEN_POPOVER` too
    expect(OPEN_ESC_POPOVER).toMatch(/:popover-open$/);
    expect(OPEN_POPOVER).toMatch(/:popover-open$/);
    const throwing = {
      closest: () => null,
      ownerDocument: {
        querySelector: () => {
          throw new SyntaxError('x');
        },
      },
    };
    expect(act('Escape', {}, { target: throwing })).toBe('back');
  });
});

describe('a popover inside a shadow root', () => {
  // the key's target is the button in the shadow root; the document's querySelector cannot see the popover
  const make = (isOpen: boolean, opts: { throwing?: boolean } = {}) => {
    const shadow = {
      nodeType: 11,
      host: undefined as unknown,
      getRootNode: () => shadow,
      querySelector: (s: string) => {
        if (opts.throwing) throw new SyntaxError('x');
        return isOpen && s === OPEN_ESC_POPOVER ? {} : null;
      },
    };
    const doc = { querySelector: () => null, getRootNode: () => doc };
    const host = { getRootNode: () => doc, ownerDocument: doc, closest: () => null };
    shadow.host = host;
    const button = {
      closest: () => null,
      ownerDocument: doc,
      getRootNode: () => shadow,
    };
    return { button, host, shadow };
  };

  it("Esc is the popover's when it is open in the target's shadow root", () => {
    const { button, host } = make(true);
    expect(act('Escape', {}, { target: button, path: [button, host] })).toBeNull();
    // arrows are not the popover's
    expect(act('ArrowRight', {}, { target: button, path: [button, host] })).toBe('next');
  });

  it('a closed one (or a shadow root without one) leaves Esc to the navigation', () => {
    const { button, host } = make(false);
    expect(act('Escape', {}, { target: button, path: [button, host] })).toBe('back');
  });

  it('a shadow root on the composed path is asked too', () => {
    const { host, shadow } = make(true);
    const plain = { closest: () => null, ownerDocument: undefined };
    expect(act('Escape', {}, { target: plain, path: [plain, shadow, host] })).toBeNull();
  });

  it('a browser without :popover-open (the question throws) keeps Esc for the navigation', () => {
    const { button, host } = make(true, { throwing: true });
    expect(act('Escape', {}, { target: button, path: [button, host] })).toBe('back');
  });
});

describe('the composed path (a key inside a shadow root)', () => {
  // a window listener sees the shadow host as target; the path starts with the real element
  const host = { closest: () => null };
  const field = { closest: (s: string) => (s === KEY_OWNERS ? {} : null) };
  const dialog = { closest: (s: string) => (s === KEY_OWNERS ? {} : null) };

  it('a field in a shadow root owns the keys although the host (the target) does not', () => {
    expect(ownsKeys(host)).toBe(false);
    expect(ownsKeys(host, [field, host])).toBe(true);
    expect(act('Escape', {}, { target: host, path: [field, host] })).toBeNull();
    expect(act('ArrowLeft', {}, { target: host, path: [field, host] })).toBeNull();
  });

  it('a dialog around the host counts, a path of plain elements does not', () => {
    expect(ownsKeys(host, [host, dialog])).toBe(true);
    expect(ownsKeys(host, [{ closest: () => null }, host])).toBe(false);
    expect(act('Escape', {}, { target: host, path: [{ closest: () => null }, host] })).toBe('back');
  });

  it('no path: only the target is asked, as before', () => {
    expect(act('Escape', {}, { target: host })).toBe('back');
    expect(ownsKeys(host, undefined)).toBe(false);
  });
});

describe("isKeyOwner (what the page swipe leaves alone, the keys' own list)", () => {
  /** A fake element that answers `matches` like the browser for a selector list of exact parts. */
  const fake = (...own: string[]) => ({
    matches: (selector: string) => {
      const parts = selector.split(/,\s*(?![^[]*\])/);
      return own.some((m) => parts.includes(m));
    },
  });

  it('is true for fields, editable elements and the widget roles of KEY_OWNERS', () => {
    for (const own of [
      'input',
      'textarea',
      'select',
      'dialog',
      '[contenteditable]:not([contenteditable="false"])',
      '[aria-modal="true"]',
      '[role="slider"]',
      '[role="tablist"]',
      '[role="tab"]',
      '[role="textbox"]',
      '[role="separator"][tabindex]',
    ])
      expect(isKeyOwner(fake(own)), own).toBe(true);
  });

  it('is true for an element that is editable by its property (inherited editing)', () => {
    expect(isKeyOwner({ matches: () => false, isContentEditable: true })).toBe(true);
    expect(isKeyOwner({ matches: () => false, isContentEditable: false })).toBe(false);
  });

  it('is true for an open popover that Esc closes, false for a plain element', () => {
    expect(isKeyOwner(fake(OPEN_ESC_POPOVER))).toBe(true);
    expect(isKeyOwner(fake('div'))).toBe(false);
    expect(isKeyOwner(fake())).toBe(false);
  });

  it('asks the element itself with `matches`, never its parents', () => {
    const seen: string[] = [];
    isKeyOwner({
      matches: (s: string) => (seen.push(s), false),
      closest: () => {
        throw new Error('closest must not be used');
      },
    });
    expect(seen).toContain(KEY_OWNERS);
  });

  it('a browser that throws on :popover-open still answers for the rest', () => {
    // the rest is `KEY_OWNERS`: its answer decides, whichever way it goes
    const throwing = (owners: boolean) => ({
      matches: (s: string) => {
        if (s === OPEN_ESC_POPOVER) throw new SyntaxError('unknown pseudo-class');
        return s === KEY_OWNERS ? owners : false;
      },
    });
    expect(isKeyOwner(throwing(false))).toBe(false);
    expect(isKeyOwner(throwing(true))).toBe(true);
    expect(
      isKeyOwner({
        matches: (s: string) => {
          if (s === OPEN_ESC_POPOVER) throw new SyntaxError('x');
          return true;
        },
      }),
    ).toBe(true);
  });

  it('answers false for no element and for things that cannot say', () => {
    for (const x of [null, undefined, {}, 7, 'x', { matches: 5 }])
      expect(isKeyOwner(x)).toBe(false);
  });
});

describe('popoverOpenFor: shadow-root chain and composed path', () => {
  /** `levels` nested shadow roots above the target; only the outermost one holds an open popover. */
  const chain = (levels: number, opts: { openAt?: number } = {}) => {
    const openAt = opts.openAt ?? levels;
    const roots: {
      nodeType: number;
      host: unknown;
      getRootNode: () => unknown;
      querySelector: (s: string) => unknown;
    }[] = [];
    for (let i = 1; i <= levels; i++) {
      const root = {
        nodeType: 11,
        host: undefined as unknown,
        getRootNode: () => root,
        querySelector: (s: string) => (i === openAt && s === OPEN_ESC_POPOVER ? {} : null),
      };
      roots.push(root);
    }
    // the host of root i sits in root i + 1
    const target = { closest: () => null, getRootNode: () => roots[0] };
    roots.forEach((root, i) => {
      const next = roots[i + 1];
      root.host = next ? { getRootNode: () => next } : undefined;
    });
    return target;
  };
  const escape = (target: unknown, path?: unknown[]) =>
    act('Escape', {}, path ? { target, path } : { target });

  it('looks up 32 shadow-root levels, not 31 and not 33', () => {
    expect(escape(chain(32))).toBeNull(); // the 32nd root is asked
    expect(escape(chain(33, { openAt: 33 }))).toBe('back'); // the 33rd is not
    expect(escape(chain(33, { openAt: 32 }))).toBeNull();
    expect(escape(chain(31))).toBeNull();
  });

  it('the walk ends at a root without a host (undefined or null) without throwing', () => {
    for (const host of [undefined, null]) {
      const shadow = {
        nodeType: 11,
        host,
        getRootNode: () => shadow,
        querySelector: (s: string) => (s === OPEN_ESC_POPOVER ? {} : null),
      };
      const target = { closest: () => null, getRootNode: () => shadow };
      expect(escape(target)).toBeNull();
      const plain = {
        nodeType: 11,
        host,
        getRootNode: () => plain,
        querySelector: () => null,
      };
      expect(escape({ closest: () => null, getRootNode: () => plain })).toBe('back');
    }
  });

  it('a target without getRootNode, or whose getRootNode gives no object, ends the walk without throwing', () => {
    // (wave 69) `typeof root !== 'object' || root === null` mutated to `&&` threw on `undefined.host`
    expect(
      keyboardAction(
        { key: 'Escape', defaultPrevented: false, target: { closest: () => null } },
        { escape: true, arrows: false, inScope: true, view: 'page' },
      ),
    ).toBe('back');
    for (const root of [undefined, null, 5, 'x'])
      expect(escape({ closest: () => null, getRootNode: () => root })).toBe('back');
  });

  it('only objects with nodeType 11 on the composed path count as shadow roots', () => {
    const open = { querySelector: (s: string) => (s === OPEN_ESC_POPOVER ? {} : null) };
    const target = { closest: () => null };
    // an element (nodeType 1) that answers the question is not a shadow root
    expect(escape(target, [{ ...open, nodeType: 1 }])).toBe('back');
    expect(escape(target, [{ ...open }])).toBe('back');
    // a non-object (a function) is never taken, even with the right fields
    const fn = Object.assign(() => undefined, { ...open, nodeType: 11 });
    expect(escape(target, [fn])).toBe('back');
    // garbage on the path neither throws nor matches
    expect(escape(target, [null, undefined, 5, 'x', 11, true])).toBe('back');
    // the real thing
    expect(escape(target, [null, { ...open, nodeType: 11 }])).toBeNull();
  });
});
