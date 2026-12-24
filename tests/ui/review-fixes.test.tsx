import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FOCUS_CSS, surfaces } from '../../src/ui/colors.ts';
import { WheelNav } from '../../src/ui/WheelNav.tsx';
import { DEFAULT_TEXTS } from '../../src/ui/props.ts';
import { smallTree, SMALL_PAGES } from '../logic/fixtures.ts';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { createHubGrab, type GripEvent } from '../../src/ui/hubGrabMachine.ts';
import { isPrimaryPress, TAP_MS, type Hub } from '../../src/logic/zones.ts';
import { openChangeEffectProblems } from './open-change-guard.ts';

const src = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');

const grab = (pointerType: string, button: number, timeStamp = 0): GripEvent => ({
  pointerId: 1,
  pointerType,
  button,
  timeStamp,
  x: 10,
  y: 10,
});

function machine() {
  const log: string[] = [];
  const m = createHubGrab({
    zoneOf: () => ({ zone: 'hub', hub: 'bottom' as Hub }),
    locked: () => false,
    onTap: () => log.push('tap'),
    onDrop: () => log.push('drop'),
    setDrag: () => undefined,
    hasCapture: () => true,
    capture: () => undefined,
  });
  return { m, log };
}

describe('non-primary mouse buttons', () => {
  it('a secondary mouse button does not grab a hub', () => {
    const { m } = machine();
    expect(m.down(grab('mouse', 2))).toBe(false);
    expect(m.held()).toBe(false);
  });
  it('primary mouse button, touch and pen still grab', () => {
    for (const [type, button] of [
      ['mouse', 0],
      ['touch', 0],
      ['pen', 0],
      ['touch', -1],
    ] as const) {
      const { m } = machine();
      expect(m.down(grab(type, button))).toBe(true);
    }
  });
  it('a pen barrel button (2), eraser (5) or middle button (1) is no tap or grab; the pen tip (0) is', () => {
    for (const button of [1, 2, 5]) {
      const { m, log } = machine();
      expect(m.down(grab('pen', button))).toBe(false);
      expect(m.held()).toBe(false);
      expect(log).toEqual([]);
    }
    expect(machine().m.down(grab('pen', 0))).toBe(true);
  });
  it('a mouse press with Ctrl is no tap or grab (macOS Ctrl+click is a secondary click); touch and pen are not affected', () => {
    const { m, log } = machine();
    expect(m.down({ ...grab('mouse', 0), ctrlKey: true })).toBe(false);
    expect(m.held()).toBe(false);
    expect(log).toEqual([]);
    expect(isPrimaryPress({ pointerType: 'mouse', button: 0, ctrlKey: true })).toBe(false);
    expect(isPrimaryPress({ pointerType: 'mouse', button: 0, ctrlKey: false })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'mouse', button: 0 })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'touch', button: 0, ctrlKey: true })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'pen', ctrlKey: true })).toBe(true);
    // textual guard (the rule itself is `isPrimaryPress`, tested above; e2e `keys.spec.ts` sends a synthetic
    // `pointerdown` and `contextmenu` with `ctrlKey` by `dispatchEvent` to the wheel's svg, at a piece and at a
    // hub; a real Ctrl+click is a hand test only, MT-09 step 9.7 in `manual_tests/README.md`): the hub hook hands the
    // event's `ctrlKey` on
    expect(src('ui/useHubGrab.ts')).toMatch(/ctrlKey: e\.ctrlKey/);
  });
  it('source guard: the wheel grip asks `isPrimaryPress` (the rule itself is tested above)', () => {
    expect(src('ui/position.ts')).toMatch(/locked \|\| !isPrimaryPress\(e\)/);
  });
});

describe('tap threshold', () => {
  it('is one constant of 500 ms used by hub and wheel taps', () => {
    expect(TAP_MS).toBe(500);
    for (const f of ['ui/position.ts', 'ui/hubGrabMachine.ts']) {
      expect(src(f), f).toMatch(/\.since\s*<\s*TAP_MS/); // the one constant decides
      expect(src(f), f).not.toMatch(/<=?\s*500\b/); // no private copy of its value
    }
    for (const [dt, taps] of [
      [499, 1],
      [500, 0],
    ] as const) {
      const { m, log } = machine();
      m.down(grab('touch', 0, 0));
      m.up(grab('touch', 0, dt));
      expect(log.filter((l) => l === 'tap').length).toBe(taps);
    }
  });
});

