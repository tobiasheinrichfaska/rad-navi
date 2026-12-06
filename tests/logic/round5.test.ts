import { describe, expect, it } from 'vitest';
import { groupMiddle, layoutOf, neighbourMove, snapToPage } from '../../src/logic/ring.ts';
import type { NavNode } from '../../src/logic/tree.ts';

const leaf = (id: string): NavNode => ({ id, name: id });
const container = (id: string, ...kids: NavNode[]): NavNode => ({ id, name: id, children: kids });

describe('neighbour move', () => {
  const inner = container('inner', leaf('i1'), leaf('i2'));
  const area = container('area', leaf('p1'), inner, leaf('p3'), container('empty'));
  const level = container('root', area);
  const layout = layoutOf(level);
  const at = (id: string) => area.children?.find((n) => n.id === id) as NavNode;

  it('a plain neighbour swaps in as a page', () => {
    expect(neighbourMove(layout, at('p3'))?.move).toBe('swap');
  });
  it('a neighbour with children opens as a ring instead of becoming a page', () => {
    expect(neighbourMove(layout, inner)?.move).toBe('open');
  });
  it('children: [] is still a page', () => {
    expect(neighbourMove(layout, at('empty'))?.move).toBe('swap');
  });
  it('a node of another level is not a move', () => {
    expect(neighbourMove(layout, leaf('x'))).toBeUndefined();
  });
});

describe('a ring opened on an even number of pages settles on a page', () => {
  it('snapToPage(groupMiddle) is whole where the middle is a half', () => {
    const layout = layoutOf(
      container('r', container('g', leaf('a'), leaf('b'), leaf('c'), leaf('d'))),
    );
    expect(groupMiddle(layout, 0)).toBe(1.5);
    expect(Number.isInteger(snapToPage(groupMiddle(layout, 0)))).toBe(true);
  });
});
