# Manuelle Tests — rad-navi

Anleitung für Menschen am Gerät, ohne Entwicklerwissen. Ergänzt die automatischen Tests.

## Stand

Die Navigation besteht aus Gesten und Animationen, die nur auf einem Gerät prüfbar sind. Die
Testfälle MT-01 bis MT-06 (Mausrad, Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area,
Tastaturfokus) stehen in den Dateien unten. MT-07 und MT-08 (Nachbarseite öffnet Ring, Nabe ohne Sprungziel auf der Ebene) stehen in
`02_zurueck_dunkel.md`. MT-09 (Hub-Kurzbefehle), MT-10 (`navigateTo` aus App-Code), MT-11 (Zähler `badge` auf den Stücken), MT-12 (Verlassen-Schutz `canLeave`) und MT-13 (Tastatur `keyboardEscape` / `keyboardArrows`) stehen weiter unten in dieser Datei. Jede App, die das Paket nutzt, wiederholt alle nach der Einbindung auf einem Gerät.

## Was schon automatisch im Browser läuft

Die Browser-Tests (`npm run e2e`, Playwright mit Chromium, Anleitung in `CLAUDE.md`) prüfen Teile
dieser Fälle mit Maus, simuliertem Touch und Tastatur. Sie ersetzen den Handtest auf dem Gerät nicht.

| Fall                       | Automatisiert (Chromium)                                                                                                                                                                                                                                                                                                                                                                                | Bleibt von Hand                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MT-01 Mausrad              | Richtung oberes/unteres Rad, Kerbe = eine Seite, kleine Touchpad-Werte addieren sich, Mittellinie, Strg+Mausrad bleibt beim Browser, seitliches Touchpad-Wischen dreht nicht                                                                                                                                                                                                                            | echtes Mausrad und Touchpad, Zoom-Verhalten des Browsers                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| MT-02 Zurück               | Seite öffnen/schließen, Anker-Link schließt nicht, innere Ansichten zuerst, jede mit eigenem Eintrag, Neuladen mit `rememberKey` ohne zusätzlichen Eintrag, innerer Ring, Stiftspitze tippt und Seitentaste öffnet nichts (synthetischer Stift, `pen.spec`), keine Textauswahl auf dem Rad mit der Maus (`selection.spec`)                                                                              | System-Zurück-Geste auf iOS/Android, der Zurück-Knopf des Browsers mehrmals ohne Berührung dazwischen (kein Test drückt ihn), Verlaufsmenü, Unmount, `<Activity>` aus-/einblenden (auch mitten in einer Animation; Schritt f: die offene Seite blendet nach dem Einblenden nicht erneut ein), schnelles Schließen und Öffnen, Zurück während der Öffnungsanimation (bekannte Einschränkung), echter Stift mit Seitentaste, langes Drücken auf einen Namen (iOS-Callout, `WebkitTouchCallout`) |
| MT-03 Hell/Dunkel          | Hintergrund folgt dem Schema (auch beim Umschalten), Seite bleibt auf hellem Blatt                                                                                                                                                                                                                                                                                                                      | Lesbarkeit, Kopie und Hervorhebung am Gerät, Safari-Tipp-Kasten                                                                                                                                                                                                                                                                                                                                                                                                                               |
| MT-04 Reduzierte Bewegung  | Öffnen/Schließen ohne Animation, kein Aufleuchten der Nabe                                                                                                                                                                                                                                                                                                                                              | Gefühl auf dem Gerät                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| MT-05 Safe-Area            | nur Querformat 667×335 (Browserleisten sichtbar) oder 667×375 (Vollbild): obere Nabe außerhalb (bekannte Einschränkung als erwartetes Verhalten); Innenabstand des Rahmens um die vier Safe-Area-Abstände (emuliert, Welle 87, `layout.spec`)                                                                                                                                                           | Notch, Home-Indikator, Rand                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| MT-06 Tastaturfokus        | Tab erreicht Ringe und Naben, Eingabetaste/Leertaste, Umschalt+Eingabetaste, Entf und Rücktaste; Welle 98: Tab auf ein Stück außerhalb des Bildes dreht das Rad, bis es mit Kontur zu sehen ist; Welle 188: die bloße Rückkehr ins Fenster dreht es nicht (Schritt 5, dort mit nachgestellten Ereignissen) (`focus-reveal.spec`)                                                                        | Aussehen des Fokusrahmens, Fokus nach Öffnen/Schließen                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| MT-07 Nachbar mit Ring     | Pfeiltaste (`keyboardArrows`) auf einen Container öffnet seinen Ring, Esc kommt zurück auf den Container (nicht auf die Seite davor)                                                                                                                                                                                                                                                                    | Wischen und Nachbar-Button zum Container, Aussehen des geöffneten Rings, Seite ohne Ring                                                                                                                                                                                                                                                                                                                                                                                                      |
| MT-08 Nabe ohne Sprungziel | die untere Nabe fällt auf `extraAction` zurück, wenn das Sprungziel nicht auf der gezeigten Ebene liegt (`hubs.spec`, "a jump target that is not on the level shown falls back to the extra action")                                                                                                                                                                                                    | der Rest von Hand: Sprungziel auf einer wirklich vorhandenen Seite einer anderen Ringebene, ohne `extraAction` (Zuweisen), die obere Nabe                                                                                                                                                                                                                                                                                                                                                     |
| MT-09 Kurzbefehle          | Antippen, Ziehen/Ablegen, Zwischenrad löscht, Neuladen, Kopie 56 px über dem Finger, 500-ms-Schutz gegen das zweite Antippen, Entf/Rücktaste nur bei Tastaturbenutzung, Rechtsklick direkt auf der Nabe und synthetisches Strg+Klick (`keyboard.spec`) beenden sie nicht                                                                                                                                | Daumen auf echtem Gerät, Safari/iOS-Speicher, Privatfenster, echtes Strg+Klick auf der Nabe                                                                                                                                                                                                                                                                                                                                                                                                   |
| MT-10 `navigateTo`         | Seite, Bereich, Container, Nonce-Wiederholung, unbekannte ID (ändert nichts, verdrängt keine wartende Anforderung), reduzierte Bewegung, Anforderung beim Start (Seite; die Wurzel öffnet weder Start- noch gemerkte Seite, verlaufsneutral, nichts gespeichert), Anforderung während einer Zeigergeste wartet; Nonce-Wiederholung A, B, A; Anforderung in einem von Anfang an versteckten `<Activity>` | Aussehen der Animation, Zusammenspiel mit der echten App                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| MT-11 `badge`              | Pille, Kürzung, Label, Tipp geht durch, Änderung zur Laufzeit                                                                                                                                                                                                                                                                                                                                           | Lesbarkeit auf kleinen Bildschirmen, Dunkelmodus                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| MT-12 `canLeave`           | Veto/Zustimmung (sync, async) bei Zurück, Pfadleiste, Nachbar-Button, Wischen zur Nachbarseite (simulierter Touch), kleinem Rad, `navigateTo`, `force`; offene Frage über Aus-/Einblenden im `<Activity>` (Antwort im ausgeblendeten Zustand, `navigateTo` mit und ohne `force` dazwischen, `leave.spec`)                                                                                               | System-Zurück auf dem Gerät, eigener Dialog der App, Schritt 11 mit dem echten Dialog und `<Activity>` der App                                                                                                                                                                                                                                                                                                                                                                                |
| MT-13 Tastatur             | Esc, Pfeile auf Rad und Seite, Felder bleiben unberührt, synthetisches Strg+Klick (`keys.spec`) lässt die Tasten weiter arbeiten                                                                                                                                                                                                                                                                        | Bildschirmleser, echte Tastaturen                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

