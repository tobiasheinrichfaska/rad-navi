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

describe('a ring opened on any number of pages settles on a page', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    it(`${count} page(s): snapToPage(groupMiddle) is whole and inside the group`, () => {
      const pages = Array.from({ length: count }, (_, k) => leaf(`p${k}`));
      const layout = layoutOf(container('r', container('g', ...pages)));
      const snapped = snapToPage(groupMiddle(layout, 0));
      const group = layout.groups[0]!;
      // the one group holds all the pages: the snap lands on one of them, not in a neighbour group
      expect(layout.groups).toHaveLength(1);
      expect(group.count).toBe(count);
      expect(Number.isInteger(snapped)).toBe(true);
      expect(snapped).toBeGreaterThanOrEqual(group.start);
      expect(snapped).toBeLessThanOrEqual(group.start + group.count - 1);
    });
  }
  it('every group of a mixed layout snaps to one of its own pages', () => {
    const sizes = [1, 2, 3, 4];
    const layout = layoutOf(
      container(
        'r',
        ...sizes.map((n, g) =>
          container(`g${g}`, ...Array.from({ length: n }, (_, k) => leaf(`g${g}p${k}`))),
        ),
      ),
    );
    layout.groups.forEach((group, i) => {
      const snapped = snapToPage(groupMiddle(layout, i));
      expect(Number.isInteger(snapped)).toBe(true);
      expect(snapped).toBeGreaterThanOrEqual(group.start);
      expect(snapped).toBeLessThanOrEqual(group.start + group.count - 1);
    });
  });
});
