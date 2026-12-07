# Manuelle Tests — rad-navi

Anleitung für Menschen am Gerät, ohne Entwicklerwissen. Ergänzt die automatischen Tests.

## Stand

Die Navigation besteht aus Gesten und Animationen, die nur auf einem Gerät prüfbar sind. Die
Testfälle MT-01 bis MT-06 (Mausrad, Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area,
Tastaturfokus) stehen in den Dateien unten. MT-07 und MT-08 (Nachbarseite öffnet Ring, Nabe ohne Sprungziel auf der Ebene) stehen in
`02_zurueck_dunkel.md`. MT-09 (Hub-Kurzbefehle) steht weiter unten in dieser Datei. Jede App, die das Paket nutzt, wiederholt alle nach der Einbindung auf einem Gerät.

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
