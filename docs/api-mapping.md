# API mapping: German original to English package

Source of the old names: the original private web app (`src/logic/navigation/`: `ring.ts`, `rad.ts`, `getriebe.ts`,
`auswahlrad.ts`, `baum.ts`). New names: `rad-navi/src/logic/`. The ported parts behave as in the
original; the one structural change is that the tree is an input (see "tree.ts (from baum.ts)" below). Since v0.2.0 the
package has new props and logic that the original never had (`navigateTo`, `canLeave`, `badge`,
`keyboardEscape`, `keyboardArrows`, a deeper `startNode`, `onIdle` of the grip, ...): they are
listed under "New in the English package" and in the table "Props, texts" below, and marked
unreleased there where the last tag (v0.2.0) does not have them yet. Parameter and field names were
translated too (`dreh` to `turn`, `mitte` to `middle`, `breite` to `width`, `zaehne` to `teeth`, ...).

## wheel.ts (from rad.ts)

| Old           | New           | Meaning                                                                                                                                                                                                                                                                                                  |
| ------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `radWinkel`   | `wheelAngle`  | Angle of a point seen from a centre (0 = top, clockwise)                                                                                                                                                                                                                                                 |
| `winkelDiff`  | `angleDiff`   | Shortest signed turn between two angles                                                                                                                                                                                                                                                                  |
| `feldBreite`  | `fieldWidth`  | Width of one of n equal fields                                                                                                                                                                                                                                                                           |
| `feldMitte`   | `fieldMiddle` | Centre angle of field i on a wheel turned by `turn`                                                                                                                                                                                                                                                      |
| `Keil`        | `Wedge`       | A drawn field: `middle`, `width` (was `mitte`, `breite`)                                                                                                                                                                                                                                                 |
| `feldKeil`    | `fieldWedge`  | Wedge of field i on a wheel turned by `turn`                                                                                                                                                                                                                                                             |
| `sanft`       | `smooth`      | Cubic ease in/out of p in [0, 1]                                                                                                                                                                                                                                                                         |
| `entfalten`   | `unfold`      | Fields of a level unfolding out of the field they were opened from                                                                                                                                                                                                                                       |
| `keilPfad`    | `wedgePath`   | SVG path of a ring piece (arcs in pieces of at most a quarter turn)                                                                                                                                                                                                                                      |
| `zahnradPfad` | `gearPath`    | SVG path of a gear outline (`teeth`, `root`, `tip`); `teeth` a whole number 1 to 1000, else `''`; `root` and `tip` must be finite numbers, no guard (the UI passes fixed values), otherwise the path is invalid (`NaN` or `Infinity` in its coordinates)                                                 |
| `abwurf`      | `throwOff`    | Release speed from recent samples (`{t, turn}`); 0 after a rest                                                                                                                                                                                                                                          |
| `schwung`     | `momentum`    | One step of the wheel running on after a flick; returns `{turn, v}`; a non-finite `v`, `ms` or `stop` gives the turn unchanged (a non-finite `turn` counts as 0) and speed 0, a `friction` that is non-finite or `<= 1e-9` glides the straight distance and stops, so nothing becomes `NaN` (unreleased) |

## ring.ts (from ring.ts)

