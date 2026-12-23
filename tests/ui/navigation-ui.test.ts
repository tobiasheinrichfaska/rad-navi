// Guards for the navigation's look: Safari's tap highlight and the focus ring draw the element's
// box — a rectangle around a wheel piece. Every tappable field switches both off.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOCUS_CSS, NEIGHBOUR_FOCUS_CSS, NO_BOX } from '../../src/ui/colors.ts';
import { FADED } from '../../src/ui/GearTrain.tsx';
import { FLASH_MS } from '../../src/ui/WheelNav.tsx';
import { openChangeEffectProblems } from './open-change-guard.ts';

const source = (name: string) =>
  readFileSync(new URL(`../../src/ui/${name}`, import.meta.url), 'utf8');

/**
 * The source with its layout taken out: whitespace runs become one space, none is left inside
 * brackets, trailing commas go. The guards below match code, not the formatter's line breaks, so a
 * reformat (a longer line, another print width) does not break them.
 */
const flat = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/([({[]) /g, '$1')
    .replace(/,? ([)}\]])/g, '$1');

/** Index of the matching close for every `{` of the code (strings and comments skipped). */
function bracePairs(text: string): Map<number, number> {
  const pairs = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) break;
      i++;
    } else if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '{') open.push(i);
    else if (c === '}') {
      const from = open.pop();
      if (from !== undefined) pairs.set(from, i);
    }
  }
  return pairs;
}

/**
 * Where the JSX opening tag that starts at `from` ends: its closing `>`, with the braces of prop
 * values skipped as a whole and quoted attribute values skipped too (a `>` inside
 * `aria-label="a > b"` does not end the tag).
 */
function tagEnd(text: string, from: number, pairs: Map<number, number>): number {
  let end = from;
  while (end < text.length && text[end] !== '>') {
    const c = text[end];
    if (c === '{') {
      const close = pairs.get(end);
      end = close === undefined ? end + 1 : close + 1;
    } else if (c === '"' || c === "'") {
      const close = text.indexOf(c, end + 1);
      end = close < 0 ? text.length : close + 1;
    } else end++;
  }
  return end;
}

/**
 * The element the role at `at` belongs to: for `role="button"` the JSX opening tag around it (from
 * its `<tag` to its closing `>`), for `role: 'button'` the object literal around it (the smallest
 * `{ ... }` holding it). A `<` that is a comparison or a generic (`a<b`, `Array<T>`, a letter or
 * `)` / `]` right before it) does not start a tag, and a tag that ends before the role is not the one.
 */
function elementAround(text: string, at: number): string {
  const pairs = bracePairs(text);
  if (text[at + 4] === ':') {
    let best: [number, number] | undefined;
    for (const [from, to] of pairs)
      if (from < at && to > at && (!best || from > best[0])) best = [from, to];
    return best ? text.slice(best[0], best[1] + 1) : '';
  }
  const starts = [...text.slice(0, at).matchAll(/(?<![\w)\]])<[A-Za-z][\w.]*/g)].reverse();
  for (const m of starts) {
    const start = m.index ?? 0;
    const end = tagEnd(text, start, pairs);
    if (end >= at) return text.slice(start, end + 1);
  }
  return '';
}

