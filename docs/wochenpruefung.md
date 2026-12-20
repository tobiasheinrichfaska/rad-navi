# Wochenprüfung — rad-navi

Anweisungen für die geplante wöchentliche Prüfung (Stand Hauptzweig). Antworte auf Deutsch.
Änderungen nur als PR auf einem `claude/`-Zweig. Nie veröffentlichen, nie taggen, nie nach npm
hochladen, nie mergen, nie auf GitHub kommentieren (Tobias' OK nötig).

1. **Bauen und testen:** `npm ci`, `npm run typecheck`, `npm run format:check`, `npm test`,
   `npm run build`. Jede Abweichung melden; „nicht gelaufen“ heißt „nicht geprüft“.
   Zusätzlich die Browser-Tests `npm run e2e` (Playwright/Chromium, nicht Teil von `npm test`;
   braucht einen Chromium, siehe `CLAUDE.md` „Browser tests“). Ist keiner da, als „nicht gelaufen“
   melden und den Status des CI-Jobs `E2E (Chromium)` angeben. Der Lauf nutzt Reacts Dev-Build
   (Standard, gewollt: nur er meldet doppelte Keys und falsche Props); danach einen zweiten Lauf
   gegen den minifizierten Production-Build: `RAD_NAVI_E2E_NODE_ENV=production npm run e2e`
   (läuft nicht in der CI). Beide Läufe getrennt melden.
   **Beide Chromium-Bauarten:** jeden dieser Läufe einmal mit Playwrights Headless-Shell (Standard,
   ohne `PLAYWRIGHT_CHROMIUM_PATH`) und einmal mit dem vollen Chromium
   (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium-1255/chrome-linux64/chrome` o. ä.; der Stern `chromium-*` wird in einer Umgebungsvariable nicht expandiert, also die Revision aus `node_modules/playwright-core/browsers.json` (Eintrag `chromium`, Feld `revision`) einsetzen; liegen mehrere Revisionen vor, läuft nur die zur installierten Playwright-Version passende). Nur der volle
   Browser hat die Verlaufs-Wischgeste, die die `touch-action`-Schutzmaßnahmen (`pan-y`) prüfen; die CI
   läuft nur mit der Headless-Shell. Alle vier Läufe getrennt melden (Dev/Production × Shell/voll).
   **Ohne Inter-Schrift (wie die CI):** CI hat keine Inter-Schrift, ein Rechner mit Inter zeigt mehr bestandene
   Tests. Ohne Inter läuft man mit einer `FONTCONFIG_FILE`, die `/etc/fonts/fonts.conf` einbindet und per
   `<rejectfont>` sowohl den Glob `/usr/share/fonts/opentype/inter/*` als auch die Familien `Inter`,
   `Inter Display` und `Inter Variable` ablehnt (nur die Familie `Inter` zu sperren lässt `Inter Display`
   sichtbar). Prüfen: `FONTCONFIG_FILE=<Datei> fc-list | grep -ci inter` muss 0 ergeben. Erwartet
   (Stand Welle 122, 516 Tests): 490 bestanden, 26 übersprungen (die Inter-Varianten von `name-width.spec.ts`);
   auf einem Rechner mit Inter 516 bestanden. Neue oder geänderte e2e-Tests müssen in beiden Aufbauten grün sein.
   **Unter Last:** neue oder geänderte e2e-Tests laufen zusätzlich 12- und 20-mal mit `--workers=6 --repeat-each=N` auf einem
   Kern (`taskset -c 0`, daneben drei `taskset -c 0 yes >/dev/null`, danach beenden), mit und ohne Inter; keine darf scheitern,
   und kein Test darf an einem Zeitabstand auf der Wanduhr gemessen werden (Fenster stellt man mit `page.clock` ein; so schon in Welle 94
   für die Fenster der Hub-Antipp-Sperre; in Welle 96 für die Kurzgleit-Tests von `glide-duration` und für `open-glide`, in Welle 97 auch für die Settle-Tests von `glide-duration`; Einzelbilder mit `stepFrame` aus `fixtures.ts`, Zwischenzeiten mit einem einzigen `page.clock.runFor`, denn jedes gelesene Bild kostet zwei Hin- und Rückwege zur Seite und ein belasteter Rechner zahlt sie langsam).
   Die Zeitstempel der Seitenereignisse (`event.timeStamp`) folgen unter `page.clock` der Testuhr (alle Ereignisse zwischen zwei Uhrschritten tragen denselben Stempel): eine Fingergeste, deren Geschwindigkeit die Seite aus den Stempeln liest (Flick), bekommt ihre Zeit mit `page.clock.runFor` zwischen den Ereignissen (`drag` in `glide-duration.spec.ts`). Ein Ereignis, das in den ersten 400 ms nach dem Laden ankommen muss, bekommt seinen Stempel über `timestamp` des DevTools-Protokolls (Epochenzeit, `performance.timeOrigin` + Millisekunden; im Test wieder aus der Seite gelesen und geprüft), nicht über `page.clock.pauseAt` (unter Last: „Cannot fast-forward to the past“).
   Seiten-Wischgesten (ein Wisch, der die Seite wechseln muss oder gerade nicht darf) schickt man mit `touchDrag(…, { quick: true })`
   (Zeitstempel 10 ms pro Ereignis): sonst zählt die Seite eine Berührung auf einem belasteten Rechner als langsamer als 800 ms.
   Stand Welle 96: die ganze Suite (alle 31 Dateien, ohne Inter, `--repeat-each=3`, 1410 Läufe) lief vor den Änderungen ohne rote Stelle;
   die geänderten Dateien und `turn-swipe`, `navigate-gesture` bestehen 12-mal (ohne Inter, 1236 Läufe) und 20-mal (mit und ohne Inter). Zuvor
   rot unter Last: die beiden Kurzgleit-Tests in `glide-duration.spec.ts` (5 von 8, hier 2 von 8: `performance.now()` im echten
   `requestAnimationFrame` statt Bildzeit), `open-glide.spec.ts` (5 von 60, Wiederholschleife auf der Wanduhr) und, nur einmal beim
   Audit gesehen, der Kontroll-Wisch in `own-gesture.spec.ts` (hier nicht reproduziert, mit je 120 ms Verzögerung pro Ereignis aber rot).
   Stand Welle 97 (Last wie oben, 6 Arbeiter, ein Kern, drei `yes`): die Settle-Tests von `glide-duration.spec.ts` liefen vor der Änderung
   im Lastlauf des Audits 2-mal in den 30-s-Timeout des Tests (`page.waitForFunction` in `framesAfterUp`; hier nicht als Timeout
   reproduziert: 552 Läufe über fünf Dateien und 72 Läufe der drei Settle-Tests bestanden, aber mit 24 bis 25,7 s von 30 s Dauer, also
   dünner Marge); jetzt dauert der längste 9,8 s (100 Läufe), und die geänderten Dateien `glide-duration`, `hubs`, `mouse-wheel` bestehen
   12-mal (je 1068 Läufe mit und ohne Inter) und `glide-duration` sowie die drei neuen Tests 20-mal (mit und ohne Inter).
   Stand Welle 98 (Last wie oben): `focus-reveal`, `missing-apis`, `glide-duration` (16 Tests) bestehen 12-mal (192 Läufe) und 20-mal (320 Läufe),
   `keyboard.spec.ts` (33 Tests) 12-mal (396 Läufe) und 20-mal (660 Läufe), jeweils mit und ohne Inter. Die neuen Tests laufen auf `page.clock`
   (`commit`-Hilfe in `focus-reveal.spec.ts`: zwei Nachrichtenkanal-Sprünge nach jedem Uhrschritt). Gefunden unter Last: der Test „a click event with
   detail 1 … on a hub does nothing“ las `nav.now()` vor dem ersten Klick (2 von 792 Läufen rot), jetzt danach. Auf der VM dieser Welle schlugen drei
   Seiten-Wisch-Tests mit `touchDrag(…, { quick: true })` (`leave`, `long-names`, `own-gesture`) schon auf einem sauberen `main` fehl (3 von 3 Läufen);
   ein Rechner, auf dem sie grün sind, bleibt Voraussetzung für die Zahlen oben.
   Stand Welle 99 (Last wie oben): `focus-reveal.spec.ts` (8 Tests, 2 neu) besteht 12-mal (96 Läufe) und 20-mal (160 Läufe), mit und ohne Inter. Der neue
   Test „nearest way“ dreht das Rad erst um 9 Seiten (ein Mausrad-Ereignis von 900 px) und summiert danach je Tab-Halt den Winkel des Stücks um die obere Nabe
   Bild für Bild (höchstens 180 Grad); ein Streckenabstand nach 100 ms trennt die Mutanten nicht. Im Volllauf dieser Welle fiel je ein Seiten-Wisch-Test mit
   `touchDrag(…, { quick: true })` (`long-names`, `leave`) auf der 4-Kern-VM, beide bestehen einzeln 3 von 3.
   Stand Welle 101 (Last wie oben): `open-close.spec.ts` (14 Tests, 2 neu: `RingGhost` beim Öffnen und Schließen) besteht 12-mal (168 Läufe) und 20-mal (280 Läufe), die zwei neuen
   Tests allein 12-mal (24) und 20-mal (40), mit und ohne Inter. Sie laufen Bild für Bild auf `page.clock` (`stepFrame`) und lesen die Größe des Geisterpfads (`getBBox`);
   die Vergleichswerte (Kasten des Stücks im Ruhezustand, `data-top-r`) kommen aus der Seite. Im Volllauf dieser Welle bestanden auch die Seiten-Wisch-Tests mit `touchDrag(…, { quick: true })`.
   Stand Welle 102 (Last wie oben): die 23 Wisch-Tests von `leave`, `own-gesture` und `long-names` mit `touchDrag(…, { quick: true })` plus der neue `touch-stamps.spec.ts` (24 Tests) bestehen 12-mal (288 Läufe) und 20-mal (480 Läufe), mit und ohne Inter. Die Ursache der gelegentlichen
   Ausfälle war nicht die Last: der erste Zeitstempel des Fingers lag vor dem Zeitursprung der gerade geladenen Seite (`event.timeStamp` 0, React macht daraus `Date.now()`); `stampStart` wartet nun, bis die Seite alt genug ist. Ohne Last (zwei Worker, 240 Läufe des `leave`-Tests allein) fiel der alte Helfer 56-mal aus, der neue nie; ein Lauf unter Last allein findet den Fehler nicht.
   Stand Welle 103 (Last wie oben): die zwei neuen Tests von `focus-reveal.spec.ts` (Sperre des Tastatur-Reveals: Seite öffnet sich; Hub getragen) bestehen 12-mal (24 Läufe) und 20-mal (40 Läufe), mit und ohne Inter. Beide laufen auf einer angehaltenen `page.clock` (Zustand der Ringe Bild für Bild, keine Wartezeit); die drei Mutanten der Sperre (`transition && hubs.held() || grip.busy()`, `hubs.held() || grip.busy()`, `transition || grip.busy()`) sind rot.
   Stand Welle 104 (Last wie oben): die zwei geschärften Tests von `hubs.spec.ts` (das × des Leerlaufrads ist genau ein `<text>` in dessen Gruppen, die Gruppen eines Hubs haben keins: „while a hub is carried…“ und „a lit drop target and a waiting one…“) bestehen 12-mal (24 Läufe) und 20-mal (40 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration; ein Lauf mit einer Konfiguration, die nur `Inter` umbiegt, zeigte 475 statt 462 + 26 übersprungen und zählt nicht). Keine Wartezeit; der Mutant `x ||` in `highlight` ist rot, vorher überlebte er.
   Stand Welle 106 (Last wie oben): die drei neuen Tests (`ring-details.spec.ts`: die Zonen des unteren Rades und das Ziehen von innen; `open-close.spec.ts`: Ein- und Ausblenden beim Öffnen und Schließen) und der geschärfte Test von `hubs.spec.ts` (erste Ansage ohne geschütztes Leerzeichen) bestehen, zusammen mit den anderen beiden Treffern des Musters, 12-mal (72 Läufe) und 20-mal (120 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 466 bestanden, 26 übersprungen). Keine Wartezeit, kein `waitForTimeout`; die Mutanten `innerBottom = rBottom * 0`, die vier von `cover` und `flip: … : true` sind rot, vorher überlebten sie alle.
   Stand Welle 107 (Last wie oben): die zwei neuen Tests von `glide-duration.spec.ts` (Standarddauer 200 ms: Tipp auf ein Areal-Stück; Untergrenze des 160-ms-Einrastens nach einem ruhenden Zug) bestehen, zusammen mit den fünf alten Tests der Datei, 12-mal (84 Läufe) und 20-mal (140 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 468 bestanden, 26 übersprungen). Beide laufen Bild für Bild auf einer angehaltenen `page.clock` (`stepFrame`), keine Wartezeit; die Mutanten `ms = 100` und `ms = 400` von `glide` und `160` zu `80` im Loslassen von `useGrip` sind rot, `160` zu `320` auch (alter Settle-Test), vorher überlebten `100`, `400` und `80` alle.
   Stand Welle 108 (Last wie oben): der neue Test von `glide-duration.spec.ts` (Standarddauer 200 ms über `goTo`: `navigateTo` auf das gezeigte Areal nach einem Pfeiltastendruck) und, zusammen mit ihm, der Tipp-Test und der Untergrenzen-Test des ruhenden Zugs (Muster `-g "navigateTo|80 ms after the lift|default glide"` **zusammen mit dem Dateifilter `glide-duration`**, 3 von 8 Tests der Datei; ohne Dateiangabe trifft das Muster 48 Tests in sechs Dateien, aufgefallen in Welle 109; der Untergrenzen-Test prüft seine 80 ms jetzt gegen die Seitenuhr statt gegen den eigenen Zähler) bestehen 12-mal (36 Läufe) und 20-mal (60 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 469 bestanden, 26 übersprungen). Bild für Bild auf einer angehaltenen `page.clock`, keine Wartezeit; die Mutanten `position.glide(t, 2000)` und `position.glide(t, 20)` in `goTo` sind rot, vorher überlebten beide. Die Prozentangaben der Welle 107 (12 und 4) waren falsch, richtig sind 14 und 2,2.
   Stand Welle 109 (Last wie oben): der neue Test von `leave.spec.ts` („a page closed without a check while a question is open: the question is stale, the gate is free for the page opened again“; Esc mit offener Frage, dann nimmt die App `canLeave` weg (`window.__app.setLeaveEnabled(false)`), Esc schließt ohne Frage, `canLeave` kommt zurück, die Seite wird per Tipp wieder geöffnet, Esc fragt neu, die alte Antwort wird ignoriert) bestanden, 12-mal (12 Läufe) und 20-mal (20 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 470 bestanden, 26 übersprungen). Da der Test allein steht, ist der Lauf klein; die ganze Datei `leave.spec.ts` besteht in den Volläufen. Keine Wartezeit; die Mutanten `seenPath.current !== path` und `gate.invalidate()` entfernt (Pfad-Effekt in `WheelNav.tsx`) sind rot (je ein Test), vorher überlebten sie die ganze Suite; `wayChanges.current++` entfernt bleibt grün und ist ein äquivalenter Mutant (der Zähler `way` ist hinter `invalidate()` toter Code, Beweis und Sonde in der Wellen-Notiz 109 in `CLAUDE.md`). Ebenfalls gemessen: alle sechs `glide(snap, 160)`-Stellen von `position.ts` (253, 348, 429, 442, 450, 457) mit 80 und 320, alle zwölf Mutanten rot (442 mit 80 nur von `glide-duration`; die Aussage „erster und dritter überleben“ der Welle 108 war falsch).
   Stand Welle 113 (Last wie oben): der umgeschriebene Test von `open-close.spec.ts` („a container opened while the wheel still glides“; die innere Ringlage Bild für Bild auf einer angehaltenen `page.clock`, 300 ms lang) besteht 12-mal (12 Läufe) und 20-mal (20 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 470 bestanden, 26 übersprungen), dazu 64 von 64 Läufen unter Last auf dem Original. Der Mutant ohne `position.stop()` in `openPage` ist rot: 10 von 10 Läufen ohne Last, 12 von 12, 20 von 20 und 64 von 64 unter Last, mit und ohne Inter; vorher überlebte er die ganze Suite. Der Vorschlag des Audits (fester Sollwert, vor der ersten Taste auf Ruhe warten, direkt nach dem Öffnen lesen) hielt ihn nur in 2 von 8 Läufen ohne Last und in keinem der 64 Läufe unter Last auf: das Ende des Gleitens kann auf genau der Seite liegen, auf die der innere Ring gestellt wurde.
   Stand Welle 114 (Last wie oben): die fünf neuen Tests (`open-close.spec.ts` „a click on the path bar while a page closes is ignored, the inner ring stays“, `hubs.spec.ts` „a second finger that lands on a hub does not take the hold of the first one over“, `mouse-wheel.spec.ts` „a few pixels of a touchpad in the middle of a notch glide do not restart it“ und in `own-gesture.spec.ts` „an empty ownGestureSelector is no selector …“ und „a swipe on a field in a shadow root in a portal …“) bestehen 12-mal (60 Läufe) und 20-mal (100 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 475 bestanden, 26 übersprungen; mit Inter 501 bestanden), die fünf auch auf dem vollen Chromium (1255). Der Zwei-Finger-Test allein ist nach der letzten Änderung (Schwelle 12 px statt 20, gemessen 24,2 px) noch einmal 12-mal und 20-mal gelaufen, mit und ohne Inter. Keine Wartezeit, kein `waitForTimeout`: der Pfadleisten-Test und der Touchpad-Test laufen Bild für Bild auf einer angehaltenen `page.clock` (`stepFrame`), der Zwei-Finger-Test misst Positionen, keine Zeiten, die Wischtests schicken `quick` (10 ms Zeitstempel pro Ereignis). Die fünf Mutanten (`if (transition) return;` in `back`, `z.zone === 'hub' ? undefined : …` als `false ? …`, `if (angle === 0) return;`, `path[0] ?? e.target`, `extra ?` als `true ?`) sind rot, jeder mit genau seinem Test, vorher überlebten alle fünf die ganze Suite.
   Stand Welle 116 (Last wie oben): die sieben neuen Tests (`navigate-to.spec.ts` „nav=box/x2“ und „start=box/x2: after Back the inner ring stands on the page that was open“, `navigate-gesture.spec.ts` „hub held, window blur / pointercancel: the waiting request runs“, `focus-reveal.spec.ts` „the wheel turns to that area and stays there“ samt Kontrolltest „control: without the focus the same flick ends outside that area“ und `hubs.spec.ts` „names, outlines, contours, gears, labels and the contact cross take no pointer events“) bestehen 12-mal (die ersten sechs zusammen 72 Läufe, der siebte 12; Welle 117: der siebte Test war ungeladen trotzdem flaky, 10 von 30 Läufe rot, die Lastläufe hatten ihn nicht getroffen) und 20-mal (120 und 20), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 482 bestanden, 26 übersprungen; mit Inter 508 bestanden); der `focus-reveal`-Test lief als Erster unter Last (12-mal, 24 Läufe mit dem Kontrolltest). Keine Wartezeit auf der Wanduhr: der Flick-Test läuft auf einer angehaltenen `page.clock` (die Geschwindigkeit des Fingers entsteht durch Uhrschritte von 2 ms zwischen den Bewegungen, wie in `glide-duration.spec.ts`; zwei Bilder zeigen vor dem Fokus, dass das Rad noch ausläuft, und nach 2 s Uhrzeit stehen zwei Bilder gleich), die beiden Naben-Tests prüfen Zustände (das wartende `navigateTo` läuft nach `blur` oder `pointercancel`), der Zeigerereignis-Test liest berechnete Stile. Die Mutanten (`WheelNav.tsx:208` in vier Fassungen, `:562`, `:834` ohne `reveal` der Areal-Stücke, `route.ts:40` im Unit-Test und acht `pointerEvents: 'none'`) sind rot, jeder mit genau seinem Test, vorher überlebten alle die ganze Suite.
   Stand Welle 117 (Last wie oben): die neun Tests dieser Welle (neu: `transition-length.spec.ts` (1), `ring-start-radius.spec.ts` (2), `key-glide-length.spec.ts` (1) und `moving-piece-hidden.spec.ts` (2); geändert: `hubs.spec.ts` „a container at the contact becomes the shortcut“ und „names, outlines, contours, gears, labels and the contact cross take no pointer events“ sowie `keyboard.spec.ts` „a held Enter on a hub acts once“) bestehen 12-mal (108 Läufe) und 20-mal (180 Läufe) unter Last, mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 488 bestanden, 26 übersprungen; mit Inter 514 bestanden), dazu ungeladen `--repeat-each=40` (360 Läufe), mit und ohne Inter, alle grün. Die vier neuen Dateien laufen Bild für Bild auf einer angehaltenen `page.clock` (`stepFrame`), keine Wartezeit; die beiden geänderten Wanduhr-Tests lesen `nav.now()` jetzt nach dem Klick beziehungsweise der Taste (die 500-ms-Sperre der Nabe beginnt bei der Verarbeitung, vorher konnte der Rundlauf das Fenster von 60 ms aufbrauchen), der Zeiger-Test wartete `nav.quiet(5)` vor dem Lesen (ungeladen vorher 10 von 30 Läufen rot, nachher 40 von 40 grün; Welle 118: das machte das Fenster nur seltener, siehe unten). Die Mutanten `OPEN_MS` 286, 273 und 234, die Ringgrenze 0.462 an beiden Rädern, die Tastenfahrt 154 und 150, `k === moving ? 1 :`, `q < 0.55` in `smooth` und `degrees <= 85` als 84, 86 und 93.5 sind rot, vorher überlebten sie `npm test` und die ganze e2e-Suite.
   Stand Welle 118 (Last wie oben): der geänderte Test `hubs.spec.ts` „names, outlines, contours, gears, labels and the contact cross take no pointer events“ besteht ungeladen `--repeat-each=40` (`--workers=4`) mit Inter 40 von 40 und ohne Inter 40 von 40 sowie unter Last (`--workers=6`) 12-mal (12 Läufe) und 20-mal (20 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 488 bestanden, 26 übersprungen; mit Inter 514 bestanden). Ursache des einmaligen, nicht reproduzierten Ausfalls aus Audit A (Welle 117): `locator.evaluateAll` sucht die Elemente in einem Protokollaufruf und liest sie in einem zweiten; ein React-Commit dazwischen (der Tab-Reveal gleitet 200 ms, das markierte Stück wechselt, `Ring.tsx` Schlüssel `outline-<id>`) löst den Pfad vom Dokument, und `getComputedStyle` eines gelösten Elements ist `""`. Der Test liest jetzt in einem einzigen `page.evaluate` und wartet nicht mehr (`nav.quiet(5)` machte das Fenster nur seltener). Vorher rot: dieselbe Lesart ohne die Pause 9 von 40 auf der Fix-Maschine (die Rate ist maschinenabhängig: auf einer zweiten Maschine 1 von 160 Läufen in Audit B von Welle 118 (so die Aufschlüsselung des Audits: 0 von 40 bei `--workers=4`, bei `--workers=6 --repeat-each=60` 1 von 60 und 0 von 60; die „220“, die Welle 119 hier schrieb, ergibt sich daraus nicht und war falsch; die Ursache gilt für beide Maschinen); 100 Lesungen in Folge nach `quiet(5)`: zweistufig 3 von 40 Läufen, einstufig 0 von 80. Vor dem Fund ohne jeden Treffer: 97 Läufe des Tests in Konfigurationen von `--workers=4` bis zur Lastprobe. Keine Wartezeit auf der Wanduhr.
   Stand Welle 119: kein e2e-Test geändert, deshalb keine Lastläufe; gemessen wurden die volle Suite mit und ohne Inter (514 bestanden; 488 bestanden, 26 übersprungen), eine kleine Stichprobe `ring-details`, `open-close` und `tree-start-value` zusammen `--repeat-each=10 --workers=4` (260 von 260) und eine Sonde mit `MutationObserver` (je 30 Läufe: 0 Änderungen der Konturpfade `rn-focus-on` in 400 ms nach `toHaveCount(2)`, 0 Ersetzungen von `[data-badge]` in 1,5 s nach `toHaveCount(3)`), die Sonde ist nicht Teil des Repos.
   Stand Welle 120 (Last wie oben): die zwei neuen Tests (`own-gesture-ancestor.spec.ts`: ein seitlich scrollender App-Wurzelknoten um das Rad nimmt den Seitenwisch nicht, `path.slice(0, end)` als `slice(0)` oder `slice()` rot; `no-neighbours.spec.ts`: eine einzelne Seite zeichnet keinen Nachbar-Text, `return 0` statt `null` in `Neighbours` rot) bestehen ungeladen `--repeat-each=40` (`--workers=4`) mit Inter 80 von 80 und ohne Inter 80 von 80 sowie unter Last (`--workers=6`) 12-mal (24 Läufe) und 20-mal (40 Läufe), mit und ohne Inter (ohne Inter mit der `<rejectfont>`-Konfiguration, `fc-list | grep -ci inter` 0; ohne Inter volle Suite 490 bestanden, 26 übersprungen; mit Inter 516 bestanden). Beide Tests warten nicht auf die Wanduhr (der Wisch ist `quick`: Zeitstempel 10 ms auseinander über `finger` und `stampStart`).
   Stand Welle 122: kein e2e-Test geändert, deshalb keine Lastläufe; gemessen wurden die volle Suite mit und ohne Inter (516 bestanden; 490 bestanden, 26 übersprungen).
   **Noch auf der Wanduhr (Rest-Liste; die Tests bestanden bisher jede Lastprobe, in Welle 97 auch 12-mal mit Last, bei einem Ausfall auf `page.clock` umstellen):** `keyboard.spec.ts`
   „Tab to a hub, then a mouse click on it: Backspace and Delete …“ (Abstand unter 450 ms, bis zu 8 Versuche) und die beiden
   `activity.spec.ts`-Tests „hide N ms after a tap“ (Hide muss in die 260 ms der Öffnung fallen, bis zu 5 Versuche); die drei
   Settle-Tests von `glide-duration.spec.ts` standen bis Welle 96 hier („bestehen jede Lastprobe“ stimmte für sie nicht) und stehen seit Welle 97 auf `page.clock`;
   dazu die Wartezeiten mit `nav.untilElapsed` (`hubs`, `keyboard`, `keys`, `mouse-wheel`, `navigate-gesture`, `turn-swipe`, `activity`), die nur
   eine Untergrenze setzen und auf einem belasteten Rechner länger warten, aber nie eine Obergrenze prüfen.
2. **Abhängigkeiten:** `npm audit` (alle Stufen) und `npm outdated`. Sicherheitsupdates ohne
   Breaking Change als PR vorschlagen; Major-Sprünge nur melden.
3. **Geheimnisse und private Daten (öffentliches Repo):** Dateien und gesamte Git-Historie
   (`git log -p --all`) nach Zugangsdaten, Tokens, `.env`-Resten, E-Mail-Adressen, echten Namen und
   Namen privater Projekte durchsuchen (siehe CLAUDE.md „Key rules“). Treffer nie im Bericht
   wiederholen, nur Fundort (Datei/Commit) nennen. Beispiele, die nur Zahlen und Dateinamen
   ausgeben, nie den Treffer (Stand Welle 122, alle im Repo-Wurzelverzeichnis; `grep -a`, weil die
   Historie Binärreste enthalten kann; vor jedem Lauf `git fetch --all`):
   ```bash
   EMAIL='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
   OK='@users\.noreply\.github\.com$|^(noreply@(anthropic|github)\.com|support@github\.com)$'
   A=$(mktemp)   # Erlaubtes: die Kontaktadresse aus README.md / LICENSE_COMMERCIAL.md, nur gelesen, nie ausgegeben
   git grep -IhoE "$EMAIL" -- README.md LICENSE_COMMERCIAL.md | grep -avE "$OK" | sort -u > "$A"
   echo "Adresse, Baum:     $(git grep -IhoE "$EMAIL" | grep -avE "$OK" | grep -avxFf "$A" | wc -l)"
   echo "Adresse, Historie: $(git log -p --all | grep -aoE "$EMAIL" | grep -avE "$OK" | grep -avxFf "$A" | wc -l)"
   rm "$A"
   WIN='\b[A-Za-z]:\\{1,2}(Users|Documents and Settings|skripte)'
   UNIX='(/home/[a-z][a-z0-9_-]*/|/Users/[A-Za-z][A-Za-z0-9._-]*/)'
   TOK='ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----'
   for n in WIN UNIX TOK; do p=${!n}
     echo "$n: Dateien im Baum: $(git grep -IlE "$p" | wc -l), Zeilen in der Historie: $(git log -p --all | grep -acE "$p")"
   done
   ```
   Erwartet (Stand Welle 122, neu gemessen): beide Adresszeilen 0 (erlaubt sind die `noreply`-Adressen von GitHub und
   Anthropic, `support@github.com` aus den Sign-off-Zeilen von Dependabot und die Kontaktadresse, die
   README.md und LICENSE_COMMERCIAL.md tragen; sie ist auch die Adresse der frühen Commits, siehe
   `CLAUDE.md`, und wird nirgends neu ausgeschrieben); `WIN` 0 Dateien und 4 Historienzeilen (der
   bekannte Pfad des Arbeitsbereichs in den frühen Commits: je eine Zeile in `d0ba53b` und `6edfeca` im Link in `CLAUDE.md`
   und je eine in `d0ba53b` und `1dab045` in einem früheren Kommentar der `.gitattributes`; diese beiden Kommentarzeilen
   sind alt und längst entfernt, im Baum stehen 0; bis Welle 99 verlangte das Muster einen Backslash hinter dem Ordnernamen
   und fand nur die zwei Zeilen von `CLAUDE.md`, jetzt endet es mit dem Ordnernamen), `UNIX` und `TOK` je 0 und 0. Jede Abweichung
   (eine zweite Adresse, eine Dateiliste statt 0, ein Token) melden, aber nur mit Fundort ermitteln:
   `git grep -IlE "$p"` für die Datei, `git log --all --format=%h -G"$p"` für den Commit (nie mit `-p`
   oder ohne `-l`/`-c`/`wc -l`). Die Muster prüft man an einer Probedatei, deren Beispiele erst beim Lauf zusammengesetzt werden
   (ein ausgeschriebenes Beispiel in dieser Datei würde die Suche selbst auslösen; in derselben Shell wie der Block oben, wegen `WIN`, `UNIX`, `TOK`):
   ```bash
   P=$(mktemp); printf 'C:%sUsers\n/home%sx/\nghp_%s\nAKIA%s\n-----BEGIN %s KEY-----\n' '\' '/' \
     "$(printf 'a%.0s' {1..24})" "$(printf 'A%.0s' {1..16})" 'RSA PRIVATE' > "$P"
   for n in WIN UNIX TOK; do p=${!n}; echo "$n: $(grep -acE "$p" "$P")"; done; rm "$P"
   ```
   Erwartet: `WIN` 1, `UNIX` 1, `TOK` 3 (ein Treffer je Muster heißt: es erkennt sein Beispiel; das `WIN`-Beispiel endet seit Welle 101
   ohne Backslash hinter dem Ordnernamen, so wie das Muster).
4. **Code-Sicherheit:** `src/` auf `eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML`,
   ungeprüftes `JSON.parse` und Speicherzugriffe ohne try/catch prüfen
   (`src/logic/shortcuts.ts`, `src/ui/useShortcuts.ts`). Kopplungs-Guard `tests/ui/coupling.test.ts`
   muss grün sein. Ohne Wortliste wird er übersprungen (so auch in CI); „skipped“ zählt nicht als grün.
   Die Wortliste kommt von außerhalb des Repos (Tobias' private Liste, nie ins Repo kopieren):
   `RAD_NAVI_FORBIDDEN_WORDS_FILE=<Pfad außerhalb des Repos> npm test` (ein Wort pro Zeile) oder
   `RAD_NAVI_FORBIDDEN_WORDS=wort1,wort2 npm test`. Steht keine Liste zur Verfügung, den Guard als
   „nicht geprüft“ melden und die übrigen Punkte von Nr. 3 von Hand (Dateien und Historie) ausführen.
   Der Guard prüft `src/` sowie README, CLAUDE.md, CONTRIBUTING.md, SECURITY.md, FEATURES_REQUIRED.md,
   `docs/`, `manual_tests/`, `tests/` und `e2e/` (nicht die Testdatei selbst); er gibt nur den
   Dateinamen aus, nie das Wort. Eine gesetzte, aber unbrauchbare Variable (leerer Wert, nur Kommas,
   leere oder unlesbare Datei) lässt den Lauf laut scheitern. **Nicht vom Guard erfasst:** `scripts/`,
   `.github/`, `package.json`, `package-lock.json`, `LICENSE`, `LICENSE_COMMERCIAL.md`,
   `playwright.config.ts`, `vitest.config.ts` und die übrigen Konfigurationsdateien sowie die
   Git-Historie: diese von Hand nach den Wörtern der privaten Liste durchsuchen (zusammen mit Nr. 3).
5. **Konfiguration:** `.github/workflows/` (Rechte, feste Major-Version der Actions (z. B. `@v7`), keine
   `pull_request_target`), `package.json` mit `"private": true`, `.gitignore`.
   Der E2E-Job ist auf `runs-on: ubuntu-24.04` festgelegt (`ubuntu-latest` wechselte zeitweise auf
   Ubuntu 26.04, wo `playwright install --with-deps` die Schriftpakete nicht fand): bei einem
   Playwright-Upgrade prüfen, ob die Festlegung noch nötig ist, und ob ein E2E-Lauf aus dem Zufall
   grün oder rot war (Re-Run). Zuletzt geprüft 2026-12-11 bei Playwright 1.65.2: beibehalten (schon 1.63
   kannte Ubuntu 26.04 als Ziel und scheiterte dort trotzdem).
   Auch den Node-Veröffentlichungsplan prüfen (`schedule.json` im Repo `nodejs/Release`; die Seite
   nodejs.org/en/about/previous-releases nennt nur den Status, kein Datum): Node 22 (LTS) endet nach diesem
   Plan am 2027-04-30 (Stand 2026-12-15). Dann Node 22 aus der CI-Matrix (`.github/workflows/tests.yml`,
   `node: [22, 24]`) und aus `engines` (`package.json`, README „Requirements“) nehmen. Nur eine
   Merkhilfe: `engines` ist bis dahin unverändert, die Änderung braucht Tobias' OK (siehe `CLAUDE.md`,
   „Development needs Node `>=22.12`“).
   Node 26 ist laut demselben Plan seit 2026-10-28 LTS (Ende 2029-04-30, Stand 2026-12-15); es in die CI-Matrix oder `engines`
   aufzunehmen ist Tobias' Entscheidung (`engines` ist mit `>=22 <25` bewusst festgelegt, siehe README „Requirements“ und den Eintrag „Node.“ in `CLAUDE.md`; Node 25 und höher sind ausgeschlossen):
   nur als Hinweis melden, nichts ändern.
6. **Dokumentation:** Stimmen Testzahl und Dateitabelle in `CLAUDE.md` mit dem Stand überein?
   Alle Stellen mit Testzahlen in `CLAUDE.md` prüfen (`grep -n "[0-9]* tests\|passed\|Tests" CLAUDE.md`
   nach Zahlen durchsuchen, nicht nur den Abschnitt „Tests“). Die Stellen: Projektübersicht („N tests (K pass, M skipped)“),
   Abschnitt „Tests“ (`npm test`-Zeile mit logic/ui-Aufteilung, `npm run e2e`-Zeile mit Zahl und Laufzeit),
   Abschnitt „Browser tests“ („Counted separately: N e2e tests in M files“), die Laufzeitangabe der `npm run e2e`-Zeile im Abschnitt „Tests“ („about 30 s to 2.5 min …“; gegen eine eigene Messung auf beiden Browser-Bauarten prüfen), die Verzeichnistabelle (Zeile `e2e/`): die Gesamtzahl der neuesten Wellenklausel (`N in all, M files`) muss stimmen; Zahlen je Datei (`hubs` 44, …) stehen dort nur innerhalb der Wellenklauseln, jede auf den Stand ihrer Welle datiert („as of wave N“), sie sind nicht fortgeschrieben und werden nicht gegen den heutigen Stand geprüft. Zu prüfen ist, dass außerhalb der Wellenklauseln (in der Dateiliste und den Beschreibungen der Zeile) keine Zahl je Datei steht und dass eine neue Wellenklausel keine Zahl je Datei ohne Wellenangabe nennt; nennt eine Welle Zahlen je Datei, prüft man sie bei ihrer Welle mit `npx playwright test --list`. **Messstände:** ein „Stand Welle N“ in Zahlen- und Statuszeilen (`CLAUDE.md`, diese Datei, `FEATURES_REQUIRED.md`) nennt die letzte Welle, die wirklich gemessen hat; eine reine Dokumentationswelle schreibt ihn nicht fort (Regel in `CLAUDE.md`, Key rules); Welche Welle zuletzt gemessen hat, steht in `CLAUDE.md` (Key rules, „Measurement stands“) und in den Stand-Zeilen selbst (Punkt 1, Punkt 3); hier steht keine feste Wellennummer, damit der Satz nicht mit jeder Welle veraltet. Dazu die „Last updated“-Zeile **samt ihrem Schluss-Zählsatz am Dateiende** („Counts: N tests (K pass, M skipped; logic …, ui …; … test files), E e2e tests in … files.“): er ist in jeder Welle mit den Zahlen des Laufs fortzuschreiben (nach Welle 99 stand er noch auf Welle 98: 1248 / 481); `tail -n 1 CLAUDE.md | grep -o 'Counts: [^*]*'` muss Gesamtzahl, bestanden, übersprungen, logic/ui und die e2e-Zahl des Laufs nennen, und `grep -n` auf die alten Gesamtzahlen darf außerhalb der datierten Wellenklauseln nichts finden;
   Quellen: `npm test` (Gesamtzahl, Aufteilung nach `tests/logic/` und `tests/ui/`) und
   `npx playwright test --list` („Total: N tests in M files“). Ebenso README, `manual_tests/` und
   `FEATURES_REQUIRED.md`. Die hartkodierte Tag-Liste (`CLAUDE.md`, `SECURITY.md`) gegen `git tag`
   abgleichen.

Bericht: je Punkt eine Zeile, mit Links zu geöffneten PRs.
