# Manuelle Tests — rad-navi

Anleitung für Menschen am Gerät, ohne Entwicklerwissen. Ergänzt die automatischen Tests.

## Stand

Die Navigation besteht aus Gesten und Animationen, die nur auf einem Gerät prüfbar sind. Die
Testfälle MT-01 bis MT-06 (Mausrad, Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area,
Tastaturfokus) stehen in den Dateien unten. MT-07 und MT-08 (Nachbarseite öffnet Ring, Nabe ohne Sprungziel auf der Ebene) stehen in
`02_zurueck_dunkel.md`. MT-09 (Hub-Kurzbefehle) und MT-10 (`navigateTo` aus App-Code), MT-11 (Zähler `badge` auf den Stücken) und MT-12 (Verlassen-Schutz `canLeave`) stehen weiter unten in dieser Datei. Jede App, die das Paket nutzt, wiederholt alle nach der Einbindung auf einem Gerät.

## Was schon automatisch im Browser läuft

Die Browser-Tests (`npm run e2e`, Playwright mit Chromium, Anleitung in `CLAUDE.md`) prüfen Teile
dieser Fälle mit Maus, simuliertem Touch und Tastatur. Sie ersetzen den Handtest auf dem Gerät nicht.

| Fall                      | Automatisiert (Chromium)                                                                                                                     | Bleibt von Hand                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| MT-01 Mausrad             | Richtung oberes/unteres Rad, Kerbe = eine Seite, kleine Touchpad-Werte addieren sich, Mittellinie, Strg+Rad bleibt beim Browser              | echtes Mausrad und Touchpad, Zoom-Verhalten des Browsers                                   |
| MT-02 Zurück              | Seite öffnen/schließen, Anker-Link schließt nicht, innere Ansicht zuerst, Neuladen mit `rememberKey` ohne zusätzlichen Eintrag, innerer Ring | System-Zurück-Geste auf iOS/Android, Verlaufsmenü, Unmount, schnelles Schließen und Öffnen |
| MT-03 Hell/Dunkel         | Hintergrund folgt dem Schema (auch beim Umschalten), Seite bleibt auf hellem Blatt                                                           | Lesbarkeit, Kopie und Hervorhebung am Gerät, Safari-Tipp-Kasten                            |
| MT-04 Reduzierte Bewegung | Öffnen/Schließen ohne Animation, kein Aufleuchten der Nabe                                                                                   | Gefühl auf dem Gerät                                                                       |
| MT-05 Safe-Area           | nur Querformat 667×335: obere Nabe außerhalb (bekannte Einschränkung als erwartetes Verhalten)                                               | Notch, Home-Indikator, Rand                                                                |
| MT-06 Tastaturfokus       | Tab erreicht Ringe und Naben, Enter/Leertaste, Umschalt+Eingabe, Entf                                                                        | Aussehen des Fokusrahmens, Fokus nach Öffnen/Schließen                                     |
| MT-09 Kurzbefehle         | Antippen, Ziehen/Ablegen, Zwischenrad löscht, Neuladen, Kopie 56 px über dem Finger                                                          | Daumen auf echtem Gerät, Safari/iOS-Speicher, Privatfenster                                |

MT-07 und MT-08 bleiben ganz von Hand.

## Testdateien

- [`01_mausrad.md`](01_mausrad.md): Mausrad dreht das Rad unter dem Mauszeiger
- [`02_zurueck_dunkel.md`](02_zurueck_dunkel.md): System-Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area, Tastaturfokus, MT-07 (Nachbarseite mit Ring), MT-08 (Nabe, Sprungziel nicht auf der Ebene)

## Umgebung

Gerät und Browser trägt jede App beim Testen selbst ein; die Beispiel-App ergänzt hier die getesteten Kombinationen.

## MT-09: Hub-Kurzbefehle (Nabenräder)