| Old                 | New               | Meaning                                                                                                                                                              |
| ------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Gruppe`            | `Group`           | An area in the row: `node`, `start`, `count` (was `knoten`, `start`, `anzahl`)                                                                                       |
| `Gliederung`        | `Layout`          | Areas and pages of a level: `groups`, `pages` (each `{node, group}`)                                                                                                 |
| `gliederung`        | `layoutOf`        | Layout of a level node (a field without children is its own page)                                                                                                    |
| `seitenBreite`      | `pageWidth`       | Angle one page takes                                                                                                                                                 |
| `gruppenMitte`      | `groupMiddle`     | Coordinate of an area's middle                                                                                                                                       |
| `Lage`              | `Placement`       | How a wheel lies: `offset`, `direction` (was `versatz`, `richtung`)                                                                                                  |
| `OBEN`              | `TOP`             | Placement of the wheel with offset 0, counting clockwise                                                                                                             |
| `seitenKeil`        | `pageWedge`       | Wedge of page k at position t                                                                                                                                        |
| `gruppenKeil`       | `groupWedge`      | Wedge of area i at position t (as wide as its pages)                                                                                                                 |
| `seiteBei`          | `pageAtPointer`   | The page at the pointer for position t                                                                                                                               |
| `seiteUnter`        | `pageUnder`       | The page under an angle of a wheel lying as `placement`                                                                                                              |
| `gruppeUnter`       | `groupUnder`      | The area under an angle                                                                                                                                              |
| `zuGruppe`          | `toGroup`         | Position nearest to t at which area i stands at the pointer                                                                                                          |
| `einrastenGruppe`   | `snapToGroup`     | Where a wheel turned by the areas settles (nearest area middle)                                                                                                      |
| `einrastenSeite`    | `snapToPage`      | Where a wheel turned by the pages settles (nearest page)                                                                                                             |
| `tFuerDrehung`      | `positionForTurn` | How far t moves when the finger turns a wheel by an angle                                                                                                            |
| `Reibmasse`         | `FrictionSizes`   | Sizes of the two coupled wheels (`rTop`, `rBottom`, `contact`, `topY`, `bottomY`; was `rOben`, `rUnten`, `kontakt`, `obenY`, `untenY`)                               |
| `reibmasse`         | `frictionSizes`   | The wheel sizes for a screen `width` × `height` (`margin` was `rand`)                                                                                                |
| `strahlSchrift`     | `rayTextRotation` | SVG rotation of a name along a ray so it never reads upside down                                                                                                     |
| `schriftFuerStrahl` | `fontSizeForRay`  | Font size for a name along a ray of a given length (the width comes from an estimate per character: CJK, emoji, M and W are wider, unreleased)                       |
| `wischen`           | `swipe`           | Classifies a swipe: +1 next page, -1 previous, 0 none; 0 also for a non-finite `dx`, `dy` or `ms` and for `ms < 0` (before, `swipe(-100, 0, -5)` gave 1; unreleased) |
| `nachbar`           | `neighbour`       | Page beside another in its area, none at the ends (no wrap); the page is found by its `id`, not by object identity (a rebuilt tree works; unreleased)                |

## gears.ts (from getriebe.ts)

| Old                | New                | Meaning                                                                                                                                  |
| ------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `Punkt`            | `Point`            | A point `{x, y}`                                                                                                                         |
| `ZAHNZAHLEN`       | `TOOTH_COUNTS`     | Tooth counts; keys `unten`/`verbundKlein`/`verbundGross`/`zwischen`/`oben` became `bottom`/`compoundSmall`/`compoundLarge`/`idler`/`top` |
| (inline union)     | `GearName`         | The five gear names (was the inline type of `Getrieberad['name']`; new export)                                                           |
| `Getrieberad`      | `Gear`             | One gear: `name`, `x`, `y`, `teeth`, `pitchRadius` (was `zaehne`, `teilkreis`)                                                           |
| `Zahnradzug`       | `GearTrain`        | The train: `module` (was `modul`), `gears` (was `raeder`)                                                                                |
| `zahnradzug`       | `gearTrain`        | Builds the train between a lower and an upper hub (`zigzag` was `zickzack`)                                                              |
| `kopfkreis`        | `tipRadius`        | Tip radius of a gear                                                                                                                     |
| `verhaeltnis`      | `ratioOf`          | Turn of a gear per unit turn of the lower hub gear (signed)                                                                              |
| `hintergrundradAn` | `backgroundGearAt` | The background gear under a point, the one drawn last; none for hub gears                                                                |
| `uebersetzung`     | `overallRatio`     | Overall ratio upper / lower hub gear (-1)                                                                                                |
| `eingriff`         | `mesh`             | Turn of a gear meshing with another so a tooth stands in a gap                                                                           |
| `drehungen`        | `turns`            | Turn of every gear of the train for a given lower hub turn                                                                               |

## picker.ts (from auswahlrad.ts)

Public helpers for custom choice wheels (pickers); `WheelNav` itself does not use them. The same
holds for `snapToGroup` (ring.ts), `overallRatio` (gears.ts) and `RingPiece.labelOpacity` (Ring.tsx):
exported for apps that build their own rings, kept for compatibility.

| Old         | New        | Meaning                                                                                      |
| ----------- | ---------- | -------------------------------------------------------------------------------------------- |
| `obenIndex` | `topIndex` | The field at the top of a choice wheel turned by `turn`                                      |
| `drehFuer`  | `turnFor`  | The nearest turn that brings field i to the top; 0 when `n <= 0` (before, `NaN`; unreleased) |

## tree.ts (from baum.ts)

The app's own data is no longer part of the package. These were removed and must be supplied by the
app: `SEITEN` (page table, now a `PageTable` the app passes in), `TEST_REITER` (app specific, no
equivalent), `BAUM` (the tree, now built by the app with `distributor` / `areaNode`), and the id
unions `SeitenId` / `BereichId` (page and area ids are plain strings now).

| Old                         | New             | Meaning                                                                                                                                                                                                                                   |
| --------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Seite`                     | `PageInfo`      | What the app says about a page: `name`, optional `planned` (was `name`, `geplant`; `heuteIn` dropped, it was app documentation)                                                                                                           |
| (`Record<SeitenId, Seite>`) | `PageTable`     | The app's pages by page id; passed to `areaNode`                                                                                                                                                                                          |
| `Knoten`                    | `NavNode`       | Tree node: `id`, `name`, `children`, `page`, `planned` (was `kinder`, `seite`, `geplant`)                                                                                                                                                 |
| `verteiler` (not exported)  | `distributor`   | Distributing node; planned only when all children are (now exported)                                                                                                                                                                      |
| `bereich` (not exported)    | `areaNode`      | Area of any number of pages taken from a `PageTable`; node id `<area>/<page>`; now takes the table as first argument, accepts any page count, throws on an unknown, duplicate or empty page id (page ids must not be empty; now exported) |
| `seitenIn`                  | `pagesIn`       | Page ids at the ends of a tree, in order                                                                                                                                                                                                  |
| `knotenMitSeite`            | `nodesWithPage` | Every node that shows a page (one per area)                                                                                                                                                                                               |
| `wegZu`                     | `pathTo`        | Nodes from the root to the node with an id (empty if absent)                                                                                                                                                                              |
| `bereichVon`                | `areaOf`        | The root child a node belongs to (the root for the root)                                                                                                                                                                                  |

