// Guards for the navigation's look: Safari's tap highlight and the focus ring draw the element's
// box — a rectangle around a wheel piece. Every tappable field switches both off.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOCUS_CSS, NO_BOX } from '../../src/ui/colors.ts';
import { FADED } from '../../src/ui/GearTrain.tsx';
import { FLASH_MS } from '../../src/ui/WheelNav.tsx';

const source = (name: string) =>
  readFileSync(new URL(`../../src/ui/${name}`, import.meta.url), 'utf8');

describe('Navigation: no boxes around fields', () => {
  it('the shared style switches off tap highlight and focus ring', () => {
    expect(NO_BOX).toEqual({ WebkitTapHighlightColor: 'transparent', outline: 'none' });
  });

  it('the frame passes the transparent tap highlight down to every field', () => {
    expect(source('Frame.tsx')).toMatch(/WebkitTapHighlightColor: NO_BOX\.WebkitTapHighlightColor/);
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

  it('the keyboard focus is a contour of the shape, never a box', () => {
    expect(FOCUS_CSS).toMatch(/:focus-visible>\.rn-focus\{stroke-opacity:1\}/);
    expect(FOCUS_CSS).toMatch(/\.rn-focus-out\{[^}]*stroke-width:6/);
    expect(FOCUS_CSS).not.toMatch(/outline|animation|transition/);
    const ring = source('Ring.tsx');
    expect(ring).toMatch(/'rn-focus rn-focus-out', 'rn-focus rn-focus-in'/);
    expect(ring).toMatch(/className=\{`\$\{cls\} rn-focus-on`\}\s+d=\{wedgePath/);
    const nav = source('WheelNav.tsx');
    expect(nav).toMatch(/className="rn-focus rn-focus-out"[^>]*r=\{r \+ 2\}/);
    expect(nav).toMatch(/className="rn-focus rn-focus-in"[^>]*r=\{r \+ 2\}/);
    expect(nav).toMatch(/onLostPointerCapture=\{\(e\) => \{\s*hubs\.onLostPointerCapture\(e\)/);
    // the open-page callback is read through a ref: it must not be a dependency of its effect
    expect(nav).toMatch(
      /useEffect\(\(\) => \{\s*openChange\.current\?\.\(openNode\);\s*\}, \[openNode\]\)/,
    );
  });
});

describe('Navigation: timing and fade constants are bound', () => {
  it('the hub flash lasts 500 ms and a carried hub fades to 0.3', () => {
    expect(FLASH_MS).toBe(500);
    expect(FADED).toBe(0.3);
    const nav = source('WheelNav.tsx');
    expect(nav).toMatch(/setTimeout\(\(\) => setFlash\(null\), FLASH_MS\)/);
    expect(nav).toMatch(/dragging\?\.hub === hub \? FADED : 1/);
  });
});

// The pages an app draws may be made for light only (white rows, inherited text); in dark mode the
// wheel's light text would sit on their white rows.
describe('Navigation: the real pages stay readable in dark mode', () => {
  it('a real page stands on a light sheet with its own dark text', () => {
    const sheet =
      /data-sheet="light"\s*style=\{\{([^}]*)\}\}/.exec(source('WheelNav.tsx'))?.[1] ?? '';
    expect(sheet).toMatch(/background: '#fff'/);
    expect(sheet).toMatch(/color: '#1d232a'/);
    expect(sheet).toMatch(/colorScheme: 'light'/);
  });
});
