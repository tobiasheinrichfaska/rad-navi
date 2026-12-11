// Page ids that are also members of Object.prototype must show the node's own name, not an inherited member.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav, DEFAULT_TEXTS } from '../../src/index.ts';
import { distributor } from '../../src/logic/tree.ts';

describe('page names are looked up by own key', () => {
  // `__proto__` passes even without the own-property check (pages['__proto__'].name is undefined and falls
  // back to node.name): a guard for a future change, not mutation-sensitive today.
  for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    it(`id "${id}" with an empty page table`, () => {
      const tree = distributor('root', 'Root', [
        distributor('area', 'Area', [
          { id: 'area/a', name: 'First', page: 'plain' },
          { id: `area/${id}`, name: 'Odd name', page: id },
          { id: 'area/c', name: 'Third', page: 'other' },
        ]),
      ]);
      const jump = renderToString(
        createElement(WheelNav, { tree, pages: {}, jumpTarget: () => `area/${id}` }),
      );
      expect(jump).toContain(`aria-label="${DEFAULT_TEXTS.jumpToTarget}: Odd name"`);
      const open = renderToString(
        createElement(WheelNav, {
          tree,
          pages: {},
          startNode: 'area/a',
          pageFor: (p: string) => createElement('p', null, p),
        }),
      );
      expect(open).toContain('Next page: Odd name');
    });
  }
});
