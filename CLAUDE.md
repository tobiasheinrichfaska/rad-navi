# CLAUDE.md — rad-navi

> Workspace-wide conventions (language, git, build, architecture, testing, collaboration) are kept
> in the owner's private workspace, outside this repo.

---

## Project overview

Shared wheel navigation („Reibräder“) for Tobias' React web apps: two coupled wheels (areas below,
pages above), swipe to the neighbouring page, back gesture goes one level back, remembers the last
page. Extracted 2026-11-21 from the web app where it originated, because several apps use copies
of it. **Status (2026-12-08): logic (`src/logic/`) and React components (`src/ui/`) ported with an
English API, 450 tests (2 skipped); not yet consumed by an app, not published to npm.** Old → new names:
[`docs/api-mapping.md`](docs/api-mapping.md). The apps that use the wheel are **not** converted from
here: they only get a note to check the package (Tobias 2026-11-21).

**The inventory of those apps (names, sizes, differences, order of conversion) names private
projects and lives in the private companion repo `rad-navi-privat`**
(`docs/bestandsaufnahme.md` there). Never name them in this public repo.

**Platform:** web (SVG/DOM; not usable in React Native native builds)
**Language:** TypeScript + React (React as peer dependency)
**Architecture:** UI-free geometry/logic (`src/logic/`, exhaustively tested) and React components
(`src/ui/`); the tree of areas and pages (`NavNode`, `PageTable`), the page renderer, start/jump
targets and all texts (`WheelTexts`, English defaults) are **passed in by the app**, never imported.
Public entry: `src/index.ts`.

## Key rules

- **Public repo (AGPLv3 + commercial)**: no app data, no real names, no private project names, in
  files and in git history (the neutralised first commit replaced an earlier history, kept as a
  bundle in the private companion repo).
- **Nothing is published to npm or tagged without Tobias' OK.**
- Apps take it by Git tag (tags v0.1.0, v0.1.1 and v0.2.0 exist); a change here is a change in several apps, so semantic
  versioning, and each app switches over on its own.
- Do not change other apps' navigation code from here.
- Every extracted rule keeps the tests that guard it (arcs in pieces ≤ a quarter turn, no run-on after
  a rest, names fit the ring, no rectangular tap boxes, light sheet for real pages).

---

## Project Directory

