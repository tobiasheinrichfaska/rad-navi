// Gaps found by the wave-75 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it. Markup from renderToString, no DOM.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NavNode } from '../../src/logic/tree.ts';
import { MiniWheel } from '../../src/ui/MiniWheel.tsx';

const leaf = (id: string): NavNode => ({ id, name: id, type: 'page' }) as NavNode;

describe('wave 75: MiniWheel button name', () => {
  const kids = [leaf('a'), leaf('b')];
  const parent = { id: 'par', name: 'Par', type: 'area', children: kids } as NavNode;
  const tree = { id: 'root', name: 'Root', type: 'distributor', children: [parent] } as NavNode;
  const render = (texts?: { backTo: (name: string) => string }) =>
    renderToString(
      createElement(MiniWheel, { tree, parent, here: kids[0]!, onBack: () => undefined, texts }),
    );

  // mutant (`MiniWheel.tsx`): removing `title={texts.backTo(parent.name)}`. The tooltip of the small wheel
  // (a mouse user's hover) says where the button leads, the same text as its accessible name.
  it('the tooltip (title) is the same text as the accessible name, with the default and with the app texts', () => {
    const button = /<button[^>]*>/.exec(render())?.[0] ?? '';
    const label = /aria-label="([^"]*)"/.exec(button)?.[1];
    expect(label).toContain('Par');
    expect(button).toContain(`title="${label}"`);
    const custom = /<button[^>]*>/.exec(render({ backTo: (name) => `Up to ${name}` }))?.[0] ?? '';
    expect(custom).toContain('aria-label="Up to Par"');
    expect(custom).toContain('title="Up to Par"');
  });
});