describe('focus css scope', () => {
  it('every selector starts with .rn-wheel', () => {
    const selectors = [...FOCUS_CSS.matchAll(/([^{}]+)\{[^}]*\}/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(3);
    for (const s of selectors) expect(s.startsWith('.rn-wheel ')).toBe(true);
  });
  it('source guard: the wheel svg carries the scope class', () => {
    expect(src('ui/WheelNav.tsx')).toContain('className="rn-wheel"');
  });
});

describe('focus contour of a ring piece', () => {
  const piece = (id: string, a: number): RingPiece => ({
    id,
    node: { id, name: id },
    wedge: { middle: a, width: 0.5 },
    color: '#123456',
    choose: () => undefined,
  });
  const html = (focus?: string) =>
    renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece('a', 0), piece('b', 1), piece('c', 2)],
          cx: 0,
          cy: 0,
          inner: 50,
          outer: 100,
          baseFont: 12,
          surfaces: surfaces(false),
          ...(focus ? { initialFocusedId: focus } : {}),
        }),
      ),
    );
  it('draws no contour without focus', () => {
    expect(html()).not.toContain('rn-focus');
  });
  it('draws the contour of the focused piece after the last filled wedge', () => {
    const out = html('a');
    expect(out).toContain('rn-focus-on');
    const lastFill = out.lastIndexOf('fill="#123456"');
    expect(out.indexOf('rn-focus')).toBeGreaterThan(lastFill);
    expect(out.match(/rn-focus-out/g)?.length).toBe(1);
  });
});

describe('jump target label and tap agree (audit round 4)', () => {
  it('source guard: the target is derived at every render, not cached in state between minute ticks', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toContain('const targetId = withJump ? jumpTarget?.() : undefined;');
    expect(nav).not.toContain('setTarget');
    expect(nav).toMatch(/setInterval\(\(\) => tick\(\), 60000\)/);
  });
  it('a render shows the target the function returns now', () => {
    let id = 'two/gamma';
    const html = () =>
      renderToString(
        createElement(WheelNav, { tree: smallTree(), pages: SMALL_PAGES, jumpTarget: () => id }),
      );
    const hubText = (out: string) =>
      /data-hub="bottom"[\s\S]*?<text[^>]*>([^<]*)<\/text>/.exec(out)?.[1];
    expect(hubText(html())).toBe('Gamma');
    id = 'one/alpha';
    expect(hubText(html())).toBe('Alpha');
  });
});

describe('mouse wheel during a finger drag (audit round 4)', () => {
  it('source guard: the wheel handler ignores the wheel while a grip is busy', () => {
    expect(src('ui/WheelNav.tsx')).toMatch(
      /!el \|\| transition \|\| hubs\.held\(\) \|\| grip\.busy\(\)/,
    );
  });
});

describe('source guard: a node with `children: []` is a page everywhere (audit round 4)', () => {
  it('no UI file tests `.node.children` to decide on a ring', () => {
    for (const f of ['ui/position.ts', 'ui/WheelNav.tsx']) {
      expect(src(f), f).not.toMatch(/\.node\.children\b/);
    }
  });
});

describe('a jump target that is not on the level shown (audit round 5)', () => {
  const html = (props: Record<string, unknown>) =>
    renderToString(createElement(WheelNav, { tree: smallTree(), pages: SMALL_PAGES, ...props }));
  it('the hub does not promise a jump it cannot make', () => {
    const out = html({ jumpTarget: () => 'no/such/node' });
    expect(out).not.toContain(DEFAULT_TEXTS.jumpToTarget);
    expect(html({ jumpTarget: () => 'two/gamma' })).toContain(DEFAULT_TEXTS.jumpToTarget);
  });
  it('falls back to the extra action label like a hub without target', () => {
    const extraAction = { label: 'Extra', onActivate: () => undefined };
    const out = html({ jumpTarget: () => 'no/such/node', extraAction });
    expect(out).toContain('aria-label="Extra"');
    expect(out).not.toContain(DEFAULT_TEXTS.jumpToTarget);
  });
});

describe('ring opened or left stands on a whole page (audit round 5)', () => {
  it('source guard: position.ts snaps every ring position it sets', () => {
    const pos = src('ui/position.ts');
    expect(pos).toContain('position.setT(snapToPage(groupMiddle(layoutOf(s.node), 0)))');
    expect(pos).toContain('snapToPage(groupMiddle(layoutNew, 0))');
    expect(pos).toContain('tStack.current[ringIndex] = snapToPage(position.now.current)');
  });
});

