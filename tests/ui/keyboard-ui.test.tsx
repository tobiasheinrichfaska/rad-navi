// keyboardEscape / keyboardArrows in the first render and in the source: the props alone change no
// markup (the listener is added in an effect); the wiring is guarded in the source. Behaviour in a
// browser is in `e2e/tests/keys.spec.ts` and `e2e/tests/keyboard.spec.ts` and in MT-13.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

const src = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));
const page = () => createElement('p', null, 'x');

describe('keyboardEscape / keyboardArrows', () => {
  it('do not change the first render, on the wheels or on an open page', () => {
    const plain = render();
    expect(render({ keyboardEscape: true })).toBe(plain);
    expect(render({ keyboardArrows: true })).toBe(plain);
    expect(render({ keyboardEscape: true, keyboardArrows: true })).toBe(plain);
    expect(render({ keyboardEscape: false, keyboardArrows: undefined })).toBe(plain);
    const open = render({ startNode: 'two/gamma', pageFor: page });
    expect(render({ startNode: 'two/gamma', pageFor: page, keyboardArrows: true })).toBe(open);
    expect(render({ startNode: 'two/gamma', pageFor: page, keyboardEscape: true })).toBe(open);
  });

  it('source guard: the root element is reached through a ref only (no new attribute or element)', () => {
    const frame = src('ui/Frame.tsx');
    expect(frame).toMatch(/ref=\{rootRef\}/);
    expect(frame).not.toMatch(/data-root|data-rn-root/);
    const nav = src('ui/WheelNav.tsx');
    expect(nav.match(/rootRef=\{root\}/g)).toHaveLength(2);
    expect(nav).not.toMatch(/data-key|data-piece/);
  });

  it('source guard: the listener is only registered through the hook, and only while a prop is on', () => {
    const hook = src('ui/useKeyboardNav.ts');
    expect(hook.match(/addEventListener\(/g)).toHaveLength(1);
    expect(hook).toMatch(/window\.addEventListener\('keydown', onKeyDown\)/);
    expect(hook).toMatch(/return \(\) => window\.removeEventListener\('keydown', onKeyDown\)/);
    expect(hook).toMatch(/if \(!on\) return;/);
    expect(hook).toMatch(/\[on\]/);
    // the key is cancelled only when the action did something
    expect(hook).toMatch(/if \(action !== null && o\.perform\(action\)\) e\.preventDefault\(\)/);
    const nav = src('ui/WheelNav.tsx');
    expect(nav).not.toMatch(/'keydown'/);
    expect(nav).toMatch(/escape: keyboardEscape === true/);
    expect(nav).toMatch(/arrows: keyboardArrows === true/);
  });

  it('source guard: Esc and the neighbour keys go through the same leave check as every other way off a page', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toMatch(/return requestLeave\(null, oneLevel\) !== 'dropped'/);
    expect(nav).toMatch(/changeTo\(target\) !== 'dropped'/);
    // the page's own inner views close first, as for the back gesture
    expect(nav).toMatch(/if \(openNode !== null && closeInnerLevel\(\)\) return true/);
    // not while an animation runs or a wheel is held
    expect(nav).toMatch(/if \(transition \|\| hubs\.held\(\) \|\| grip\.busy\(\)\) return false/);
    // the history is not touched by the keyboard: the existing effect of useBackGesture does it
    const keyBlock = nav.slice(nav.indexOf('const performKey'), nav.indexOf('useKeyboardNav({'));
    expect(keyBlock).toMatch(/requestLeave\(null, oneLevel\)/); // the block is the one under test
    expect(keyBlock).not.toMatch(/history|pushState|popstate/);
  });

  it('source guard: the decision file has no DOM, React or window access', () => {
    // comments may name window and document; the code may not
    const keys = src('logic/keys.ts')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(keys).toMatch(/export function/); // the stripped text is the real file
    expect(keys).not.toMatch(/\bwindow\b|\bdocument\b|from 'react'|addEventListener/);
  });
});
