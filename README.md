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

Only an install by Git ref (tag, branch or commit) is supported: npm runs `prepare` (the build into `dist/`) when it installs a Git dependency, so an archive of the source without `dist/` (the GitHub archive URL of a tag, `git archive`) has no `dist/` and no build runs for it. A tarball made with `npm pack` does have `dist/` (`prepare` runs on `pack` and `publish`). The file modes inside such a tarball follow the umask of the build (`umask 077` gives `dist/` files with mode 600, `umask 022` all 644), so its hash differs between machines; nothing is published and an install by Git tag builds under your own umask. `dist/` is also built when the app installs with `--omit=dev` (npm 10, 11 and 12). **`--ignore-scripts`** (also `ignore-scripts=true` in an `.npmrc`): only npm 10 builds it all the same; npm 11 and 12 install the package without `dist/` and without a warning, and `import 'rad-navi'` then fails with `ERR_MODULE_NOT_FOUND`. Install with `--ignore-scripts=false` there, also with `npm ci` (measured with 10.9.9, 11.21.3 and 12.2.3). Developer note: in a checkout of this repository itself `npm ci` needs the dev dependencies, `npm ci --omit=dev` fails because `prepare` runs `tsc`. npm 10 and 11 need nothing more (npm 11 (11.21.3) warns `1 package has install scripts not yet covered by allowScripts` and lists `rad-navi@0.2.0 (prepare: npm run build)`; `dist/` is built all the same). **npm 12** (checked with 12.2.3) refuses every Git dependency by default (`allow-git=none`, error `EALLOWGIT`: `Fetching packages of type "git" have been disabled`): install with `npm i --allow-git=root github:tobiasheinrichfaska/rad-navi#v0.2.0`, or put `allow-git=root` into the `.npmrc` of the app (`root` allows the Git dependencies named in the app's own `package.json`, `all` those of other packages too). It then warns, with other words than npm 11: `1 package had install scripts blocked because they are not covered by allowScripts` (`rad-navi@0.2.0 (prepare: npm run build)`), yet `dist/` is built all the same (measured on a `git+file` install; the warning's advice to run `npm install-scripts approve` is not needed for the build). **yarn classic** (1.22.22) builds the package only with the long Git URL form, `yarn add git+https://github.com/tobiasheinrichfaska/rad-navi.git#v0.2.0`: the short form `yarn add github:tobiasheinrichfaska/rad-navi#v0.2.0` downloads the codeload tarball, `prepare` does not run, there is no `dist/` and `import` fails. If you tried the short form first, run `yarn cache clean` before the long form (otherwise: `Incorrect hash when fetching from the cache`). **yarn berry** (v4, measured with 4.9.2 and `nodeLinker: node-modules`) needs the package name in front: `yarn add rad-navi@github:tobiasheinrichfaska/rad-navi#v0.2.0` (also `rad-navi@git+https://…`); `prepare` runs and `dist/` is built, but without the name yarn stops with a Usage Error asking for `package-name@range`. Newer yarn 4 releases (measured with 4.19.0) also refuse a Git repository that the project has not approved (`YN0080 … doesn't match any of the patterns in 'approvedGitRepositories'`, the default list is empty): add `approvedGitRepositories: ["https://github.com/tobiasheinrichfaska/**"]` to the app's `.yarnrc.yml`, then the command above works. **bun** (1.4.4) is not supported: it installs the package without `dist/` (`prepare` is blocked); with `trustedDependencies` `prepare` fails (the devDependencies of a Git dependency are not installed). **pnpm 10** refuses a Git install whose `prepare` script builds the package (`ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`): allow it by listing the package under `onlyBuiltDependencies` (in the `pnpm` field of your `package.json`, or in `pnpm-workspace.yaml`, depending on the pnpm 10 version), then install again. pnpm 10.28.0 takes the bare name `rad-navi`; pnpm 10.34.10 takes only the full key of the resolved package that its error message prints, for the `github:` form `"rad-navi@https://codeload.github.com/tobiasheinrichfaska/rad-navi/tar.gz/<commit sha>"` (it holds the commit of the tag, so change it with every tag switch). **pnpm 12** calls the setting `allowBuilds` (`"<that key>": true`) and also wants the full key.

### Requirements

- **Browser:** ES2022 (`Object.hasOwn`, `.at()`) and CSS `color-mix()` for the field colours, i.e. current evergreen browsers (Safari 16.2 or newer). That also covers `matchMedia(...).addEventListener('change', …)` (Safari 14 and newer), which the colour scheme, reduced motion and mouse detection use.
- **Node:** `>=22 <25` (for the build on install by Git tag).
- **React:** `^19.2.6` is a peer dependency (react-dom is not needed by the package itself; unreleased: `v0.2.0` listed `react-dom` as a second peer, `main` does not). React must occur only once in the dependency tree of your app (in a monorepo or with hoisting make sure the package resolves the same `react` as your app), otherwise hooks fail with "Invalid hook call".
- **TypeScript:** the shipped `.d.ts` files import from `react`, so install `@types/react` (optional peer, `^19.2.0`; the optional peer is unreleased, `v0.2.0` did not list it) or set `skipLibCheck: true`, even if you only use the logic helpers: `dist/index.d.ts` re-exports the UI types, which import from `react` (TS7016 otherwise). With `skipLibCheck`, `@types/react` can be omitted only if the app uses no JSX (an app with JSX needs `@types/react` anyway).
- **ESM only:** the `exports` map has only the `import` condition (besides `types`), no `require` or `default`, so `require('rad-navi')` from CommonJS makes Node report `ERR_PACKAGE_PATH_NOT_EXPORTED`. Use `import`. A test runner that loads CommonJS by default needs ESM mode: Jest needs `NODE_OPTIONS=--experimental-vm-modules` and ESM test files (`.mjs` or `"type": "module"`), or use a runner with native ESM such as vitest; with Jest 30's default (Babel, CommonJS) the message is only `Cannot find module 'rad-navi'`, not `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- **Only the main export is public:** the `exports` map lists only `.`, so deep imports such as `rad-navi/dist/logic/tree.js` fail with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Import everything from `rad-navi`.

### Release state

`v0.2.0` is the last tag and what the line above installs. `main` is ahead of it:
everything marked **(unreleased)** below, and the list under "Changes on main", is only on `main` and comes with the next
tag (Tobias sets the tags; until then it is not installable by tag, only as
`github:tobiasheinrichfaska/rad-navi` for the branch head).

**Known problem of `v0.2.0`:** the build on install (`prepare`) fails when the directory it runs in has
spaces or umlauts in its path (`ENOENT` with `%20` in the path). That is the place where npm clones or caches
the Git dependency (for example below a Windows profile name with a space), or a checkout of this repository;
the path of your app itself does not matter (measured). Fixed on `main` and with the next tag.

### Changes on main since v0.2.0 (unreleased)

- New props: `navigateTo`, `canLeave`, `badge`, `keyboardEscape`, `keyboardArrows`; a `startNode` that
  is a page deeper in the tree (a ring in a ring) now opens there.
- Mouse wheel: Ctrl/Meta+wheel (browser zoom) and a sideways swipe or Shift+wheel are left to the
  browser and the page, a 120 px notch is exactly one page (an event of 100 px or more drops its leftover, before, 120 px left 20 px), an event in page mode is one page at most (before, no limit: `wheelSteps(0, 1, 2)` gave 8 pages and a delta of 3 gave 24), one event turns at most 100 pages (before, no limit: `wheelSteps(0, 1e6, 0)` gave 10000), touchpad deltas add up (`restAfter`), and a non-finite input no longer poisons the leftover (`wheelSteps(0, NaN, 0)` is `{ steps: 0, rest: 0 }`, before `{ steps: NaN, rest: NaN }`; `wheelSteps(NaN, 10, 0)` is `{ steps: 0, rest: 10 }`, before `steps` was `NaN`).