Auf dem Gerät prüfen (Touch und, wo vorhanden, Maus). Vorher: App mit `shortcutsStorageKey` oder
`onShortcutsChange` starten, ohne gespeicherte Kurzbefehle.

1. **Zähne drehen.** Mit dem Finger auf die Zähne des unteren kleinen Zahnrads, nur ein kleines Stück
   ziehen (ca. 5 bis 10 Grad). Das Rad folgt sofort dem Finger, ohne Verzögerung, und rastet auf einer
   Seite ein. Es öffnet sich keine Seite und es springt nichts zurück.
2. **Antippen der Nabe.** Den Ring in der Mitte des unteren Zahnrads antippen. Ohne Kurzbefehl passiert
   das Gewohnte (Sprungziel oder Zusatzaktion). Hat die Nabe weder Kurzbefehl noch Sprungziel/Zusatzaktion,
   weist das Antippen die Seite am Kontakt als Kurzbefehl zu: die Nabe zeigt sofort den Namen, das Zahnrad
   leuchtet kurz blau auf (bei reduzierter Bewegung nicht), keine Rückfrage. Ein zweites Antippen öffnet
   die Seite. Dasselbe mit der oberen Nabe. Ziehen von der Nabe weist dabei nichts zu. Zähne antippen: nichts.
3. **Zuweisen.** Rad auf eine Seite drehen, dann die Nabe des unteren Zahnrads ziehen. Das Original wird
   durchsichtig, eine Kopie in voller Farbe mit dem Namen der Seite am Kontakt folgt dem Finger (etwas
   oberhalb davon), das Rad dreht sich dabei nicht. Auf das obere große Zahnrad ziehen: es leuchtet auf.
   Loslassen: Die Nabe zeigt jetzt den Namen. Antippen öffnet diese Seite.
4. **Umgekehrt.** Dasselbe mit der oberen Nabe auf das untere Zahnrad.
5. **Löschen.** Eine Nabe auf das kleine linke Zahnrad ziehen (das Zwischenrad unter dem oberen Zahnrad):
   es zeigt ein rotes ×. Loslassen: Der Kurzbefehl ist weg, die Nabe tut wieder das Gewohnte.
6. **Daneben loslassen.** Eine Nabe irgendwo anders loslassen: nichts ändert sich.
7. **Untermenü.** Steht am Kontakt eine Seite mit eigenen Unterseiten, ist der Kurzbefehl diese Seite.
8. **Neustart.** App ganz schließen und neu starten (bei Safari/iOS auch den Tab neu laden): Die
   Kurzbefehle sind noch da. Zusätzlich: Seite in privatem Fenster öffnen, die Navigation geht auch ohne
   Speicher (Kurzbefehle bleiben dann nur bis zum Neuladen).
9. **Tastatur / Maus.** Tab springt auf beide Naben (auch leere, Vorlesetext „Set shortcut to …“); Eingabe
   oder Leertaste auf einer leeren Nabe weist die Seite am Kontakt zu, Umschalt+Eingabe weist auch bei
   vorhandener Aktion zu, Entf/Rücktaste löscht. Mit der Maus: Mausrad über den Zähnen dreht das Rad, Ziehen der Nabe wie mit dem Finger.
10. **Dunkel und reduzierte Bewegung.** Dunkelmodus: Kopie und Hervorhebung gut lesbar. „Bewegung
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
7. Während einer Öffnen- oder Schließen-Animation anfordern (Animation per Tippen starten und sofort die Anforderung auslösen), auch zwei Anforderungen kurz hintereinander.
8. Nach 1, 2 und 5 die System-Zurück-Geste (oder Zurück-Taste) nutzen.
9. App mit gesetzter Anforderung neu starten (mit und ohne `rememberKey`).
10. „Bewegung reduzieren“ einschalten und 1, 2, 4 und 7 wiederholen.

**Erwartet:**