MT-08 ist nur zum Teil automatisiert (Rückfall der unteren Nabe auf `extraAction`, `hubs.spec`), der Rest von Hand; bei MT-07 deckt der Browser-Test nur die Pfeiltaste ab (Wischen und Button von Hand).

## Testdateien

- [`01_mausrad.md`](01_mausrad.md): Mausrad dreht das Rad unter dem Mauszeiger
- [`02_zurueck_dunkel.md`](02_zurueck_dunkel.md): System-Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area, Tastaturfokus, MT-07 (Nachbarseite mit Ring), MT-08 (Nabe, Sprungziel nicht auf der Ebene)

MT-09 bis MT-13 (Hub-Kurzbefehle, `navigateTo`, `badge`, `canLeave`, Tastatur) haben keine eigene Datei: sie stehen weiter unten in dieser README.

## Umgebung

Dieses Repo enthält keine Beispiel-App. Die Handtests brauchen eine eigene Minimal-App mit `WheelNav` (Baum, `pageFor`, je nach Test die optionalen Props) oder, für die Mechanik (Drehen, Zurück-Geste, Tastatur, Hub-Kurzbefehle), den e2e-Harness: `node --input-type=module -e "import { buildHarness } from './e2e/build.ts'; await buildHarness('/tmp/rn-harness')"` (Node 22.18 oder neuer) baut `index.html` und `main.js` in ein Verzeichnis, das ein beliebiger statischer Server ausliefert (z. B. `python3 -m http.server -d /tmp/rn-harness`); Optionen stehen als Query im Kopf von `e2e/harness/main.tsx` (z. B. `?start=b/b1`, `?keys=1`). Der Harness hat einen festen Testbaum und nur wenige echte Seiten, er ersetzt den Test in der App nicht.

Gerät und Browser trägt jede App beim Testen selbst ein, wo sie ihre Ergebnisse festhält.

## MT-09: Hub-Kurzbefehle (Nabenräder)

Auf dem Gerät prüfen (Touch und, wo vorhanden, Maus). Vorher: App mit `shortcutsStorageKey` oder
`onShortcutsChange` starten, ohne gespeicherte Kurzbefehle.