- Back gesture: **every view open inside a page (`useInnerLevel`, `registerLevel`) now has a history entry of its
  own**, added when it opens, so a page with a list and a chat in it has three
  entries, not one. A view closed in your app leaves its entry for the next one that opens at the same address; all go when the page closes. In `v0.2.0` the page's one entry was added again after each Back that had closed a view, and
  Chromium's Back button then left the app at the next press unless the user had touched the page in between
  (measured with the button in Chromium 159). Now every press closes one level. For your app that means: more
  entries (`history.length`), more dead steps when a route change takes the wheel away with a page open (see "Known limits"), and a jump of
  several entries (`history.go(-2)`, the list of the Back button) closes as many levels (views with routes of their own have two
  entries each, yours and ours, so fewer of those). The state of a view's
  entry holds `radNavi: 'page'`, as that of the page does, and `level: 1` (2, 3, … for the views after it); above
  an entry of your app (and without the Navigation API above one of the package's whose state your app has replaced) also
  `radNaviOwn`, the list of the package's entries, which it needs after a reload.
- Back gesture: **these entries now keep the fields that the state of the entry below holds**, which a router puts there. In
  `v0.2.0` they did not: in Next.js (16.5.3) a Back could show the content of a route left before under the address of the
  present one, and React Router's `useBlocker` could not hold a Back onto such an entry.
- Closing a page in the app takes the entries along that a `#fragment` link, your router or an iframe in
  the page has added while the page was open, where the browser has the Navigation API (in `v0.2.0` it went back one entry only, and one Back
  after that did nothing visible).
- Back gesture: when `WheelNav` is hidden with `<Activity mode="hidden">` while a page is open and a
  Back happens meanwhile, showing it again puts the page's history entry back where the browser has
  the Navigation API (in `v0.2.0` the next Back, or closing the page in the app, left the app; an app that replaces the entry's
  state, such as a router, does not get a second entry).
- Hiding `WheelNav` with `<Activity mode="hidden">` while a page opens or closes, or while a wheel
  glides, no longer freezes it: in `v0.2.0` React 19.2 cleaned up the animation frame on hide and nothing
  started it again on show, so the wheel stayed locked while a page opened or closed (no taps). The
  animation now goes on after the show and ends as it would have.
- Hiding `WheelNav` with `<Activity mode="hidden">` and showing it again now takes over a change of
  dark mode, reduced motion or the mouse that happened meanwhile (before, the old value stayed until the
  next change: `useMedia`, `useDark` and `useReducedMotion` read the query again when they subscribe
  again).
- Hiding `WheelNav` with `<Activity mode="hidden">` and showing it again no longer calls `onOpenChange`
  with the same page again (only changes are reported; it still reports the start state once on mount),
  and a page that has been open all along no longer fades in again (the fade-in plays once, when the page
  appears). Hub shortcuts set meanwhile are kept, as in `v0.2.0`.
- `onOpenChange` is called only when the open page changes. In `v0.2.0` an inline function was called again at every render, and
  an app that wrote the address in it could freeze.
- A wheel that is still turning when an inner ring is left (a glide or the run-on of a throw, then the path
  bar at once) no longer turns the ring above: that one stands where it was when the inner ring opened
  (`v0.2.0` had this error).
- Mouse wheel notches add up: each one counts from the page the one before is heading for, however slowly the
  page is drawn (`v0.2.0` did so for 250 ms only, so on a busy page notches were lost). Only another movement
  ends that: after a tap on an area, a turn by hand or a change of the ring the next notch counts from where
  the wheel is then (in `v0.2.0`, within the 250 ms, it did not, so what came in between was lost). The arrow
  keys (new, `keyboardArrows`) count with the notches.
- An app that the browser renders ahead of the visit (prerendering, e.g. by speculation rules) with a page
  open from the start (`rememberKey`, `startNode`): Back, or closing the page in the app, closes the page. In
  `v0.2.0` it left the app, because the browser gives a prerendered page no history entry of its own; the
  package now adds the entry when the visit begins (what the browser's own button still asks for: "Known
  limits", Chromium's Back button). Nor does an app that is rendered ahead and never visited replace the page
  that `rememberKey` has stored: the page open from the start is stored when the visit begins (in `v0.2.0` at
  once).
- Several views open inside a page (`useInnerLevel`) close in the order of their opening, the last one first;
  of views that open in one update the inner one closes first, and of two side by side the later one in the
  page. What an `<Activity>` hid together keeps its order when it is shown again, also inside a panel that
  opens with it (in `v0.2.0` the outer view often closed first then, and took the inner one with it). What
  stays: "Known limits", views inside a page.
- The mouse button or finger that holds a piece or a hub while the keyboard opens a ring (Enter on a container)
  no longer acts on it when it is lifted (in `v0.2.0` it opened a page of the ring that was left, or gave the
  hub another shortcut).
- A hub that is held when the browser leaves the document and later brings it back as it was (its back/forward
  cache) is let go: in `v0.2.0` every notch of the mouse wheel after that was lost until the pointer moved.
- `onStep` and `onPage` are the functions of your newest render, as `onOpenChange` always was: in `v0.2.0` a
  tap called those of the render of the tap, so `onPage={(p) => setRecent([...recent, p])}` lost what had
  changed during the 260 ms in which a page opens.
- The page piece at the contact point (where the two wheels meet) is marked `aria-current="true"` for screen readers (nothing else
  changes in look or behaviour).
- Mouse wheel on the middle line of a wheel (6 px to each side), where nothing turns: the event is left to
  the page (`v0.2.0` cancelled every event over a wheel). Small touchpad deltas that only add up are
  taken, as before, so the page behind does not scroll along.
- A long unbreakable page name no longer breaks the layout: the placeholder card wraps it (in `v0.2.0` it
  ran out of the card and the window; the swipe worked) and each entry
  of the path bar is cut with an ellipsis at the bar's width (its accessible name stays the full name).
- The two hubs now have different accessible names: `WheelTexts.shortcutFor(name, hub)` and
  `shortcutAssign(name, hub)` get `'lower'` or `'upper'` as an optional second argument, and
  `shortcutEmpty` may be a function `(hub) => string` (a plain string, as before, labels both alike);
  the defaults read `Shortcut to Name (lower hub)`. A text of your own that ignores the argument keeps
  labelling both hubs alike.
- A second tap on a hub within 500 ms of the tap that assigned its shortcut is ignored (a double tap
  assigned and then opened the page).
- Open pages: the page scroller stops scroll chaining (`overscroll-behavior: contain`: scrolling to
  its end no longer scrolls the app behind), the placeholder of a page without app content does the
  same. Measured in Chromium 159 and WebKit 27.2, in Chromium 112 and 127 only for a page that overflows: there
  the app behind the placeholder or behind a page shorter than the screen scrolls along (according to MDN those
  are contained from Chrome 144 and Firefox 150 on; Firefox itself could not be measured, its automated wheel
  events ignore the property). The page swipe area claims the horizontal pan (`touch-action: pan-y pinch-zoom`) so a
  full Chromium no longer takes a rightward swipe for its history swipe and closes the page. While the page is zoomed in
  with two fingers, a swipe does not change it and its scrolling is not stopped (a finger moves it up and down); not in an
  iframe, where the browser does not tell the zoom. The
  wheel's size is measured before the first paint (no flash of the wrong size).
- `npm run build` removes `dist/` first, so no file of a renamed source stays behind.
- Pen: only the tip (button 0) taps a piece or grabs a hub or wheel; the barrel button, the eraser
  and the middle button are no tap or grab (like the mouse right click).
- Optional fields of the public types (`NavNode`, `PageInfo`, `HubShortcuts`, `Route`, `Plan`, the
  props of `Ring`, `Frame`, `MiniWheel`, `GearTrain`) accept an explicit `undefined` under
  `exactOptionalPropertyTypes`; the optional text fields (strings and functions) of `WheelTexts` are excluded.
  The other way round, what the package hands to you has that `| undefined` too (`onShortcutsChange` gives a
  `HubShortcuts`, a `NavNode` has `children`): with that compiler option a type of your own that takes it needs
  `top?: string | undefined` instead of `top?: string`, or it no longer compiles (TS2379, TS2375).
- A page id such as `constructor` or `toString` shows the node's own name (own-property lookup in the
  page table, no inherited `Object.prototype` member).
- At most 100 pages per wheel event (a very large delta no longer spins the wheel for ages).
- `tree` is a start value only (a later new `tree` prop is ignored; remount with a new `key`).
- Back gesture: `#fragment` links inside an open page no longer close it; the page's history entry is
  found through the Navigation API and reused after a reload.
- The frame around the wheels and an open page is now `role="region"` (labelled `texts.navigation`),
  no longer `role="dialog"`: it is not a modal dialog (the page behind stays reachable and the back
  gesture, not a focus trap, leaves it). App tests or selectors that look for `role=dialog` need
  `role=region` (`getByRole('region', { name: 'Navigation' })`). The last entry of the path carries
  `aria-current` (`page` on an open page, `location` on the wheels; `Frame` prop `current`).
- `cleanBadge` (behind the `badge` prop) is one pipeline, shared by `clipBadge` and the pill's width:
  what draws nothing is dropped (the definition is in the section "Counters on the pieces" below). A
  text of only such characters is no badge and a run of them does not use up the length limit. The
  minus of an `ar`/`fa`/`he` number stays visible. A character keeps at most 4 combining marks and 12
  code points; at most 64 code points are kept, cut between characters; the result is cleaned until
  it stays the same, at most three more times (`cleanBadge` of its own result changes nothing for
  everyday texts; artificial ones, e.g. runs of Hangul initial consonants or broken emoji sequences, can
  change again).
  Spaces at the ends are trimmed, also inside the first or last character. Without `Intl.Segmenter`
  the stand-in counts Devanagari, Thai and Hangul finer (no conjuncts, no initial consonant runs);
  everyday texts, emoji, flags and the Arabic number signs are the same.
- `cleanShortcuts` / `parseShortcuts` read own properties only: an inherited `top` / `bottom` is no
  shortcut.
- `WheelTexts.badged` (optional label of a piece with a badge, `Name, 7`) and `DEFAULT_TEXTS` typed as
  `Required<WheelTexts>`; hooks and types `useNavigateTo`, `NavigateTo`, `useKeyboardNav`,
  `KeyboardNav` exported (they back the props `navigateTo` and `keyboardEscape` / `keyboardArrows`).
- The two neighbour buttons next to an open page now say their direction to a screen reader:
  `WheelTexts.neighbour(name, direction)` gets `'previous'` or `'next'` as a second argument and the
  default reads `Previous page: Name` / `Next page: Name` (before: `Next to: Name` for both). A text of
  your own that ignores the argument keeps labelling both alike. The name is the one of the page table
  (`pages[...].name`), without one the tree's; the rings and the path bar always show the tree's.
- Hub shortcuts are announced: `WheelTexts.shortcutAssigned(name)` / `shortcutRemovedFrom(hub)`
  (`'lower'`/`'upper'`; or the fixed `shortcutRemoved`; optional, English defaults) go to the top
  bar's `role="status"` region for a few seconds (they replace the app's `status` line meanwhile) when
  a hub gets or loses its shortcut. An empty text switches that announcement off (the app's `status`
  stays). The same text twice in a row alternates an invisible no-break space so a screen reader reads
  it again. When the announcement ends the app's `status` returns and may be read once more.
