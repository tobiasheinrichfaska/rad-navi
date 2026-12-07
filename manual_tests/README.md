# Manuelle Tests — rad-navi

Anleitung für Menschen am Gerät, ohne Entwicklerwissen. Ergänzt die automatischen Tests.

## Stand

Die Navigation besteht aus Gesten und Animationen, die nur auf einem Gerät prüfbar sind. Die
Testfälle MT-01 bis MT-06 (Mausrad, Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area,
Tastaturfokus) stehen in den Dateien unten. MT-07 und MT-08 (Nachbarseite öffnet Ring, Nabe ohne Sprungziel auf der Ebene) stehen in
`02_zurueck_dunkel.md`. MT-09 (Hub-Kurzbefehle) und MT-10 (`navigateTo` aus App-Code) und MT-11 (Zähler `badge` auf den Stücken) stehen weiter unten in dieser Datei. Jede App, die das Paket nutzt, wiederholt alle nach der Einbindung auf einem Gerät.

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