None of the old functions in `tree.ts` read module-level data any more; they took the tree as a
parameter already, only the constants were removed.

## UI (src/ui/, from the original `src/ui/navigation/`)

Everything the app owns now comes in through `WheelNavProps` (`src/ui/props.ts`); the package imports
no app data and shows no hard-coded text (`WheelTexts`, English defaults in `DEFAULT_TEXTS`).
Everything below is re-exported from `src/index.ts`, together with the logic exports above.

### Components

| Old                | New           | File            | Meaning                                                                                         |
| ------------------ | ------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `ReibNavi`         | `WheelNav`    | `WheelNav.tsx`  | The two coupled wheels, the open page and the swipe/back handling                               |
| `Ring`             | `Ring`        | `Ring.tsx`      | One ring of pieces with names along the ray                                                     |
| `Ringgeist`        | `RingGhost`   | `Ring.tsx`      | Page growing out of / shrinking into its piece                                                  |
| `Ringstueck`       | `RingPiece`   | `Ring.tsx`      | A ring piece (`node`, `wedge`, `color`, `opacity`, `labelOpacity`, `marked`, `label`, `choose`) |
| `MiniRad`          | `MiniWheel`   | `MiniWheel.tsx` | Small wheel on a detail page that goes one level back                                           |
| `RaederwerkHinten` | `GearsBehind` | `GearTrain.tsx` | The gears behind the wheels                                                                     |
| `Nabenraeder`      | `HubGears`    | `GearTrain.tsx` | The two hub gears in front                                                                      |
| `Rahmen`           | `Frame`       | `Frame.tsx`     | Full-screen frame with the way at the top and the status line                                   |
| `Einblenden`       | `FadeIn`      | `Frame.tsx`     | A page fades in a little from below                                                             |
| `Platzhalter`      | `Placeholder` | `Frame.tsx`     | Page the app does not draw (yet); texts from `WheelTexts`                                       |

### Props, texts

