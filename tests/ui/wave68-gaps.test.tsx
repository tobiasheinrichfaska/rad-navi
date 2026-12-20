// Gaps found by the wave-68 mutation sweep (audit A): each test fails with the hand-applied mutant
// named in its comment and passes without it. Markup from renderToString, no DOM.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { gearTrain } from '../../src/logic/gears.ts';
import type { NavNode } from '../../src/logic/tree.ts';
import { Frame } from '../../src/ui/Frame.tsx';
import { GearsBehind, HubCopy, HubGears } from '../../src/ui/GearTrain.tsx';
import { MiniWheel } from '../../src/ui/MiniWheel.tsx';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { surfaces } from '../../src/ui/colors.ts';

const light = surfaces(false);
const leaf = (id: string): NavNode => ({ id, name: id, type: 'page' }) as NavNode;

describe('wave 68: MiniWheel button box', () => {
  const kids = [leaf('a'), leaf('b')];
  const parent = { id: 'par', name: 'Par', type: 'area', children: kids } as NavNode;
  const tree = { id: 'root', name: 'Root', type: 'distributor', children: [parent] } as NavNode;
  const html = renderToString(
    createElement(MiniWheel, { tree, parent, here: kids[0]!, onBack: () => undefined }),
  );
  const button = /<button[^>]*>/.exec(html)?.[0] ?? '';

  // mutants (MiniWheel.tsx): `right: 14` / `bottom: 14` -> another number, `width/height: 84` -> another number,
  // `padding: 0` -> another number
  it('is a round 84 px button 14 px from the right and bottom edge, without padding', () => {
    expect(button).toContain('position:absolute');
    expect(button).toContain('right:14px');
    expect(button).toContain('bottom:14px');
    expect(button).toContain('width:84px');
    expect(button).toContain('height:84px');
    expect(button).toMatch(/padding:0[;"]/);
    expect(button).toContain('border-radius:50%');
    // the drawing inside is as big as the button
    expect(html).toMatch(/<svg[^>]*width="84"[^>]*height="84"|<svg[^>]*height="84"[^>]*width="84"/);
  });
});

describe('wave 68: Frame', () => {
  const html = renderToString(
    createElement(Frame, {
      path: [leaf('a'), leaf('b')],
      onJump: () => undefined,
      children: createElement('div'),
    }),
  );

  // mutants (Frame.tsx): `zIndex: 1000` another number, or none; `inset: 0` removed
  it('lies above the page behind it (z-index 1000, fixed over the whole screen)', () => {
    const root = /<div[^>]*role="region"[^>]*>/.exec(html)?.[0] ?? '';
    expect(root).toContain('position:fixed');
    expect(root).toContain('inset:0');
    expect(root).toContain('z-index:1000');
  });

  // mutant (Frame.tsx, `minWidth: 0` of the box that holds the path): removed or 1
  it('the box of the path may shrink below its content (min-width 0), so a long path wraps', () => {
    const bar = /<div style="flex:1;[^"]*"/.exec(html)?.[0] ?? '';
    expect(bar).toContain('flex:1;min-width:0;');
    expect(bar).toContain('flex-wrap:wrap');
  });
});

describe('wave 68: gears', () => {
  const colors = { light: '#111111', middle: '#222222', dark: '#333333', mist: '#444444' };
  const train = gearTrain({ x: 200, y: 600 }, { x: 200, y: 200 });

  // mutant (GearTrain.tsx, `opacity={0.5}` of the ring inside a gear): 1, 0.4 or removed
  it('the thin ring inside every gear is drawn at half opacity, behind the wheels and as a hub alike', () => {
    const behind = renderToString(
      createElement(GearsBehind, { train, bottom: 0.7, colors, opacity: 1 }),
    );
    const hubs = renderToString(
      createElement(HubGears, { train, bottom: 0.7, colors, opacity: 1 }),
    );
    for (const [html, count] of [
      [behind, 3],
      [hubs, 2],
    ] as const) {
      const rings = html.match(/<circle[^>]*fill="none"[^>]*>/g) ?? [];
      expect(rings).toHaveLength(count);
      for (const tag of rings) {
        expect(tag).toContain('stroke-width="1"');
        expect(tag).toContain('opacity="0.5"');
      }
    }
  });

  // mutants (GearTrain.tsx, `Math.max(12, hubRadius * 0.6)`): 12 -> 11 or 13, `max` -> `min`, 0.6 -> 0.5
  // (the existing test stands at radius 20, where 12 and 0.6 * radius are the same number)
  it('the name on the carried copy is at most max(12, 0.6 radius) px: 12 on a small hub, 0.6 radius on a big one', () => {
    const copy = (name: string, hubRadius: number) =>
      renderToString(
        createElement('svg', null, [
          createElement(HubCopy, {
            key: 'c',
            gear: train.gears[3]!,
            module: train.module,
            x: 50,
            y: 60,
            colors,
            name,
            ground: '#ffffff',
            text: '#000000',
            hubRadius,
          }),
        ]),
      );
    const size = (html: string) => Number(/font-size="([\d.]+)"/.exec(html)?.[1]);
    expect(size(copy('ab', 10))).toBe(12); // 0.6 * 10 = 6 < 12
    expect(size(copy('ab', 30))).toBeCloseTo(18, 9); // 0.6 * 30 = 18 > 12
    expect(size(copy('ab', 50))).toBeCloseTo(30, 9);
  });
});

describe('wave 68: the line between pieces', () => {
  const stroke = (width: number): string => {
    const piece: RingPiece = {
      id: 'p',
      node: { id: 'p', name: 'Pea' },
      wedge: { middle: 0, width },
      color: '#123456',
    };
    const html = renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece],
          cx: 0,
          cy: 0,
          inner: 40,
          outer: 100,
          baseFont: 14,
          surfaces: light,
        }),
      ),
    );
    return /<path[^>]*stroke-width="([\d.]+)"/.exec(html)?.[1] ?? '';
  };

  // mutants (Ring.tsx, `s.wedge.width > 6.2 ? 0 : 1.5`): `>=`, 6.2 -> 5.2, 6.2 -> 7.2, the two results swapped
  it('a piece wider than 6.2 has no separating line, one of 6.2 or less has the 1.5 line', () => {
    expect(stroke(6.2)).toBe('1.5');
    expect(stroke(5.7)).toBe('1.5');
    expect(stroke(1)).toBe('1.5');
    expect(stroke(6.2000001)).toBe('0');
    expect(stroke(6.7)).toBe('0');
    expect(stroke(7.2)).toBe('0');
  });
});