1. **Zähne drehen.** Mit dem Finger auf die Zähne des unteren kleinen Zahnrads, nur ein kleines Stück
   ziehen (ca. 5 bis 10 Grad). Das Rad folgt sofort dem Finger, ohne Verzögerung, und rastet auf einer
   Seite ein. Es öffnet sich keine Seite und es springt nichts zurück.
2. **Antippen der Nabe.** Den Ring in der Mitte des unteren Zahnrads antippen. Ohne Kurzbefehl passiert
   das Gewohnte (untere Nabe: Sprungziel auf der gezeigten Ebene, sonst Zusatzaktion; obere Nabe: Zusatzaktion, nur wenn auch ein Sprungziel übergeben ist). Hat die Nabe keine solche Aktion,
   weist das Antippen die Seite am Kontakt als Kurzbefehl zu: die Nabe zeigt sofort den Namen, das Zahnrad
   leuchtet kurz blau auf (bei reduzierter Bewegung nicht), keine Rückfrage. Ein zweites Antippen öffnet
   die Seite erst nach mehr als 0,5 s: Antippen innerhalb von 500 ms nach dem zuweisenden Antippen
   (Doppeltippen) wird ignoriert und öffnet nichts. Dasselbe mit der oberen Nabe. Ziehen von der Nabe weist dabei nichts zu. Zähne antippen: nichts.
3. **Zuweisen.** Rad auf eine Seite drehen, dann die Nabe des unteren Zahnrads ziehen. Das Original wird
   durchsichtig, eine Kopie in voller Farbe mit dem Namen der Seite am Kontakt folgt dem Finger (etwas
   oberhalb davon), das Rad dreht sich dabei nicht. Auf das obere große Zahnrad ziehen: es leuchtet auf.
   Loslassen: Die Nabe zeigt jetzt den Namen. Antippen öffnet diese Seite.
4. **Umgekehrt.** Dasselbe mit der oberen Nabe auf das untere Zahnrad.
5. **Löschen.** Eine Nabe auf das kleine linke Zahnrad ziehen (das Zwischenrad unter dem oberen Zahnrad):
   es zeigt ein rotes ×. Loslassen: Der Kurzbefehl ist weg, die Nabe tut wieder das Gewohnte.
6. **Daneben loslassen.** Eine Nabe irgendwo anders loslassen: nichts ändert sich.
7. **Untermenü.** Steht am Kontakt eine Seite mit eigenen Unterseiten, ist der Kurzbefehl diese Seite selbst: Antippen der Nabe öffnet deren Ring (nicht eine Unterseite). Im Ring dieser Seite löst der Kurzbefehl nicht auf (er gehört zur Ebene, auf der er gesetzt wurde): die Nabe tut dort wieder das Gewohnte. Hat sie keine alte Aktion (untere Nabe: weder Zusatzaktion noch Sprungziel auf dieser Ebene; obere Nabe: nicht beides, Sprungziel und Zusatzaktion), weist ein Antippen dort die Seite am Kontakt des inneren Rings zu und ersetzt den gespeicherten Kurzbefehl der äußeren Ebene (es gibt nur einen pro Nabe, nicht pro Ebene; bekannt, nicht geändert).
8. **Neustart.** App ganz schließen und neu starten (bei Safari/iOS auch den Tab neu laden): Die
   Kurzbefehle sind noch da (nach dem Zuweisen im Untermenü aus Schritt 7: der Kurzbefehl, der dort zuletzt gesetzt wurde, nicht der der äußeren Ebene). Zusätzlich: Seite in privatem Fenster öffnen, die Navigation geht auch ohne
   Speicher (Kurzbefehle bleiben dann nur bis zum Neuladen).