| Old                                           | New                                                  | File       | Meaning                                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `NaviProps`                                   | `WheelNavProps`                                      | `props.ts` | Props of `WheelNav`                                                                                                       |
| `baum`                                        | `tree`                                               | `props.ts` | The tree (`NavNode`)                                                                                                      |
| (`SEITEN`, imported)                          | `pages`                                              | `props.ts` | The app's `PageTable` (names of the jump target and of the hub shortcuts, also on the carried copy)                       |
| `seiteZeigen`                                 | `pageFor`                                            | `props.ts` | Real page for a page id, or none (placeholder)                                                                            |
| `seiteGanz`                                   | `fullHeight`                                         | `props.ts` | Page divides the whole height itself                                                                                      |
| `startBereich`                                | `startArea`                                          | `props.ts` | Id of the area the wheels open on                                                                                         |
| `startKnoten`                                 | `startNode`                                          | `props.ts` | Node id of a page open from the start                                                                                     |
| `sprungziel`                                  | `jumpTarget`                                         | `props.ts` | `() => string \| undefined`: node id for the lower hub; off the level shown it falls back to `extraAction`                |
| `onOrt`                                       | `onOpenChange`                                       | `props.ts` | Open page changed (node id, null = wheel)                                                                                 |
| `onSchritt`                                   | `onStep`                                             | `props.ts` | Every way forward or back (now optional)                                                                                  |
| `onSeite`                                     | `onPage`                                             | `props.ts` | A page at the end of the tree is shown (now optional)                                                                     |
| `status`                                      | `status`                                             | `props.ts` | Short line in the top bar                                                                                                 |
| `onTest` + built-in test page + `TEST_REITER` | `extraAction` (`ExtraAction`: `label`, `onActivate`) | `props.ts` | Optional extra hub button, label from the app (lower hub: no jump target on the level; upper hub: only with `jumpTarget`) |
| (inline German picker selector)               | `ownGestureSelector`                                 | `props.ts` | Fields on a page that handle touch themselves                                                                             |
| (German strings)                              | `texts` / `WheelTexts` / `DEFAULT_TEXTS`             | `props.ts` | `navigation`, `path`, `jumpToTarget`, `planned`, `neighbour`, `backTo`, `placeholderPlanned`, `placeholder`               |
| (none)                                        | `navigateTo` (`NavigateTo`)                          | `props.ts` | Show a node from app code (new, unreleased: see "route.ts, useNavigateTo.ts" below)                                       |
| (none)                                        | `canLeave`                                           | `props.ts` | Ask before an open page is left (new, unreleased: see "leave.ts" below)                                                   |
| (none)                                        | `badge`                                              | `props.ts` | Counter pill on a ring piece (new, unreleased: see "badge.ts" below)                                                      |
| (none)                                        | `keyboardEscape`, `keyboardArrows`                   | `props.ts` | Opt-in keys (new, unreleased: see "keys.ts, useKeyboardNav.ts" below)                                                     |

### Position, grip, history (position.ts, useBackGesture.ts, backEntry.ts, innerLevels.ts; from lage.ts)

| Old                                                | New                                            | Meaning                                                                                                                                      |
| -------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `Stufe` (`knoten`, `art`: `ring`/`gruppe`/`seite`) | `Step` (`node`, `type`: `ring`/`group`/`page`) | A step of the way                                                                                                                            |
| `useRingWeg`                                       | `useRingPath`                                  | The way through the tree: returns `path`, `here`, `ring`, `ringIndex`, `layout`, `open`, `backTo`, `change`, `goTo` (new)                    |
| `useLage`                                          | `usePosition`                                  | Position `t`: `glide`, `coast` (was `auslaufen`), `stop`, `setT`, `now`                                                                      |
| `useVerlauf`                                       | `useProgress`                                  | A change between page and wheel: `state` (`move`, `p`), `start`                                                                              |
| `Griffrad`                                         | `GripWheel`                                    | A wheel a finger may hold (`placement`, `snap`, `tap`, `dt`)                                                                                 |
| `useGriff`                                         | `useGrip`                                      | Pointer handling for the wheels in one SVG (optional last argument `onIdle`: told when a window blur or a pointer cancel ended a stuck hold) |
| `useZurueckGeste`                                  | `useBackGesture` (`useBackGesture.ts`)         | System back goes one level back; history entry state is `{ radNavi: 'page' }`                                                                |
| `ebeneAnmelden`                                    | `registerLevel` (`innerLevels.ts`)             | Marks an inner view as open                                                                                                                  |
| `innereEbeneSchliessen`                            | `closeInnerLevel` (`innerLevels.ts`)           | Closes the inner view opened last                                                                                                            |
| `useInnereEbene`                                   | `useInnerLevel` (`innerLevels.ts`)             | While open, the back gesture closes the inner view                                                                                           |

`backEntry.ts` is internal and not exported from `src/index.ts` (no old name): the pure part of `useBackGesture` (`ENTRY`, `isEntryState`, `isFragmentStep`, `locateEntry`, `currentEntryKey`, `browserNavigation`, `NavigationLike`); apps do not use it.

### Colours and drawing (colors.ts from farben.ts, wheelDrawing.ts from radZeichnung.ts)

