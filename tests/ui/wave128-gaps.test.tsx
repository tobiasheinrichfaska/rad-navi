// Gaps found by the wave-127 audit: the default values of `texts` and `plannedLabel` in the exported components were
// never read without the prop (the tests of the wave-75 and wave-60 files pass their own texts). The default
// `badgedLabel` of `Ring` was already covered: a mutant of it fails an older test. Each test fails with the
// hand-applied mutant named in its comment and passes without it. Markup from renderToString.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NavNode } from '../../src/logic/tree.ts';
import { surfaces } from '../../src/ui/colors.ts';
import { Frame, Placeholder } from '../../src/ui/Frame.tsx';
import { MiniWheel } from '../../src/ui/MiniWheel.tsx';
import { DEFAULT_TEXTS } from '../../src/ui/props.ts';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';

const leaf = (id: string, extra: Partial<NavNode> = {}): NavNode =>
  ({ id, name: id, type: 'page', ...extra }) as NavNode;

describe('wave 128: default texts of the exported components', () => {
  // mutant (`MiniWheel.tsx`): `texts = DEFAULT_TEXTS` as `texts = { ...DEFAULT_TEXTS, backTo: (n) => `X ${n}` }`.
  it('MiniWheel without `texts` names its button with the default "Back to <name>"', () => {
    const kids = [leaf('a'), leaf('b')];
    const parent = { id: 'par', name: 'Par', type: 'area', children: kids } as NavNode;
    const tree = { id: 'root', name: 'Root', type: 'distributor', children: [parent] } as NavNode;
    const markup = renderToString(
      createElement(MiniWheel, { tree, parent, here: kids[0]!, onBack: () => undefined }),
    );
    expect(markup).toContain('aria-label="Back to Par"');
    expect(markup).toContain('title="Back to Par"');
    expect(DEFAULT_TEXTS.backTo('Par')).toBe('Back to Par');
  });

  // mutant (`Ring.tsx`): `plannedLabel = DEFAULT_TEXTS.planned` as `DEFAULT_TEXTS.planned + '!'`.
  it('Ring without `plannedLabel` appends the default " (planned)" to a planned piece only', () => {
    const piece = (id: string, planned: boolean): RingPiece => ({
      id,
      node: { id, name: id.toUpperCase(), ...(planned ? { planned: true } : {}) },
      wedge: { middle: id === 'p' ? 0 : 2, width: 1.2 },
      color: '#123456',
      choose: () => undefined,
    });
    const markup = renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece('p', true), piece('q', false)],
          cx: 0,
          cy: 0,
          inner: 50,
          outer: 150,
          baseFont: 14,
          surfaces: surfaces(false),
        }),
      ),
    );
    expect(DEFAULT_TEXTS.planned).toBe(' (planned)');
    expect(markup).toContain('aria-label="P (planned)"');
    expect(markup).toContain('aria-label="Q"');
  });

  // mutants (`Frame.tsx`): `texts = DEFAULT_TEXTS` of `Frame` and of `Placeholder` with another navigation / path /
  // placeholder text.
  it('Frame and Placeholder without `texts` use the default words', () => {
    const frame = renderToString(
      createElement(Frame, {
        path: [leaf('a')],
        onJump: () => undefined,
        children: createElement('div'),
      }),
    );
    expect(frame).toContain('aria-label="Navigation"');
    expect(frame).toContain('aria-label="Path"');
    const placeholder = renderToString(
      createElement(Placeholder, { node: leaf('a', { name: 'Alpha' }), color: '#369' }),
    );
    expect(placeholder).toContain('The page “Alpha” will go here.');
    const planned = renderToString(
      createElement(Placeholder, {
        node: leaf('a', { name: 'Alpha', planned: true }),
        color: '#369',
      }),
    );
    expect(planned).toContain('This page is planned and will come later.');
  });
});