9. **Tastatur / Maus.**
   1. Tab springt auf beide Naben (auch leere, Vorlesetext „Set shortcut to … (lower hub)“ bzw.
      „… (upper hub)“).
   2. Eingabetaste oder Leertaste auf einer leeren Nabe weist die Seite am Kontakt zu.
   3. Umschalt+Eingabetaste weist auch bei vorhandener Aktion zu.
   4. Entf/Rücktaste löscht den Kurzbefehl, aber nur, wenn die Nabe in Tastaturbenutzung ist (Tab auf die
      Nabe, oder Eingabetaste, Leertaste, Umschalt+Eingabetaste darauf).
   5. Eine Nabe, die per Maus oder Touch angetippt wurde und den Fokus behält, ignoriert Entf/Rücktaste
      (kein versehentliches Löschen), bis eine andere Taste auf ihr gedrückt wird (z. B.
      Umschalt+Eingabetaste, danach löscht Rücktaste).
   6. Ein Mausklick (oder Fingerantippen) auf die Nabe beendet die Tastaturbenutzung wieder (Tab auf die
      Nabe, Eingabetaste, Mausklick, Rücktaste löscht nicht).
   7. Ein Rechtsklick oder Strg+Klick beendet die Tastaturbenutzung nicht (Umschalt+Eingabetaste auf der Nabe,
      dann Rechtsklick (und ebenso Strg+Klick) direkt auf die fokussierte Nabe selbst: der Fokus bleibt
      dort; sofort Rücktaste: löscht). Der e2e-Test deckt nur den Rechtsklick direkt auf die Nabe ab; seine
      Strg+Klick-Variante ist ein synthetisches `pointerdown` mit `ctrlKey` auf dem SVG-Wurzelelement
      (der Fokus bleibt unberührt), das echte Strg+Klick auf die fokussierte Nabe ist nur von Hand zu
      prüfen. Ein Rechtsklick woanders auf dem Rad verschiebt
      den Fokus (auf ein Stück: dorthin; auf eine freie Fläche: auf `body`), dann tut die Rücktaste nichts: nur von Hand, der e2e-Test deckt das nicht ab.
   8. Eine reine Umschalt-, AltGr- oder Feststelltaste zählt nicht als Tastaturbenutzung (Nabe antippen,
      Umschalt drücken, Rücktaste löscht nicht).
   9. Kombinationen mit Strg, Alt oder Cmd (Strg+C, Cmd+R, Strg+Rücktaste, Alt+Rücktaste) zählen nicht
      als Tastaturbenutzung und tun auf der Nabe nichts (Nabe antippen, Strg+C, Rücktaste löscht nicht).
   10. Strg+Klick mit der Maus (macOS: Rechtsklick) ist kein Antippen und kein Greifen; danach
       funktionieren Tasten und Mausrad weiter.
   11. Mit einem Screenreader (VoiceOver/TalkBack) wird das Zuweisen („Shortcut set to …“) und das
       Löschen („Shortcut removed from the lower hub“ / „… upper hub“) angesagt.
   12. Mit der Maus: Mausrad über den Zähnen dreht das Rad, Ziehen der Nabe wie mit dem Finger; Stücke
       und Naben zeigen den Zeiger-Cursor, beim Tragen einer Nabe zeigt das Rad den Greif-Cursor. Bekannte Ausnahmen (keine Fehler):
       die leere obere Nabe zeigt den Standard-Cursor (sie hat keine Scheibe, Antippen weist trotzdem
       zu); bei der unteren Nabe endet der Zeiger-Cursor bei etwa 19 px, die Tippfläche reicht bis
       etwa 32 px; bei der belegten oberen Nabe reicht der Cursor etwa 1,5 px (bis 50 px) über die
       Tippfläche (etwa 48,5 px) hinaus, das ist vernachlässigbar.
10. **Zwei Naben, zwei Namen.** Beide Naben haben verschiedene Namen (Vorlesetext oder Beschriftung mit
    „(lower hub)“ und „(upper hub)“), auch wenn beide dieselbe Seite als Kurzbefehl haben.
11. **Dunkel und reduzierte Bewegung.** Dunkelmodus: Kopie und Hervorhebung gut lesbar. „Bewegung
    reduzieren“: Die Kopie erscheint ohne Animation.

## MT-10: `navigateTo` aus dem App-Code

**Vorbedingungen:** App, die die Prop `navigateTo` setzt (z. B. über einen Link, eine Benachrichtigung oder einen Suchtreffer) und mindestens einen Baum mit einem Container (Seite mit Unterseiten).

**Schritte:**

1. Von der Radansicht aus eine Seite per `navigateTo` anfordern (andere Seite als die am Kontakt).
2. Mit geöffneter Seite eine Seite eines anderen Bereichs anfordern.
3. Dieselbe Seite noch einmal mit demselben `nonce` setzen, dann mit neuem `nonce`.
4. Einen Bereich anfordern (Radansicht und bei geöffneter Seite).
5. Einen Container anfordern, danach eine Seite in ihm.
6. Eine unbekannte und eine leere Id anfordern.
7. Während einer Öffnen- oder Schließen-Animation anfordern (Animation per Tippen starten und sofort die Anforderung auslösen), auch zwei Anforderungen kurz hintereinander, danach eine unbekannte Id: die wartende gültige Anforderung bleibt erhalten und wird ausgeführt.
8. Nach 1, 2 und 5 die System-Zurück-Geste (oder Zurück-Taste) nutzen.
9. App mit gesetzter Anforderung neu starten (mit und ohne `rememberKey`).
10. „Bewegung reduzieren“ einschalten und 1, 2, 4 und 7 wiederholen.
11. Die Wurzel anfordern (die oberste Ebene): die App neu starten, einmal mit einer Startseite und, getrennt davon, mit einer vorher gemerkten Seite, jeweils mit der Wurzel-Anforderung bereits beim ersten Zeichnen. Verlaufslänge vor dem Start merken.
    (Für Entwickler: Test-Harness `?nav=root&start=a/a2` für die Startseite (`startNode`), `?nav=root&remember=1` für die gemerkte Seite (`rememberKey`, Speicherschlüssel `e2e-last` = `a/a3`).)