| Old                                 | New                                          | Meaning                                                                                                                                                |
| ----------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useDunkel`                         | `useDark`                                    | Device prefers dark (false when server rendering)                                                                                                      |
| `useWenigBewegung`                  | `useReducedMotion`                           | Device prefers reduced motion (false when server rendering)                                                                                            |
| `bereichsfarbe`                     | `areaColor`                                  | One of nine area colours; optional `count` (unreleased): the last of 10, 19, 28 ... areas gets a green clearly apart from the first and the one before |
| `feldfarbe`                         | `fieldColor`                                 | Area colour, darker per field                                                                                                                          |
| `Flaechen` / `flaechen`             | `Surfaces` / `surfaces`                      | Light or dark surface colours (`grund` to `ground`, `zurueck` to `back`, `leise` to `quiet`, `leer` to `empty`)                                        |
| `farbeIn`                           | `colorOf`                                    | Colour of a node in a tree                                                                                                                             |
| `OHNE_KASTEN`                       | `NO_BOX`                                     | Style that switches off tap highlight and focus ring                                                                                                   |
| `Getriebefarben` / `getriebeFarben` | `GearColors` / `gearColors`                  | Steel greys for the gears (`hell`, `mittel`, `dunkel`, `nebel` to `light`, `middle`, `dark`, `mist`)                                                   |
| `AUSSEN`, `INNEN`, `HALB`           | `OUTER`, `INNER`, `HALF` (`wheelDrawing.ts`) | Drawing units of the small wheel                                                                                                                       |
| `punkt`                             | `pointAt` (`wheelDrawing.ts`)                | Point on a circle for an angle                                                                                                                         |
| (none, new)                         | `useMedia`                                   | New, no old counterpart: device matches a media query (false when server rendering); base of `useDark` and `useReducedMotion`                          |

## Not ported (app specific)

The original app's own shell, page-table, probe and update-notice files (original files, not
listed by name) stay in the app, as do `start.ts` (start area by clock, jump target, remembered
place) and `uebung.ts` (practice run). Also dropped from the props: the probe's `uebung`, `hinweis`,
`onSchliessen`, and the "Bis zum Umbau" notes (`heuteIn`).

## New in the English package (no old name)

Everything here was added after the extraction (hub shortcuts first, 2026-11-22) and has no counterpart in the German original.

### zones.ts

| New                                       | Meaning                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| `zoneAt`                                  | The one zone (`hub`, `turn`, `piece`, `none`) of a point of the wheel screen   |
| `ZoneGeometry`, `Zone`, `ZoneKind`, `Hub` | Input geometry, the zone result, its kind, `'bottom' \| 'top'`                 |
| `hubRadius`, `MIN_HUB_RADIUS`             | Hit radius of a hub (at least 32 px, below the gear's root radius)             |
| `gesture`, `TAP_SLOP`, `TURN_SLOP`        | When a pointer has left the tap (8 px on hub/piece, 2 px on the turn zone)     |
| `dropTarget`, `DropTarget`                | What a carried hub gear is dropped on: the other hub, `'delete'` (idler), none |
| `copyPoint`, `TOUCH_LIFT`                 | Where the carried copy is drawn (under a mouse, 56 px above a finger)          |

### shortcuts.ts

| New                                                      | Meaning                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HubShortcuts`                                           | `{ readonly top?: string \| undefined; readonly bottom?: string \| undefined }` node ids                                                                                                                                                                                                       |
| `assign`, `clear`, `isEmpty`                             | Pure changes of the shortcuts; `assign` with an empty id or one over 300 characters clears the hub instead of storing it (before, only an empty id did; unreleased)                                                                                                                            |
| `resolveShortcut`                                        | Index of the shortcut's page in a layout, or none (unset / stale)                                                                                                                                                                                                                              |
| `serializeShortcuts`, `parseShortcuts`, `cleanShortcuts` | Versioned JSON text form; strict: garbage text, another version, a wrong type or an unknown field gives `{}`, but an invalid id (not a string, empty, over 300 characters) only drops its own hub, so `cleanShortcuts({ top: 'a', bottom: 123 })` is `{ top: 'a' }` (before, `{}`; unreleased) |
| `loadShortcuts`, `saveShortcuts`, `StorageLike`          | Storage wrapper over an injected storage (try/catch inside)                                                                                                                                                                                                                                    |
| `fitLabel`                                               | A name fitted to a hub (shrunk, then cut on character boundaries; unreleased)                                                                                                                                                                                                                  |
| `hubTapAction`, `HubTapAction`                           | Tap chain of a hub: `'shortcut'`, else `'old'` action, else `'assign'`                                                                                                                                                                                                                         |

