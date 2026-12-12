// The fixed test tree: 3 areas, 14 pages, one container piece with an inner ring.
import { areaNode, distributor, type NavNode, type PageTable } from '../../src/index.ts';

const names = {
  a1: 'Apple',
  a2: 'Apricot',
  a3: 'Avocado',
  a4: 'Almond',
  b1: 'Beet',
  b2: 'Anchors',
  b3: 'Details',
  b4: 'Bean',
  c1: 'Cherry',
  c2: 'Cocoa',
  c3: 'Cashew',
  x1: 'Xigua',
  x2: 'Xylo',
  x3: 'Xenon',
} as const;

/** `?longname=1`: page a1 gets a name that is one long unbreakable word (wider than a phone). */
export const LONG_NAME = 'Straßenverkehrsordnungsänderungsgesetzentwurf';
const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : undefined;
const long = params?.has('longname') ?? false;
/** `?longnext=1`: page a3 gets the long name too (the "next" neighbour of a2). */
const longNext = params?.has('longnext') ?? false;

/**
 * `?widenames=1`: the four pages of area a get names whose letters are wider than the 0.58 em
 * average: wide capitals, CJK, wide capitals again, a flag row (see `long-names.spec.ts`).
 */
export const WIDE_NAMES: Readonly<Record<string, string>> = {
  a1: 'MMMMMMMM',
  a2: '日本語のとても長いページ名前です',
  a3: 'WWWWWWWWWWWW',
  a4: '🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪',
};
const wide = params?.has('widenames') ?? false;

export const PAGES: PageTable = Object.fromEntries(
  Object.entries(names).map(([id, name]) => [
    id,
    {
      name:
        wide && WIDE_NAMES[id] !== undefined
          ? WIDE_NAMES[id]
          : (long && id === 'a1') || (longNext && id === 'a3')
            ? LONG_NAME
            : name,
    },
  ]),
);

export function buildTree(): NavNode {
  const c = areaNode(PAGES, 'c', 'Gamma', ['c1', 'c2', 'c3']).children ?? [];
  const box = { ...areaNode(PAGES, 'box', 'Box', ['x1', 'x2', 'x3']), id: 'c/box' };
  return distributor('root', 'Test', [
    areaNode(PAGES, 'a', 'Alpha', ['a1', 'a2', 'a3', 'a4']),
    areaNode(PAGES, 'b', 'Beta', ['b1', 'b2', 'b3', 'b4']),
    distributor('c', 'Gamma', [...c.slice(0, 2), box, ...c.slice(2)]),
  ]);
}
