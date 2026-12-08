# Critical User Paths — rad-navi

**Purpose:** Core workflows that must not break. Audit validates these end-to-end.
Status 2026-12-08: logic + React components built (see CLAUDE.md). `[x]` = covered by automated tests (`tests/` with vitest, and the Chromium browser suite in `e2e/`, `npm run e2e`); `[ ]` = hand-test on a device only (see manual_tests/). A line can be `[x]` and still name what stays a device test. Not yet consumed by an app.

- [x] **Every page is reachable** — a tap on an area brings it to the contact, a tap on a page opens it
- [x] **Swipe to the neighbouring page** — the swipe rule is covered by logic tests, the real touch swipe in Chromium (e2e `turn-swipe`); "not when the finger starts on a sideways-scrolling box, a `canvas`, a field or `ownGestureSelector`" with a real scrolling box, canvas and selector (e2e `own-gesture`); the feel on a real device stays a hand-test (`manual_tests/`)
- [x] **System back goes one level back** — first views inside a page, then the page, then the wheel; the history does not grow (e2e `back-gesture`, `open-close`: Chromium's back, hash links, inner level, reload with `rememberKey`). The real back gesture on iOS/Android, the history menu, unmount and quick close + open stay a device test (`manual_tests/02_zurueck_dunkel.md`). Limitation: on an inner ring with no page open the system Back leaves the app (only open pages own a history entry)
- [x] **The app remembers the last page** — opt-in (`rememberKey`): a restart opens the remembered page of the top ring; no time limit, a stale or unknown id falls back to the first page
- [x] **Light and dark mode, reduced motion** — follow the phone: automated in Chromium with emulated media, also switched while the app runs (e2e `media`: no transition states with reduced motion, the page stays on its light sheet in dark mode); the real phone setting, contrast by eye and the look stay a device test (`manual_tests/02_zurueck_dunkel.md`)
- [x] **No tap or focus boxes around wheel pieces** — guard test
- [x] **Hub shortcuts** — tap a hub gear opens its page (a hub with neither shortcut nor jump target/extra action assigns the page at the contact on the first tap); drag it onto the other hub gear sets the page at the contact, onto the idler gear removes it; teeth only turn; survives an app restart (`shortcutsStorageKey` or `onShortcutsChange`)
- [x] **Show a node from app code (`navigateTo`)** — a page, area or container opens like a tap, once per nonce, also as the very first render (it is the start, nothing else opens first), and it waits for a running transition or pointer gesture; an unknown id does nothing (`tests/ui/navigate-to-*`, `tests/logic/route.test.ts`, e2e `navigate-to`, `navigate-gesture`)
- [x] **Ask before leaving a page (`canLeave`)** — a "no", a throw or a rejected promise stays; every way off an open page asks (back, path bar, small wheel, neighbour, `navigateTo` unless `force`), a second request while one is awaited is dropped, a late "yes" for a page that is gone is ignored (`tests/logic/leave.test.ts`, `tests/ui/can-leave-ui.test.tsx`, e2e `leave`)
- [x] **Counters on the pieces (`badge`)** — pill, cut text, full screen reader label, taps go through (`tests/logic/badge.test.ts`, `tests/ui/badge-*`, e2e `badge`); looks on small screens stay a device test (MT-11)
- [x] **Keyboard (`keyboardEscape`, `keyboardArrows`)** — Esc goes back, arrows move through pages and areas, fields, dialogs, menus, an open popover, canvas and sideways scrolling boxes keep their keys, nothing registered without the props (`tests/logic/keys.test.ts`, `tests/ui/keyboard-*`, e2e `keys`, `keyboard`, `own-gesture`); screen readers and real keyboards stay a device test (MT-13)
- [x] **Mouse wheel turns the wheel under the pointer** — one notch one page, the pointer's side sets the direction, nothing on the middle line, Ctrl/Meta+wheel, Shift+wheel and sideways swipes stay the browser's, small touchpad deltas add up (`tests/logic/scroll.test.ts`, `tests/logic/touchpad-rest.test.ts`, e2e `mouse-wheel`); a real mouse and touchpad stay a device test (MT-01)
- [x] **Landscape phone (viewport 667x335 with browser bars; 667x375 full screen)** — the lower hub works by touch and mouse, a page opens; the upper hub lies above the visible area and works by keyboard only (known limitation, stated by e2e `landscape` for both viewports so a fix makes it fail on purpose); notch and safe area stay a device test (MT-05)
- [x] **The tree comes from the app** — no app data inside the package (the first tree is kept: a new tree object on every render changes nothing, e2e `tree-start-value`)

| Path | Impact | Audit Check |
|---|---|---|
| Tree passed in, not imported | the package is useless to a second app otherwise | grep: no import of app modules in `src/` |
| Zones exclusive | a tap action on the teeth or a turn from a hub bring back the lost-pixels bug | `tests/logic/zones.test.ts` grid over screen sizes |
| Shortcuts survive a restart | the user loses their setup | `tests/logic/shortcuts.test.ts` (roundtrip, fake storage) |
| Wheel geometry rules | visual glitches only show on a device | unit tests carried over from the original app |
| The real component in a browser | gestures, history and focus are not covered by geometry tests | `npm run e2e` (Chromium, `e2e/tests/`), CI job `E2E (Chromium)` |