### Hub shortcuts, UI (useShortcuts.ts, useHubGrab.ts, GearTrain.tsx)

| New                                                                  | Meaning                                                                                                                                                                                           |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useShortcuts`, `browserStorage`, `useHubGrab`, `HubDrag`, `HubCopy` | Shortcut state with storage (`useShortcuts.ts`), grab of a hub gear (`useHubGrab.ts`; `HubDrag` is defined in `hubGrabMachine.ts` and re-exported), the carried copy (`HubCopy`, `GearTrain.tsx`) |

### gears.ts (additions)

| New                        | Meaning                                            |
| -------------------------- | -------------------------------------------------- |
| `rootRadius`, `ringRadius` | Root radius of a gear and the ring drawn inside it |

### position.ts (additions)

| New                                                 | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GripWheel.zone`                                    | `'turn' \| 'piece'` (new field), `useGrip().busy()`                                                                                                                                                                                                                                                                                                                                                                         |
| `useGrip().release()`, `useHubGrab().release()`     | Drop a hold whose pointer can no longer report (the wheel view was left); true when one was held. `WheelNav` calls them on a view change (new, unreleased)                                                                                                                                                                                                                                                                  |
| `useGrip().onPointerCancel`, `onLostPointerCapture` | `onPointerCancel` now takes the `PointerEvent` (before `() => void`) and only the holding pointer's cancel ends the grip, another finger's is ignored; the new `onLostPointerCapture(e)` settles the wheel when the holding pointer loses its capture without up or cancel. Spread onto the svg like the other handlers (`WheelNav` does); code that calls `onPointerCancel()` by hand must pass an event (new, unreleased) |
| `useGrip(…, onIdle)`                                | New optional last argument: the window's blur or pointer cancel ended a hold without any other state change (new, unreleased)                                                                                                                                                                                                                                                                                               |
| `useRingPath(…, startPage, initial)`                | New optional last argument `initial` (a `set` plan from `planGoTo`): the way and the stack the first `navigateTo` request leads to, taken as the start. The result also has a new member `goTo(plan)` that applies a `set` plan later (replaces the way, sets the position, counts the step and the page) (new, unreleased)                                                                                                 |
| `useHubGrab({ onIdle })`                            | New optional callback: the window's blur or pointer cancel ended a grab without any other state change (new, unreleased)                                                                                                                                                                                                                                                                                                    |
| `Step`                                              | Now an alias of `RouteStep` (`route.ts`); same shape                                                                                                                                                                                                                                                                                                                                                                        |

### props.ts (additions: new `WheelNav` props and texts)

