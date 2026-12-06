# 01 Mausrad

## MT-01: Mausrad dreht das Rad unter dem Mauszeiger

**Vorbedingungen:** PC mit angeschlossener Maus; eine App mit Räderwerk zeigt die Räder (keine offene Seite).

**Schritte:**

1. Mauszeiger auf die rechte Hälfte des oberen Rads (Seiten) setzen.
2. Mausrad eine Raste nach unten drehen.
3. Mauszeiger auf die linke Hälfte des oberen Rads setzen und Schritt 2 wiederholen.
4. Mauszeiger genau auf die senkrechte Mittellinie eines Rads setzen und das Mausrad drehen.
5. Mauszeiger auf das untere Rad (Bereiche), rechte Hälfte, setzen und Schritt 2 wiederholen.
6. Mauszeiger auf ein sichtbares Zahnrad zwischen den Rädern setzen (rechts und links der Mitte) und das Mausrad drehen.
7. Mauszeiger auf eine freie Fläche ohne Rad und Zahnrad setzen und das Mausrad drehen.
8. Eine Seite öffnen, Mauszeiger darauf setzen, Mausrad drehen.
9. Mauszeiger auf ein Rad setzen, Strg (Mac: Cmd) halten und das Mausrad drehen (Touchpad: Pinch-Zoom).
10. Mauszeiger auf ein Rad setzen, Umschalt halten und das Mausrad drehen.
11. Mauszeiger auf ein Rad setzen und horizontal scrollen (Touchpad seitwärts oder Kipp-Rad; deltaY 0).
12. Mauszeiger bis etwa 5 px neben die senkrechte Mittellinie eines Rads setzen und das Mausrad drehen.
13. Mauszeiger auf ein Rad setzen und fünf Rasten schnell nacheinander drehen (bei einer Maus mit 120-px-Rasten, falls vorhanden).

**Erwartet:**

- Schritt 2: das Rad dreht sich um eine Seite **gegen den Uhrzeigersinn** (als läge das Mausrad von oben an dem Rad an) und rastet ein; das gekoppelte Rad dreht mit.
- Schritt 3: auf der linken Hälfte dreht es **im Uhrzeigersinn**.
- Schritt 4: nichts dreht sich (die Mittellinie ist ein toter Streifen von wenigen Pixeln).
- Schritt 5: wie Schritt 2; mehrere schnelle Rasten springen entsprechend viele Seiten weiter, Rasten nach oben kehren die Richtung um.
- Schritt 6: das Zahnrad dreht sich mit seinem Übersetzungsverhältnis, die Räder laufen mit und rasten auf einer Seite ein; es kann sein, dass eine einzelne Raste an einem kleinen Zahnrad erst die nächste Seite erreicht.
- Schritt 7 und 8: das Mausrad scrollt wie gewohnt, die Räder bleiben unberührt.
- Auf einem reinen Touch-Gerät (ohne Maus) ändert sich nichts.
- Schritt 9 (Ctrl+Mausrad): Mauszeiger auf ein Rad setzen, Strg (Mac: Cmd) halten und das Mausrad drehen oder auf dem Touchpad zusammenziehen: der Browser zoomt weiter, das Rad dreht sich nicht.
- Schritt 10 und 11 (Umschalt+Rad, horizontales Scrollen): `deltaY` ist 0, also keine Drehung, die Seite scrollt (falls scrollbar); browserabhängig, denn der Code sperrt Umschalt nicht (nur Strg/Cmd über `wheelIsZoom`). Dreht ein Browser Umschalt+Rad in `deltaY` um, darf das Rad drehen.
- Schritt 12: die Seite scrollt normal (falls sie scrollbar ist), das Rad dreht sich nicht (Totzone: 6 px um die Mittellinie).
- Schritt 13: genau fünf Seiten, unabhängig von der Rastengröße.
- Auf einem Touchpad drehen kleine Wischbewegungen erst nach einer gewissen Strecke weiter.
