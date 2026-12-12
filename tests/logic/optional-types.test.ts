// Type-level guard (checked by `npm run typecheck`, the tsconfig has `exactOptionalPropertyTypes`):
// the optional fields of the public tree types accept an explicit `undefined`, so an app can write
// `{ children: undefined }` or `{ planned: cond ? true : undefined }` without TS2375.
// Mutation: drop one `| undefined` in `src/logic/tree.ts` or `shortcuts.ts` and `tsc --noEmit` fails.
import { describe, expect, it } from 'vitest';
import type { HubShortcuts } from '../../src/logic/shortcuts.ts';
import type { NavNode, PageInfo } from '../../src/logic/tree.ts';
import { mergeTexts, DEFAULT_TEXTS, type WheelNavProps } from '../../src/ui/props.ts';

// A value the compiler cannot narrow to `false` (an assertion), so both branches of the conditionals
// below are type-checked; deterministic, unlike the random number it replaces.
const no = false as boolean;

describe('optional fields of the public types', () => {
  it('accept an explicit undefined (compile-time; the values only keep the file from being empty)', () => {
    const planned = no;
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

  it('accept an explicit undefined in `texts` and `mergeTexts` (compile-time; runtime keeps the default)', () => {
    const cond = no;
    const neighbour = cond ? (name: string) => name : undefined;
    // Mutation: change `texts` in `WheelNavProps` back to `Partial<WheelTexts>` and `tsc --noEmit` fails (TS2375).
    const props: Pick<WheelNavProps, 'texts'> = { texts: { neighbour } };
    const none: Pick<WheelNavProps, 'texts'> = { texts: undefined };
    expect(mergeTexts(props.texts).neighbour).toBe(DEFAULT_TEXTS.neighbour);
    expect(mergeTexts(none.texts).neighbour).toBe(DEFAULT_TEXTS.neighbour);
  });
});