| New                                                                                           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WheelNav` props `shortcuts`, `onShortcutsChange`, `shortcutsStorageKey`                      | Start value, change callback, key for the package's own localStorage                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `WheelTexts`: `shortcutFor`, `shortcutAssign`, `shortcutEmpty`, `shortcutDelete`              | New texts (English defaults); `shortcutAssign(name, hub?)` / `shortcutEmpty` label a hub whose tap assigns; `shortcutFor(name, hub?)` / `shortcutAssign` / `shortcutEmpty` get `'lower'` or `'upper'` as the optional hub (the defaults name it; `shortcutEmpty` may be a string or `(hub?) => string`; unreleased; `DEFAULT_TEXTS.shortcutEmpty` is now the function form, typed `string \| ((hub?) => string)`, so code that reads it as a string no longer type-checks and gets a function at run time) |
| `WheelNav` props `rememberKey`, `rememberStorage`                                             | Opt-in wiring: key and optional storage (default `browserStorage()`)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `WheelTexts.jumpToTargetNamed`                                                                | Label of the lower hub that jumps: contains the shown name (default `Jump to the suggested page: Name`; new, unreleased)                                                                                                                                                                                                                                                                                                                                                                                   |
| `WheelTexts.shortcutAssigned`, `WheelTexts.shortcutRemoved`, `WheelTexts.shortcutRemovedFrom` | Announced in the status region when a hub shortcut is set / removed (new, unreleased; English defaults)                                                                                                                                                                                                                                                                                                                                                                                                    |
| `WheelNav` prop `badge`, `WheelTexts.badged`                                                  | Counter pill on a ring piece; optional text `(name, badge) => label` (default `"name, badge"`)                                                                                                                                                                                                                                                                                                                                                                                                             |

### badge.ts (counter pill on a ring piece)

New, unreleased (not in v0.2.0), no old counterpart: `WheelNav` prop `badge?: (node) => string | undefined` draws a small upright pill on the
outer rim of a ring piece (pages above, areas below). `RingPiece.badge` and `Ring`'s `badgedLabel` are the UI side.

| New                          | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `badgeFor`                   | The app's badge for a node: cleaned text, or none (a function that throws, or non-text, gives none)                                                                                                                                                                                                                                                                                                                              |
| `cleanBadge`                 | One pipeline over the characters (graphemes): strings and finite numbers only; what draws nothing is dropped (definition: README section "Counters on the pieces", same wording in the JSDoc of `cleanBadge`), whitespace runs = one space, spaces at the ends trimmed, cleaned until stable (idempotent); at most 4 marks and 12 code points per character, at most 64 code points, cut between characters; nothing left = none |
| `clipBadge`                  | What the pill shows: the text cleaned and bounded like `cleanBadge`, then at most 3 characters (graphemes; a space between characters counts), a longer text cut with `…` as the last one                                                                                                                                                                                                                                        |
| `fitBadge`, `BadgeBox`       | Where the pill sits (centre, size, `reserve` taken from the name's ray) or none when the piece or ring is too small or the name would get tiny                                                                                                                                                                                                                                                                                   |
| `BADGE_MAX_CHARS`            | Visible characters in the pill (3)                                                                                                                                                                                                                                                                                                                                                                                               |
| `BADGE_FONT`, `BADGE_HEIGHT` | Font size and height of the pill (11, 16 px)                                                                                                                                                                                                                                                                                                                                                                                     |
| `MIN_NAME_FONT`              | Smallest name size the pill may push a name down to (9 px)                                                                                                                                                                                                                                                                                                                                                                       |

### lastNode.ts

New, no old counterpart (the original kept the page in app code).

| New            | Meaning                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| `loadLastNode` | Remembered node id from a storage under a key, or none when missing, invalid (`isValid`) or storage fails |
| `saveLastNode` | Stores the node id only (optionally only if `isValid`); errors swallowed                                  |
| `NodeStorage`  | Injected storage (`getItem` / `setItem`) for the two functions                                            |

### scroll.ts

New, no old counterpart (mouse wheel support). `wheelSteps`, `PIXELS_PER_PAGE`, `turnAngle` and `DEAD_ZONE` are in v0.2.0; the rows marked unreleased are only on `main`.

| New               | Meaning                                                                                                                                                                                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wheelSteps`      | Mouse wheel delta to whole pages (a notch is one page, touchpad deltas add up; page mode (`deltaMode` 2) is at most one page, any other event at most `MAX_STEPS_PER_EVENT` = 100 pages; that constant is exported from `src/logic/scroll.ts` but not from the package entry) |
| `PIXELS_PER_PAGE` | Touchpad delta that counts as one page (100)                                                                                                                                                                                                                                  |
| `turnAngle`       | Turn for a number of pages; direction by the pointer's side of the middle line                                                                                                                                                                                                |
| `DEAD_ZONE`       | Width in px around the vertical middle line where nothing turns (6)                                                                                                                                                                                                           |
| `restAfter`       | Leftover wheel travel to carry on: kept, or dropped after a pause over 400 ms (new, unreleased)                                                                                                                                                                               |
| `WHEEL_PAUSE_MS`  | The pause (400 ms) after which `restAfter` starts a fresh count (new, unreleased)                                                                                                                                                                                             |
| `wheelIsZoom`     | Ctrl/Meta+wheel (browser zoom, touchpad pinch): left to the browser (new, unreleased)                                                                                                                                                                                         |
| `wheelIsSideways` | A mostly horizontal wheel event (`abs(deltaX) > abs(deltaY)`), or any event with Shift held: left to the page (new, unreleased)                                                                                                                                               |
| `wheelIsTaken`    | Does the wheel under the pointer take this event (no `preventDefault` for `deltaY` 0 or in the dead zone)? (new, unreleased)                                                                                                                                                  |
| `followsQuickly`  | Does a notch follow the previous one within `QUICK_MS`? Then it adds up (new, unreleased)                                                                                                                                                                                     |
| `QUICK_MS`        | Notches closer together than this (250 ms) add up to the place on its way (new, unreleased)                                                                                                                                                                                   |
| `NO_NOTCH_YET`    | The "no earlier notch" time (`-Infinity`): the first notch is never quick (new, unreleased)                                                                                                                                                                                   |