- Hub keys: Enter, Space, Shift+Enter, Delete and Backspace are ignored with Ctrl, Alt or Meta down
  (Alt+Backspace is the browser's, not "remove the shortcut"). Delete and Backspace remove a
  shortcut only on a hub in keyboard use (Tab to it, or Enter, Space or Shift+Enter on it): a hub
  that a mouse click or a tap left focused ignores them until a key (not Delete/Backspace) is
  pressed on it (any other key counts, also an arrow key: after a mouse-set shortcut ArrowDown, then
  Backspace removes it), and a mouse click on a hub ends its keyboard use again, so a habitual
  Backspace after a tap does not remove the shortcut (no confirmation exists); only an accepted
  primary press ends keyboard use (a right click or a Ctrl+click on the hub does not). A pure
  Shift, AltGraph or CapsLock press and any combination with Ctrl, Alt or Meta (Ctrl+C, Cmd+R) are
  not keyboard use. A mouse press with Ctrl held (Ctrl+click, a secondary click on macOS) is neither
  a tap nor a grab, on a hub as on the wheels.
- Hub shortcuts in storage (`useShortcuts`, behind `shortcutsStorageKey`): a change is merged per
  hub into what is stored, so two browser tabs do not overwrite each other's hub; when the stored
  value is missing, unreadable or of another version, the merge starts from the tab's own state, so
  the other hub is kept (also after a change that could not be stored, storage full). A `shortcutsStorageKey` that changes at run time loads that key, or goes
  back to the `shortcuts` start value (or empty) when it holds nothing; the same when the key goes
  away (`undefined`); `onShortcutsChange` is not called for that reset nor for the load on mount, so
  an app that mirrors the shortcuts through the callback can diverge. With an app-given `shortcuts`
  value nothing is merged or loaded (the app owns it), and a later change or removal of the key
  discards what the session changed (`shortcuts` is a start value only). There is no `storage` event
  listener: a hub cleared in another tab comes back with this tab's next change.
- Cursors: pieces and hubs show the pointer cursor, the wheel screen the `grabbing` cursor while a
  hub gear is carried. The pointer cursor of a hub covers only the drawn gear disc, which is not
  always the tap and grab zone (measured at 390×700): the lower hub's disc is about 19 px, its zone
  about 32 px (the zone is larger, the cursor ends short of it); an occupied upper hub's disc is
  about 50 px and its zone about 48.5 px (the cursor reaches about 1.5 px beyond the zone,
  negligible); an empty upper hub draws no disc (its cursor stays the default although a tap still
  assigns).
- Keys: a held Enter/Space on a hub or a piece acts once (no repeat); Esc is only held back by an open
  popover that Esc closes (`auto`, `hint`), not by `popover="manual"`; a neighbour step onto a
  container opens its ring and Esc comes back standing on that container.
- `WheelTexts.jumpToTargetNamed` (optional): the lower hub that jumps shows the target's name, so its
  label now contains it (`Jump to the suggested page: Name`; before: `Jump to the suggested page`,
  which did not contain the visible text). An app that sets only `jumpToTarget` gets
  `<its text>: Name`. A `texts` value that is `undefined` now keeps the default.
- Keyboard focus: the two neighbour buttons beside an open page now show a focus contour on keyboard
  focus (`:focus-visible` only, never after a tap). Keys inside a shadow root keep their field (the
  window only sees the host, so the composed path is read), and focus inside an open
  `popover="manual"` holds neither Esc nor the arrows back (as outside it).
- `canLeave` (new) and `<Activity mode="hidden">`: hiding and showing `WheelNav` does not throw away an open
  question; its answer is honoured, also one that comes while hidden (applied at the show, before it a
  `navigateTo` made while hidden runs: `force` drops that answer, without `force` the app is asked anew
  about the page that is still open).
- `canLeave`: a `force` request that leaves the page also ends the wait for a still open question,
  so Esc, the small wheel or back on the new page are asked at once.
- `Frame` takes a `rootRef` prop (no markup of its own); the `role="status"` element is always in the
  page, empty without `status` (a live region must exist before it has content).
- Missing browser APIs: opening a page no longer crashes without `Element.prototype.animate` (the page
  just appears, no fade), and `WheelNav` mounts without `ResizeObserver` (its size is read at mount
  and when the view type changes, not followed on later resizes).
- Test stubs of `window.matchMedia` (dark mode, reduced motion and the mouse query use it): a stub that
  returns nothing (a bare `vi.fn()` or `jest.fn()`) or a list without `addEventListener` (the classic
  Jest stub with only `addListener`, `removeListener` and `dispatchEvent`) no longer throws a
  `TypeError`; it counts as "does not match" (light, motion on, no mouse) and nothing is subscribed.
  A stub that returns `matches: true` is honoured at mount, but it never reports a change, because
  the package does not call `addListener`. A real `matchMedia` behaves as before.
- In tests of your app go back with `history.back()`: a `popstate` that a script dispatches (`fireEvent.popState`) does nothing
  any more (in `v0.2.0` it closed the page).
- Keyboard focus: a ring piece that the keyboard focuses (`:focus-visible`, so Tab, not a click or a
  tap) while its name lies outside the wheel area, where no focus contour could be seen, or while the
  wheel is still turning, turns the wheel until it shows at the contact (a glide of 200 ms, with reduced
  motion a jump; nothing turns while a page opens or closes, while a finger or the mouse holds a wheel or
  a hub, or when the window only gets the focus back). Tab through the pieces therefore also moves the page at the contact,
  which is the page a hub assigns. `RingPiece` has an optional `reveal` callback for a `Ring` used
  on its own.
- Names and hub labels are sized by an estimate of their real width: CJK and fullwidth characters
  count about 1 em, emoji, flags and keycaps 1.25 em, `M` and `W` more than the average letter, Latin
  capitals 0.78 (`E F J L` on their own stay at the average 0.58), digits 0.68 (`1` 0.57), `%` and `@` about 1, the dashes (em dash and horizontal bar 1.02)
  and the ellipsis 1.02, wide symbols and operators (`+ = & # $` ...) 0.6 to 1.8 (per mille 1.4, per ten thousand 1.8), Cyrillic, Greek, Indic
  scripts, Khmer and Mongolian by their own widths, `i`, `l`, `t`, `f`, `r` and narrow punctuation
  less, zero-width characters nothing (before, every character was 0.58 em wide, so such names ran
  out of their piece). `fitLabel` cuts a hub label between characters, never inside a flag, a joined
  emoji or a letter with its marks.
- `areaColor(index, count?)` takes the number of areas as an optional second argument: with 10, 19,
  28 ... areas the last one no longer has the colour of the first, which it touches where the ring
  closes: it takes a green that is clearly apart from both neighbours (`colorOf` passes it; every
  other colour is unchanged).
- `areaNode` throws on a page id that is listed twice in one area (`Duplicate page "x" in area "a"`);
  `v0.2.0` built two nodes with the same node id `<area>/<page>`. A page in several areas is still
  fine (one node per area).
- Hub shortcuts are checked per hub: `cleanShortcuts` and `parseShortcuts` leave out only the hub whose
  id is invalid (not a string, empty, over 300 characters) and keep the other
  (`cleanShortcuts({ top: 'a', bottom: 123 })` is `{ top: 'a' }`; `v0.2.0` gave `{}`); a wrong type, an
  unknown field, another version or a text that is no JSON still give `{}`. `assign` with an id over
  300 characters clears the hub (`v0.2.0` stored it; an empty id cleared it already).
- Types of exported hooks and defaults: `useGrip().onPointerCancel` takes the `PointerEvent` (`v0.2.0`:
  no argument) and only the holding pointer's cancel ends the grip; `useGrip()` also returns
  `onLostPointerCapture` and `release`; `useRingPath` returns `goTo`; `DEFAULT_TEXTS.shortcutEmpty` is
  now a function `(hub?) => string` (type `string | ((hub?) => string)`), so code that reads it as a string
  no longer type-checks. Peer dependencies: `react-dom` is no longer a peer, `@types/react` is an
  optional peer (`^19.2.0`).
- Exported logic functions check their input: `swipe(dx, dy, ms)` gives 0 for a non-finite value or
  `ms < 0` (`swipe(-100, 0, -5)` was 1); `momentum` gives the turn unchanged and speed 0 for a
  non-finite speed, `ms` or `stop`, a negative `ms` counts as 0 (it overflowed to `Infinity` or `NaN` below
  about -177000 ms), and a `friction` that is non-finite or `<= 1e-9` glides the straight
  distance and stops (no `NaN`); `turnFor(i, n, turn)` with `n <= 0` gives 0 (was `NaN`); `neighbour`
  finds the page by its `id`, not by object identity (a tree built again works); `gearPath(teeth, root, tip)` gives `''` unless `teeth` is a whole number from 1 to 1000 (`v0.2.0`: `Infinity` threw `RangeError: Invalid array length` after about half a minute on one machine, `0`, negative and `NaN` gave `'Z'`); `saveLastNode` does not store an id over 300 characters (`v0.2.0` stored it, `loadLastNode` never read it back); `loadLastNode` returns only a non-empty string (`v0.2.0` returned any truthy value with a `length` of at most 300 that a non-conforming storage gave, an object or an array, and called `isValid` with it); `fontSizeForRay` never returns a negative size (`v0.2.0`: a ray shorter than 12 px gave one).
- `jumpTarget` is called during every render of `WheelNav` (`v0.2.0`: once on mount, by a
  `setInterval` every 60 s and at every tap on the lower hub), and a 60 s tick still renders to pick up a target that changed without any
  other render. Keep it cheap and pure.
- Hub drag over the idler gear: the 13 px hint "Remove shortcut" is drawn in a lighter red (`#ff7b72`) in
  dark mode (it was `#d1242f`, 3.61:1 on the dark ground, now 7.51:1); light mode, the red tint, ring
  and × are unchanged. No API change.
- Smaller fixes (labels, `fitLabel`, `areaNode` rejects an empty page id, build with paths that have
  spaces) and new exports (route, leave, badge, key and wheel helpers, see `docs/api-mapping.md`).

## Test (in this repo)

Development setup, code style and what to run before a pull request: [CONTRIBUTING.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/CONTRIBUTING.md).

```bash
npm ci
npm test            # unit and render tests (vitest)
npm run typecheck
npm run format:check
npm run build       # what a Git-tag install runs (`prepare`), into dist/
npm run e2e         # browser tests in Chromium (Playwright; `npx playwright install chromium` once)
```

The browser tests bundle React's development build by default (on purpose: only it reports duplicate
keys and bad props, and every test fails on a console error or warning).
`RAD_NAVI_E2E_NODE_ENV=production npm run e2e` runs the same tests against the minified production
build; CI runs the default, the weekly check and local runs before a release run both.

## Usage