describe('source guard: effects hand no value to React as cleanup', () => {
  it('onOpenChange effect has a block body (a callback result must not become a cleanup)', () => {
    const text = src('ui/WheelNav.tsx');
    expect(text).not.toMatch(/useEffect\(\(\) => openChange\.current/);
    expect(openChangeEffectProblems(text)).toEqual([]);
  });
  it('no src effect has an expression body except the one intended cleanup return', () => {
    // every file of src/ui, `useEffect` and `useLayoutEffect` alike; prettier keeps `() =>` on the call's line
    const files = readdirSync(new URL('../../src/ui/', import.meta.url)).filter((f) =>
      /\.tsx?$/.test(f),
    );
    expect(files).toContain('WheelNav.tsx');
    const found: string[] = [];
    for (const f of files) {
      const text = src(`ui/${f}`);
      for (const m of text.matchAll(/use(?:Layout)?Effect\(\(\) => (?!\{)([^\n]*)/g)) {
        found.push(`${f}: ${m[1]}`);
      }
    }
    expect(found).toEqual([
      'innerLevels.ts: (isOpen ? add(() => current.current(), order) : undefined), [isOpen, order]);',
    ]);
  });
});

describe('back to an area via the path bar', () => {
  it('source guard: glides to a whole page, like every other jump to an area', () => {
    const code = src('ui/position.ts');
    const calls = code.match(/position\.glide\([^;]*;/g) ?? [];
    const toGroupCalls = calls.filter((c) => c.includes('toGroup('));
    expect(toGroupCalls.length).toBeGreaterThan(0);
    for (const c of toGroupCalls) expect(c).toMatch(/snapToPage\(toGroup\(/);
  });
});

describe('neighbour buttons', () => {
  it('source guard: the empty placeholder button is hidden from screen readers', () => {
    expect(src('ui/WheelNav.tsx')).toMatch(
      /disabled=\{!node\}\s*aria-hidden=\{node \? undefined : true\}/,
    );
  });
});

describe('audit wave 6 source guards', () => {
  it('source guard of the lower hub: a tap uses the target of the last render, the one its label names', () => {
    const code = src('ui/WheelNav.tsx');
    expect(code).toMatch(/const jumpIndex = \(\): number =>\s*targetId \?/);
    expect(code.match(/jumpTarget\?\.\(\)/g) ?? []).toHaveLength(1); // read once per render only
  });

  it('source guard of the announcement: an empty text is off (no `??`), hubs ignore Ctrl/Alt/Meta (the repeat: e2e `hubs.spec.ts`)', () => {
    const code = src('ui/WheelNav.tsx');
    expect(code).not.toMatch(/announcement\?\.text \?\? status/);
    expect(code).toMatch(/if \(!text\) \{\s*setAnnouncement\(null\);/); // an empty text clears a showing one
    expect(code).toMatch(/if \(assigned\) announce\(texts\.shortcutAssigned/); // only a real assignment
    // textual guard (behaviour: e2e `keyboard.spec.ts`, combinations on a hub): `hubKeys` returns early
    expect(code).toMatch(
      /const hubKeys = \(hub: Hub\) => \(e: KeyboardEvent\) => \{[^}]*?if \(e\.ctrlKey \|\| e\.altKey \|\| e\.metaKey\) return;/,
    );
    // the keyboard flag: set by `isHubKeyUse` (unit-tested), reset only by an accepted primary press
    expect(code).toMatch(/if \(isHubKeyUse\(e\)\) keyboardFocused\.current\[hub\] = true;/);
    expect(code).toMatch(
      /if \(isPrimaryPress\(e\)\) keyboardFocused\.current = \{ top: false, bottom: false \};/,
    );
  });

  it('the page swipe asks the composed path, so a shadow root does not hide a canvas or a field', () => {
    const code = src('ui/WheelNav.tsx');
    expect(code).toMatch(/e\.nativeEvent\.composedPath/);
    expect(code).not.toMatch(/ownGesture\(e\.target/);
  });

  it("the page swipe shares the keys' list of owners (contenteditable, sliders, tab lists ...)", () => {
    const code = src('ui/WheelNav.tsx');
    expect(code).toMatch(/import \{ isKeyOwner, type KeyAction \} from '..\/logic\/keys\.ts'/);
    const own = code.slice(
      code.indexOf('function ownGesture('),
      code.indexOf('function* parents('),
    );
    expect(own).toMatch(/el\.matches\(selector\) \|\| isKeyOwner\(el\)/);
    // asked of the elements up to the navigation only, along the composed path
    expect(own).toMatch(/path\.indexOf\(until\)/);
  });
});

describe('audit wave 7 source guards', () => {
  it('a piece ignores Ctrl/Alt/Meta with Enter and Space, like the hubs', () => {
    const code = src('ui/Ring.tsx');
    expect(code).toMatch(
      /if \(e\.ctrlKey \|\| e\.altKey \|\| e\.metaKey\) return;\s*if \(e\.key === 'Enter' \|\| e\.key === ' '\)/,
    );
  });
});