### route.ts, useNavigateTo.ts (navigation from outside)

New, unreleased (not in v0.2.0), no old counterpart: `WheelNav` prop `navigateTo` (`{ node, nonce, force? }`, type `NavigateTo` in `props.ts`) shows a node
from the app's code. `force` skips the `canLeave` check (see leave.ts below).

| New                                  | Meaning                                                                                                                                                                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routeTo`, `Route`, `RouteStep`      | The way through the rings to a node id (page, area or container), as a tap chain would build it; none for an unknown or empty id                                                                                                             |
| `planGoTo`, `Plan`                   | What the wheels do for a route from where they are: nothing, a normal tap on the page (`open`), or `set` the way and the position (applied by `useRingPath`'s new `goTo`: replaces the way, sets the position, counts the step and the page) |
| `isNewRequest`                       | The nonce rule: a request acts when its nonce differs from the last one taken (finite numbers only)                                                                                                                                          |
| `useNavigateTo` (`useNavigateTo.ts`) | The hook behind the prop: once per nonce in a row, waits while a transition runs, the last request wins; optional `isKnown(node)`: a rejected id takes the nonce but leaves a waiting request alone                                          |
| `NavigateTo`                         | Type of the prop: `node`, `nonce`, `force` (skips `canLeave`)                                                                                                                                                                                |

### leave.ts, useBackGesture (the "may I leave?" check)

New, unreleased (not in v0.2.0), no old counterpart: `WheelNav` prop `canLeave` (`(change: { from, to }) => boolean | Promise<boolean>`, type `CanLeave`
in `leave.ts`) is asked before an open page is left. `useBackGesture` takes an optional third argument, the guard.

| New                            | Meaning                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createLeaveGate`, `LeaveGate` | **Internal, not for apps (`@internal`; may change in a minor version):** the state machine behind the prop (`leave.ts`, pure): one answer awaited at a time, a second request dropped, errors and "no" stay, a "yes" while hidden is parked until `connect()`, unmount ignores. `request` takes a change whose `from` may be `null` (no page open), the app's `LeaveChange` has a string `from` |
| `CanLeave`, `LeaveChange`      | The app's check and what it gets: `from` (the open page's node id) and `to` (the next node id, `null` = the wheel)                                                                                                                                                                                                                                                                              |
| `LeaveOutcome`                 | What a request did: `passed`, `stayed`, `waiting`, `dropped`                                                                                                                                                                                                                                                                                                                                    |

### keys.ts, useKeyboardNav.ts (the keyboard)

New, unreleased (not in v0.2.0), no old counterpart: `WheelNav` props `keyboardEscape` and `keyboardArrows` (both `boolean`, off by default; without them no
listener is registered and nothing changes). `Frame` takes an optional `rootRef` (no markup of its own) and an optional `current` (`page`, default, or `location`: the `aria-current` value of the last path entry; `WheelNav` passes `location` on the wheel view).

| New                                                          | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `keyboardAction`                                             | The pure decision (`keys.ts`): key event + situation → `KeyAction` or `null`. Esc is `back`, Left/Right `previous`/`next`, Up/Down `areaPrevious`/`areaNext` on the wheel view only; `null` for modifiers, a held key, a handled event, a target outside the navigation or one that uses the key itself                                                                                                                                    |
| `KeyAction`, `KeyInput`, `KeyContext`, `KeyTarget`           | Types of that decision: the action, the parts of a keyboard event it reads, what the caller knows (props, view, scope), and the thing a key went to (anything with `closest`)                                                                                                                                                                                                                                                              |
| `KEY_OWNERS`, `OPEN_POPOVER`, `OPEN_ESC_POPOVER`, `ownsKeys` | The selector of things that use Esc and the arrows themselves (fields, dialogs, menus, lists, sliders, tabs, media, `contenteditable`) and the test whether a target is (inside) one; `OPEN_POPOVER` (`[popover]:popover-open`) is asked on its own so that a browser without it keeps the rest working, and Esc with an open popover that Esc closes (`OPEN_ESC_POPOVER`: `auto`, `hint`, no value; not `popover="manual"`) is left to it |
| `useKeyboardNav`, `KeyboardNav`                              | The hook behind the props (`useKeyboardNav.ts`): one `keydown` listener on `window` while a prop is on, removed on unmount and when both go off; the key is cancelled only when the action did something                                                                                                                                                                                                                                   |
