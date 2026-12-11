// First-render pins for the drawing of Ring pieces and the small wheel (stroke widths, opacities, the
// marked piece, the viewBox, the outer radius of the small wheel's fields).
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { MiniWheel } from '../../src/ui/MiniWheel.tsx';
import { HALF, INNER, OUTER } from '../../src/ui/wheelDrawing.ts';
import { surfaces } from '../../src/ui/colors.ts';
import { fieldWedge, wedgePath } from '../../src/logic/wheel.ts';
import type { NavNode } from '../../src/logic/tree.ts';

const light = surfaces(false);

function ring(n: number, markedAt?: number): string {
  const pieces: RingPiece[] = Array.from({ length: n }, (_, j) => ({
    id: `p${j}`,
    node: { id: `p${j}`, name: `Pea${j}` },
    wedge: fieldWedge(j, 0, n),
    color: '#123456',
    marked: j === markedAt,
  }));
  return renderToString(
    createElement(
      'svg',
      null,
      createElement(Ring, {
        pieces,
        cx: 0,
        cy: 0,
        inner: 40,
        outer: 100,
        baseFont: 14,
        surfaces: light,
      }),
    ),
  );
}

describe('Ring drawing', () => {
  it('pieces are separated by a 1.5 line; a piece that fills the whole ring has none', () => {
    expect(ring(2)).toContain('stroke-width="1.5"');
    expect(ring(2)).not.toContain('stroke-width="0"');
    expect(ring(1)).toContain('stroke-width="0"');
    expect(ring(1)).not.toContain('stroke-width="1.5"');
  });

  it('the marked piece has a bold name and a 2.5 outline in the text colour above the pieces', () => {
    const marked = ring(3, 1);
    expect(marked.match(/font-weight="700"/g)).toHaveLength(1);
    expect(marked.match(/font-weight="600"/g)).toHaveLength(2);
    const outline = marked.match(/<path[^>]*stroke-width="2\.5"[^>]*>/g);
    expect(outline).toHaveLength(1);
    expect(outline![0]).toContain(`stroke="${light.text}"`);
    expect(outline![0]).toContain('fill="none"');
    // after the last piece's group: nothing covers it
    expect(marked.lastIndexOf('stroke-width="2.5"')).toBeGreaterThan(marked.lastIndexOf('Pea2'));
    const plain = ring(3);
    expect(plain).not.toContain('stroke-width="2.5"');
    expect(plain).not.toContain('font-weight="700"');
  });
});

function mini(here: NavNode, kids: NavNode[]): string {
  const parent: NavNode = { id: 'par', name: 'Par', type: 'area', children: kids } as NavNode;
  const tree: NavNode = {
    id: 'root',
    name: 'Root',
    type: 'distributor',
    children: [parent],
  } as NavNode;
  return renderToString(createElement(MiniWheel, { tree, parent, here, onBack: () => undefined }));
}

const leaf = (id: string): NavNode => ({ id, name: id, type: 'page' }) as NavNode;
const paths = (html: string) => html.match(/<path[^>]*>/g) ?? [];

describe('MiniWheel drawing', () => {
  const kids = [leaf('a'), leaf('b'), leaf('c')];

  it('the square of the drawing is 2 x HALF around the centre', () => {
    expect(mini(kids[1]!, kids)).toContain(`viewBox="${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}"`);
    // the literal: the ring (outer 96 + 8 and its line) fits with a margin, the 84 px button scales it
    expect([HALF, OUTER, INNER]).toEqual([110, 96, 36]);
    expect(mini(kids[1]!, kids)).toContain('viewBox="-110 -110 220 220"');
  });

  it('the current field is opaque with a 6 line in the text colour, the others 0.55 with a 4 line', () => {
    const p = paths(mini(kids[1]!, kids));
    expect(p).toHaveLength(3);
    p.forEach((tag, j) => {
      if (j === 1) {
        expect(tag).toContain('opacity="1"');
        expect(tag).toContain(`stroke="${light.text}"`);
        expect(tag).toContain('stroke-width="6"');
      } else {
        expect(tag).toContain('opacity="0.55"');
        expect(tag).toContain(`stroke="${light.ground}"`);
        expect(tag).toContain('stroke-width="4"');
      }
    });
  });

  it('the fields reach 8 beyond OUTER, the wheel turned so the current one is at the top', () => {
    const p = paths(mini(kids[1]!, kids));
    const turn = -1 * ((2 * Math.PI) / 3);
    p.forEach((tag, j) => {
      expect(tag).toContain(`d="${wedgePath(fieldWedge(j, turn, 3), OUTER + 8, INNER)}"`);
    });
  });

  it('a page that is not among the parent’s children counts as the first field (no turn, first one lit)', () => {
    const p = paths(mini(leaf('stranger'), kids));
    expect(p[0]).toContain('opacity="1"');
    expect(p[1]).toContain('opacity="0.55"');
    expect(p[2]).toContain('opacity="0.55"');
    p.forEach((tag, j) => {
      expect(tag).toContain(`d="${wedgePath(fieldWedge(j, 0, 3), OUTER + 8, INNER)}"`);
    });
  });
});
