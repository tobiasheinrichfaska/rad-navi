# Critical User Paths — rad-navi

**Purpose:** Core workflows that must not break. Audit validates these end-to-end.
Status 2026-12-06: logic + React components built (see CLAUDE.md). `[x]` = covered by automated tests (tests/); `[ ]` = hand-test on a device only (see manual_tests/). Not yet consumed by an app.

- [x] **Every page is reachable** — a tap on an area brings it to the contact, a tap on a page opens it
- [x] **Swipe to the neighbouring page** — swipe itself is covered by logic tests; "not when the finger starts on a sideways-scrolling table or a field" (`ownGestureSelector` in `WheelNav.tsx`) has no test: hand-test only (`manual_tests/`)
- [ ] **System back goes one level back** — first views inside a page, then the page, then the wheel; the history does not grow (`manual_tests/02_zurueck_dunkel.md`). Limitation: on an inner ring with no page open the system Back leaves the app (only open pages own a history entry)
- [x] **The app remembers the last page** — opt-in (`rememberKey`): a restart opens the remembered page of the top ring; no time limit, a stale or unknown id falls back to the first page
- [ ] **Light and dark mode, reduced motion** — follow the phone (`manual_tests/02_zurueck_dunkel.md`)
- [x] **No tap or focus boxes around wheel pieces** — guard test
- [x] **Hub shortcuts** — tap a hub gear opens its page (a hub with neither shortcut nor jump target/extra action assigns the page at the contact on the first tap); drag it onto the other hub gear sets the page at the contact, onto the idler gear removes it; teeth only turn; survives an app restart (`shortcutsStorageKey` or `onShortcutsChange`)
- [x] **The tree comes from the app** — no app data inside the package

| Path | Impact | Audit Check |
|---|---|---|
| Tree passed in, not imported | the package is useless to a second app otherwise | grep: no import of app modules in `src/` |
| Zones exclusive | a tap action on the teeth or a turn from a hub bring back the lost-pixels bug | `tests/logic/zones.test.ts` grid over screen sizes |
| Shortcuts survive a restart | the user loses their setup | `tests/logic/shortcuts.test.ts` (roundtrip, fake storage) |
| Wheel geometry rules | visual glitches only show on a device | unit tests carried over from the original app |
