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
 * `?widenames=emoji`: the same four pages get names made only of emoji: six keycaps, eight
 * faces, four joined families, six flags (the hub label test in `long-names.spec.ts`).
 */
export const WIDE_NAMES: Readonly<Record<string, string>> = {
  a1: 'MMMMMMMM',
  a2: '日本語のとても長いページ名前です',
  a3: 'WWWWWWWWWWWW',
  a4: '🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪',
};
export const EMOJI_NAMES: Readonly<Record<string, string>> = {
  a1: '1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣',
  a2: '😀😀😀😀😀😀😀😀',
  a3: '👨\u200D👩\u200D👧👨\u200D👩\u200D👧👨\u200D👩\u200D👧👨\u200D👩\u200D👧',
  a4: '🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪🇩🇪',
};
/**
 * `?names=A|B|C|D`: the four pages of area a get exactly these names (split at `|`; fewer names leave
 * the rest as they are). For the width measurements in `name-width.spec.ts` (wave 57).
 */
const ownNames = params?.get('names')?.split('|') ?? [];
const wideValue = params?.get('widenames');
const wide = wideValue !== null && wideValue !== undefined;
const wideNames = wideValue === 'emoji' ? EMOJI_NAMES : WIDE_NAMES;

/** The name `?names=` gives to a page of area a, if any. */
const ownName = (id: string): string | undefined =>
  id.startsWith('a') ? ownNames[Number(id.slice(1)) - 1] : undefined;

/**
 * `?big=1` (wave 74): six areas (`g1` to `g6`, "Area 1" to "Area 6") of 40 pages each, 240 pages in all: the
 * page ids are `p000` to `p239` (node ids `g1/p000` and so on), the names `P000` to `P239`, so a name
 * identifies exactly one piece. For the path of the glide when a page opens (`open-glide.spec.ts`): with
 * the 12 pieces of the fixed tree's top ring half a turn is 6 pages and a wrong way round is hard to tell from the right one.
 */
const big = params?.has('big') ?? false;
const BIG_AREAS = 6;
const BIG_PER_AREA = 40;
const bigId = (i: number) => `p${String(i).padStart(3, '0')}`;
const BIG_PAGES: PageTable = Object.fromEntries(
  Array.from({ length: BIG_AREAS * BIG_PER_AREA }, (_, i) => [
    bigId(i),
    { name: `P${String(i).padStart(3, '0')}` },
  ]),
);

const FIXED_PAGES: PageTable = Object.fromEntries(
  Object.entries(names).map(([id, name]) => [
    id,
    {
      name:
        ownName(id) ??
        (wide && wideNames[id] !== undefined
          ? wideNames[id]
          : (long && id === 'a1') || (longNext && id === 'a3')
            ? LONG_NAME
            : name),
    },
  ]),
);

export const PAGES: PageTable = big ? BIG_PAGES : FIXED_PAGES;

/**
 * `?tiny=pages`: one area with exactly two pages (a1, a2). `?tiny=areas`: exactly two areas with one
 * page each (a1, b1). `?tiny=one`: one area with one page. For the key tests at the smallest sizes.
 * `?tiny=flat`: no area at all, three pages (node ids `a1`, `a2`, `a3`) directly in the root ring: an
 * open page has a way of two steps (ring, page) (wave 70). `?tiny=boxfirst`: the container `c/box` is the
 * first page of the first group (area `c`, then area `a`), so the wheel stands on it at t = 0 (wave 73:
 * the remembered place 0 must count, not fall back to the middle of the group). `?tiny=ringareas`: the
 * container `c/box` holds two areas, `p` (x1, x2) and `q` (x3), so its inner ring has areas too (wave 180).
 * `?tiny=nested`: the same, and `q` also holds a container `c/box/deep` ("Deep") with the pages b1, b4 and c3, so
 * there are three rings one inside the other (wave 184).
 */
const tiny = params?.get('tiny') ?? undefined;

export function buildTree(): NavNode {
  if (big)
    return distributor(
      'root',
      'Test',
      Array.from({ length: BIG_AREAS }, (_, g) =>
        areaNode(
          PAGES,
          `g${g + 1}`,
          `Area ${g + 1}`,
          Array.from({ length: BIG_PER_AREA }, (_, j) => bigId(g * BIG_PER_AREA + j)),
        ),
      ),
    );
  if (tiny === 'pages')
    return distributor('root', 'Test', [areaNode(PAGES, 'a', 'Alpha', ['a1', 'a2'])]);
  if (tiny === 'areas')
    return distributor('root', 'Test', [
      areaNode(PAGES, 'a', 'Alpha', ['a1']),
      areaNode(PAGES, 'b', 'Beta', ['b1']),
    ]);
  if (tiny === 'flat')
    return distributor(
      'root',
      'Test',
      ['a1', 'a2', 'a3'].map((id) => ({ id, name: PAGES[id]?.name ?? id, page: id })),
    );
  if (tiny === 'boxfirst') {
    const c = areaNode(PAGES, 'c', 'Gamma', ['c1', 'c2', 'c3']).children ?? [];
    const box = { ...areaNode(PAGES, 'box', 'Box', ['x1', 'x2', 'x3']), id: 'c/box' };
    return distributor('root', 'Test', [
      distributor('c', 'Gamma', [box, ...c]),
      areaNode(PAGES, 'a', 'Alpha', ['a1', 'a2', 'a3', 'a4']),
    ]);
  }
  if (tiny === 'ringareas' || tiny === 'nested')
    return distributor('root', 'Test', [
      areaNode(PAGES, 'a', 'Alpha', ['a1', 'a2', 'a3', 'a4']),
      distributor('c', 'Gamma', [
        distributor('c/box', 'Box', [
          areaNode(PAGES, 'p', 'Pi', ['x1', 'x2']),
          distributor('q', 'Qoppa', [
            ...(areaNode(PAGES, 'q', 'Qoppa', ['x3']).children ?? []),
            ...(tiny === 'nested'
              ? [areaNode(PAGES, 'c/box/deep', 'Deep', ['b1', 'b4', 'c3'])]
              : []),
          ]),
        ]),
        ...(areaNode(PAGES, 'c', 'Gamma', ['c1', 'c2']).children ?? []),
      ]),
    ]);
  if (tiny === 'one') return distributor('root', 'Test', [areaNode(PAGES, 'a', 'Alpha', ['a1'])]);
  const c = areaNode(PAGES, 'c', 'Gamma', ['c1', 'c2', 'c3']).children ?? [];
  const box = { ...areaNode(PAGES, 'box', 'Box', ['x1', 'x2', 'x3']), id: 'c/box' };
  return distributor('root', 'Test', [
    areaNode(PAGES, 'a', 'Alpha', ['a1', 'a2', 'a3', 'a4']),
    areaNode(PAGES, 'b', 'Beta', ['b1', 'b2', 'b3', 'b4']),
    distributor('c', 'Gamma', [...c.slice(0, 2), box, ...c.slice(2)]),
  ]);
}