```tsx
import { WheelNav, areaNode, distributor } from 'rad-navi';

// your own page component and storage of the last page, stand-ins here
function MyPage({ id }: { id: string }) {
  return <p>Page {id}</p>;
}
const remember = (id: string) => localStorage.setItem('last-page', id);

const pages = { today: { name: 'Today' }, list: { name: 'List' } };
const tree = distributor('root', 'Root', [areaNode(pages, 'home', 'Home', ['today', 'list'])]);

export function App() {
  return (
    <WheelNav
      tree={tree}
      pages={pages}
      pageFor={(page) => <MyPage id={page} />}
      onOpenChange={(id) => {
        if (id !== null) remember(id); // the open page's node id; null while the wheel shows
      }}
    />
  );
}

export default App; // the Vite react-ts template imports `import App from './App.tsx'`
```

`WheelNav` fills the whole viewport (`position: fixed; inset: 0`, with safe-area padding), so
mount it as the app's top-level view, not inside a box of a given size. An ancestor with e.g. `transform` (also the individual `translate`, `scale` and `rotate`), `will-change: transform`, `contain: layout`, `paint`, `strict` or `content`, `content-visibility: auto`, `filter`, `backdrop-filter` or `perspective`, in older browsers also `container-type: size` or `inline-size` (before Chrome 129, Firefox 133 and Safari 18.4 according to MDN; measured: yes in Chromium 112 and 127, no in Chromium 159, Firefox 159 and WebKit 27.2), becomes the containing block of a `position: fixed` element (the list is not complete), so the wheel would fill that ancestor instead of the viewport (with a height of 0 it is invisible, and nothing is logged): keep such styles off every ancestor of `WheelNav`. `pageFor` returns the real
content of a page; without it (or when it returns nothing for a page) a placeholder card with the
page's name shows. A page that loads later (`React.lazy`) needs a `<Suspense>` of its own in what `pageFor`
returns: without it the fallback of a `<Suspense>` further up replaces the whole navigation until the page is
there (with no `<Suspense>` at all the last frame of the opening stays, a blank coloured piece, and ignores taps
until then; with reduced motion the wheel stays and looks as before, but still takes taps, also where another
page stands by now than the one drawn there: `onPage` fires for each, and the last one is the page that
opens), and until then the page has no history entry, so the system's Back leaves the app.

**Node ids.** The tree runs root, then areas, then pages. `distributor(id, name, children)` makes the
root (or any distributing node), `areaNode(pages, id, name, pageIds)` an area with its pages. Every
node has an id that is unique in the tree: the id you give to an area or the root (`'home'`), and
`<area id>/<page id>` for a page (`'home/today'`, built by `areaNode`; a page that stands in several
areas has one node per area). The page id (`'today'`, the key in `pages`) is what `pageFor` gets; the
node id is what `onOpenChange`, `startNode`, `navigateTo` and the entries of `shortcuts` use, and what
`jumpTarget` returns; `startArea` takes the id of an area. `rememberKey` is not a node id but the key
in the storage, under which the package keeps only the node id of the open page.

Callbacks of the app are the app's responsibility and must not throw; what happens when one does
(checked in Chromium, e2e `callback-throws`; there is no error boundary inside the package):

- `onOpenChange`, `pageFor` (also the page component it returns, while it renders) and `jumpTarget` run
  while React renders or in an effect: a throw removes the whole `WheelNav` tree. An error boundary of
  your app above `WheelNav` catches it. When it happens while a page opens, no history entry is left
  behind; when a page is open already (a neighbour page, the way back in the app: Esc, the small wheel, the
  path bar; any later render), its entry stays (and those of the views in it), as after an unmount with a page
  open (see "Known limits").
  The system's Back without `canLeave` has taken the entry away already, so none stays.
- `onStep` and `onPage` run where the step happens. In the event handler of a gesture (a swipe, Back,
  the neighbour buttons, a tap with reduced motion) and in the animation frame that ends the opening
  animation of a tap or of a `navigateTo` to a page of the ring shown, the navigation goes on and the
  page opens, but a throw in `onStep` skips the `onPage` that follows it in the same step, and the
  error goes to the console / `window.onerror` (after a late "yes" of an async `canLeave` it is an
  unhandled rejection; the page closes all the same). From a `navigateTo` that replaces the open page or
  changes the ring, from any `navigateTo` with reduced motion (no opening animation) and from the start
  request on the first render they run in an effect: a throw removes the whole `WheelNav` tree, like one
  from `onOpenChange`. So does one after a "yes" of `canLeave` that came while `WheelNav` was hidden with
  `<Activity mode="hidden">`: that answer is applied in an effect at the show.
- `onShortcutsChange` runs after the shortcut is set and stored: the storage is written and the hub
  works, only the error reaches the console.
- `canLeave` that throws, or returns a promise that rejects, counts as "no": the page stays, and no
  unhandled rejection is raised.
- The `back` callback of an inner level (`useInnerLevel`, `registerLevel`) runs in the system Back
  handler and must not throw: if it throws, the error goes to the console, and the view and the page stay
  open. An entry in the history stays with them, so the next Back runs the callback again and does not leave the
  app.

**Hub shortcuts:** each of the two hub gears can point to a page. Tap it to open the page; a hub
with no shortcut and no old action (below) takes the page at the contact (the page piece where the
two wheels meet) as its shortcut on the first tap. Drag it onto the other hub gear to point it to
the page at the contact, onto the small idler gear (the gear of the train between the two hub gears,
which is no hub) to remove it. Pass
`shortcutsStorageKey="my-app-shortcuts"` and the package keeps them in localStorage (or take
`shortcuts` / `onShortcutsChange` and store them yourself). A hub that has an old action keeps doing that on a tap (assign by drag or Shift+Enter). The lower hub has one when `extraAction` is given or the `jumpTarget` is a page of the level shown; the upper hub only when `jumpTarget` and `extraAction` are both given. A `jumpTarget` that is not on the level shown does not protect the lower hub: it falls back to `extraAction`, and without one it assigns. A shortcut only resolves on the
ring level that is shown: on another level (e.g. the inner ring of a container) a hub whose shortcut
is not found assigns the page at the contact there on a tap and so silently replaces the stored shortcut
of the other level (one stored page per hub, not per level; a drag onto a hub does the same). Known and
kept as is; an app with nested trees can give the lower hub an `extraAction` (or the upper hub a `jumpTarget` and an `extraAction`), so that a tap
runs that instead of assigning.

**Mouse wheel:** with a mouse (or a touchpad) the scroll wheel turns the wheel under the pointer, or
the gear where one shows behind the wheels (there one notch is two pages: the gear turns by one page
width, the wheels twice as far). On a wheel one notch is one page: a single event of 100 px or more
counts its whole pages and drops the leftover (a 120 px notch is 1 page, 300 px are 3, at most 100 per
event; a Firefox notch of 3 lines is 1 page), smaller touchpad deltas add up until they reach a page,
and a pause of 400 ms starts a fresh count (`restAfter`); an event in page mode, `deltaMode` 2, is one
page at most; the pointer's side of the middle line sets the direction. The event is cancelled
(`preventDefault`) whenever the wheel under the pointer takes it: when it turns and also when it only
adds to the leftover of a touchpad's small deltas (so the page behind does not scroll along with an
event that turns nothing yet). It is left alone, so the page may scroll or zoom, when it is
Ctrl/Meta+wheel, Shift+wheel or a mostly sideways swipe, on the middle line, outside the wheel view
(on the path bar) and on an open page, and also while an open/close animation runs or a
finger, the mouse or a carried hub gear holds a wheel (such an event is dropped early, it neither
turns nor is cancelled). The free area beside the wheels and gears belongs to the wheel view: there the
wheel of that height turns, as it does for a finger (above the point where the wheels touch the upper one,
below it the lower one).

**Remember the last page (optional):** pass `rememberKey="my-app-page"` and the package stores the
last open page (its node id only) in localStorage and reopens it on the next start if the page still
exists in the tree; otherwise no page is open and the wheel stands on the middle page of the first area
(or of `startArea`). `startNode` takes precedence (a page of the top ring or a deeper one, unreleased: a ring in a ring; a
container of the top ring opens no page, the wheel only turns to it); only
pages of the top ring are stored and reopened. `rememberStorage` replaces localStorage for this
remembered page only (the shortcuts use `shortcutsStorageKey`, i.e. localStorage, or your own store). Blocked storage is tolerated silently; without a key nothing is stored. Without
the UI: `loadLastNode` / `saveLastNode`.

