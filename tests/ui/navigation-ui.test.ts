// Guards for the navigation's look: Safari's tap highlight and the focus ring draw the element's
// box — a rectangle around a wheel piece. Every tappable field switches both off.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOCUS_CSS, NEIGHBOUR_FOCUS_CSS, NO_BOX } from '../../src/ui/colors.ts';
import { FADED } from '../../src/ui/GearTrain.tsx';
import { FLASH_MS } from '../../src/ui/WheelNav.tsx';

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

describe('Navigation: no boxes around fields', () => {
  it('the shared style switches off tap highlight and focus ring', () => {
    expect(NO_BOX).toEqual({ WebkitTapHighlightColor: 'transparent', outline: 'none' });
  });

  it('the frame passes the transparent tap highlight down to every field', () => {
    expect(flat(source('Frame.tsx'))).toMatch(
      /WebkitTapHighlightColor: NO_BOX\.WebkitTapHighlightColor/,
    );
  });

  it('every tappable field carries the style', () => {
    // element by element: each role="button" element (JSX or props object) holds NO_BOX itself
    for (const name of ['Ring.tsx', 'WheelNav.tsx']) {
      const text = source(name);
      const starts = [...text.matchAll(/role(?::|=\{)\s*'button'|role="button"/g)];
      expect(starts.length, name).toBeGreaterThan(0);
      for (const m of starts) {
        // the element's own attributes: up to the next role="button"/end, within a short window
        const from = m.index ?? 0;
        const rest = text.slice(from, from + 700);
        const next = rest.slice(10).search(/role(?::|=\{)\s*'button'|role="button"/);
        const own = next < 0 ? rest : rest.slice(0, next + 10);
        const line = text.slice(0, from).split('\n').length;
        expect(own, `${name}:${line}`).toMatch(/NO_BOX/);
      }
    }
  });

  it('the neighbour buttons have a focus contour on :focus-visible only, no box otherwise', () => {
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

  it('the keyboard focus is a contour of the shape, never a box', () => {
    expect(FOCUS_CSS).toMatch(/:focus-visible>\.rn-focus\{stroke-opacity:1\}/);
    expect(FOCUS_CSS).toMatch(/\.rn-focus-out\{[^}]*stroke-width:6/);
    expect(FOCUS_CSS).not.toMatch(/outline|animation|transition/);
    const ring = flat(source('Ring.tsx'));
    expect(ring).toMatch(/'rn-focus rn-focus-out', 'rn-focus rn-focus-in'/);
    expect(ring).toMatch(/className=\{`\$\{cls\} rn-focus-on`\}\s+d=\{wedgePath/);
    const nav = flat(source('WheelNav.tsx'));
    expect(nav).toMatch(/className="rn-focus rn-focus-out"[^>]*r=\{r \+ 2\}/);
    expect(nav).toMatch(/className="rn-focus rn-focus-in"[^>]*r=\{r \+ 2\}/);
    expect(nav).toMatch(/onLostPointerCapture=\{\(e\) => \{\s*hubs\.onLostPointerCapture\(e\)/);
    // the open-page callback is read through a ref: it must not be a dependency of its effect
    expect(nav).toMatch(
      /useEffect\(\(\) => \{\s*openChange\.current\?\.\(openNode\);\s*\}, \[openNode\]\)/,
    );
  });
});

// The two constant checks are change detectors on purpose ("the value was changed: look at the manual
// test again"), not a proof of behaviour; the wiring below is what the constants guard.
describe('Navigation: timing and fade constants are bound', () => {
  it('the hub flash lasts 500 ms and a carried hub fades to 0.3', () => {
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
  it('a real page stands on a light sheet with its own dark text', () => {
    const sheet =
      /data-sheet="light"\s*style=\{\{([^}]*)\}\}/.exec(flat(source('WheelNav.tsx')))?.[1] ?? '';
    expect(sheet).toMatch(/background: '#fff'/);
    expect(sheet).toMatch(/color: '#1d232a'/);
    expect(sheet).toMatch(/colorScheme: 'light'/);
  });
});
