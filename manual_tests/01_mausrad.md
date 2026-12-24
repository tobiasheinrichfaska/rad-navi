# 01 Mausrad

## MT-01: Mausrad dreht das Rad unter dem Mauszeiger

**Vorbedingungen:** PC mit angeschlossener Maus; eine App mit Räderwerk zeigt die Räder (keine offene Seite).

**Schritte:**

1. Mauszeiger auf die rechte Hälfte des oberen Rads (Seiten) setzen.
2. Mausrad eine Raste nach unten drehen.
3. Mauszeiger auf die linke Hälfte des oberen Rads setzen und Schritt 2 wiederholen.
4. Mauszeiger genau auf die senkrechte Mittellinie eines Rads setzen und das Mausrad drehen.
5. Mauszeiger auf das untere Rad (Bereiche; es ist mit dem oberen gekoppelt), rechte Hälfte, setzen und Schritt 2 wiederholen.
6. Mauszeiger auf ein sichtbares Zahnrad zwischen den Rädern setzen (rechts und links der Mitte) und das Mausrad drehen.
7. Mauszeiger auf eine freie Fläche der Radansicht ohne Rad und Zahnrad setzen (z. B. unten in der Ecke, nicht auf der Mittellinie) und das Mausrad drehen; danach dasselbe auf der Pfadleiste.
8. Eine Seite öffnen, Mauszeiger darauf setzen, Mausrad drehen.
9. Mauszeiger auf ein Rad setzen, Strg (Mac: Cmd) halten und das Mausrad drehen (Touchpad: Pinch-Zoom).
10. Mauszeiger auf ein Rad setzen, Umschalt halten und das Mausrad drehen.
11. Mauszeiger auf ein Rad setzen und horizontal scrollen (Touchpad seitwärts oder Kipp-Rad; deltaY 0).
12. Mauszeiger auf ein Rad setzen und auf dem Touchpad seitwärts wischen, auch schräg mit kleinem senkrechtem Anteil (deltaX deutlich größer als deltaY); danach eine normale senkrechte Raste.
13. Mauszeiger bis etwa 5 px neben die senkrechte Mittellinie eines Rads setzen und das Mausrad drehen.
14. Mauszeiger auf ein Rad setzen und fünf Rasten schnell nacheinander drehen (bei einer Maus mit 120-px-Rasten, falls vorhanden).
15. Auf einem Touchpad: Mauszeiger auf die rechte Hälfte des oberen Rads setzen und mit zwei Fingern ganz langsam und wenig nach unten wischen (zusammen weniger als eine Seite), bei einer scrollbaren Seite hinter den Rädern.

**Erwartet:**

- Schritt 2: das Rad dreht sich um eine Seite **gegen den Uhrzeigersinn** (als läge das Mausrad von oben an dem Rad an) und rastet ein; das gekoppelte Rad dreht mit.
- Schritt 3: auf der linken Hälfte dreht es **im Uhrzeigersinn**.
- Schritt 4: nichts dreht sich (die Mittellinie ist ein toter Streifen von wenigen Pixeln).
- Schritt 5: wie Schritt 2, also eine Raste nach unten auf der rechten Hälfte des unteren Rads: das Rad dreht sich um eine Seite **gegen den Uhrzeigersinn** (eine Raste ist auch am unteren Rad eine Seite, nicht ein ganzer Bereich). Zusätzlich (nicht Teil der Schritte): eine Raste nach oben auf derselben Hälfte kehrt die Richtung um (im Uhrzeigersinn). Mehrere schnelle Rasten hintereinander springen entsprechend viele Seiten weiter (siehe Schritt 14, hier genügt die einzelne Raste).
- Schritt 6: das Zahnrad dreht sich mit seinem Übersetzungsverhältnis, die Räder laufen mit und rasten auf einer Seite ein. Eine Raste sind hier zwei Seiten (das Zahnrad dreht sich um eine Seitenbreite, die Räder doppelt so weit).
- Schritt 7: auf der freien Fläche dreht sich das Rad derselben Höhe (über dem Berührpunkt der Räder das obere, darunter das untere) um eine Seite, wie bei einer Berührung dort; die Seite dahinter scrollt nicht mit. Auf der Pfadleiste scrollt das Mausrad wie gewohnt, die Räder bleiben unberührt.
- Schritt 8: das Mausrad scrollt wie gewohnt, die Räder bleiben unberührt.
- Auf einem reinen Touch-Gerät (ohne Maus) ändert sich nichts.
- Schritt 9 (Strg+Mausrad): der Browser zoomt weiter, das Rad dreht sich nicht.
- Schritt 10 (Umschalt+Mausrad): das Rad dreht sich nicht und das Ereignis wird nicht abgefangen (`preventDefault` bleibt aus), der Browser macht daraus sein seitliches Scrollen oder gar nichts. `wheelIsSideways` prüft dafür `shiftKey`, denn Chromium unter Linux und Windows meldet Umschalt+Mausrad als `deltaX` 0 und `deltaY` 120; unter macOS kommt es als `deltaX`.
- Schritt 11 und 12 (horizontales Scrollen, Touchpad seitwärts): keine Drehung, die Seite oder der Browser behält das Ereignis (seitliches Scrollen, Verlaufs-Wischen), auch der kleine senkrechte Anteil zählt nicht als Raste und summiert sich nicht zu einer Seite auf. Ein schräges Wischen mit gleich großen Anteilen zählt als senkrecht. Die nächste normale senkrechte Raste dreht wieder genau eine Seite.
- Schritt 13: die Seite scrollt normal (falls sie scrollbar ist), das Rad dreht sich nicht (Totzone: 6 px um die Mittellinie).
- Schritt 14: genau fünf Seiten, unabhängig von der Rastengröße.
- Schritt 15: auch die kleinen Wischbewegungen, die noch keine Seite weiterdrehen, werden vom Rad übernommen: die Seite hinter den Rädern scrollt nicht mit. Nach genug Strecke dreht das Rad um eine Seite.
- Auf einem Touchpad drehen kleine Wischbewegungen erst nach einer gewissen Strecke weiter.