**Navigate from your code (optional, unreleased):** pass `navigateTo={{ node, nonce }}` to show a node from outside (a link, a
notification, a search hit). `node` is a node id: a page opens, an area turns the wheel to it, a
container opens its ring. A request acts when its `nonce` differs from the last one taken, so use a new one each time (a counter, or
`Date.now()`), also for the same node again; the same `nonce` twice in a row acts once, a `nonce` that comes back after others (A, B, A) is a new request and runs like any other (also through `canLeave`). An unknown or empty id is ignored and does not push out a valid request that is still waiting. During an open/close
animation, and while a finger or the mouse holds a wheel, a gear or a hub, the request waits (the last
one wins; also when that gesture itself opens a page, the request is carried out after it). One that is there on the first render is the start itself (told by its `nonce`, so a later request with another nonce is a new one, also when the first effects only run at the first show of a hidden `<Activity>`): it wins over `startNode` and
the remembered page, and no other page is open or stored for a moment first. For a request on the first
render `onStep`/`onPage` fire once only when a page is requested (a container fires `onStep`; the root or an area of the top ring fires neither, only `onOpenChange` with `null`; an area inside a container's ring fires `onStep` like the container), and a valid request that opens no page (the root or an area) opens neither `startNode` nor the remembered page. While a `canLeave`
answer is awaited a request without `force` is dropped like any other way off the page, and its
nonce is used up: send it again with a new one. A page that is open already stays; page to page adds
no history entry, the first open from the wheel adds one like a tap. `force: true` skips the
`canLeave` check (see below) for that request. Without the prop nothing changes.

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

(unreleased) `tree` is a start value only: the first tree is used for everything (the way, the colours, the start
pages, the routes) and a later `tree` prop is ignored, so an app that builds an equal tree on every
render sees nothing change. To show a new tree, remount `WheelNav` with a new `key`.

**Ask before leaving a page (optional, unreleased):** pass `canLeave={(change) => boolean | Promise<boolean>}` to
be asked whenever an open page would be left for something else: the system's back (Android back,
iPhone swipe, the browser's back button), the path bar, the small wheel, a neighbour button or swipe,
and `navigateTo` (unless it says `force: true`). `change` is `{ from, to }`: `from` the open page's
node id, `to` the node that comes next: a page, a container whose ring opens, or the area or root that
`navigateTo` names (their own ids, although the page closes for them). `to` is `null` when the
system's back, Esc (`keyboardEscape`), the path bar or the small wheel goes back to the wheel. Answer
`true` to leave. `false` stays; so does a throw, a rejected promise or any answer other than `true`.
An answer may come later (`Promise<boolean>`, your own dialog); the page stays until then. Not asked:
opening a page from the wheel, turning the wheels, closing a view
inside the page (`useInnerLevel`) or a `navigateTo` that changes nothing. While an answer is awaited
another request to leave is dropped (the first dialog decides), and an answer that arrives after
the page changed (a `force` request) or after the component unmounted is ignored. Hiding `WheelNav` with
`<Activity mode="hidden">` and showing it again does not end an open question (the way did not change):
a second request is still dropped, and its answer counts. An answer that comes while it is hidden is kept
and applied at the show (if the page is still the same one); a hidden wheel does not leave a page by
itself. A `navigateTo` that is made while it is hidden runs at the show before that answer is applied:
with `force` the page changes and the kept answer is dropped; without `force` you are asked again about
the page that is still open (`from` is that page) and the kept answer is dropped, so you see a second
question and must answer it. The wheels are
never locked by the question, but there is **no timeout**: a promise that never settles blocks
leaving, so your dialog must always end. When the system's back has left the page's history entry, the
history goes forward to it again first and then you are asked: after a "no" the address and `history.state` are those of the
page, nothing was added, and Chromium's Back button asks at every press (measured in Chromium 159 with the button itself, also
pressed twice quickly and with `window.confirm()`; if your question is a view of its own (`useInnerLevel`), the Back in between
closes it). Your own `popstate` listeners and your router see both steps.
Without the Navigation API the page gets a new entry instead, with the address and the state of the entry of the wheel.
A question whose open state stands in the address or in `history.state` can vanish with a Back without a call of its `back`:
when it has an entry of its own (`push`, a link) and nobody has touched the page since the Back that opened it, without the
Navigation API also when it is set with `replace`. The promise then stays open and no Back does anything any more, so let an
effect on that state answer `false` once the question has gone (in every browser). Best keep it in the state of React: one in
`history.state` that was answered "no" with its button can also come back later, together with the question of a view.
Not covered: closing the tab
or reloading (`beforeunload` is yours). A multi-step jump (`history.go(-n)`, the browser's
long-press back menu) closes the views it passes without asking; one that goes past the page is asked about,
and a "yes" lands on the entry that was chosen. After a "no" to a jump **past the entry of the wheel** the
page stays with a new entry after the one jumped to (the address shows that entry's url, the
entries after it are gone), and the next press of Chromium's Back button leaves the app without asking, unless the user has
touched the page in between (see "Known limits"). Without the prop nothing changes.

```tsx
import { useState } from 'react';
import { WheelNav, type NavNode } from 'rad-navi';

declare const tree: NavNode;
declare function confirmDiscard(): Promise<boolean>; // your own dialog, ends with yes or no

export function Editor() {
  const [dirty, setDirty] = useState(false);
  return (
    <WheelNav
      tree={tree}
      pageFor={() => <button onClick={() => setDirty(true)}>Edit</button>}
      canLeave={({ from, to }) => {
        if (!dirty) return true; // nothing to lose: leave at once
        console.log(`leaving ${from} for ${to ?? 'the wheel'}`);
        return confirmDiscard().then((yes) => {
          if (yes) setDirty(false);
          return yes;
        });
      }}
    />
  );
}
```

**Counters on the pieces (optional, unreleased):** pass `badge={(node) => text}` to show a short text per node (a
count of open items, say) as a small upright pill on the outer rim of its piece, on the page pieces
above and the area pieces below. `undefined`, an empty text and a text of only characters that draw nothing show nothing. A character (grapheme) that stands for itself and is made only of whitespace, default-ignorable code points (soft hyphen, U+034F, Hangul fillers, zero-width and bidi controls, variation selectors, tag characters), control characters, unassigned code points and noncharacters, private-use code points, lone surrogates, combining marks, U+2800 or the interlinear annotation marks U+FFF9 to U+FFFB draws nothing and is dropped; a run of whitespace becomes one space. Inside a visible character joiners, variation selectors, U+034F, tag characters and up to 4 combining marks stay (emoji sequences, flags, `a` + joiner); control, unassigned, private-use and surrogate code points go even there. Format characters that draw stay (not an exhaustive list: every Cf character that is not default-ignorable, except U+FFF9 to U+FFFB), e.g. the Arabic number signs U+0600 to U+0605, U+06DD, U+0890/U+0891, U+08E2, the Syriac abbreviation mark U+070F and the Kaithi number signs U+110BD/U+110CD. Consecutive format code points inside a visible character collapse to the first (`a` + ZWJ + ZWJ + `b` gives `a` + ZWJ + `b`; tag characters excepted). Icon-font glyphs (private use) are dropped; use real characters or emoji. Spaces between characters count as characters of the pill (`' a b c d'` shows `a …`). The pill shows at most 3
characters (graphemes: a flag or a family emoji counts as one; a longer text is cut and ends with `…`; at most 64 code points are kept, cut between characters, and one character keeps at most 4 combining marks and 12 code points, so a stack of marks cannot grow over the pill); the cleaned text (at most 64 code points) always goes into the piece's screen
reader label, `"Name, 3"` by default; that does not say what is counted, so word it with
`texts={{ badged: (name, badge) => … }}` (as in the example below, `Name, 3 new`). The hubs say the
name of their page only, no badge. The pill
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