12. Nonce-Folge A, B, A: App mit einer Anforderung beim ersten Zeichnen (Nonce 1, z. B. eine Seite) starten, danach eine Seite mit Nonce 2 und dann eine andere Seite wieder mit Nonce 1 anfordern. Dasselbe in einer App, deren erste Anforderung eine unbekannte Id hat und mit `canLeave`, das „nein“ sagt, bei geöffneter Seite: Nonce 2 (wird gefragt, die Seite bleibt), dann wieder Nonce 1.
13. Anforderung in einem von Anfang an versteckten `<Activity mode="hidden">`: `WheelNav` dort mounten (mit und ohne Anforderung beim ersten Zeichnen), im versteckten Zustand eine Anforderung mit neuem `nonce` setzen, dann einblenden. Einmal ohne `canLeave`, einmal mit `canLeave` (Variante: die Anforderung des ersten Zeichnens hat eine Seite geöffnet und die versteckte Anforderung kommt danach). Danach den A, B, A-Fall aus 12 im selben `<Activity>`.

**Erwartet:**

- 1: Die Seite öffnet sich wie nach einem Antippen (mit Animation); die Seite am Kontakt ist die angeforderte.
- 2: Die Seite wechselt sofort; ein Zurück schließt danach die Seite (kein zusätzlicher Verlaufseintrag, kein „toter“ Zurück-Schritt).
- 3: Mit gleichem `nonce` passiert nichts; mit neuem `nonce` bleibt die Seite offen (dieselbe Seite ändert nichts), bei einer anderen Seite wechselt sie.
- 4: Das Rad dreht sich auf den Bereich (bei geöffneter Seite schließt sie sich und das Rad zeigt den Bereich), ohne Sprung in der Mitte.
- 5: Der Ring des Containers öffnet sich, die Pfadleiste zeigt den Weg; die Seite darin öffnet sich, Zurück führt zum Ring des Containers.
- 6: Nichts passiert, kein Fehler, kein Flackern.
- 7: Die Animation läuft zu Ende, danach folgt die Anforderung; bei zwei Anforderungen gilt die letzte. Eine danach gesendete unbekannte Id ändert nichts: sie verdrängt die wartende gültige Anforderung nicht (kein Wechsel, kein Fehler).
- 8: Die Zurück-Geste schließt die Seite einmal (nicht zweimal, die App wird nicht verlassen, solange eine Seite offen war).
- 9: Bei einer Anforderung für eine Seite ist die angeforderte Seite offen und ersetzt die gemerkte (`rememberKey` speichert sie wie nach einem Öffnen); es blitzt keine andere Seite kurz auf, und `onOpenChange` meldet nur die angeforderte.
- 10: Alles geschieht ohne Animation, sonst wie oben.
- 11: Es öffnet sich keine Seite (auch nicht die Startseite oder die gemerkte, kein kurzes Aufblitzen), die Radansicht der obersten Ebene steht. `onOpenChange` meldet nur `null`, die Verlaufslänge ist dieselbe wie bei einem Start ohne Seite (kein zusätzlicher Eintrag, kein Vorwärtseintrag), und mit `rememberKey` wird nichts gespeichert (die gemerkte Seite bleibt, wie sie war).
- 12: Jede dieser Anforderungen gilt als neue und läuft wie jede andere: die Seite wechselt (mit Animation, wenn keine offen war), es gibt keine stillschweigend verworfene Anforderung. Mit „nein“ im `canLeave` wird beim zweiten Mal Nonce 1 wieder gefragt (nicht übersprungen), die Seite bleibt offen.
- 13: Die Anforderung wird beim ersten Einblenden ausgeführt (nicht verworfen): die Seite blendet ein, `canLeave` wird gefragt, wenn eine Seite offen ist (ohne `force`; „nein“ lässt sie offen, „ja“ wechselt). Die Anforderung des ersten Zeichnens allein bleibt der Start (keine zweite Öffnung, `onOpenChange` meldet die Seite einmal). Der A, B, A-Fall verhält sich wie in 12.
- Bekannte Grenzen: Der Tastaturfokus geht beim Seitenwechsel verloren (siehe MT-06); wird eine Anforderung ausgelöst, während ein Finger oder die Maus ein Rad, ein Zahnrad oder eine Nabe hält, wartet sie, bis losgelassen wird (dann gilt sie, auch nach einem Antippen beim Loslassen).

## MT-11: Zähler (`badge`) auf den Stücken

**Vorbedingungen:** App, die die Prop `badge` setzt, mit Zählern von verschiedener Länge (`3`, `12`, `999`, ein Text über drei Zeichen, ein Emoji) und ohne Zähler an manchen Knoten. Auf einem echten Telefon (hoch und quer), wenn möglich auch mit Maus; ein Screenreader (VoiceOver, TalkBack oder NVDA).

**Schritte:**