describe('Navigation: no boxes around fields', () => {
  it('the shared style switches off tap highlight and focus ring', () => {
    expect(NO_BOX).toEqual({ WebkitTapHighlightColor: 'transparent', outline: 'none' });
  });

  it('source guard: the frame passes the transparent tap highlight down to every field', () => {
    expect(flat(source('Frame.tsx'))).toMatch(
      /WebkitTapHighlightColor: NO_BOX\.WebkitTapHighlightColor/,
    );
  });

  it('source guard: every tappable field carries the style', () => {
    // element by element: the opening tag (JSX) or object literal (props object) that holds
    // role="button" must itself hold NO_BOX
    let count = 0;
    for (const name of ['Ring.tsx', 'WheelNav.tsx']) {
      const text = source(name);
      const starts = [...text.matchAll(/role(?::|=\{)\s*'button'|role="button"/g)];
      expect(starts.length, name).toBeGreaterThan(0);
      for (const m of starts) {
        const at = m.index ?? 0;
        const own = elementAround(text, at);
        const line = text.slice(0, at).split('\n').length;
        expect(own, `${name}:${line}`).toMatch(/NO_BOX/);
        count++;
      }
    }
    expect(count).toBeGreaterThanOrEqual(2);
  });

  it('the element finder reads the element around a role, not a fixed window', () => {
    // a long element: NO_BOX far behind the role still belongs to it
    const long = `<g role="button" ${'a={1} '.repeat(300)} style={NO_BOX}>x</g>`;
    expect(elementAround(long, long.indexOf('role'))).toMatch(/NO_BOX/);
    // the next element's NO_BOX does not count for this one
    const two = `<g role="button" tabIndex={0}><b/></g><g role="button" style={NO_BOX} />`;
    expect(elementAround(two, two.indexOf('role'))).not.toMatch(/NO_BOX/);
    expect(elementAround(two, two.lastIndexOf('role'))).toMatch(/NO_BOX/);
    // an arrow function in a prop does not end the tag early
    const arrow = `<g role="button" onClick={(e) => go(e)} style={NO_BOX}>x</g>`;
    expect(elementAround(arrow, arrow.indexOf('role'))).toMatch(/NO_BOX/);
    // props objects: the literal around the role
    const obj = `const a = { role: 'button', f: () => { b(); }, 'aria-label': x, style: NO_BOX };`;
    expect(elementAround(obj, obj.indexOf('role'))).toMatch(/NO_BOX/);
    const bare = `const a = { role: 'button', tabIndex: 0 }; const b = { style: NO_BOX };`;
    expect(elementAround(bare, bare.indexOf('role'))).not.toMatch(/NO_BOX/);
  });

  it('the element finder is not fooled by a > in a quoted value or by a comparison before the role', () => {
    // a `>` inside a quoted attribute value does not end the tag (NO_BOX comes after it)
    const quoted = `<g aria-label="go > on" role="button" style={NO_BOX}>x</g>`;
    expect(elementAround(quoted, quoted.indexOf('role'))).toMatch(/NO_BOX/);
    const single = `<g title='a > b' role="button" style={NO_BOX}>x</g>`;
    expect(elementAround(single, single.indexOf('role'))).toMatch(/NO_BOX/);
    // a quoted value that holds the word does not make the next tag's NO_BOX count
    const none = `<g aria-label="a > b" role="button">x</g><i style={NO_BOX} />`;
    expect(elementAround(none, none.indexOf('role'))).not.toMatch(/NO_BOX/);
    // `a<b` inside a prop value before the role does not start a tag
    const lt = `<g onClick={() => a<b && go()} role="button" style={NO_BOX}>x</g>`;
    expect(elementAround(lt, lt.indexOf('role'))).toMatch(/^<g onClick/);
    expect(elementAround(lt, lt.indexOf('role'))).toMatch(/NO_BOX/);
    const lt2 = `<g data-x={n<m ? 1 : 2} role="button">x</g><i style={NO_BOX} />`;
    expect(elementAround(lt2, lt2.indexOf('role'))).not.toMatch(/NO_BOX/);
    // a generic type before the tag is no tag either
    const generic = `const x: Array<Foo> = [];\n<g role="button" style={NO_BOX}>x</g>`;
    expect(elementAround(generic, generic.indexOf('role'))).toMatch(/^<g role/);
  });

  it('source guard: the real <button>s of the frame and the small wheel keep the default keyboard focus ring (out of scope of the NO_BOX rule)', () => {
    // The rule above is for the fields drawn on the wheels (SVG groups): there a rectangular ring or
    // tap box would sit around a wedge. The path bar buttons (Frame.tsx) and the small wheel
    // (MiniWheel.tsx) are real <button>s on the opaque frame, where the browser's own focus ring is
    // what a keyboard user needs, so they must NOT switch it off. The frame still passes the
    // transparent tap highlight down to them (tested above).
    for (const name of ['Frame.tsx', 'MiniWheel.tsx']) {
      const text = source(name);
      expect(text, name).toMatch(/<button\b/);
      expect(text, name).not.toMatch(/\.\.\.NO_BOX|outline/);
    }
  });

  it('source guard: the neighbour buttons have a focus contour on :focus-visible only, no box otherwise', () => {
    // a real <button> on the sheet: no NO_BOX (its inline `outline: none` would beat the stylesheet)
    const nav = flat(source('WheelNav.tsx'));
    const buttons = nav.slice(nav.indexOf('function Neighbours'));
    expect(buttons).toMatch(/className="rn-neighbour"/);
    expect(buttons).not.toMatch(/\.\.\.NO_BOX/);
    expect(buttons).toMatch(/<style>\{NEIGHBOUR_FOCUS_CSS\}<\/style>/);
    expect(NEIGHBOUR_FOCUS_CSS).toMatch(/^\.rn-neighbour\{outline:none\}/);
    // every rule that draws a line is behind :focus-visible
    const rules = NEIGHBOUR_FOCUS_CSS.split('}').filter(Boolean);
    expect(rules).toHaveLength(2);
    expect(rules[1]).toMatch(
      /^\.rn-neighbour:focus-visible\{outline:3px solid var\(--rn-focus-out/,
    );
    expect(rules[1]).toMatch(/inset 0 0 0 2px var\(--rn-focus-in/);
    expect(NEIGHBOUR_FOCUS_CSS).not.toMatch(/animation|transition/);
  });

  it('source guard: the keyboard focus is a contour of the shape, never a box', () => {
    expect(FOCUS_CSS).toMatch(/:focus-visible>\.rn-focus\{stroke-opacity:1\}/);
    expect(FOCUS_CSS).toMatch(/\.rn-focus-out\{[^}]*stroke-width:6/);
    expect(FOCUS_CSS).not.toMatch(/outline|animation|transition/);
    const ring = flat(source('Ring.tsx'));
    expect(ring).toMatch(/'rn-focus rn-focus-out', 'rn-focus rn-focus-in'/);
    expect(ring).toMatch(/className=\{`\$\{cls\} rn-focus-on`\}\s+d=\{wedgePath/);
    const nav = flat(source('WheelNav.tsx'));
    expect(nav).toMatch(/className="rn-focus rn-focus-out"[^>]*r=\{r \+ 2\}/);
    expect(nav).toMatch(/className="rn-focus rn-focus-in"[^>]*r=\{r \+ 2\}/);
  });

  // wave 140: these two guards stood in the focus test above, under a title that did not name them
  it('source guard: a lost pointer capture is handed to the hub grab', () => {
    const nav = flat(source('WheelNav.tsx'));
    expect(nav).toMatch(/onLostPointerCapture=\{\(e\) => \{\s*hubs\.onLostPointerCapture\(e\)/);
  });

  it('source guard: the open-page callback is read through a ref: it is no dependency of its effect', () => {
    expect(openChangeEffectProblems(source('WheelNav.tsx'))).toEqual([]);
  });
});

// The two constant checks are change detectors on purpose ("the value was changed: look at the manual
// test again"), not a proof of behaviour; the wiring below is what the constants guard.
describe('Navigation: timing and fade constants are bound', () => {
  it('source guard: the hub flash lasts 500 ms and a carried hub fades to 0.3', () => {
    expect(FLASH_MS).toBe(500);
    expect(FADED).toBe(0.3);
    const nav = flat(source('WheelNav.tsx'));
    expect(nav).toMatch(/setTimeout\(\(\) => setFlash\(null\), FLASH_MS\)/);
    expect(nav).toMatch(/dragging\?\.hub === hub \? FADED : 1/);
  });
});

// The pages an app draws may be made for light only (white rows, inherited text); in dark mode the
// wheel's light text would sit on their white rows.
describe('Navigation: the real pages stay readable in dark mode', () => {
  it('source guard: a real page stands on a light sheet with its own dark text', () => {
    const sheet =
      /data-sheet="light"\s*style=\{\{([^}]*)\}\}/.exec(flat(source('WheelNav.tsx')))?.[1] ?? '';
    expect(sheet).toMatch(/background: '#fff'/);
    expect(sheet).toMatch(/color: '#1d232a'/);
    expect(sheet).toMatch(/colorScheme: 'light'/);
  });
});