**Keyboard (optional, unreleased; two props):** both are off by default; without them no key does
anything here (the back gesture only notices that one was pressed, see "Known limits", Chromium's Back button).

- `keyboardEscape` makes Esc go back like the back gesture: it closes a view open inside the page
  first (`useInnerLevel`), then leaves the open page for the wheel (or an inner ring for the ring above
  it). On the top wheel without a page it does nothing. It goes through `canLeave` like any other way
  off an open page.
- `keyboardArrows` moves through the pages. On an open page Left/Right show the page before or after
  in its area (like the neighbour buttons and the swipe, also asked through `canLeave`); Up/Down stay
  free, they scroll the page. On the wheels Left/Right turn one page back or forward and Up/Down move
  to the area before or after; keys (and mouse wheel notches) in quick succession add up (after any other movement
  a key counts from the page that is at the contact then), and the wheels wrap around. Where
  there is no such page or area nothing happens.

The keys are left alone (not even cancelled) when the key is held, when Ctrl, Meta, Alt or Shift is
down, when somebody handled the event already (`defaultPrevented`), while a page animation or a drag
runs, while the navigation is hidden with `display: none` (as some routers keep a screen that was left; Safari from 17.4 on),
when the focus is in another part of your app outside the navigation, and when it is in
something that uses these keys itself: `input`, `textarea`, `select`, `contenteditable`, `dialog`,
`[aria-modal]`, the roles `dialog`, `listbox`, `menu`, `combobox`, `slider`, `tab`, `tablist`,
`radiogroup`, `toolbar`, `menuitem*`, `switch`, `scrollbar`, a focusable `separator` and a few more
(the full list is the exported `KEY_OWNERS`),
an open `popover` that Esc closes (`auto`, the default, or `hint`; also when the focus sits on the button that opened it: Esc closes the popover and nothing else; an open `popover="manual"`, e.g. a toast, holds neither Esc nor the arrows back, with the focus outside or inside it), a `video`, `audio` or `canvas`, a box that scrolls sideways itself (`overflow-x: auto|scroll` and
wider than it is shown: the keys rest there, just as the swipe to the page beside does), or
something matching the `WheelNav` prop `ownGestureSelector`. A drawer that leaves the focus on the button behind it (seen in
Vaul 1.1.2 and react-modal-sheet 5.7.1) has to take it, or the arrows change that page. The listener is on `window` and is removed on unmount. The directions follow the
order of the tree, not the writing direction (see "Known limits", right-to-left); screen readers in browse
mode keep the arrow keys for themselves. If your app handles Esc itself without `preventDefault`, either
leave `keyboardEscape` off or register your view with `useInnerLevel` so that Esc closes it first.
Focus is not moved by the keys (see the [known limitations in CLAUDE.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/CLAUDE.md)).

```tsx
import { WheelNav, type NavNode } from 'rad-navi';

declare const tree: NavNode;

export function Navigation() {
  return (
    <WheelNav
      tree={tree}
      keyboardEscape
      keyboardArrows
      // Esc and the neighbour keys ask like the back gesture does
      canLeave={({ from, to }) => from !== to}
    />
  );
}
```

### Known limits

- **Names must not be empty.** A page with an empty name gives buttons and labels without a name
  (`" · Alpha"`, `"Shortcut to  (upper hub)"` with two spaces); that is an input error of the app, not a crash.
- **The tree must be a tree.** No node may be its own descendant (a cycle sends the recursive lookups
  into `RangeError: Maximum call stack size exceeded` and `WheelNav` can crash, namely when a lookup reaches the cycle), and node ids must be
  unique. Both are input errors of the app, not handled.
- **Neighbours need an area.** The page beside an open page (neighbour buttons, swipe, Left/Right
  with `keyboardArrows`) is the next or previous page of the same area. A page without an area of its
  own, i.e. a flat tree made only of leaves, or a page in a ring whose children are all leaves, has no
  neighbours: those do nothing there. Group such pages with `areaNode` if they should be swiped through.
- **Client-side only.** The first render reads `window` (dark mode, reduced motion, mouse) and, with
  `rememberKey`, the storage. There is no SSR hydration support: render `WheelNav` on the client only.
  The package has no `'use client'` directive: in the Next.js App Router import it from a client
  component (a file that starts with `'use client'`).
- **Unmounting with a page open** (a route change) leaves its history entry and those of the views that are or were
  open in it (as many extra Back presses do nothing). Close the page first, and change the
  route only when that is over: the package closes the page with a step back, which the browser makes a moment later, and
  that step would undo a route change in the same click or in `onOpenChange(null)`. So wait for its `popstate`
  (tried with React Router 7.18.8, `BrowserRouter` and `createBrowserRouter`, also with a view open):

  ```ts
  // only while a page is open: on the wheel there is no step to wait for
  window.addEventListener('popstate', () => navigate('/other'), { once: true });
  setNav({ node: 'root', nonce: Date.now(), force: true }); // the prop `navigateTo`; without a question of `canLeave`
  ```

- **Chromium's Back button and an untouched page.** The button skips all entries of a document that has added one
  without an input of the user since it was loaded or since the
  last Back, and so leaves the app (measured in Chromium 159 with the button itself, `history.back()` and the
  `goBack()` of test tools do not show it; Android, Firefox and Safari
  were not measured). An input is a mouse button, a tap or a swipe that the page handles, or a key, also in an iframe
  of the page; not Esc, a lone Shift, Ctrl, Alt, Meta or lock key, moving the mouse, scrolling, or an answer to
  `window.confirm()`. Alt+Left skips the entries too when the focus is not in the page. The package avoids adding entries at such a moment; where it cannot, a Back leaves the
  app: with a page open from the start (`startNode`, `rememberKey`, a first `navigateTo`) until the user has
  touched the app once, when the app was opened from another origin, by its address, or prerendered (after a
  click on a link in a page of the same origin, not prerendered, the first Back closes the page), or when it was reloaded on an
  entry that a link or your app has added inside the page; at the
  Back after a "no" of `canLeave` to a jump past the entry of the wheel; and when a Back has closed the page and your app opens
  another one by itself. Nor can it help when your app adds an entry at such a moment, e.g. for the question of `canLeave`
  (`push`): use `replace`. A view that opens, or refuses to close, by the Back itself (a
  question "discard the changes?") gets its entry with the next input (a click in an iframe of the page is none for the
  package: there when the next view opens or closes). A Back before that closes the view opened last all the same, or first
  undoes the last step of a link or of your router inside the page; the page keeps its own entry, to which the history goes
  forward again, as after a "no" of `canLeave`.
- **Views closed in the app and the address.** The entry of a view closed in the app stays for the next one, because a
  step back would undo what your app does in the same click (a route change, `?tab=2`). So a Back can
  land on such an entry; it closes the level opened last all the same. An address or a state
  that your app sets with `replaceState` while a view is open belongs to that view's entry: the Back that
  closes the view brings the old one back. When the view is closed in the app instead, the new one stays, and the next
  view gets an entry of its own, so that the address stays then too (up to 40 entries: the browser keeps about 50); the
  same for a state of your own under the same address, also in a copy of ours (one that differs by a text alone is not
  noticed, because routers renew a key there).
  Once your app itself has added about 50 (one less for each open view) while a page is open, the page's entry is no longer
  among those, and a Back closes the page instead of undoing your last step (in `v0.2.0` it did so after your first).
  An address set with `pushState` is undone by a Back of its own, above
  the views that were open before it (without the Navigation API the first Back closes the page when your app has made two such
  steps on it, or more). When a view below others is closed while such an entry lies between
  them, that Back can come before the one that closes the last view. The steps of an iframe in the page are not visible to
  the package: a Back that lands on a left entry above one closes the page before the iframe goes back.
- **An app that copies `history.state` into its own entries** (`pushState({ ...history.state, … })`, as nuqs does with
  `history: 'push'`) copies the package's marks along. The package tells such an entry from its own by its key,
  without the Navigation API by its address; two cases stay: a **page that opens** while the history stands on such an entry
  (after a reload with `rememberKey` or `startNode`, a step forward, or a route change of yours that copied the state) takes
  it for its own, so the Back that closes the page or a view undoes your step as well;
  and without the Navigation API a copy with the **same address** is taken for ours, so a Back can undo it before it closes the
  view. Leave `radNavi`, `radNaviOwn` and `level` out of what you copy and neither happens.
- **A page entry left in the history** (a reload with a page open and neither `rememberKey` nor `startNode`, or
  `history.forward()` onto the page's entry after the page was closed in the app; also with `rememberKey`
  when the open page was in an inner ring and no top-ring page is stored, because only pages of the top ring
  are remembered (with one stored, the reload opens that earlier page instead and its entry is used), or
  when a `startNode` that is a container, or a first-render `navigateTo` request that shows the wheel, wins
  over the stored page; also, without the Navigation API, when your app, its router or an iframe adds an entry
  while a page is open and the page is then closed in the app, e.g. with Esc: the close goes back only as many entries
  as are its own, off yours, and the page's entry stays): the entry
  with `radNavi: 'page'` in its state is the current one while the wheel shows and no page is open. The first Back press
  then goes to the entry before it and shows the same view (nothing visible); the second leaves the app (with
  entries of views above it at the reload one press more for each of them). A reload on an entry that a link or your app has
  added above that of the page, with the page open again, has the same effect: the first Back closes the page, and two more do
  nothing visible (one more for each entry of a view below yours; Chromium's button leaves the app instead when the page was not
  touched since); with a view open above such an entry the first undoes your step and the second closes the page
  (without the Navigation API the first one does both, and one more does nothing visible). Without the Navigation API, too, when a view
  whose state stands in the address (`?filter=1`) was open at a reload and was closed by a Back since: a form on a route of its own
  whose stages stand in React, over a list opened after that, can then lose two stages at one Back after the next reload, and
  closes (with three stages at the second Back; with two when a view inside it opens with it and was closed in the app). A
  page opened there reuses the entry without a new `pushState`, so the history does not grow. Known, not
  changed (the entry cannot be removed safely); hand-test steps in MT-02 (the additional steps on
  reloading, with and without `rememberKey`, and on forward).
- **Path bar separators are read out.** The `›` between the entries of the path bar is plain text, not
  hidden from screen readers, so a screen reader may read it ("Root › Area › Page"). Not changed on
  purpose: a DOM change after `v0.2.0` is the owner's decision.
- **A page named like its area has the same accessible name as the area piece.** The name of a page piece
  carries its area ("Beet · Alpha"), except when the page has the name of its area (or is that node): then
  the area piece (lower ring: turns the ring) and the page piece (upper ring: opens the page) are two tab
  stops with one name. In a flat tree without areas every page is on both rings under its plain name.
  Not changed (the label is the owner's decision); give areas and pages distinct names.
- **Hiding with `<Activity mode="hidden">`** (React 19.2+) while a page is open: the back-gesture
  listener is removed while hidden, so a Back during that time takes the page's history entry away
  unnoticed (with a view open inside the page, that of the view). When `WheelNav` is shown again the package puts
  the entry back (only if it is missing and the URL is unchanged; that of a view with the next input); `onOpenChange` does not report the same page again then (only a change
  is reported). This needs the Navigation API (Chromium, recent Safari and Firefox): only with it can a missing entry
  be told from an entry whose state the app replaced (a router's `history.replaceState`, which causes
  no second entry). Without it nothing is pushed: after a Back during the hide the next Back or Esc
  can still leave the app. Unmounting or hiding while a page is open is still best done after closing
  the page.
  A transition or a glide that is running at the hide goes on when `WheelNav` is shown again (the
  animation counts from its own start time, so it ends at once and the page opens or closes as the tap
  or key intended). With `rememberKey` the shown wheel writes the same page id to the storage again
  (idempotent). Not repaired: a Back during the hide when the app also changes the history before
  the show, e.g. a router that normalises the url of the entry it landed on with `replaceState`, or an
  app that pushes after the Back and goes back again (the page's entry is cut off): the entry is not
  put back and the next Back or Esc can leave the app.
- **Name width is an estimate, calibrated on two fonts.** The table behind the font size of a name and
  of a hub label was measured with Inter Bold and Liberation Sans Bold (Arial metrics); in both the
  names stay inside their piece. DejaVu Sans Bold, which is what `system-ui` resolves to on some Linux
  systems (the GitHub Ubuntu runner among them), is wider: there a name can run over its piece by up
  to about 9 px per side. Measuring the text in the browser is the robust fix and a candidate for a
  later version. Scripts that were only measured with a fallback font (Indic scripts, Khmer,
  Mongolian) have generous values.
- **Views inside a page (`useInnerLevel`): when the order can be wrong.** A view that is kept in an
  `<Activity>` and shown without being rendered again (its component is a `memo` or a constant element, which the React Compiler makes by
  itself), in
  the same update as a view that stands after it in the page but was rendered before it for the first time:
  the one kept closes first, not the later one; with three or more such views the others can change places,
  too. Render the kept view when it is shown (give it a prop that changes) and the order is right. In
  development only: under `<StrictMode>` the views inside a `<Suspense>` whose content comes back after it
  was suspended again count as opened last, and so do views in a list with `key`s that is put into another order
  (seen with React 19.2.6, not with 19.3.1); and after a Fast Refresh the open views of the file you saved do,
  so the outer one can close first until it is opened again. A view that is mounted anew counts as opened last: do not give
  an open view a `key` that changes with the address.
- **A view with a route of its own** (a link or `push` opens it). Its `back` may be `navigate(-1)` or `history.back()`, or
  `navigate(parent, { replace: true })`. That one leaves a Back that does nothing visible, and after two stages of one view, each
  closed so, one of the next Backs shows the first stage once more; it is the one to take when the view can
  be opened by its address, because a step back then leaves the app. After a `navigate(parent)` without
  `replace` a later Back shows the view once more. A button of the view that goes back is a Back like the user's for the
  package, which calls `back`: one that asks first, or goes to the step before in a form, does so again. So let it close from then on:

  ```tsx
  const sure = useRef(false); // in the component that the route mounts
  useInnerLevel(true, () => (sure.current ? navigate(-1) : setAsks(true)));
  const discard = () => {
    sure.current = true;
    setAsks(false);
    navigate(-1);
  };
  ```

  Or close it with `replace`; then it needs no `sure`. (Tried with React Router 7.18.8 and 8.5.5, TanStack Router, wouter and
  Next.js, with and without the Navigation API.) React Router's `useBlocker` does not fit such a view: `blocker.proceed()`
  repeats one step only, so with `navigate(-1)` its question never lets the user out, and with `replace` the next Back asks
  again (with the Navigation API whatever the answer is). Let `back` ask, as above.

  **Such a view has one entry to give up.** When the user presses Back twice without touching the page in between, the second
  one closes the view altogether and does not call `back`: a question that the first one has opened goes along with the draft,
  and so does a wizard that has gone one stage back. If that matters, keep the view in the state of React. After a
  reload the first of the two may be the one that closes a view over it (a hint that opens with the page). Without the
  Navigation API give it a path of its own (`/form`, not `?form=1`): in a parameter it is not recognised after a
  reload once the address changes inside it.
  With the Navigation API every stage may have a route of its own instead (`push`, and `navigate(-1)` in `back`); without it the
  first Back can then close the page. And when the view **takes the place of another one** (the list goes from the screen as
  the form opens), the package sees as many views as before and gives the new one no entry: the first Back closes it without
  calling `back`, in `v0.2.0` too. Keep the other view open below the new one.

  **When the page opens with such a view in it already,** the first Back, or the view's own button, can go back and forward
  many times before the view closes: up to 43 `popstate` events, under a second, with a closing animation of 300 ms seven seconds.
  So it is after a reload on the second or a later one of such stages, after a link from another route to the page and its view
  at once, and each time a view closes when the app mounts the wheel anew for every address (`key={location.pathname}`: do not
  do that). It happens in Firefox, without the Navigation API, with steps that a script makes (a native shell), and in Chromium
  with a button of the view that goes back; the user's own Back in Chromium takes five at most. With `replace` in `back` it does not, but without the
  Navigation API a view whose stages share one entry (a folder in the address, `?dir=a/b/c`, `back` going one up with
  `replace`) then goes one stage back and stays on that one, Back after Back, until the user touches the page or presses a key
  (in `v0.2.0` it went on, except with TanStack Router). Such a view opened on the page itself closes with all its stages at the
  first Back, in every browser: they share one entry, and the address of the one below is without it (in `v0.2.0` the page closed
  as well).

- **A view of many stages, or one that refuses.** One `useInnerLevel` may stand for a tree of folders or a wizard, its `back`
  going one stage back, and a `back` may leave its view open (a cancelled `confirm()`). In Chromium the user can press Back as
  often as they like. Where nobody tells the user's step from one of a script (Firefox 159, a browser without the Navigation API, a
  native shell that calls `history.back()` for the button of the phone), 22 in a row are right as long as the page gets no touch
  and no key; the next one leaves the app (a "no" of `canLeave` holds a hundred). When a view with a route of its own lies below,
  that one goes with the eighth, without the Navigation API with the third. When the stages have the view's own route, see above.
- **One `WheelNav` per document, one copy of the package.** Two instances (also in two `<Activity>` trees) share the
  history entries (one state, one `popstate` handling each): not supported. A `useInnerLevel` from a second copy (two versions,
  two bundles) is not seen by the wheel: a Back closes the page over it.
- **A browser that refuses a `pushState`.** WebKit throws a `SecurityError` at more than 100 calls of `pushState` and
  `replaceState` in a short time, as far as others report it (not measured here; Chromium 159 and Firefox 159 take 400 without a
  word). The page or the view opens all the same and gets its entry with the next input; a Back before that can leave the app.
  In `v0.2.0` the error took the whole React tree down.
- **React Router's `useBlocker(true)`** (or a function that always answers `true`) loads the document anew when a page of the
  wheel closes (Back, Esc) or a Back closes a view in it, and what the user had not saved is gone (React Router 7.18.8 and 8.5.5,
  `createBrowserRouter`; a view closed in the app does not do it). The router does so after every `history.pushState` that
  is not its own, also without this package. Give `useBlocker` a function that compares the paths, e.g.
  `({ currentLocation: a, nextLocation: b }) => a.pathname !== b.pathname` (checked: nothing is loaded anew, and the blocker of the
  next route holds the Back that leads to the wheel), and use `canLeave` for the pages of the wheel.
  With `viewTransition: true` and no loader, its data router can go on showing a question that has left the address already, so
  that it takes one Back more (the router alone does it, too).
- **The open page in the address** (`?p=home/today`, so that a reload or a link opens it). `onOpenChange` runs before the
  package has added the entry of the page, or gone back from it. An address written only there therefore lands on the entry of
  the wheel too, and after a Back, Esc or a reload the address names one page and the screen shows another. Compare the two at
  every `popstate` as well, and keep the state of the entry, in which the package finds its own again:

  ```tsx
  // in the component that renders WheelNav, here under /wheel
  const shown = useRef<string | null>(null);
  const sync = () => {
    const url = new URL(location.href);
    if (url.pathname !== '/wheel' || url.searchParams.get('p') === shown.current) return; // another route, or right already
    if (shown.current === null) url.searchParams.delete('p');
    else url.searchParams.set('p', shown.current);
    history.replaceState(history.state, '', url);
  };
  useEffect(() => {
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const onOpenChange = (id: string | null) => {
    shown.current = id;
    sync();
  };
  // <WheelNav startNode={new URLSearchParams(location.search).get('p') ?? undefined} onOpenChange={onOpenChange} … />
  ```

  Tried with React Router's `BrowserRouter`, wouter and Next.js (App Router): after every tap, Back, Esc, neighbour page and
  reload the address was that of the page shown. **When the router itself writes to the address as well** (a view or a filter in
  the search params), the last line depends on it, or `?p=…` is lost with the next such change. React Router (7.18.8 and 8.5.5,
  both kinds of router) does not see a `history.replaceState`: call its
  `navigate(url.pathname + url.search + url.hash, { replace: true })` instead (as a string: React Router
  drops the search of a `URL`; and without a `basename`, `base` or `basePath`, which the router adds itself:
  `url.pathname.slice('/app'.length)`); it replaces the state, so after a reload with a page open one
  Back can do nothing visible. TanStack Router keeps the line as it is: its `navigate` writes later, and over the package's
  entry. wouter takes either. In Next.js (App Router) use `router.replace` with that string when the route calls
  `router.refresh()` or a Server Action that revalidates or sets a cookie: these write back the last address that the router
  knows. Do not add an entry of your own for the page (`pushState`): the package has one for it already. A link to another page
  of the wheel, followed while the wheel is on the screen, changes the address only: hand its page to `navigateTo` as well.

- **Next.js, Pages Router** (16.5.3): when the route was reached by a link in the app, from the second Back on that only closes a view
  (with a `basePath` from the first), and with a locale in the address always, the router takes the step for a navigation: it loads the data of the route again
  (`getServerSideProps`; in `v0.2.0` too) and writes back the address that it knows, without your `?p=…`; the same with a
  "no" of `canLeave`. In the component that renders `WheelNav`:

  ```tsx
  // import Router from 'next/router'
  useEffect(() => {
    const bare = (path: string) => path.replace(/\/(?=[?#]|$)/, ''); // `/app/` is `/app`
    Router.beforePopState(({ as }) => {
      const locale = Router.locale === Router.defaultLocale ? '' : `/${Router.locale}`;
      return bare(as) !== bare(Router.basePath + locale + Router.asPath); // the same address: not a navigation
    });
    Router.events.on('routeChangeComplete', sync); // the recipe above, for steps between `shallow` entries
    return () => {
      Router.beforePopState(() => true);
      Router.events.off('routeChangeComplete', sync);
    };
  }, []);
  ```

  (Between `shallow` entries the data are loaded all the same.)

- **The wheel must survive a step in the history.** Where the router builds the page anew at every step, a Back that should
  close a view closes the page too, and `canLeave` is not asked. Astro's `<ClientRouter />` (7.5.5): put `transition:persist`
  on the island; Inertia.js (3.12): put the wheel in a persistent layout. React Navigation (7.5.5) does it when a view has changed
  the parameters of the wheel's route and that was reached by a link in the app.
- **A router on the Navigation API** (`@funstack/router` 1.6.0): a view whose open state it keeps in the state of the entry
  (`getState()`) does not open, because our new entry is without that state. Keep it in the address or in React.
- **When the state of the package's entry is replaced** the package no longer knows that entry after the page has opened again:
  by the router at a reload (SvelteKit 3.7.1 without server rendering, the Pages Router of Next.js 16.5.3, which does so after
  another route and Back, too), or by a `replace` of your own before the reload (`navigate('?tab=2', { replace: true })` in React
  Router or TanStack Router). One Back for each such entry then does nothing visible, and a button "Discard" that calls
  `history.back()` in a form on a route of its own needs two presses, each of which goes back and forward 21 times (43
  `popstate`): after the first one the form is still open.
- **A router that changes the address only after it has rendered** (React Navigation 7.5.5, Solid Router around a React island):
  when its route is entered with the page open from the start (`rememberKey`, `startNode`), the router's entry comes to lie above
  that of the page, so the next Back leaves the route instead of closing the page, and one more does nothing visible. Mount
  `WheelNav` one task later (`useEffect(() => { const t = setTimeout(() => setReady(true)); return () => clearTimeout(t); }, [])`);
  tried with both.
- **A restored session, a discarded or a duplicated tab** (Chromium 159 after a restart, "Continue where you left off"; a tab in
  the background that Memory Saver has put away; "Duplicate"): the browser loads the document again at
  every step onto an entry from before. So a Back does not close the view opened last or ask `canLeave`: the page opens again
  by itself (`rememberKey`, `startNode`) as after a reload, and what stood in the state of React is gone, once for each entry. Closing
  the page in the app (Esc, the small wheel) makes such a step, too: with `rememberKey` the page opens again once, and the second
  time it stays closed (in `v0.2.0` the first time). The
  package cannot tell this from a return from another site, where the same entries are needed.

- **Back gesture:** the system Back gesture only has a history entry for open pages and the views in them: on an inner ring
  with no page open it leaves the app instead of going one level up (the path bar, and Esc with
  `keyboardEscape`, still do; the small wheel is only on open pages).
- **Back gesture during the opening animation:** the history entry of an open page is pushed when the
  260 ms opening animation of a page ends, not at the tap. A system Back within about a quarter of a
  second after the tap on a page therefore leaves the app instead of closing the page (measured in
  Chromium with Back at 0, 80, 200 and 250 ms after the tap; at 300 and 600 ms it closed the page). Pieces with children
  open at once and with reduced motion there is no animation. Whether the entry should be pushed at the
  tap is an open decision of the maintainer.
- **Short viewports.** On a short visible viewport (a phone in landscape, or a portrait phone with the
  browser bars showing; measured in Chromium with real clicks on the upper hub's hit zone, whose radius
  is about 39–48 px at these viewports (up to about 52 px on a tall one): a 375×553 viewport leaves
  about 11 px of it inside the wheel area, 360×520 about 10 px (measured 0..9, computed 9.8), 390×664
  about 41 px; it is whole from a 390×780 viewport up, and a landscape phone shows none of it; the wheel
  area is the viewport minus the path bar above it, about 40 px, 39 px in CI) the upper hub lies mostly
  or wholly above the screen and is hard or impossible to tap or grab by touch (the keyboard still
  reaches it). On a viewport shorter than about 244 px (wheel area under about 204 px, e.g. an open
  on-screen keyboard or a very short iframe) a page can no longer be opened at its label point; a click
  at the very top edge of the wheel area still opens it from about 231 px, and below that not at all
  (touch, mouse or keyboard); only areas are reachable then; nothing crashes. In landscape on a small
  phone (a 667×375 viewport, 667×335 with the browser bars showing) a long name on the lower ring
  overhangs the edge of the gutter slightly (cosmetic; the same at both heights).
- **400 % browser zoom.** At a zoom of about 400 % (a viewport of 320×200 CSS px or less, 256×160 at
  500 %) the contact point lies above the wheel area (about 190 px above its bottom): the side ring is
  cut off, no tap opens a page and Enter on the keyboard opens one blind. WCAG 1.4.10 Reflow at 320×256
  works (a tap on a page piece in the visible strip opens it), at 320×200 it does not. Fixing it changes
  the wheel geometry (proposal: limit `frictionSizes` so that the contact point lies at least one page
  field below the top edge of the area), which is the owner's decision; open.
- **Printing.** There is no `@media print` rule; the frame is `position: fixed`, so printing a tall
  document repeats it on every sheet. Hide the component in your own print style.
- **Text size.** All texts are fixed in px (path bar 16, neighbour buttons 14, status 12): they follow
  the browser zoom, not the browser's default font size (`html { font-size }`).
- **CSS `scale` and `zoom`.** The pointer maths assume an unscaled layout: inside an ancestor with
  `transform: scale(s)` or with CSS `zoom` other than 1 on `html` the touch and click zones are wrong
  (a wrong page or nothing opens). Browser zoom (Ctrl +/-) is not affected.
- **Content security policy.** Under a strict CSP without `'unsafe-inline'` in `style-src` the inline
  focus styles are blocked and the keyboard focus contour disappears; see the [known limitations in
  CLAUDE.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/CLAUDE.md).
- **Colours.** The colours are not a setting: there is no prop for them. The areas take a fixed
  palette of nine colours (`areaColor`, `colorOf`) in the order of the areas in the tree, and the
  fields below an area its colour at 100, 84 and 70 % in turn (the fourth field is as light as the first). The names on the rings are white text on
  them (fill opacity 0.84, a "planned" piece at half opacity), and that is below WCAG 4.5:1 for
  several colours. Light mode: 3.39 to 7.58:1 for ordinary pieces (8 of the 27 fills below 4.5:1), a
  planned piece 1.82 to 2.40:1. Dark mode: 5.34 to 12.90:1 for ordinary pieces, but a planned piece
  3.14 to 4.57:1 (median about 3.8:1; 26 of the 27 fills below 4.5:1). That is the package's
  behaviour, a documented limitation (the half-opacity look of a planned page is decorative and
  temporary), not something an app can fix by passing darker colours. Three contrast tests exist:
  the focus contour, the badge pill and the "Remove shortcut" hint of the idler drop target; the
  names on the rings are not checked by the package's tests.
- **Drop targets while a hub gear is carried.** The dashed ring round a gear that could take the
  drop (blue on the other hub gear, red on the idler gear) is drawn at 0.6 opacity, and the red ×
  on the idler at 0.5, until the carried gear is over it. In that pale state they are below the 3:1
  of WCAG for non-text contrast: the blue ring 2.54:1 on the light ground and 1.94:1 on the dark
  one, the red ring 2.74:1 and 1.94:1, the × 2.30:1 and 1.67:1. Once the carried gear is over a
  target it turns solid (opacity 1: blue 5.32:1 light and 3.34:1 dark, red 4.93:1 and 3.61:1). The
  pale state exists only during a drag and the information is not in the colour alone (the carried
  copy names the page, and "Remove shortcut" appears when the idler is the target). A documented
  limitation, left as it is.
- **Scrolling and corners.** On an open page the scroll wheel over the neighbour button row, the path
  bar and the small wheel scrolls the document behind (only the page scroller contains it; the
  navigation takes the wheel only on the wheel view: wheels, gears and the free area beside them). On a `fullHeight` page the small wheel
  (84 × 84 px, 14 px from the right and bottom edges) lies on top of the page and no room is reserved
  for it: keep that corner free (a send button at the bottom right would be covered). The wheel view
  blocks pinch zoom (`touch-action: none` on its SVG, so a finger can turn the wheels); the open page
  allows it. While it is zoomed in, a swipe does not change the page, and a finger moves it up and down only: `touch-action`
  keeps the sideways movement for the swipe (on the path bar a finger moves it sideways, too). In an iframe
  `visualViewport.scale` stays 1, so there a swipe changes the zoomed page as well.
- **Right-to-left: only partly mirrored.** Under `dir=rtl` the browser mirrors the rows of text: the
  path bar runs from right to left, "Next" stands on the left and "Previous" on the right, with their
  arrows turned round. Not mirrored are the wheels, the small wheel (bottom right), the frame's inner
  padding, the arrow keys and the swipe: the Right key and a swipe to the left still show the next page,
  although its button then stands on the left. Whether the direction gets fixed, and how, is an open
  decision of the owner.
- **Other documents.** The package supports the window React runs in: keyboard keys
  (`keyboardEscape`, `keyboardArrows`) and the blur / `pagehide` / pointer-cancel safety net listen on that
  `window`. With a portal into another document pointer input works, keyboard and blur
  handling do not; and into an iframe the first mouse click, which brings the focus into it, is lost (the
  `blur` of React's window ends the hold), the second one and touch work. An app that runs inside the iframe
  itself, React included, is not affected.
- **Page and node ids are plain strings.** The callbacks `pageFor`, `onPage` and `fullHeight` receive
  the page id (the key in `pages`), `onOpenChange` the node id (`null` while the wheel shows), all as
  `string`. An app whose own functions take a narrow literal union (`'a' | 'b'`)
  must accept `string` or cast: a function taking only the union is not assignable (parameter
  contravariance).
- **Long node ids.** A node id longer than 300 characters is neither stored by `rememberKey` nor
  assigned as a hub shortcut (silently: nothing is written, and assigning such an id clears that hub).
- **Node.** `engines` is `>=22 <25` on purpose (the CI matrix and `@types/node`): an app on Node 25 or
  later gets an `EBADENGINE` warning when it installs by Git tag (an error only with `engine-strict`).

### Privacy

In storage the package keeps nothing but node ids, and only in the browser: with `rememberKey` the id of the open page (a string) in `localStorage` (or in your `rememberStorage`) under the key you give, and with `shortcutsStorageKey` the ids of the two hub shortcuts (`{"v":1,"top":"…","bottom":"…"}`) under the key you give. It pushes a history entry with `radNavi: 'page'` in its state while a page is open and one with `radNavi: 'page'` and `level: 1` (2, 3, …) for each view open inside it (the other fields of the state are copied from the entry below, where your app or its router has put them; when entries of your app lie between those of the package, `radNaviOwn` lists the latter with their keys in the browser's history, their places and a few yes-or-no marks; a browser without the Navigation API gets that list also when your app has replaced the state of one of them, and in it the address that each had below it, which then stays readable there although your app may have taken something private out of it since, such as `?token=…`; the browser keeps all of it for the session), sets no cookies and makes no network request (no `fetch`, XHR or beacon, no `console` output, no dynamic `import()`: a search of the `.js` files in `dist/` for these finds nothing; the `.d.ts` files only hold the type imports `import("react")`). In the DOM, `data-badge` carries the id of a piece that has a badge (`area-<id>`, `page-<id>`); the names of your nodes appear in the accessible labels. Ids and names that derive from personal data (a person's name as a page, say) are the app's responsibility: they reach the storage and the DOM as given.

All props and texts: [`src/ui/props.ts`](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/src/ui/props.ts) (installed: `dist/ui/props.d.ts`). Names of the original German API and their English
equivalents: [docs/api-mapping.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/docs/api-mapping.md). Gestures and look can only be checked on a
device: see [`manual_tests/`](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/manual_tests/README.md).

Bug reports and ideas: [GitHub Issues](https://github.com/tobiasheinrichfaska/rad-navi/issues).

## Licence

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

This project is licensed under the **GNU Affero General Public License v3.0** (AGPLv3).
You are free to use, modify, and distribute this software under the terms of the AGPLv3.
If you use this software to provide a network service, you must make the full source code
of your modifications available to users of that service.

**Commercial licence:** If you wish to use this software in a closed-source or proprietary
product, a commercial licence is available. Contact: tobias.a.w.heinrich@gmail.com

See [LICENSE](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/LICENSE) for the full AGPLv3 text.
See [LICENSE_COMMERCIAL.md](https://github.com/tobiasheinrichfaska/rad-navi/blob/main/LICENSE_COMMERCIAL.md) for commercial licensing terms.