1. Radansicht öffnen. Die Zähler als kleine Pillen am Außenrand der Stücke suchen (obere Seitenstücke, untere Bereichsstücke).
2. Das Rad ein Stück drehen (Finger, Mausrad).
3. Ein Stück mit Zähler antippen, einen Bereich mit Zähler antippen, dann eines ohne Zähler.
4. Einen Zähler in der App ändern (zählt hoch, fällt auf nichts zurück) und die Radansicht beobachten.
5. Langen Zähltext und Emoji prüfen.
6. Dunkelmodus einschalten, dann wieder hell.
7. Mit Screenreader über die Stücke wischen (und per Tab, wo Tastatur vorhanden).
8. Ein geplantes (`planned`) Stück mit Zähler ansehen.

**Erwartet:**

- 1: Jede Pille zeigt höchstens drei Zeichen, die Schrift ist aufrecht (nicht auf dem Strahl gedreht) und gut lesbar; der Name des Stücks ist nicht überdeckt und bleibt lesbar (er rückt nach innen und wird höchstens etwas kleiner). Bei sehr schmalen Stücken fehlt die Pille (kein Fehler); bei langen Namen in dünnen Ringen darf sie fehlen.
- 2: Die Pillen wandern mit ihren Stücken und flackern nicht auf oder aus.
- 3: Das Antippen einer Pille öffnet das Stück wie ohne Zähler; es gibt keine Pille, die einen Tipp schluckt oder ein Rechteck zeigt (auch in Safari kein Tippkasten).
- 4: Die Pille ändert sich sofort, ohne dass das Rad springt; verschwindet der Zähler, verschwindet die Pille und der Name hat wieder seinen alten Platz.
- 5: Ein langer Text endet mit `…` (z. B. `12…`), ein Emoji oder eine Flagge wird nicht in der Mitte zerschnitten.
- 6: In Hell und Dunkel ist die Zahl in der Pille deutlich lesbar (dunkle Pille mit heller Schrift im Hellmodus und umgekehrt), die Pille hebt sich vom Stück ab.
- 7: Der Screenreader sagt den Namen mit dem bereinigten Zähler (Standard „Name, 3“, bei gesetztem `texts.badged` die Formulierung der App), auch bei Stücken, die keine Pille zeigen; die Pille selbst wird nicht zusätzlich vorgelesen.
- 8: Die Pille ist wie der Name abgedunkelt.
- Bekannte Grenze: Die Seitenansicht (Pfadleiste, kleines Rad, Nachbar-Buttons) zeigt keine Zähler. Am Berührpunkt der beiden Ringe können die Pillen eines Seiten- und eines Bereichsstücks nahe beieinander liegen.

## MT-12: Verlassen-Schutz (`canLeave`)

**Vorbedingungen:** App, die die Prop `canLeave` setzt, mit einer Seite, die ungespeicherte Eingaben hat (die App zeigt dann einen eigenen Bestätigungsdialog „Verwerfen?“), und mindestens zwei Seiten im selben Bereich. Ein Telefon (Android mit Zurück-Geste und -Taste, iPhone mit Wisch vom Rand) oder Desktop-Browser mit Zurück-Taste. Einmal mit sofortiger Antwort (ohne Dialog, z. B. nichts geändert) und einmal mit Dialog testen.

**Schritte:**

1. Eine Seite öffnen, eine Eingabe machen (ungespeichert), dann die System-Zurück-Geste (Android: Geste und Taste; iPhone: Wisch vom Rand; Desktop: Zurück-Taste). Im Dialog „Bleiben“ wählen.
2. Wie 1, im Dialog „Verwerfen“ wählen.
3. Wie 1, aber zweimal schnell hintereinander zurück, bevor der Dialog beantwortet ist.
4. Mit der ungespeicherten Eingabe die Pfadleiste oben (einen Schritt davor), das kleine Rad unten, den Nachbar-Button und das seitliche Wischen zur Nachbarseite benutzen, jeweils „Bleiben“, danach noch einmal mit „Verwerfen“.
5. Aus dem App-Code zu einer anderen Seite wechseln (`navigateTo`), erst ohne, dann mit `force`.
6. Während der Dialog offen ist, einen zweiten Wechsel auslösen (zweites Zurück, Antippen der Pfadleiste).
7. Ohne ungespeicherte Eingabe (Check antwortet sofort mit `true`) zurück, Pfadleiste, Nachbar und Wischen benutzen.
8. Aus dem Rad eine Seite öffnen und das Rad drehen (mit gesetztem `canLeave`).
9. Nach 1 („Bleiben“) und nach 2 („Verwerfen“) in der Reihenfolge der Verlaufseinträge weiter zurückgehen.
10. „Bewegung reduzieren“ einschalten und 1 und 2 wiederholen.
11. Nur mit einer App, die `WheelNav` in `<Activity>` ein- und ausblendet: Dialog öffnen (Schritt 1), `WheelNav` ausblenden, im Dialog „Verwerfen“ wählen (die Antwort kommt im ausgeblendeten Zustand), einblenden. Danach dasselbe noch zweimal, aber vor dem Einblenden aus dem App-Code `navigateTo` auf eine andere Seite auslösen, einmal ohne und einmal mit `force`.