- 1: Die Seite öffnet sich wie nach einem Antippen (mit Animation); die Seite am Kontakt ist die angeforderte.
- 2: Die Seite wechselt sofort; ein Zurück schließt danach die Seite (kein zusätzlicher Verlaufseintrag, kein „toter“ Zurück-Schritt).
- 3: Mit gleichem `nonce` passiert nichts; mit neuem `nonce` bleibt die Seite offen (dieselbe Seite ändert nichts), bei einer anderen Seite wechselt sie.
- 4: Das Rad dreht sich auf den Bereich (bei geöffneter Seite schließt sie sich und das Rad zeigt den Bereich), ohne Sprung in der Mitte.
- 5: Der Ring des Containers öffnet sich, die Pfadleiste zeigt den Weg; die Seite darin öffnet sich, Zurück führt zum Ring des Containers.
- 6: Nichts passiert, kein Fehler, kein Flackern.
- 7: Die Animation läuft zu Ende, danach folgt die Anforderung; bei zwei Anforderungen gilt die letzte.
- 8: Die Zurück-Geste schließt die Seite einmal (nicht zweimal, die App wird nicht verlassen, solange eine Seite offen war).
- 9: Die angeforderte Seite ist offen und ersetzt die gemerkte (`rememberKey` speichert sie wie nach einem Öffnen).
- 10: Alles geschieht ohne Animation, sonst wie oben.
- Bekannte Grenzen: Der Tastaturfokus geht beim Seitenwechsel verloren (siehe MT-06); wird eine Anforderung ausgelöst, während ein Finger das Rad hält, springt das Rad unter dem Finger.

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
- 7: Der Screenreader sagt den Namen mit dem vollen Zähler (Standard „Name, 3“, bei gesetztem `texts.badged` die Formulierung der App), auch bei Stücken, die keine Pille zeigen; die Pille selbst wird nicht zusätzlich vorgelesen.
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

**Erwartet:**

- 1: Der Dialog der App erscheint; nach „Bleiben“ steht die Seite unverändert da (Eingabe noch da), die App wird nicht verlassen und kein Seitenwechsel ist zu sehen. Eine weitere Zurück-Geste fragt erneut.
- 2: Die Seite schließt sich wie ohne `canLeave`, das Rad ist zu sehen, ein weiteres Zurück verlässt erst dann die App.
- 3: Es erscheint nur ein Dialog; nach der Antwort passiert nur ein Schritt (die Seite schließt oder bleibt), die App wird nicht verlassen.
- 4: Bei „Bleiben“ bleibt die Seite offen, bei „Verwerfen“ geschieht der Wechsel (Pfadleiste/kleines Rad: zum Rad, Nachbar/Wischen: zur Nachbarseite); der Dialog kommt jedes Mal, auch beim Wischen (kein Gummiband, nichts springt).
- 5: Ohne `force` fragt die App, mit `force` wechselt die Seite ohne Dialog.
- 6: Der zweite Wunsch wird verworfen (kein zweiter Dialog, kein Wechsel nach der Antwort auf den ersten außer dem ersten Wunsch).
- 7: Alles geschieht ohne Verzögerung wie ohne `canLeave`.
- 8: Öffnen und Drehen werden nie gefragt.
- 9: Die Zahl der Zurück-Schritte bis zum Verlassen der App ist nach „Bleiben“ und „Verwerfen“ die gleiche wie ohne `canLeave` (kein zusätzlicher und kein fehlender Eintrag).
- 10: Unverändert.
- Bekannte Grenzen: Schließen des Tabs und Neuladen werden nicht abgefangen (`beforeunload` ist Sache der App). Ein Sprung über mehrere Verlaufseinträge (lang drücken auf Zurück) wird ebenfalls gefragt; nach „Bleiben“ steht der Eintrag der Seite hinter dem Ziel des Sprungs (die Adresse zeigt dessen URL). Ein Dialog, der nie endet, sperrt jedes Verlassen. Unter iOS kann die Wisch-Vorschau kurz die vorige Seite zeigen, auch wenn dann „Bleiben“ gewählt wird.