| File/Folder | Purpose |
|---|---|
| `CLAUDE.md` | Project documentation and conventions |
| `README.md` | Short description, install (`v0.2.0` is the last tag; what is only on `main` is marked unreleased and listed at the top of the install section), usage, license section |
| `FEATURES_REQUIRED.md` | Critical user paths: `[x]` = covered by automated tests (vitest in `tests/` and the Chromium browser suite in `e2e/`; what stays a device test is named on the line), `[ ]` = hand-test only |
| `docs/wochenpruefung.md` | Instructions for the scheduled weekly check (build, audit, secrets/private names, code, config) |
| `.github/workflows/tests.yml` | CI on push to main and PRs: Node 22 and 24; `npm ci`, `npm audit --audit-level=high`, typecheck, format check, test, build, grep that declarations do not point at `.ts`/`.tsx` (static `from`/`export … from` and `import("…")`, single or double quotes; pattern in the workflow file); separate job `E2E (Chromium)` (a failed run uploads `e2e/.output` with trace and screenshot of the failed tests as artifact `playwright-output`, 7 days, `actions/upload-artifact@v7`) |
| `SECURITY.md`, `.github/dependabot.yml` | Reporting channel; weekly dependency/action update PRs (minor+patch grouped per ecosystem, at most 3 open; `@types/node` major updates are ignored: it stays on the highest Node major of `engines`, now 24) |
| `docs/api-mapping.md` | Every exported name: old German name → new English name → file (for migrating apps) |
| `manual_tests/` | Human-tester instructions (`README.md` (MT-10: `navigateTo` from app code; MT-11: `badge` counters on the pieces; MT-12: `canLeave` leave check; MT-13: keyboard `keyboardEscape` / `keyboardArrows`), `01_mausrad.md`, `02_zurueck_dunkel.md`: back gesture, light/dark, reduced motion, safe area, keyboard focus (MT-06), neighbour onto a ring (MT-07), hub whose jump target is not on the level (MT-08; see section Hub shortcuts); the hub shortcuts section of `README.md` is MT-09) |
| `src/index.ts` | Public entry: components, hooks, types, logic |
| `src/logic/tree.ts` | `NavNode`, `PageTable`, `areaNode`, `distributor`, `pagesIn`, `nodesWithPage`, `pathTo`, `areaOf` — the tree is an input |
| `src/logic/scroll.ts` | Mouse wheel → pages: `wheelSteps` (notch = one page, touchpad deltas add up; `restAfter`: a pause after a gesture starts a fresh count), `turnAngle` (direction by the pointer's side, dead zone on the middle line), `wheelIsZoom` (Ctrl/Meta+wheel stays the browser's zoom), `wheelIsSideways` (a mostly horizontal event, or any event with Shift held, is left to the page: Chromium on Linux/Windows reports Shift+wheel as `deltaX` 0 / `deltaY` 120) |
| `src/logic/zones.ts` | `zoneAt`: every point of the wheel screen is exactly one zone (`hub` / `turn` / `piece` / `none`), fixed at pointer-down; `hubRadius`, `gesture` (tap slop 8 px, turn slop 2 px), `TAP_MS` (one tap duration for pieces and hubs), `isPrimaryPress` (primary mouse button only), `dropTarget`, `copyPoint` |
| `src/logic/shortcuts.ts` | Hub shortcuts: `HubShortcuts`, `assign`, `clear`, `resolveShortcut`, versioned strict `serializeShortcuts`/`parseShortcuts`, storage wrapper `loadShortcuts`/`saveShortcuts` (takes a `StorageLike`), `fitLabel` |
| `src/logic/lastNode.ts` | Opt-in memory of the open page: `loadLastNode(storage, key, isValid)` / `saveLastNode(storage, key, id, isValid?)` (node id only, errors swallowed, `NodeStorage`); wired by `WheelNav` props `rememberKey` / `rememberStorage` (`startNode` wins when the tree has it, a stale one falls back to the remembered page; only pages of the top ring are stored and reopened, an inner-ring page leaves the stored one; unknown id → first page) |
| `src/logic/route.ts` | Navigation from outside (prop `navigateTo`): `routeTo(tree, id)` (the way a tap chain would build: ring, area, page or inner ring; none for unknown/empty id), `planGoTo(route, path, now, animate)` (`none` / `open` = a normal tap / `set`), `isNewRequest` (nonce rule). Pure, no DOM, no history code |
| `src/logic/leave.ts` | The leave check (prop `canLeave`): `createLeaveGate` (pure state machine: `request(canLeave, {from, to}, proceed, stillValid)` → `passed` / `stayed` / `waiting` / `dropped`; only an answer of exactly `true` leaves, a throw/reject/other stays, one answer awaited at a time and a second request dropped, answers after unmount or after the page changed ignored), `connect()` for StrictMode. No DOM, no React |
| `src/logic/badge.ts` | Counter pill (prop `badge`): `badgeFor` (app function → cleaned text, a throwing one gives none), `cleanBadge`, `clipBadge` (max 3 graphemes, longer cut with `…`), `fitBadge` (position on the outer rim along the middle ray, `reserve` for the name, none when the piece/ring is too small or the name would drop below `MIN_NAME_FONT` 9 px). Pure, no DOM |
| `src/logic/ring.ts`, `wheel.ts`, `gears.ts`, `picker.ts` | Layout of areas/pages on the wheels, geometry (arcs, settle, throw), gear train (ratio −1), choice wheel |
| `src/ui/WheelNav.tsx`, `props.ts` | The navigation component and its props/texts (`WheelNavProps`, `WheelTexts`, `DEFAULT_TEXTS`, `mergeTexts` (internal, not exported)) |
| `src/ui/Ring.tsx`, `MiniWheel.tsx`, `GearTrain.tsx`, `Frame.tsx` | Wheel pieces, the small wheel on a page, gears, full-screen frame |
| `src/logic/keys.ts` | The keyboard decision (props `keyboardEscape` / `keyboardArrows`): `keyboardAction(event-like, context)` → `back` / `previous` / `next` / `areaPrevious` / `areaNext` or `null` (modifiers, held key, handled event, text composition, target outside the navigation or one that uses the keys itself, optional own-gesture check last), `ownsKeys(target, path?)` (with the event's composed path every element on it is asked, so a field in a shadow root counts), `OPEN_ESC_POPOVER` (`auto`/`hint`/no value, not `popover="manual"`; asked on its own in a try/catch because an unknown pseudo-class would break the whole `KEY_OWNERS` list in older browsers; focus inside such a popover, or Esc with one open anywhere in the document, is the popover's; a `manual` one holds nothing back), `OPEN_POPOVER` (any open popover, kept as an export), `KEY_OWNERS` (selector of fields, dialogs, menus, lists, sliders, tabs, media, `contenteditable`). Pure, no DOM |
| `src/ui/useKeyboardNav.ts` | Hook behind the two props: one `keydown` listener on `window` while a prop is on (none otherwise; removed on unmount), reads the latest options at every key, `preventDefault` only when the action did something; reads the target and path from `composedPath()` (first entry, fallback `event.target`: a window listener sees only the shadow host otherwise) and hands both to `inScope`/`ownGesture`; `WheelNav` (`performKey`) does the action; `Frame` gets an optional `rootRef` (no markup) so a key outside the navigation is ignored |
| `src/ui/useNavigateTo.ts` | Hook behind `navigateTo`: once per nonce, waits while `busy` (a transition runs, or a pointer gesture holds a wheel, a gear or a hub: `WheelNav` passes `transition || grip.busy() || hubs.held()`; last request wins, also over a gesture that itself opens a page), calls `run(node, initial, force)` in an effect; `useRingPath().goTo` applies a `set` plan |
| `src/ui/useHubGrab.ts`, `hubGrabMachine.ts`, `useShortcuts.ts` | Tap/grab of a hub gear (carried copy; `hubGrabMachine.ts` is the pure state machine behind it, without DOM); shortcut state with `onShortcutsChange` and localStorage persistence (`browserStorage`) |
| `src/ui/position.ts`, `colors.ts`, `wheelDrawing.ts`, `useBackGesture.ts`, `innerLevels.ts` | Pointer/position hooks (`useGrip` keeps one hold at a time, a new press takes it over; window `blur` / pointer cancel end a hold whose up never came and call `onIdle`, like the hubs), colours (light/dark, `NO_BOX`), drawing helpers, back gesture (`backEntry.ts`: pure test whether a popstate is a fragment step or a real back, plus the Navigation API lookup of the page's entry), inner levels |
| `tests/logic/` | `round5.test.ts` (neighbour move, ring snap), `fixtures.ts`, `lastNode`, `navigation`, `pure-functions` (colours, point on a circle, field middle, gear meshing, hub minimum: no DOM), `scroll`, `shortcuts`, `touchpad-rest` (touchpad pauses), `tree`, `route` (route/plan for pages, areas, inner rings, nonce rule), `badge` (clean, clip by graphemes, fit/hide rules), `leave` (gate: sync/async/throw/reject, second request dropped, unmount, stale answer, `from` is a string), `keys` (the keyboard decision table: keys × props × views × targets × modifiers; `OPEN_ESC_POPOVER` skips `popover="manual"`), `package-files` (`files` ships `dist` and `LICENSE_COMMERCIAL.md`), `zones` tests, `fix-declarations` (runs the build script on a dist copy under a path with spaces and umlauts; single and double quotes, `import(…)`), `no-url-pathname` (guard: no `.pathname` on `import.meta.url` URLs in src/tests/scripts; use `fileURLToPath`) |
| `tests/ui/` | `texts.test.ts` (`mergeTexts`: `undefined` overrides keep the defaults, the jump hub's label contains its shown name), `neighbour-ui.test.tsx` (neighbour buttons: direction in the label, shown name, an own text without the direction labels both alike), `badge-ui.test.tsx` (first render identical without the prop, pill and label, source guards: no events on the pill), `badge-contrast.test.ts` (WCAG contrast of the pill), `navigate-to-hook.test.ts` (nonce, queue, last wins, StrictMode, fake hook runner), `navigate-to-ui.test.tsx` (first render: an unknown request changes nothing, a valid one is the start like `startNode`; wiring guards, `force` skips `canLeave`), `can-leave-ui.test.tsx` (first render unchanged and never asked, every leave path goes through `requestLeave`, no lock touched), `keyboard-nav-hook.test.ts` (the hook against a fake window: no listener while off, one while on, removed on unmount, later prop changes, cancel only when something happened), `keyboard-ui.test.tsx` (first render identical with the props, ref only on `Frame`, the single listener, Esc/neighbour keys go through `requestLeave`, no history code), `navigation-ui.test.ts` (guard: no tap boxes; the source is matched layout-tolerant), `coupling.test.ts` (no app words, no foreign imports), `render.test.tsx` (`renderToString` smoke tests, guard: light sheet, status region always present, `aria-current` on the last path entry), `shortcuts-ui.test.tsx` (guard: no tap box on the hubs, `NO_BOX`), `remember-ui.test.tsx`, `review-fixes.test.tsx` (audit fixes: focus, primary button, `TAP_MS`), `focus-contrast.test.ts` (WCAG contrast of the focus contour), `hub-grab-machine.test.ts` (grab state machine with fake events), `back-entry.test.ts` (fragment step vs. real back, entry lookup, source guard on the hook), `back-gesture-hook.test.ts` (the hook against a fake window/history with and without Navigation API: back, hash step, inner level, reuse, jump, replaceState, and with a guard: entry put back on a no, yes closes, double back, inner level and fragment not asked), `api-mapping.test.ts` (every name exported by `src/index.ts` appears in `docs/api-mapping.md`, every name in its New column still exists in `src`, and every row of a table has as many columns as its header: an unescaped `|` in a cell fails), `grip-hook.test.ts` (`useGrip` with a fake hook runner and window: a second press takes the hold, blur / pointer cancel end a stuck hold) |
| `e2e/`, `playwright.config.ts` | Browser tests (Playwright, Chromium), separate from `npm test`: `e2e/harness/` (test app: fixed tree of 3 areas, 14 pages, one container with an inner ring, an anchor-link page, a page with an inner level; options by query string), `e2e/build.ts` (esbuild bundle into a temp dir, served from a fake origin via request routing, no dev server), `e2e/global-setup.ts` / `global-teardown.ts`, `e2e/tests/*.spec.ts` (open-close, back-gesture, mouse-wheel, turn-swipe, hubs, keyboard, media, landscape, navigate-to, navigate-gesture, tree-start-value, leave, badge, keys, remember (an inline `rememberStorage` is written on a page change only), own-gesture: a real sideways scrolling box, a `canvas`, `ownGestureSelector` and an open popover, harness option `own=1`; `shadow=1`: a host with an open shadow root holding an input) with shared helpers in `fixtures.ts` (`entryReady()` waits for the open page's history entry and the hook's listener, `quiet(frames)` waits a number of animation frames for checks that something does NOT happen, `answered(n)` waits for the app's slow `canLeave` answers); every test fails on a console error/warning or page error |
| `scripts/fix-declarations.mjs`, `tsconfig.build.json` | Build for Git-tag installs (`prepare` → `npm run build`: `tsc -p tsconfig.build.json`, then the script fixes the emitted declarations; paths via `fileURLToPath`, so spaces/umlauts in the checkout path work; the whole suite also runs there) into `dist/` |
| `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `.prettierrc.json`, `.prettierignore` | Toolchain (`"private": true` against an accidental npm publish) |
| `.gitattributes`, `.gitignore` | LF line endings; ignore rules |
| `LICENSE`, `LICENSE_COMMERCIAL.md`, `CONTRIBUTING.md` | AGPLv3 + commercial |

---

## Data Model

No persisted data. The package's input is the tree (`NavNode`, `PageTable` in `src/logic/tree.ts`);
no factory defaults. Page ids must not be empty (`areaNode` throws; the UI treats `''` as no page).

## Tests

```bash
npm install
npm run typecheck
npm test            # 450 tests on 2026-12-08 (logic 234, ui 216; 448 pass, 2 skipped); verified in a copy under a path with spaces and umlauts (suite and build) and from other working directories (`cd tests && npx vitest run --root ..`); CI: Node 22 and 24 (Node 23 dropped)
npm run format:check
npm run e2e         # browser tests, NOT part of `npm test` (122 tests on 2026-12-08, roughly 35 s on 4 cores, development and production build alike)
```

The app-word check in `tests/ui/coupling.test.ts` reads its word list at run time (never from the repo): locally
`RAD_NAVI_FORBIDDEN_WORDS_FILE=<path outside the repo> npm test` (one word per line) or `RAD_NAVI_FORBIDDEN_WORDS=a,b`; without a list (CI) those two tests (`src/` and the surroundings: README, CLAUDE.md, CONTRIBUTING.md, SECURITY.md, FEATURES_REQUIRED.md, `docs/`, `manual_tests/`, `tests/`, `e2e/`, not the test file itself; only the file name is reported, never the word) are reported as skipped. So CI does not run the app-word check; the weekly check (`docs/wochenpruefung.md`) does it by hand.

### Browser tests (`npm run e2e`)

Playwright runs the real component in Chromium against the critical paths: open/close a page (tap,
keyboard, system back, small wheel), back gesture (hash link, inner level, reload with `rememberKey`,
no extra history entry), mouse wheel (direction, notch = one page, touchpad sums, Ctrl+wheel left to
the browser), drag and touch swipe, hub shortcuts (tap, drag/drop, idler delete, reload survival,
finger lift of the copy), keyboard (Tab, Enter/Space, Shift+Enter, Delete), reduced motion and dark
mode (also switched while running), landscape 667x335, and the opt-in props `navigateTo` (page, area, container, nonce), `badge` (pill, tap through, run-time change), `canLeave` (veto/consent, sync and async, neighbour button, small wheel, `force`), `keyboardEscape` / `keyboardArrows` (Esc, arrows, fields, an open popover, a sideways scrolling box, a canvas and `ownGestureSelector` left alone), `navigateTo` during a pointer gesture (mouse held on a piece, a dragged wheel, a carried hub gear: the request waits for the end) and as the first render (`nav=<id>`), `tree` rebuilt on every render (colours, one write of the remembered page), a sideways touchpad swipe and Shift+wheel (left to the page), a swipe that starts on a real sideways scrolling box, a `canvas` or `ownGestureSelector` (stays its own), a start node deeper in the tree. The harness switches them by query string (`badge=1`, `leave=1`, `keys=1`, `nav=<id>`) and `window.__app`. The suite is in `e2e/` so `vitest` never
collects it; `npm test` does not depend on it and is not slower. Counted separately: 122 e2e tests in 17 files. The bundle is React's development build by default (`RAD_NAVI_E2E_NODE_ENV=production npm run e2e` for the minified one; CI runs the default, the weekly check and a pre-release run do both; documented in README, CONTRIBUTING and `docs/wochenpruefung.md`): React reports duplicate keys and bad props only there, and every test fails on a console error or warning. The history entry of an open page is pushed by a passive effect after the page is in the DOM: `nav.entryReady()` (fixtures; `goto` calls it for a page open from the start) waits for it before a test goes back or reads `history.length` / `entryIndex`. Negative checks ("nothing happens") wait for animation frames (`nav.quiet`), the late `canLeave` answer is held by the harness (`held-yes`) until the test calls `window.__app.resolve()` (no timer decides when), the other async answers for their own signal; no test waits on the wall clock: no `waitForTimeout`, no time thresholds or short `timeout:` options (the harness's `async-yes`/`async-no` answers of `canLeave` do use a 60 ms timer, but the tests wait for their signal, `window.__leaveAnswers`, not for the time; the 500 ms hub flash is recorded by a `MutationObserver` instead of being polled) (reduced motion is checked by counting the DOM states of a transition and `Element.animate` calls, not by milliseconds), and a drag that must settle on a page rests (`quiet`/`restFrames`) before it lets go, so the speed of the events (load of the machine) cannot change where the wheel settles. `nav.settled()` waits for a bold piece and then for the rings and gears to stand still for 4 animation frames. Checked in wave 7: the whole suite with `--workers=8 --repeat-each=3` (development and production build) and the hub container test (`hubs.spec.ts`, was flaky) 100 times with `--workers=8` under CPU load (6 busy loops on 4 cores) in the production build; a flake can still be possible on a slower machine, so this is no guarantee.

- Needs a Chromium: `npx playwright install chromium` once, or `PLAYWRIGHT_CHROMIUM_PATH=<chrome binary>`
  to use an existing one (the Playwright version in `package-lock.json` expects the matching build
  when no path is given). Locally traces, screenshots and videos are off; with `CI` set a failed test keeps a trace and a screenshot in `e2e/.output/` (ignored by git; the CI job uploads it as an artifact when the job fails).
- `npm run typecheck` also checks `e2e/` and `playwright.config.ts`.
- CI: the separate job `E2E (Chromium)` in `.github/workflows/tests.yml` runs it; it is not a required
  check (the required ones stay `Tests (Node 22)` and `Tests (Node 24)`).
- Device-only things stay manual (real touch hardware, Safari/iOS, safe-area, system gestures):
  `manual_tests/README.md` lists which steps are partly automated.
- The landscape test states a known limitation as current behaviour (upper hub above the visible
  area): when that is fixed the test fails on purpose, flip its expectation.

## Navigation from outside: `navigateTo` (2026-12-07)

Prop `navigateTo?: { node; nonce; force? }` (`NavigateTo` in `props.ts`; additive, without it nothing
changes). The app sets a new object with a new `nonce` for every request (counter or `Date.now()`; the
same nonce never acts twice, a new nonce with the same node does). `node` is a node id: a page opens
(from the shown wheel exactly like a tap, with the animation; otherwise at once), an area turns the
wheel to it (an open page closes), a container opens its ring; the way through the rings is the one a
tap chain builds (`routeTo`). Unknown or empty id: ignored, no error. A page that is open already: no
step, no history entry. During an open/close animation the request waits, the last one wins
(`useNavigateTo`). On the first render the request is the start itself and wins over `startNode`/`rememberKey`
(2026-12-07, audit): the way and the wheels begin there (`planGoTo` on the root way, passed to `useRingPath` as `initial`; the
first render of `navigateTo` therefore equals the equivalent `startNode` one), so `onOpenChange` never reports another page first
and `rememberKey` never stores one; `onStep`/`onPage` fire once from a mount effect. No animation (React's StrictMode would cancel it). While a pointer gesture runs
(`grip.busy()` or `hubs.held()`) the request waits like for a transition and is carried out after the gesture's end (the handlers render
once more at pointer-up/cancel/lost capture, the window's blur/cancel net too); a gesture whose wheel is gone (view changed under the
finger) is released on the view change. History: nothing new, the open page decides (page to
page: no entry, wheel to page: one like a tap, page to area: the entry goes via `history.back()`).
`onStep`, `onPage`, `onOpenChange`, `rememberKey` as for a tap. Reduced motion: all immediate. The
route uses the first tree (`tree` is a start value only). While a `canLeave` answer is awaited a request without `force` is dropped like any other leave and its nonce is used up (documented in `props.ts`/README: ask again with a new nonce; not re-queued, because a retry after a "no" would ask the same question again, and after a "yes" would silently go on to a page the user did not choose). `force: true` skips the `canLeave` check (see the next section). Checked in Chromium (Playwright, 2026-12-07): page from the
wheel, page to page in another area, container, page inside a container, area, unknown id, same and new
nonce, during a transition (also two requests), system back afterwards, reduced motion, first render
with StrictMode and `rememberKey`. Hand test: MT-10.

## Leave check: `canLeave` (2026-12-07)

Prop `canLeave?: (change: { from: string; to: string | null }) => boolean | Promise<boolean>`
(`CanLeave` in `src/logic/leave.ts`; additive, without it every path is the old code and the first
render is byte-identical, guarded by a render test). Asked whenever an **open page** is left for something
else, through one function `requestLeave(to, action)` in `WheelNav`: the system's back (guard of
`useBackGesture`), path bar (`goBack`), small wheel (`leaveOneLevel`), neighbour button and swipe
(`changeTo`), `navigateTo` unless `force` (and not on the first render). `from` is the open page's id
(a `string`: nothing is asked without an open page, so it is never `null`; the gate's own `request` still
takes `null` for "no page" and then proceeds at once),
`to` the id of the next node (neighbour, `navigateTo` target) or `null` = back to the wheel. Not asked:
opening from the wheel, turning, closing an inner level (`useInnerLevel`), a `navigateTo` that changes
nothing (`planGoTo` none). Only exactly `true` leaves; a throw, a reject or any other value stays. A
second request while an answer is awaited is dropped (`'dropped'`); the wheels' own `transition` lock is
neither read nor set by the question; an answer after unmount (`connect()` disconnect, StrictMode safe) or
after the open page changed (`stillValid` in `WheelNav`: same `openNode`, no transition, and the same *way*: a counter of path changes, so a forced `navigateTo` that left the page and came back to it also makes a late yes stale; e2e `leave`). A change of the way also calls `gate.invalidate()` (layout effect on `path`): the awaited answer is forgotten and the gate is free, so after a forced `navigateTo` away from a page with an open question, Esc / the small wheel / back on the new page are asked at once instead of being dropped until the old promise ends (unit `leave`, e2e `leave`) is ignored. No timeout: a
promise that never settles blocks leaving (documented). System back: `useBackGesture(open, back, guard)`
pushes the page's entry again **before** asking (as the inner-level branch does), so a "no" keeps the
history as it was; a "yes" closes through the old path (the `!open` branch removes the entry with
`history.back()`, `ownBack`). `onStep`/`onPage`/`onOpenChange`/`rememberKey` fire after the "yes" only.
Checked in Chromium (Playwright 1.63, 2026-12-07, real `history.back()`, mouse and CDP touch, 390x844): no
guard (baseline), sync yes/no, async yes/no, reject, throw (each: page stays or closes, history length
and `navigation.currentEntry.index` as before after a "no", back on the app entry after a "yes", a later
"yes" works after a "no"), quick double back (one question, one step), path bar, small wheel, neighbour
button and swipe with each answer kind, `navigateTo` without and with `force`, `navigateTo` async,
to the open page (not asked) and to an area, second request during an open question dropped while
`force` still works and the late answer is ignored, unmount during a question, opening from the wheel
not asked, `history.go(-2)` (yes lands on the chosen entry, no leaves the page after it), 0 console
errors. Hand test: MT-12.

## Keyboard: `keyboardEscape`, `keyboardArrows` (2026-12-07)

Two opt-in props (`boolean`, default off; additive: without them no listener is registered and the
first render is byte-identical, guarded by a render test). One `keydown` listener on `window`
(`useKeyboardNav`), not on the pieces, because focus falls back to the document when a page opens or
closes (MT-06). What a key means is the pure `keyboardAction` (`src/logic/keys.ts`); `WheelNav.performKey`
does it. **Esc** (`keyboardEscape`): the way of the back gesture without the history pop: first
`closeInnerLevel()` (a `useInnerLevel` view of the open page; the page's history entry stays), else
`oneLevel()` through `requestLeave(null, …)` (so `canLeave` is asked; the existing effect of
`useBackGesture` removes the entry with `history.back()`). On the top ring without a page: nothing; on an
inner ring Esc goes one ring up (as the path bar). **Arrows** (`keyboardArrows`): open page: Left/Right =
neighbour page before/after (`changeTo`, so `canLeave` is asked), Up/Down unused (free to scroll); wheels:
Left/Right turn one page (`t` ∓ 1, index order, wraps), Up/Down the area before/after (`toGroup`, wraps),
quick presses (< 250 ms) add up from the target already on its way (`keyTurn`), `position.glide(…, 140)`
(reduced motion: at once). Ignored (key not touched): `repeat`, any of Ctrl/Meta/Alt/Shift, `isComposing`,
`defaultPrevented`, a target outside the navigation's root element (`Frame` `rootRef`; the body counts as
inside), a target in `KEY_OWNERS` (input, textarea, select, dialog, video, audio, `contenteditable`,
`[aria-modal]`, roles dialog/alertdialog/listbox/menu/menubar/combobox/slider/spinbutton/textbox/
searchbox/tab/tablist/radiogroup/tree/treegrid/grid/toolbar/menuitem/menuitemcheckbox/menuitemradio/switch/scrollbar, and a `[role=separator]` with a `tabindex`), `ownGesture` (the swipe's check: `ownGestureSelector`,
sideways scrollers), and during a transition, a held hub or a grip. `preventDefault` only when `performKey`
says something happened (a leave question that was asked counts, a dropped request does not; no neighbour
or area: no cancel). Checked in Chromium (Playwright 1.63, 2026-12-07, 390x844, real `keyboard.press` /
`down`): arrows turn the wheels and wrap, quick presses add up, areas, neighbour pages, Up/Down not
cancelled on a page and the scroll box scrolls, Esc closes a page with the history back on the app entry,
an inner view closes first (history untouched), inner ring, no Esc effect on the top ring, input / textarea /
contenteditable / dialog / menu keep their keys (caret moves), focus outside the navigation, modifiers,
`defaultPrevented` by the app, held key (one step), `canLeave` sync/async yes/no (one question, a second
key while awaiting dropped and not cancelled, an inner view not asked, wheel turning not asked),
transition, props not set / only one / switched off and on later (listener counted), unmount (listener
gone, no reaction, no error), reduced motion, 0 console errors. Hand test: MT-13.

## Counters on the pieces: `badge` (2026-12-07)

Prop `badge?: (node: NavNode) => string | undefined` (additive; without it the markup is byte-identical,
guarded by a render test). Drawn by `Ring` as an upright pill (fill `surfaces.text`, text
`surfaces.ground`, outline `surfaces.ground`; contrast tested, not colour alone) on the outer rim of
the piece's middle ray, in a separate layer after all pieces so no neighbour covers it; `aria-hidden`,
`pointer-events: none`, no handlers, so taps and `zoneAt` are untouched. At most 3 graphemes
(`Intl.Segmenter`, code points without it), longer text cut with `…`. The name moves inward by the
pill's constant `reserve` (no jumping while turning). No pill where the piece is too narrow (checked
independent of the angle) or where the name would fall below 9 px; the piece's `aria-label` always
carries the full badge (`WheelTexts.badged`, optional, default `"name, badge"`; after the planned
suffix). Pages (top ring) and areas (bottom ring); not the path bar, small wheel or neighbour buttons.
Opacity as the piece (planned 0.5). A throwing function is caught per node. Checked in Chromium
(Playwright, 2026-12-07): pills visible (screenshots light/dark, 390x844, 667x335), taps on a pill's
piece open the page, a change of the app state re-renders the pills, long text, emoji and flags, a
throwing function, 0 console errors. Hand test: MT-11.

## Hub shortcuts (2026-11-22)

Each hub gear (lower, upper) can point to one page. Tap chain (`hubTapAction`): 1. a resolvable
shortcut opens its page; 2. else the old action (lower: jump target, else `extraAction`; upper:
`extraAction` when a jump target exists); 3. a hub with neither assigns the page at the contact as its
shortcut (same rule as Shift+Enter and the drop; ignored during a transition or without a page; the hub
shows the name at once and its gear is lit blue for 500 ms, not with reduced motion; no dialog). A stale
node id counts as no shortcut. Every hub is a focusable `role=button`; its label says what a tap does
(`shortcutFor(name)`, the old label, or `shortcutAssign(name)` / `shortcutEmpty` for the assign tap). Drag from the hub (the ring drawn inside the
gear, at least 32 px, always smaller than the gear's root radius): the gear goes see-through, a
full-colour copy with the name of the page at the contact follows (a touch: 56 px above the finger;
mouse: under the pointer). Drop on the other hub gear (whole gear up to its tip): that page becomes the
dragged gear's shortcut. Drop on the idler gear: removes it (red × on top). Drop elsewhere: nothing.
Keyboard: Enter/Space = tap; Shift+Enter assigns the page at the contact, Delete/Backspace clears it.
Setting a shortcut (tap, Shift+Enter, drop) and removing one (Delete/Backspace, drop on the idler) are announced in the top bar's `role=status` region for 4 s (`WheelTexts.shortcutAssigned(name)` / `shortcutRemovedFrom(hub)` (`'lower'`/`'upper'`; an app's fixed `shortcutRemoved` text is used for both hubs when it gives no function), English defaults "Shortcut removed from the lower hub", optional; unreleased; they replace the app's `status` line meanwhile; an empty text switches that announcement off and the app's `status` stays; the same text twice in a row alternates a trailing no-break space so the live region changes and is read again; when the 4 s end the app's `status` returns and a screen reader may read it once more, not avoidable with one region and left as is), because the lit gear is only visual. Hub keys are ignored with Ctrl/Alt/Meta. The lower hub's tap uses the jump target of the last render (`targetId`), the one its label names. Persistence: `shortcuts` (start value), `onShortcutsChange` (every change) and `shortcutsStorageKey`
(the package keeps them in localStorage itself, loaded on mount; no `window`, blocked storage and
quota errors tolerated). Zones are exclusive (`zoneAt`): a hub only taps/grabs, the teeth and
everything else turn from 2 px on (counted from the angle at pointer-down; the old 8 px that lost the
first pixels and fired a tap action on small turns is gone), pieces tap (8 px) or turn.

## Known Limitations

- **Client-side rendering only, no SSR hydration (2026-12-06):** the first render already reads
  `window` (`matchMedia` for dark mode, reduced motion and mouse in `src/ui/colors.ts`) and, with
  `rememberKey`, the storage for the start page. Server output (light, no reduced motion, first page)
  can differ from the first client render, so hydrating server-rendered markup may mismatch. Render
  `WheelNav` on the client only (e.g. after mount). `renderToString` works, as in the tests, but is not
  a supported deployment. Not changed on purpose.
- **Unmounting with a page open leaves one history entry (2026-12-06):** `useBackGesture` pushes one
  entry when a page opens and removes it when the page closes inside the app. If `WheelNav` is
  unmounted while a page is open (route change, conditional render), that entry stays: one extra Back
  press does nothing visible. A cleanup calling `history.back()` would be wrong when the app itself has
  just navigated (it would undo the app's step), so it is not done. Close the page first or accept the
  extra Back press; check step in `manual_tests/02_zurueck_dunkel.md` (MT-02).
- **Fragment navigation inside an open page (2026-12-07):** a hash link or `location.hash = …` while a
  page is open fires `popstate` too; `useBackGesture` remembers the entry's `location.href` and ignores
  a popstate that lands on the entry itself or differs from it only by the hash (`isFragmentStep`), so
  the page stays. The hash entries themselves stay in the history (they are the app's, not ours): Back
  from there first returns to the page's entry (ignored), then closes the page. Closing the page in
  the app after a hash step goes back one entry only, so the page's entry and the hash entry remain.
  Confirmed in headless Chromium (hash link, real back, reload); hand-test in MT-02. After a reload with
  the page open (`rememberKey`) the surviving entry is reused, so there is one entry, not two.
  Audit round 28 (checked in Chromium with the real hook): with the Navigation API (Chromium, recent
  Safari) the page's entry is found by its key, so (a) a jump over several entries (`history.go(-2)`)
  onto an earlier entry of the same document that differs only by its hash is a real back, not a
  fragment step, and (b) the app's own `replaceState` (query, state) after the page opened no longer
  makes a later hash click close the page (the entry's current url is read, not the one at the push).
  **Without the Navigation API** (older Firefox/Safari) both stay as before: the url alone decides, a
  multi-step jump onto a same-base hash entry keeps the page open until another document is reached,
  and a `replaceState` of the query followed by a hash click closes the page. Check step in MT-02.
  A state left on the entry (`history.state` still the wheel's, no page open: after an in-app close
  following a hash step, or after a reload without `rememberKey`) is reused when the next page opens;
  this was checked in Chromium and does **not** shrink the history: closing again goes back onto the
  entry before it, which is the app's own, so no change.
- **Empty `children` (2026-12-06):** a node with `children: []` is a page piece like one without
  `children` (`hasChildren` in `src/logic/ring.ts`), never an empty ring.
- **Gestures, animation and look: Chromium is covered, devices are not (2026-12-07):** the Playwright suite
  (`e2e/`) drives the real component in Chromium: turning with mouse and touch, swipe to the
  neighbour page, back gesture and history entries, dark mode and reduced motion, no tap box (computed
  outline), keyboard focus contours, the hubs. What stays a device test: the feel of real fingers (flick
  and run-on speed), Safari/iOS and Firefox behaviour (no tap box in Safari, storage that may be
  cleared, `:focus-visible` fallback), safe-area insets, the system's own back gesture. Each
  consuming app repeats the manual navigation tests on a device.
- **Mouse wheel (2026-11-21):** on the wheel view the scroll wheel turns the wheel (or visible
  background gear) under the pointer like a touch would, a roller laid on from above: scrolling down
  on a wheel's right half turns it anticlockwise, on the left half clockwise; nothing within 6 px of
  the vertical middle line. One notch = one page of that wheel (a single pixel event of 100 px or more, e.g. a 120 px notch, counts its whole pages and drops the leftover; smaller touchpad deltas add up; gears at their ratio, settling on a
  page). Only if a mouse exists (`(any-hover: hover) and (any-pointer: fine)`; a touchpad counts
  too). Outside wheels/gears and on open pages the wheel scrolls as before. Ctrl/Meta+wheel (browser zoom, touchpad pinch) is left to the browser: no turn, no `preventDefault`; `preventDefault` only when the event really turns a wheel (not on deltaY 0, Shift+wheel, a sideways swipe or the dead zone, which scroll as before; checked in Chromium, e2e `mouse-wheel`). **Events dropped early are not cancelled either (2026-12-07):** while an open/close animation runs or a pointer, a hub or a carried gear holds a wheel (`transition`, `hubs.held()`, `grip.busy()`), the handler returns before it looks at the event: no turn and no `preventDefault`, so the page behind may scroll (or the browser zoom) during that moment. Not changed: cancelling there would swallow the user's scrolling for a gesture that is about to end; the real feel stays a hand-test (MT-01).
- **Back gesture (2026-12-06):** closing a page and reopening one before the `popstate` of the closing `history.back()` arrives would leave the entry flag set, so the next back gesture skips one level. The transition lock (no open during a close animation) practically rules the window out; Chromium (e2e) has not reproduced it either and the system's own back gesture needs a device, so it is not rebuilt. Hand-test: `manual_tests/02_zurueck_dunkel.md` (quick close + open, then back).
- **Hub shortcuts (2026-11-22):** the drag, drop highlight, carried copy and restart survival were
  checked in Chromium with mouse and touch events (Playwright), but not on a real device: the lift of
  the copy above a finger, drop on the small lower gear with a thumb, Safari/iOS storage that may be
  cleared, dark mode and reduced motion need the manual tests. A shortcut only resolves on the level
  shown (a page of another ring level of a nested tree is not found: the hub falls back). A page with sub-pages (a container) at the contact is itself a piece of the level and so becomes the shortcut: a tap opens its ring, and inside that ring the shortcut does not resolve (e2e `a container at the contact becomes the shortcut …`, MT-09 step 7). `shortcuts`
  is a start value only (later prop changes are ignored). Behaviour change for apps without shortcuts: the two hubs are now always tab stops with a label, and an otherwise inert hub assigns on tap (before, it did nothing). `shortcutEmpty` is also the fallback label of a hub whose old action has no label. Hand-test only: the flash and the tap-assign on a real device (checked in Chromium with mouse and keyboard). The hub grab ends cleanly on a lost pointer capture, window blur or the grabbing pointer's cancel (another finger's cancel is ignored); a stale hold is dropped at the next pointer-down.
- **`tree` is a start value only (2026-12-06, completed 2026-12-07):** `WheelNav` keeps the first tree (`useState(treeProp)`) for everything: the way, the colours, the start pages, the routes. A later `tree` prop is ignored, so an app that builds an equal tree on every render sees no flattened colours and no repeated write of the remembered page (it used to: `colorOf(newTree, oldNode)`, a new `isStartPage` each render). For a new tree remount `WheelNav` with a new `key`. Noted in `WheelNavProps.tree` and the README.
- **Back gesture does not climb ring levels (2026-12-06):** `useBackGesture` only gets an `openNode` while a page is open (`here.type === 'page'`). While an inner ring of a nested tree is shown with no page open, the system Back gesture leaves the app instead of going one level up; the app's own back (path bar, small wheel) works. Only open pages own a history entry; giving rings one would rebuild the history logic, so not done. Check step in `manual_tests/02_zurueck_dunkel.md` (MT-02).
- **Audit wave 6 (2026-12-08):** the focus contour of a `Ring` is only kept while the focus is really inside that ring (an effect after every render), so a piece rebuilt away by an inner ring leaves no orphan contour when the level comes back; the page swipe reads the composed path (`SwipeArea`), so a canvas, field or sideways scroller inside a shadow root is an own gesture there too; the harness has `status=` and `silent=1`. Rejected: the shortened hub name ("Nam…" visible, full name in the aria-label) is not a WCAG 2.5.3 failure, the visible text without its truncation mark is a prefix of the accessible name; `docs/api-mapping.md` lists old `Reib…` names on purpose (old to new mapping of code identifiers, no app names).
- **Keyboard focus is lost when a page opens or closes (2026-12-06):** the focusable pieces (`role=button` in `Ring.tsx`) are rebuilt, so focus falls back to the document; Tab starts again. Pinned by the e2e test `focus falls back to the document …` (`e2e/tests/keyboard.spec.ts`, Chromium: after a page opens and after it closes `document.activeElement` is `body`), not fixed: it would need a rule for where focus goes (the opened page, the piece again) that apps without a heading to focus on cannot share; check step in `manual_tests/02_zurueck_dunkel.md` (MT-06) for the other browsers. The same happens when the page changes through the neighbour buttons or a swipe: `<SwipeArea key={here.node.id}>` remounts, so a focused neighbour button loses focus.
- **Page scroll chaining (fixed 2026-12-08, audit wave 8):** `overscroll-behavior: contain` on `Frame` did nothing (`Frame` is fixed, not a scroll container). It now sits on the page scroller (`[data-page-scroll]` in `WheelNav.tsx`): wheel or touch scrolling on an open page stops at its end and does not scroll the app behind (e2e `layout`, `tall=1` harness option). The wheel view has no scroller; there the mouse wheel is taken by the wheels, as before.
- **First mount size (fixed 2026-12-08, audit wave 8):** `size` starts at 390×700 for the server render and the first render, and a layout effect measures the area with `getBoundingClientRect` before the first paint (the `ResizeObserver` follows later changes), so the wheel no longer flashes the wrong size for two frames (e2e `layout`; `renderToString` still gives the default and warns about nothing).
- **Strict CSP and the focus contours (2026-12-08, decided, not fixed):** a `style-src` without `'unsafe-inline'` blocks the inline `<style>` blocks (`FOCUS_CSS`, `NEIGHBOUR_FOCUS_CSS`); `NO_BOX` removes the default outline, so under such a CSP the keyboard focus contours and outlines disappear and focus is invisible. An app with a strict CSP must allow inline styles for them. A `nonce` prop would be a possible future feature.
- **Focus on pieces outside the visible ring (2026-12-08, decided, not fixed):** page pieces outside the visible part of the upper ring are tab stops, but the wheel does not turn to a focused piece, so the focus can be invisible; Enter opens the page anyway. Possible future: turn the wheel on `:focus-visible`.
- **Foreign popstate states in router frameworks (2026-12-08, not tested):** `history.pushState({ radNavi: 'page' })` carries no router state. Suspicion, unverified: a router framework that reloads or re-resolves on a popstate whose state it does not know could misbehave when the page entry is popped. Not tested with any router.
- **Upper hub out of reach on short viewports (2026-12-06):** `frictionSizes` puts the upper hub's centre at `topY = contact - rTop`, which is negative on a short screen, and `zoneAt` returns `none` for `y < 0`. Computed: 667×335 gives topY -62.7 with hub radius 32 (hub fully above the screen), 740×360 -53.2, 844×390 -41.8 (hub reaches only to y = -9.3); on 1024×768 and 1280×800 only the lower ~22 px of the hub are inside. So on a phone in landscape the upper hub cannot be tapped, grabbed or dropped on by touch (keyboard still works, it is a focusable button); portrait is no better with a realistic visible browser height (address and tool bars take room): the hub's 64 px hit zone is mostly off-screen (375×553: 1 px inside, 360×520: 3 px, 390×664: 25 px; only a full 390×844 screen shows all 64 px), same cause (negative `topY`). Decided, kept as a limitation (the earlier claim that portrait 390×844 is fine only holds for a full-height screen). Not changed; hand-test in `manual_tests/02_zurueck_dunkel.md` (MT-05, landscape). A fix would keep the hub on screen (e.g. clamp `topY` to at least the hub radius, or limit `rTop` so `topY >= hubRadius`), which changes the wheel geometry and needs a device check.
- **Smaller keyboard/label/storage gaps (2026-12-06):** (a) `choose` of an area piece (`WheelNav.tsx`) does not check `transition`, so Enter/Space on an area piece during a transition starts a glide (page pieces go through `openPage`, which does check); (b) the hub labels of the jump target and of `extraAction` are not fitted with `fitLabel` (only shortcut names are), so a long label can overrun the hub; (c) `shortcuts={{}}` together with `shortcutsStorageKey` never loads the stored value (`given` is true), but the first change overwrites the storage; pass `shortcuts` only when the app really owns the value.
- **`canLeave` limits (2026-12-07):** no timeout (a never-settling promise blocks leaving; the app's dialog must end); no `beforeunload` (closing the tab, reload); after a "no" to a multi-step `history.go(-n)` the page stays but its entry sits after the entry jumped to (the url is that entry's, the entries after it are gone); a request to leave while a question is open is dropped, also a `navigateTo` without `force` (its nonce is spent: the app asks again); iOS edge-swipe preview and the shape of the dialog are hand-test only (MT-12). `canLeave` is read at the time of the request (a prop change during an open question does not affect it). Esc and the arrow keys go through the same check (see Keyboard).
- **`navigateTo` and a finger on a wheel (2026-12-07):** a request waits while a finger or the mouse holds a wheel, a gear or a hub (fixed in the audit round 1, e2e `navigate-gesture`); with a hold that never ends (a lost pointer-up on a wheel without the window nets) it waits as long as the keys and the mouse wheel do. A request that targets a page of a ring other than the one shown is set without the opening animation. The remembered page (`rememberKey`) stores only top-ring pages, as for a tap.
- **Badge pills are best effort on small screens (2026-12-07):** the pill is left out where its piece or ring is too small (the label still has the text), so on a phone in landscape or with many pages some pieces show none. Pill and name sizes are fixed estimates (text width by character class), not measured. The two pills at the contact of the two rings can sit next to each other. Looks and legibility on a device: MT-11 only. The app's `badge` function runs on every render (also while turning): no caching in the package.
- **First mouse-wheel notch right after the page load (fixed 2026-12-07, found by the e2e suite):** the
  quick-succession check in `WheelNav` used `e.timeStamp - w.at < 250` with `w.at` starting at 0, so a
  notch within 250 ms of the page load counted as a follow-up and started from a target that was never
  set (observed: Avocado to Cashew, three pages). `w.at` now starts at `NO_NOTCH_YET` (`-Infinity`,
  `followsQuickly` in `src/logic/scroll.ts`); guarded by unit tests and an e2e test, no waiting in the helper.
- **Keyboard limits (2026-12-07):** the keys do not move focus: after the wheels turn, Enter does not open the page at the contact (Tab to its piece, as before); after a page opens or closes focus is on the document (MT-06). Directions follow the tree order, no mirroring for RTL. Screen readers in browse mode keep the arrows (normal). An app handler on `document` that reads Esc without `preventDefault` gets Esc as well (leave `keyboardEscape` off, or register the view with `useInnerLevel`). Custom widgets that read these keys but have no role from the list (a plain `div` with a key handler that does not call `preventDefault`) are not recognised: mark them with `ownGestureSelector`. Real keyboards, screen readers and the Esc/arrow feel on devices: MT-13 only.
- **Not consumed by any app yet**; not published to npm. Git tags v0.1.0, v0.1.1 and v0.2.0 exist (v0.2.0 breaking: `keyboardFocus`, the back button of `Placeholder` and `WheelTexts.backButton` removed). Apps take it by Git tag.
- Dropped from the original: the practice run, the hint line, the close button and the built-in test
  page; its "Test" hub is now the optional `extraAction`. `data-*` attributes were renamed
  (`data-contact`, `data-gear`, `data-sheet="light"` …): local checks reading the old names need
  updating.
- Found in the original and kept as is: `onOpenChange` fires once with `null` on mount.
- **Release state and README (2026-12-07):** At the tag decision update together every place that marks something as unreleased: the README (install section, its list and the **(unreleased)** marks), `docs/api-mapping.md` (the "new, unreleased" notes), the `role="region"` entry below and the install line and links, and the hard-coded tag lists (this file's `Key rules` and Known Limitations lines, `SECURITY.md`, the `README.md` row of the directory table); the JSDoc in `src/ui/props.ts` carries no such mark on purpose (one place less to forget). the last tag is `v0.2.0`; `main` is ahead of it (`navigateTo`, `canLeave`, `badge`, `keyboardEscape`/`keyboardArrows`, a deeper `startNode`, wheel and back-gesture fixes, `tree` as a start value). README.md still installs `#v0.2.0` and says so; the install section lists what is only on `main` and the sections of the new props are marked **(unreleased)**, so a reader of the `v0.2.0` tag is not promised features it lacks. The README links (props, api-mapping, manual tests, LICENSE) point to `blob/main` and show the `main` docs. No version change and no tag are made from here: Tobias sets the next tag, and at that moment the README marks, the install line, the links and this entry are updated together. The open PR #50 (`claude/release-0.2.1`, bumps to 0.2.1 and pins the links to `blob/v0.2.1`) predates the changes since and is stale; it should be closed or redone when the tag is decided.
- Dead parts removed (2026-12-02, breaking before the first tag; nothing consumes the package yet):
  export `keyboardFocus`, the never-visible back button of `Placeholder` (props `back`/`onBack`) and
  the text `WheelTexts.backButton`.
- **Reload with a page open, without `rememberKey` (2026-12-07):** the page's history entry (state `{radNavi: 'page'}`) survives the reload, the wheel shows and no page is open. One Back press then goes to the entry before it (the same view, nothing visible), the second leaves the app. Opening a page afterwards reuses that entry (no push), closing it goes one entry back: consistent, no extra entry (e2e `back-gesture`, check step in MT-02). Not fixed on purpose: the dead entry cannot be removed safely. `history.back()` on mount would run twice in React StrictMode and would undo a step of the app's own router; `replaceState` would only clear the state, the entry before it (and the dead Back press) would stay and a page opened later would add one more entry; a `popstate` handler that goes back on its own would navigate for the user. With `rememberKey` the page reopens and the entry is used (no dead press).
- **System Back and an in-app close within a few ms (2026-12-08):** the close effect of `useBackGesture` calls `history.back()` without checking that its entry still exists, so a system Back and an in-app close (Esc) within a few milliseconds can traverse the history twice. Only reproducible synthetically (with `canLeave`); decided not to fix.
- **A tap during a running transition gives no feedback (2026-12-08):** Enter or a tap on a piece or a hub while a transition runs is ignored without any sign (the transition lock); decided not to fix.
- **Forward after closing in the app (2026-12-07):** open a page (history index 1), close it in the app (Esc, small wheel: index 0), then the browser's Forward (or `history.go(1)`): the wheel shows, but the browser stands on the page's old entry (index 1, state `{radNavi: 'page'}`), so the next Back press only goes to index 0 (one dead press, the same effect as after a reload without `rememberKey`; the invariant "page open ⇔ index 1" does not hold for that moment). Opening a page there reuses the entry (no push), so the history does not grow. Not fixed on purpose: a `popstate` handler that answers a forward step onto our entry with `history.back()` would navigate for the user and has a race (a tap that opens a page right after the Forward would reuse the entry just before the bounce moves away from it, leaving the page open on index 0), would also fire for a leftover entry of an unmounted instance or of an app router that owns that entry, and cannot be told from the app's own forward navigation without the Navigation API. Pinned by the e2e test `Forward after closing in the app lands on the stale entry …` (`e2e/tests/back-gesture.spec.ts`), check step in MT-02.
- **Browser baseline and `matchMedia` (2026-12-07):** `useMedia` uses `MediaQueryList.addEventListener`, which Safari knows from 14; the documented baseline is Safari 16.2 (README), so no fallback to `addListener`.
- **Refs written during render (2026-12-07):** the refs behind `canLeave` (`leaveCheck`, `live`, `wayChanges`) and `onOpenChange` are now written in a layout effect. The other "latest value" refs (`useKeyboardNav`, `useHubGrab`, `useShortcuts`, `useGrip`, `onMouseWheel`) still are assigned during render: idempotent, they only copy the latest props, so a render that React throws away leaves at worst a newer prop than the committed one for a handler that runs before the next commit. Left as is.
- **`role="region"` on the frame (2026-12-07):** `Frame` is `role="region"` (label `texts.navigation`), not `dialog` as in v0.2.0 (#20, after the tag, so unreleased): the frame is not a modal dialog, the back gesture and not a focus trap leave it. App tests or selectors for `role=dialog` need `region`. Listed in the README's unreleased list.
- Neighbour swipe/button onto a container opens its ring, and the hub falls back when `jumpTarget` is not on the shown level: MT-08 hand-test only; for MT-07 the key (`ArrowRight` onto a container, then Esc: the wheel stands on the container) is an e2e test (`keys`), swipe and button are by hand (MT-07 in `manual_tests/02_zurueck_dunkel.md`; the way back to the ring stands on the container: step 3).
- The coupling guard forbids app words in `src/`.
- **Sideways wheel events (2026-12-07):** `wheelIsSideways` (|deltaX| > |deltaY|, or `shiftKey`: Chromium on Linux/Windows reports Shift+wheel as `deltaX` 0 / `deltaY` 120, which used to turn the wheel and be swallowed, e2e `mouse-wheel`) leaves a touchpad's sideways swipe and Shift+wheel to the page and the browser; its small `deltaY` no longer adds up to a turn (it did: 16 events of 60/8 turned a page and cancelled the history swipe). Diagonal counts as vertical.
- **Keys rest in sideways scrolling boxes (2026-12-07):** `ownGesture` in `WheelNav.tsx` (a `canvas`, `video`, an element matching `ownGestureSelector`, or an ancestor with `overflow-x: auto|scroll` and `scrollWidth > clientWidth`) also silences `keyboardEscape`/`keyboardArrows` there, as it does the swipe to the page beside; documented in `props.ts` and the README. `KEY_OWNERS` includes `toolbar`, `menuitem*`, `switch`, `scrollbar` and a focusable `separator`; an open `auto`/`hint` popover (`OPEN_ESC_POPOVER`) owns the keys too, and Esc with such a popover open anywhere in the document is left to it (it closes it, the page stays); a `popover="manual"` holds neither Esc nor the arrows back, whether the focus is outside or inside it (decided 2026-12-07: the app manages it, a real widget inside it is a key owner by its own element or role); asked separately from `KEY_OWNERS` in a try/catch, since an unknown pseudo-class would make `closest` throw for the whole list in browsers before Safari 17 / Firefox 125. The sideways box, `canvas` and `ownGestureSelector` rules are covered in Chromium with a real scrolling box (e2e `own-gesture`); the feel with real fingers stays a device test. **Shadow DOM (2026-12-07):** the listener sits on the window, where `event.target` is the shadow host for a key inside a shadow root; `useKeyboardNav` therefore takes `composedPath()[0]` as the target and passes the path on (`ownsKeys`, scope check by `path.includes(root)`, `ownGesture` walks the path): a field inside a shadow root keeps its keys (e2e `keys`, harness `shadow=1`; a closed shadow root hides its inside from the path, then the host counts).
- **Accessibility details (2026-12-07):** the last path entry carries `aria-current="page"` while a page is open and `aria-current="location"` on the wheel view (`Frame` prop `current`, default `page`; the root is where the wheels are, not a page); the `role="status"` region is always in the page (empty without `status`). The default badge label `Name, 7` stays (the package cannot know what is counted): apps should set `texts.badged` (`Name, 7 unread`), recommended in `props.ts`/README. The hubs say only the name of their page, no badge: not a defect (a hub is a shortcut button, the pill belongs to the piece it counts).
- **Badge cost measured (2026-12-07):** 200 pieces with a badge each cost 1.4 to 2.9 ms per render in Node 22 (`fitBadge` including `Intl.Segmenter`), i.e. 7 to 15 µs a piece; real trees have 10 to 40 pieces, so well under 1 ms. No cache added.
- **`startNode` deeper in the tree (2026-12-07):** a `startNode` that is a page of an inner ring (not of the top ring) now opens there: `WheelNav` builds the way with `routeTo`/`planGoTo` as for a first `navigateTo` request (the way, the stack of the wheels), but, like every start, without `onStep`/`onPage`; the open page is reported by `onOpenChange`. A `navigateTo` on the first render still wins over it. An area, a container or an unknown id stays ignored (a container of the top ring still only turns the wheel to it, as before). `rememberKey` still stores and reopens only pages of the top ring (an inner page leaves the stored one); a deep `startNode` wins over the remembered page.
- **Storage props (2026-12-07):** `rememberStorage` is for the remembered page only. The hub shortcuts always use `localStorage` under `shortcutsStorageKey` (blocked storage tolerated) or the app's own store through `shortcuts` / `onShortcutsChange`; `useShortcuts` has an optional fourth `storage` parameter (exported hook) that `WheelNav` does not use. Documented in `props.ts`; a second storage prop was not added.
- **A request during a gesture that opens a page (2026-12-07):** `navigateTo` waits for the end of a gesture (`busy`), also when the gesture itself opens a page (a tap on a piece); the request is carried out afterwards, the last one wins (e2e `navigate-gesture`). Documented in `props.ts` and the README.
- **A second finger on a wheel (2026-12-07):** `useGrip` holds one pointer at a time; a new press takes the hold over (a stale hold whose up never came is dropped like this, as with the hubs), the first finger's up and moves are then ignored. A window `blur` or a pointer cancel that does not reach the SVG now ends a stuck hold (`useGrip` `onIdle`, like `useHubGrab`), so the keys, the mouse wheel and `navigateTo` are not blocked for good (`tests/ui/grip-hook.test.ts`).
- **Kept on purpose (audit wave 2, 2026-12-07):** `Ring`'s prop `initialFocusedId` (used by a test only), `GripWheel.tap`'s second parameter `distance` (not read by `WheelNav`) and the `ring` returned by `useRingPath` stay: `Ring`, `GripWheel` and `useRingPath` are exported and documented in `docs/api-mapping.md`, removing a prop, a parameter or a field would break callers. `labelOpacity` etc. stay exported.
- **Drag tests and the speed of the finger (2026-12-07):** a drag that is let go while still moving is thrown on by its speed (`throwOff`, `coast`), which comes from the event timestamps; under load the same 65 px drag (0.47 of a page) settled on the page before or snapped back. That is the intended behaviour (a drag below half a page without speed springs back), the old e2e test relied on the speed by accident. The e2e drags now rest before they let go and use distances clearly on one side of half a page.

- **Wave 7 notes (2026-12-08):** (1) the app-word test reports only the file name (`expect(forbidden.test(text), path).toBe(false)`), never the matching word; a word-list file that is set but unreadable fails with a clear message without any word; the skip names are English. (2) `nav.settled()` also waits for rest; `hubs.spec.ts` waits for its page with `expectCurrent` instead of accepting a glide state. (3) An empty announcement text now clears an announcement that is still showing (the app's `status` returns at once; e2e `quietremove=1`). (4) "Shortcut set" is announced only when the assignment took effect (not for the same target again, not for a rejected id). (5) A piece ignores Ctrl/Alt/Meta with Enter and Space (IME switch, Alt+Space window menu), like the hubs.

- **Wave 5 notes (2026-12-07):** (1) `ownsKeys`/Esc: the open-popover question (`popoverOpenFor` in `keys.ts`) now also asks the shadow roots around the key's target (`getRootNode` up through the hosts) and the shadow roots on the composed path, each inside its own try/catch, so Esc on the button that opened a popover inside a shadow root closes the popover and not the page (unit tests with fakes, e2e `shadow=1` in `keys.spec.ts`; a popover in a shadow root elsewhere in the document, away from the focus, is still not seen). (2) `mergeTexts` takes only keys that exist in `DEFAULT_TEXTS` (`Object.hasOwn`): an own key `__proto__` or `constructor` of a `texts` object from `JSON.parse` no longer reaches the result (its prototype was settable; no global pollution), unknown keys are dropped (types never allowed them). (3) The tap flash keeps its state as an object, so a repeated `setFlash` for the same hub restarts the 500 ms; a second tap on a hub that just got a shortcut opens the page instead of assigning, so this is hardening, not a visible change. (4) `NEIGHBOUR_FOCUS_CSS` and `FOCUS_CSS` (rings and hubs) are both internal to `colors.ts`, neither is exported by `src/index.ts` or documented; kept consistent on purpose. (5) The `data-lit` flash and the status announcement are tested by recording the state (`MutationObserver`) and waiting for the signal, not by polling a real-time window.

- **Wave 4 notes (2026-12-07):** (1) the tint and mark of a gear highlight have one key per source (`drag` / `flash`): a tap-flash and a carried gear can light the same hub at once (e2e `hubs`, dev build). (2) The neighbour buttons are real `<button>`s on the sheet: `NEIGHBOUR_FOCUS_CSS` draws a two-line contour on `:focus-visible` only (no `NO_BOX` there, its inline `outline: none` would beat the stylesheet; the tap highlight stays off). (6) The lower hub that jumps shows the target's name, so its label must contain it (WCAG 2.5.3): `WheelTexts.jumpToTargetNamed` (optional, default `Jump to the suggested page: Name`; an app that sets only `jumpToTarget` gets `<its text>: Name`), merged by `mergeTexts` in `props.ts`, which also ignores `undefined` override values (`texts={{ neighbour: undefined }}` keeps the default; not exported). (7) `nameOf` (page table name over the tree's) is used by the hubs, the carried copy and the neighbour buttons; the rings and the path bar show `node.name`. (8a) `useBackGesture` renews `back`/`guard` in a layout effect (no window of a frame with a stale `from`); the refs that are assigned during render stay as described under "Refs written during render". (8b) The `<svg>` root has no role on purpose: the Chromium accessibility tree shows it as a generic container (`SvgRoot`) whose children are all reachable buttons; no `img` role hides them. Not checked in Safari/VoiceOver or Firefox (device test).

*Last updated: 2026-12-08 (audit wave 8: page scroller `overscroll-behavior: contain`, size measured before the first paint, empty word-list file fails, structural tap-box guard, upper hub in portrait corrected, CSP/focus/router limitations documented; earlier audit wave 7: word test never prints a word, `settled()` waits for rest, empty announcement clears, assign announced only when it took effect, pieces ignore Ctrl/Alt/Meta, two limitations documented; earlier audit wave 5: popover in shadow roots, `mergeTexts` hardening, hub shortcut announcements, forward-after-close documented, e2e determinism, test counts; earlier audit wave 4: keys in shadow roots and manual popovers, canLeave gate freed by a forced `navigateTo`, labelled jump hub, neighbour focus contour, unique highlight keys, e2e dev build and `entryReady`; earlier changes: git history)*