**Erwartet:**

- 1: Der Dialog der App erscheint; nach „Bleiben“ steht die Seite unverändert da (Eingabe noch da), die App wird nicht verlassen und kein Seitenwechsel ist zu sehen. Die Adresse ist die der Seite. Jede weitere Zurück-Geste fragt erneut, auch wenn dazwischen nichts berührt wurde (Antwort sofort „nein“ oder `window.confirm()`). Ist der Dialog selbst eine Ansicht (`useInnerLevel`), öffnet und schließt ihn jedes Zurück im Wechsel, beliebig oft (auch wenn sein Zustand in der Adresse steht, etwa `?ask=1`, mit dem Router der App; Welle 202); bis Welle 200 verließ in Chromium das dritte die App.
- 2: Die Seite schließt sich wie ohne `canLeave`, das Rad ist zu sehen, ein weiteres Zurück verlässt erst dann die App.
- 3: Es erscheint nur ein Dialog; nach der Antwort passiert nur ein Schritt (die Seite schließt oder bleibt), die App wird nicht verlassen. Bis Welle 198 verließ in Chromium das zweite Zurück mit dem Knopf des Browsers die App (jetzt mit dem echten Knopf gemessen, auch im Abstand von 30, 80 und 150 ms). Auf Android notieren, wie sich Geste und Taste verhalten.
- 4: Bei „Bleiben“ bleibt die Seite offen, bei „Verwerfen“ geschieht der Wechsel (Pfadleiste/kleines Rad: zum Rad, Nachbar/Wischen: zur Nachbarseite); der Dialog kommt jedes Mal, auch beim Wischen (kein Gummiband, nichts springt).
- 5: Ohne `force` fragt die App, mit `force` wechselt die Seite ohne Dialog.
- 6: Der zweite Wunsch wird verworfen (kein zweiter Dialog, kein Wechsel nach der Antwort auf den ersten außer dem ersten Wunsch).
- 7: Alles geschieht ohne Verzögerung wie ohne `canLeave`.
- 8: Öffnen und Drehen werden nie gefragt.
- 9: Die Zahl der Zurück-Schritte bis zum Verlassen der App ist nach „Bleiben“ und „Verwerfen“ die gleiche wie ohne `canLeave` (kein zusätzlicher und kein fehlender Eintrag).
- 10: Unverändert.
- 11: Beim Ausblenden bleibt der Dialog offen (kein zweiter bei weiterer Eingabe nach dem Einblenden); die Antwort „Verwerfen“ wirkt erst beim Einblenden, die Seite schließt dann (nicht schon im ausgeblendeten Zustand). Mit `navigateTo` ohne `force` zwischen Antwort und Einblenden: nach dem Einblenden fragt die App erneut, mit der noch offenen Seite als `from`; die frühere Antwort zählt nicht, ein zweiter Dialog ist hier erwartet und muss beantwortet werden. Mit `force`: die Seite wechselt ohne Dialog, die frühere Antwort wird verworfen (die alte Seite schließt nicht nachträglich).
- Bekannte Grenzen: Schließen des Tabs und Neuladen werden nicht abgefangen (`beforeunload` ist Sache der App). Ein Sprung über mehrere Verlaufseinträge (lang drücken auf Zurück) wird nur gefragt, wenn er über die Seite hinausgeht; Ansichten, die er überspringt, schließen ohne Frage. Nach einem Sprung über den Eintrag des Rads hinaus und „Bleiben“ steht der Eintrag der Seite hinter dem Ziel des Sprungs (die Adresse zeigt dessen URL), und der nächste Druck auf den Zurück-Knopf von Chromium verlässt die App ohne Frage, solange nichts berührt wurde; die Antwort auf `window.confirm()` zählt nicht als Berührung. Ein Dialog, der nie endet, sperrt jedes Verlassen. Unter iOS kann die Wisch-Vorschau kurz die vorige Seite zeigen, auch wenn dann „Bleiben“ gewählt wird.

## MT-13: Tastatur (`keyboardEscape`, `keyboardArrows`)

**Vorbedingungen:** App, die `keyboardEscape` und `keyboardArrows` setzt (und zum Vergleich eine Fassung ohne beide Props), mit mindestens zwei Bereichen, einem Bereich mit mehreren Seiten, einer Seite mit Eingabefeld, einer Seite mit einer eigenen Innen-Ansicht (`useInnerLevel`) und, wenn möglich, einem Container mit eigenem Ring. Rechner mit Tastatur (Windows, macOS, Linux) und, wo vorhanden, ein Tablet oder Telefon mit Hardware-Tastatur. Zusätzlich je ein Screenreader (NVDA oder JAWS unter Windows, VoiceOver unter macOS und iOS, TalkBack unter Android), jeweils im Browse-Modus und im Fokus-Modus.

