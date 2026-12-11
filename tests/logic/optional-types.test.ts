// Type-level guard (checked by `npm run typecheck`, the tsconfig has `exactOptionalPropertyTypes`):
// the optional fields of the public tree types accept an explicit `undefined`, so an app can write
// `{ children: undefined }` or `{ planned: cond ? true : undefined }` without TS2375.
// Mutation: drop one `| undefined` in `src/logic/tree.ts` or `shortcuts.ts` and `tsc --noEmit` fails.
import { describe, expect, it } from 'vitest';
import type { HubShortcuts } from '../../src/logic/shortcuts.ts';
import type { NavNode, PageInfo } from '../../src/logic/tree.ts';

describe('optional fields of the public types', () => {
  it('accept an explicit undefined (compile-time; the values only keep the file from being empty)', () => {
    const planned = Math.random() > 2;
    const node: NavNode = {
      id: 'a',
      name: 'A',
      children: undefined,
      page: undefined,
      planned: planned ? true : undefined,
    };
    const info: PageInfo = { name: 'A', planned: planned ? true : undefined };
    const hubs: HubShortcuts = { top: undefined, bottom: undefined };
    expect([node.children, node.page, node.planned, info.planned, hubs.top]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
