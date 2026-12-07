# rad-navi

Wheel navigation („Reibräder“) for React web apps: two coupled wheels (areas below, pages above),
swipe to the neighbouring page, back gesture goes one level back, remembers the last page. The tree of
areas and pages, the page contents, start/jump targets and all texts come from your app; the package
holds no app data.

**Status:** early (0.2.0), not published to npm. Web only (SVG/DOM), not for React Native builds.

## Install

Not on npm; take it by Git tag (it is built on install via `prepare`):

```bash
npm i github:tobiasheinrichfaska/rad-navi#v0.2.0
```

Browser baseline: ES2022 (`Object.hasOwn`, `.at()`) and CSS `color-mix()` for the field colours, i.e. current evergreen browsers (Safari 16.2 or newer).

ESM only. React `^19.2.6` is a peer dependency (react-dom is not needed by the package itself); the shipped `.d.ts` files import from `react`, so a TypeScript app without `skipLibCheck` needs `@types/react` (optional peer, `^19.2.0`) installed; with `skipLibCheck` it can omit it only if it uses no JSX (an app with JSX needs `@types/react` anyway). Node `>=22 <25`.

## Test (in this repo)

```bash
npm install
npm test
npm run typecheck
```

## Usage

```tsx
import { WheelNav, areaNode, distributor } from 'rad-navi';

const pages = { today: { name: 'Today' }, list: { name: 'List' } };
const tree = distributor('root', 'Root', [areaNode(pages, 'home', 'Home', ['today', 'list'])]);

<WheelNav
  tree={tree}
  pages={pages}
  pageFor={(page) => <MyPage id={page} />}
  onOpenChange={(id) => {
    if (id !== null) remember(id); // id: the node id (string); null on mount and on the wheel
  }}
/>;
```

**Hub shortcuts:** each of the two hub gears can point to a page. Tap it to open the page; a hub
with no shortcut and no jump target/extra action takes the page at the contact as its shortcut on the
first tap. Drag it onto
the other hub gear to point it to the page at the contact, onto the small idler gear to remove it. Pass
`shortcutsStorageKey="my-app-shortcuts"` and the package keeps them in localStorage (or take
`shortcuts` / `onShortcutsChange` and store them yourself). A hub that has a jump target or extra
action keeps doing that on a tap (assign by drag or Shift+Enter).

**Remember the last page (optional):** pass `rememberKey="my-app-page"` and the package stores the
last open page (its node id only) in localStorage and reopens it on the next start if the page still
exists in the tree, otherwise on the first page. `startNode` takes precedence; `rememberStorage`
replaces localStorage. Blocked storage is tolerated silently; without a key nothing is stored. Without
the UI: `loadLastNode` / `saveLastNode`.

**Navigate from your code:** pass `navigateTo={{ node, nonce }}` to show a node from outside (a link, a
notification, a search hit). `node` is a node id: a page opens, an area turns the wheel to it, a
container opens its ring. A request acts once per `nonce`, so use a new one each time (a counter, or
`Date.now()`), also for the same node again. An unknown or empty id is ignored. During an open/close
animation the request waits (the last one wins). A page that is open already stays; page to page adds
no history entry, the first open from the wheel adds one like a tap. `force` is reserved for a later
"may I leave?" check and has no effect yet. Without the prop nothing changes.

```tsx
import { useState } from 'react';
import { WheelNav, type NavigateTo, type NavNode } from 'rad-navi';

declare const tree: NavNode;

export function App({ link }: { link?: string }) {
  const [request, setRequest] = useState<NavigateTo | undefined>(
    link ? { node: link, nonce: 0 } : undefined,
  );
  return (
    <>
      <button
        onClick={() => setRequest((r) => ({ node: 'home/today', nonce: (r?.nonce ?? 0) + 1 }))}
      >
        Go to Today
      </button>
      <WheelNav tree={tree} navigateTo={request} />
    </>
  );
}
```

`tree` is a start value only: to show a new tree, remount `WheelNav` with a new `key`.

**Counters on the pieces (optional):** pass `badge={(node) => text}` to show a short text per node (a
count of open items, say) as a small upright pill on the outer rim of its piece, on the page pieces
above and the area pieces below. `undefined` or an empty text shows nothing. The pill shows at most 3
characters (a longer text is cut and ends with `…`); the full text always goes into the piece's screen
reader label, `"Name, 3"` by default, or word it with `texts={{ badged: (name, badge) => … }}`. The pill
is text on a solid contrasting shape (not only colour), takes no taps and does not change what a tap
does. It is left out where its piece is too narrow, or where it would push the name below 9 px; the
label still has it. The function runs on every render of the wheels, also while they turn: keep it
cheap and pure, and let a change of your data re-render `WheelNav` (new props). A function that throws
shows no badge. Planned pieces show it dimmed like their name; the page view (path bar, small wheel,
neighbour buttons) shows none. Without the prop nothing changes.

```tsx
import { WheelNav, type NavNode } from 'rad-navi';

declare const tree: NavNode;
declare const unread: Record<string, number>; // your own state, by node id

export function Navigation() {
  return (
    <WheelNav
      tree={tree}
      badge={(node) => (unread[node.id] ? String(unread[node.id]) : undefined)}
      texts={{ badged: (name, badge) => `${name}, ${badge} new` }}
    />
  );
}
```

**Client-side only:** the first render reads `window` (dark mode, reduced motion, mouse) and, with
`rememberKey`, the storage. There is no SSR hydration support: render `WheelNav` on the client only.
Unmounting it while a page is open leaves one history entry (one extra Back press does nothing).
On a short viewport (a phone in landscape) the upper hub lies above the screen and cannot be tapped or grabbed by touch (the keyboard still reaches it); see the known limitations in CLAUDE.md.
The system Back gesture only has a history entry for open pages: on an inner ring with no page open it leaves the app instead of going one level up (the app's own back, path bar or small wheel, still works).

All props and texts: [`src/ui/props.ts`](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/src/ui/props.ts) (installed: `dist/ui/props.d.ts`). Names of the original German API and their English
equivalents: [docs/api-mapping.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/docs/api-mapping.md). Gestures and look can only be checked on a
device: see [`manual_tests/`](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/manual_tests/README.md).

Bug reports and ideas: [GitHub Issues](https://github.com/tobiasheinrichfaska/rad-navi/issues).

## License

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

This project is licensed under the **GNU Affero General Public License v3.0** (AGPLv3).
You are free to use, modify, and distribute this software under the terms of the AGPLv3.
If you use this software to provide a network service, you must make the full source code
of your modifications available to users of that service.

**Commercial License:** If you wish to use this software in a closed-source or proprietary
product, a commercial license is available. Contact: tobias.a.w.heinrich@gmail.com

See [LICENSE](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/LICENSE) for the full AGPLv3 text.
See [LICENSE_COMMERCIAL.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/LICENSE_COMMERCIAL.md) for commercial licensing terms.