**Schritte:**

1. Im Rad ohne offene Seite die Pfeiltasten Rechts und Links drücken, danach Runter und Hoch.
2. Rechts oder Links dreimal schnell hintereinander drücken, dann die Taste gedrückt halten.
3. Eine Seite öffnen (Tab zu einem Stück, Eingabetaste oder Antippen). Links und Rechts drücken, dann Runter und Hoch (bei einer Seite, die länger als der Bildschirm ist).
4. Auf der offenen Seite ins Eingabefeld klicken, dort Esc, Links und Rechts drücken, danach den Fokus aus dem Feld nehmen.
5. In der App einen Dialog oder ein Menü öffnen (falls sie eines hat) und darin Esc und die Pfeile benutzen.
6. Auf der offenen Seite Esc drücken. Dann dieselbe Seite öffnen, die Innen-Ansicht öffnen und zweimal Esc drücken.
7. Esc im Rad ohne offene Seite drücken; in einem Ring innerhalb eines Containers ebenfalls.
8. Esc oder Pfeil halten und wieder loslassen.
9. Strg, Umschalt, Alt (Option) oder Cmd zusammen mit einem Pfeil oder Esc drücken.
10. Mit gesetztem `canLeave` Esc und Links/Rechts auf einer Seite mit ungespeicherter Eingabe benutzen („Bleiben“, danach „Verwerfen“), und während der Dialog offen ist die Taste noch einmal drücken.
11. „Bewegung reduzieren“ einschalten und 1, 3 und 6 wiederholen.
12. Mit einem Screenreader im Browse-Modus die Pfeile und Esc benutzen, dann im Fokus-Modus (oder nach Tab auf ein Stück).
13. Rechts-nach-links-Sprache (RTL) einstellen, falls die App eine hat, und Links/Rechts drücken.
14. Die Fassung ohne die beiden Props öffnen und alle Tasten aus 1 bis 6 drücken.

**Erwartet:**

- 1: Rechts/Links drehen die Räder um eine Seite (Rechts: die Seite danach kommt an den Berührpunkt, Links: die davor), am Ende geht es im Kreis weiter. Runter/Hoch wechseln zum nächsten/vorigen Bereich. Das Drehen ist weich, die Seite öffnet sich nicht von selbst.
- 2: Schnelle Tasten addieren sich (drei Tasten = drei Seiten), kein Springen mitten in der Bewegung. Gehaltene Taste wirkt nur einmal.
- 3: Links/Rechts zeigen die Seite davor/danach im selben Bereich (wie die Nachbar-Buttons), am Ende des Bereichs passiert nichts. Runter/Hoch scrollen die Seite wie ohne die Prop.
- 4: Im Feld bleiben Esc und Pfeile Sache des Feldes (Cursor bewegt sich, Esc ändert nichts am Rad).
- 5: Esc und Pfeile im Dialog oder Menü bleiben dort (der Dialog schließt, die Seite dahinter ändert sich nicht).
- 6: Esc schließt die Seite und zeigt das Rad; bei geöffneter Innen-Ansicht schließt das erste Esc nur diese, das zweite die Seite. Danach ist der Zurück-Schritt des Browsers wie ohne Esc (keine zusätzliche und keine fehlende Station).
- 7: Auf dem obersten Rad passiert nichts, im Ring eines Containers geht Esc einen Ring nach oben.
- 8: Gehaltene Tasten wirken nur einmal, nicht mehrfach hintereinander.
- 9: Mit einer Zusatztaste geschieht nichts (die Tastenkombination des Browsers oder Systems wirkt wie sonst).
- 10: Bei „Bleiben“ bleibt die Seite; bei „Verwerfen“ wechselt oder schließt sie. Ein zweiter Tastendruck während der offenen Frage löst keine zweite Frage aus.
- 11: Unverändert, nur ohne Animation.
- 12: Im Browse-Modus fängt der Screenreader die Pfeile selbst ab (das Rad bewegt sich nicht, normal); im Fokus-Modus oder mit Fokus auf einem Stück wirken die Tasten, und der Screenreader sagt dabei nichts Falsches an (die Stücke tragen weiter ihre Namen). Esc wirkt in beiden Modi wie in 6.
- 13: Links/Rechts folgen weiter der Reihenfolge des Baums, nicht der Schreibrichtung (kein Spiegeln).
- 14: Keine der Tasten wirkt, Esc und Pfeile behalten ihre Browserwirkung.
- Bekannte Grenzen: Nach dem Öffnen oder Schließen einer Seite liegt der Fokus auf dem Dokument, nicht auf einem Stück (siehe MT-06); die Tasten wirken trotzdem, aber die Eingabetaste öffnet nicht das Stück am Berührpunkt, dafür ist Tab zum Stück nötig. Apps, die Esc selbst auswerten, ohne `preventDefault`, bekommen zusätzlich den Rückschritt.
