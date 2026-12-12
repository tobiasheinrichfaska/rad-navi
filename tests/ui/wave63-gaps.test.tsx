// Gaps found by the wave-63 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it. Markup from renderToString, no DOM.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { gearTrain } from '../../src/logic/gears.ts';
import { fieldColor } from '../../src/ui/colors.ts';
import { Placeholder } from '../../src/ui/Frame.tsx';
import { GearsBehind } from '../../src/ui/GearTrain.tsx';

describe('wave 63: GearsBehind', () => {
  // mutant (GearTrain.tsx:86): `turn={angles[i] ?? 0}` -> `angles[i] && 0`: the gears behind stand still
  it('every gear behind the wheels is turned by a non-zero angle when the lower wheel has turned', () => {
    const train = gearTrain({ x: 200, y: 600 }, { x: 200, y: 200 });
    const colors = { light: '#111111', middle: '#222222', dark: '#333333', mist: '#444444' };
    const html = renderToString(
      createElement(GearsBehind, { train, bottom: 0.7, colors, opacity: 1 }),
    );
    const turns = [...html.matchAll(/rotate\(([-\d.e]+)\)/g)].map((m) => Number(m[1]));
    expect(turns).toHaveLength(3);
    for (const t of turns) {
      expect(Number.isFinite(t)).toBe(true);
      expect(t).not.toBe(0);
    }
  });
});

describe('wave 63: Placeholder opacity', () => {
  const card = (planned: boolean) =>
    renderToString(
      createElement(Placeholder, {
        node: { id: 'n', name: 'Name', ...(planned ? { planned: true } : {}) },
        color: '#369',
      }),
    );
  // mutants (Frame.tsx, `opacity: node.planned ? 0.6 : 1`): `? 0 : 1`, `? 1.6 : 1`, `? 0.6 : 0`
  it('the card of a planned page is drawn at 0.6, the card of a normal page at 1', () => {
    expect(card(true)).toMatch(/opacity:0\.6[;"]/);
    expect(card(false)).toMatch(/opacity:1[;"]/);
    expect(card(true)).not.toMatch(/opacity:1[;"]/);
    expect(card(false)).not.toMatch(/opacity:0\.6/);
  });
});

describe('wave 63: fieldColor', () => {
  // mutant (colors.ts, `?? 100` of the share): a negative index (a node that is not in its parent) has
  // no table entry and keeps the area's colour, not a mix with 0 % of it
  it('a negative index keeps the plain colour', () => {
    expect(fieldColor('#336699', -1)).toBe('#336699');
    expect(fieldColor('#336699', -2)).toBe('#336699');
  });
});
