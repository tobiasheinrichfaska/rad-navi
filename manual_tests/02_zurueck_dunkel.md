# 02 Zurück-Geste, Hell/Dunkel, reduzierte Bewegung, Safe-Area, Tastaturfokus, Nachbarseite, Sprungziel

## MT-02: System-Zurück-Geste geht eine Ebene zurück

**Vorbedingungen:** Handy (iOS und Android, je mit System-Zurück-Geste bzw. Zurück-Taste); eine App mit Räderwerk, die eine Seite mit Unterebenen (innere Ansichten) hat.

**Schritte:**

1. Auf dem Rad eine Seite mit Unterebene öffnen, darin eine innere Ansicht öffnen.
2. System-Zurück-Geste ausführen.
3. Noch einmal Zurück.
4. Noch einmal Zurück (das Rad ist sichtbar).
5. Mehrere Seiten nacheinander öffnen und wieder verlassen, dann prüfen, wie oft Zurück nötig ist, bis die App verlassen wird.

**Erwartet:**

- Schritt 2: die innere Ansicht schließt, die Seite bleibt offen.
- Schritt 3: die Seite schließt, das Rad ist sichtbar.
- Schritt 4: die App bzw. der Browser verlässt die Seite wie gewohnt, nichts hängt.
- Schritt 5: der Verlauf wächst nicht mit jeder geöffneten Seite; es sind nicht viele Zurück-Gesten nötig.

**Zusatzschritt (mehrmals Zurück, ohne dazwischen die Seite zu berühren, Welle 192):** Eine Seite öffnen, darin eine innere Ansicht (Liste) und darin noch eine (Chat, Detail). Dann mit dem Zurück-Knopf des Browsers bzw. der Zurück-Geste oder -Taste von Android so oft zurück, bis das Rad zu sehen ist, und **dazwischen nichts antippen, anklicken oder tippen** (die Maus bewegen, scrollen, Esc und Shift allein zählen für Chromium nicht als Eingabe). Erwartet: jeder Schritt schließt genau eine Ebene (Chat, Liste, Seite), die App bleibt; erst der nächste verlässt sie. Bis Welle 192 verließ in Chromium schon der zweite Schritt die App. **Nur der echte Knopf zählt:** `history.back()` in der Konsole, `goBack()` von Playwright und meist auch Alt+Pfeil links zeigen den Fehler nicht, weil nur der Knopf Einträge überspringt, die ohne Eingabe des Nutzers angelegt wurden. Danach dasselbe mit einer Ansicht, die vor dem Schließen fragt („Verwerfen?“): Zurück öffnet die Frage, ein zweites Zurück ohne Berührung schließt sie, die App bleibt. In Chromium 159 auf dem Desktop mit echten Klicks gemessen; Android, Firefox und Safari nur hier.

**Zusatzschritt (eine Ansicht mit vielen Stufen, Welle 208):** Nur in einer App, die in einer Seite einen Ordnerbaum oder ein Formular in Schritten zeigt, ohne eigene Route dafür (mit einer Route für alle Stufen geht die Ansicht beim zweiten Zurück ohne Berührung ganz zu, auch eine, die gerade fragt; bekannte Grenze, README): sechs Stufen hineingehen, dann mit dem Zurück-Knopf oder der Zurück-Geste zurück, ohne dazwischen etwas zu berühren. Erwartet: jeder Druck geht genau eine Stufe zurück, dann schließt die Seite, die App bleibt. In Firefox verließ in Welle 206 der fünfte Druck die App. (In Chromium 159 und Firefox 159 auf dem Desktop mit echten Klicks gemessen; Android und Safari nur hier.)

**Zusatzschritt (Neuladen mit offenem Dialog auf eigener Route, Welle 210):** Nur in einer App, in der ein Link in der Seite einen Dialog mit eigener Adresse öffnet, dessen Schließen selbst zurückgeht, und deren Seite nach dem Neuladen von selbst wieder aufgeht (`rememberKey` oder `startNode`): Dialog öffnen, neu laden, einmal zurück. Erwartet: der Dialog schließt sofort und flackert nicht, die Seite bleibt; das nächste Zurück schließt die Seite. In Welle 208 ging der Dialog dabei bis zu sieben Sekunden auf und zu. Dasselbe, nachdem vorher eine Liste geöffnet und mit ihrem eigenen Knopf geschlossen wurde, mit einem Formular in mehreren Schritten auf eigener Route (Welle 212): Nach dem Neuladen zweimal weiter, dann zurück und jedes Mal dazwischen die Seite berühren. Erwartet: jedes Zurück geht einen Schritt zurück, das Formular ist nicht auf einmal weg, auch nicht, wenn in ihm von Anfang an ein Hinweis offen ist, der als Erstes schließt (Welle 214), oder wenn in der Seite selbst einer offen ist, der mit ihr aufgeht (Welle 216). Ist stattdessen eine Liste offen, deren Zustand in der Adresse steht (`?liste=1`), und das Formular darüber: nach dem Neuladen schließt das erste Zurück das Formular, es geht danach nicht wieder auf, und ein weiteres schließt die Liste (Welle 216).

**Zusatzschritt (vergrößerte Seite, Welle 210):** Auf einem Handy eine Seite öffnen, mit zwei Fingern vergrößern und mit einem Finger seitwärts wischen. Erwartet: die Nachbarseite kommt nicht; senkrecht verschiebt der Finger die vergrößerte Seite, auch eine kurze (Welle 212); beim Verkleinern wechselt die Seite nicht, auch nicht, wenn ein Finger auf der Pfadleiste liegt; danach wechselt das Wischen wieder, und Rollen am Ende der Seite bewegt die App dahinter nicht. Seitwärts verschieben lässt sich die vergrößerte Seite nur auf der Pfadleiste (bekannte Grenze). In Chromium mit nachgeahmtem Handy gemessen; Android und iOS nur hier.

**Zusatzschritt (Zurück- und Vorwärts-Taste der Tastatur, Welle 196):** Nur mit einer Tastatur, die eigene Tasten für Zurück und Vorwärts hat: eine Seite mit einer Ansicht öffnen, die beim Schließen nachfragt („Entwurf verwerfen?“), und mehrmals die Zurück-Taste drücken. Erwartet: jeder Druck wirkt (die Frage geht auf, dann zu), keiner bleibt ohne Wirkung, keiner schließt mehrere Ebenen auf einmal und keiner verlässt die App, solange die Frage immer wieder aufgeht (auch mit dem Knopf des Browsers, Welle 200). Nach einem Zurück führt die Vorwärts-Taste wieder nach vorn. (In Chromium 159 unter Xvfb gemessen; andere Systeme nicht.)

**Zusatzschritt (App mit Router, Welle 196):** Nur in einer App, deren Rad auf mehreren Routen desselben Layouts steht (z. B. `/team/1` und `/team/2`): auf der ersten eine Seite öffnen und schließen, zur zweiten wechseln, dort eine Seite öffnen, zu einer Route ohne Rad wechseln und einmal zurück. Erwartet: Adresse und Inhalt gehören beide zur zweiten Route. Dann auf einer langen Seite vor dem Rad nach unten scrollen, zum Rad gehen, eine Seite mit einer Ansicht öffnen und bis dorthin zurück: die Seite steht wieder, wo sie stand (wenn der Router die Position verwaltet). (Mit Next.js und React Router in Chromium geprüft.)

**Zusatzschritt (langes Drücken auf Zurück mit offenen Ansichten, Welle 192):** Seite, Liste und Chat öffnen, den Zurück-Knopf lange drücken und zwei Einträge zurückspringen. Erwartet: Chat und Liste schließen, die Seite bleibt.

**Zusatzschritt (Ansicht in der App schließen, Welle 194):** Seite, Liste und Chat öffnen, den Chat mit seinem eigenen Knopf schließen, dann mit dem Zurück-Knopf zurück. Erwartet: der erste Druck schließt die Liste, der zweite die Seite, der dritte verlässt die App; keiner bleibt ohne Wirkung. Dann mit einem Menü als innerer Ansicht, dessen Eintrag schließt und zugleich die Route oder die Adresse wechselt (`?tab=2`): die neue Adresse bleibt. Enthält die Seite ein iframe, in dem man einem Link gefolgt ist: es bleibt beim Schließen einer Ansicht, wo es ist. Dann (Welle 198) eine Ansicht öffnen und in der App schließen, einen Reiter wechseln, der die Adresse mit `replaceState` ändert (`?tab=2`), wieder eine Ansicht öffnen und zurück: die Ansicht schließt, Adresse und Reiter bleiben.

**Zusatzschritt (schnell schließen und öffnen):** Eine Seite öffnen, per App-Zurück schließen und sofort (so schnell wie möglich) eine Seite öffnen, dann die System-Zurück-Geste. Erwartet: die Seite schließt (eine Ebene), keine Ebene wird übersprungen. Das Öffnen vor dem `popstate` des Schließens ist behoben (Audit-Welle 12: der Eintrag der neuen Seite wird erst nach diesem `popstate` angelegt) und im Browser per e2e geprüft; hier nur noch das Gefühl auf dem Gerät. Tritt doch ein toter oder ausgelassener Zurück-Schritt auf, notieren.

**Zusatzschritt (Zurück während der Öffnungsanimation):** Auf dem Rad eine Seite ohne Unterebene antippen und sofort (innerhalb etwa einer Viertelsekunde, solange die Seite noch aufwächst) die System-Zurück-Geste ausführen; danach dasselbe etwa eine Sekunde nach dem Antippen. Bekannte Einschränkung (offen, Entscheidung des Eigentümers: eine Änderung wäre eine Verhaltensänderung in `src/`): der History-Eintrag der Seite wird erst am Ende der Öffnungsanimation (260 ms) angelegt, die frühe Zurück-Geste geht deshalb im Verlauf hinter die App zurück (die App wird verlassen), statt die Seite zu schließen. Erwartet bei der späten Geste: die Seite schließt, das Rad ist sichtbar. Im Chromium-Probelauf (Playwright, Welle 148) verließ Zurück bei 0, 80, 200 und 250 ms nach dem Antippen das Dokument, bei 300 und 600 ms schloss es die Seite (nur diese Abstände gemessen). Mit „Bewegung reduzieren“ und bei Stücken mit Unterebene gibt es das Fenster nicht. Notieren, ab welchem Abstand nach dem Antippen die Geste die Seite schließt.

**Zusatzschritt (innerer Ring ohne offene Seite):** In einem verschachtelten Baum ein Stück mit Kindern antippen (innerer Ring, keine Seite offen), dann die System-Zurück-Geste. Bekannte Einschränkung: die App wird verlassen statt eine Ebene hochzugehen (nur offene Seiten und die Ansichten darin haben History-Einträge); der Zurück-Weg in der App funktioniert. Notieren, falls abweichend.

**Zusatzschritt (Unmount mit offener Seite):** Eine Seite öffnen und die App so wechseln, dass `WheelNav` verschwindet (z. B. Route wechseln), ohne die Seite zu schließen. Bekannte Einschränkung: der History-Eintrag der Seite bleibt, und so viele weitere, wie innere Ansichten zugleich offen waren (auch wenn sie in der App schon geschlossen wurden); so viele Zurück-Gesten mehr bewirken scheinbar nichts. Notieren, ob es mehr sind.

**Zusatzschritt (Hash-Link in der offenen Seite):** Eine Seite öffnen, die einen Anker-Link (`<a href="#x">`) enthält, ihn antippen. Erwartet: die Seite bleibt offen. Danach Zurück: die Seite bleibt (Rücksprung auf ihren Eintrag), noch einmal Zurück: die Seite schließt. Schließt man die Seite nach dem Anker in der App, ist auch dessen Eintrag weg, das nächste Zurück verlässt die App. Bekannt ohne Navigation-API: der Eintrag der Seite bleibt, Zurück braucht dann eine Geste mehr; notieren, welcher Browser.

**Zusatzschritt (Sprung über mehrere Einträge):** Zwei Anker-Links nacheinander in der Hauptansicht antippen (`#a`, `#b`), dann eine Seite öffnen und per Verlaufsmenü (Zurück-Taste lang drücken, falls vorhanden) zwei Einträge zurückspringen. Erwartet (Browser mit Navigation-API, z. B. Chrome, aktuelles Safari): die Seite schließt. Bekannte Einschränkung ohne Navigation-API: die Seite bleibt offen, bis ein anderes Dokument erreicht wird; notieren, welcher Browser.

**Zusatzschritt (App ändert die URL bei offener Seite):** Eine Seite öffnen, die App ändert per `replaceState` die Query, dann einen Anker-Link in der Seite antippen. Erwartet (mit Navigation-API): die Seite bleibt offen. Ohne Navigation-API schließt sie (bekannt); notieren.

**Zusatzschritt (echter Stift mit Seitentaste):** Mit einem echten Stift (Tablet, z. B. Apple Pencil oder S Pen mit Seitentaste) ein Stück antippen und eine Nabe oder das Rad ziehen: die Spitze tippt und zieht wie ein Finger. Dann mit gedrückter Seitentaste (oder Radierer-Ende, mittlerer Taste) auf ein Stück drücken. Erwartet: nichts öffnet sich, nichts wird gegriffen. Nur von Hand prüfbar: `e2e/tests/pen.spec.ts` benutzt einen synthetischen Stift über das DevTools-Protokoll.

**Zusatzschritt (langes Drücken auf einen Namen, iOS):** Auf einem iPhone oder iPad (Safari) auf dem Rad lange auf den Namen eines Stücks drücken (etwa eine Sekunde, ohne zu ziehen), danach mit dem Finger über das Rad ziehen. Erwartet: kein Auswahlmenü, keine Lupe, keine blaue Textauswahl und keine Markierung der Namen (die Stile `-webkit-touch-callout: none` und `-webkit-user-select: none` am Rad; der Browser-Test `selection.spec.ts` prüft in Chromium nur die Auswahl mit der Maus, die iOS-Callout-Anzeige nur von Hand). Ein Antippen und Ziehen verhält sich wie in den anderen Schritten.

**Zusatzschritt (Neuladen mit offener Seite):** Mit `rememberKey` eine Seite öffnen, die Seite neu laden (sie öffnet wieder), dann Zurück. Erwartet: die Seite schließt mit einer Geste, kein wirkungsloser Zurück-Druck.

**Zusatzschritt (Neuladen mit offener Seite im inneren Ring, mit `rememberKey`):** Mit `rememberKey` zuerst eine Seite des obersten Rings (A) öffnen und wieder schließen, dann ein Stück mit Kindern antippen (innerer Ring) und darin eine Seite (B) öffnen. Die Seite neu laden, dann Zurück. Erwartet: nach dem Neuladen ist A offen, nicht B (nur Seiten des obersten Rings werden gemerkt, B hat die gemerkte Seite nicht ersetzt); ein Zurück schließt sie, kein wirkungsloser Zurück-Druck. Danach den Speicher der Seite leeren (oder einen frischen `rememberKey` nehmen), nur eine Seite im inneren Ring öffnen, neu laden, Zurück. Erwartet (bekannte Einschränkung, wie ohne `rememberKey`): das Rad ist zu sehen, keine Seite offen, der erste Zurück-Druck bewirkt scheinbar nichts, erst der zweite verlässt die App. Notieren, falls abweichend. (Im Browser einmal von Hand in Chromium geprüft, Welle 77; kein e2e-Test.)

**Zusatzschritt (Neuladen mit offener Seite, ohne `rememberKey`):** Eine Seite öffnen, die Seite neu laden (das Rad ist zu sehen, keine Seite offen), dann Zurück. Bekannte Einschränkung: der Verlaufseintrag der Seite überlebt das Neuladen, ein erster Zurück-Druck bewirkt scheinbar nichts (er geht auf den Eintrag davor, dieselbe Ansicht), erst der zweite verlässt die App. Öffnet man danach wieder eine Seite, wird dieser Eintrag wiederverwendet; Zurück und App-Schließen verhalten sich dann wie gewohnt (kein zusätzlicher Eintrag). Notieren, falls abweichend.

**Zusatzschritt (Vorwärts nach App-Schließen):** Eine Seite öffnen, per App-Zurück oder Esc schließen, dann im Browser Vorwärts (Taste oder langer Druck auf Zurück/Vorwärts). Bekannte Einschränkung: das Rad bleibt, nichts öffnet sich, aber der Browser steht auf dem alten Seiteneintrag; ein erster Zurück-Druck bewirkt scheinbar nichts (er geht auf den Eintrag davor), erst der zweite verlässt die App. Öffnet man danach wieder eine Seite, wird der Eintrag wiederverwendet (kein zusätzlicher Eintrag). Notieren, falls abweichend.

**Zusatzschritt (vorgerenderte App, Chrome, Welle 190):** Die App mit `rememberKey` einmal benutzen, sodass eine Seite gemerkt ist. Eine andere Seite derselben Herkunft mit `<script type="speculationrules">{"prerender":[{"urls":["<Adresse der App>"]}]}</script>` öffnen, einige Sekunden warten (offene Entwicklerwerkzeuge stören nicht, ein Testwerkzeug, das über das DevTools-Protokoll an der Seite hängt, wie Playwright, schaltet das Vorrendern ab), dann dem Link zur App folgen, einmal in die App klicken und Zurück drücken. Erwartet: die gemerkte Seite schließt, das Rad ist zu sehen, die App bleibt; erst das nächste Zurück verlässt sie. Bekannte Einschränkung: ohne den Klick verlässt schon das erste Zurück die App, weil Chromium Einträge überspringt, die ohne Eingabe des Nutzers angelegt wurden; dasselbe ohne Vorrendern, wenn man über einen Link von einer fremden Herkunft oder über die Adresszeile kommt (gemessen, Welle 192).

**Zusatzschritt (`<Activity mode="hidden">`, React 19.2):** `WheelNav` in einem `<Activity>` zeigen, das die App aus- und einblenden kann. (a) Eine Seite öffnen, ausblenden, wieder einblenden: die Seite ist noch offen, eine Zurück-Geste schließt sie, die App bleibt. (b) Eine Seite öffnen, ausblenden, im ausgeblendeten Zustand Zurück (Geste oder Taste), wieder einblenden, noch einmal Zurück. Erwartet (Browser mit Navigation-API): die Seite schließt, die App bleibt; ohne Navigation-API bekannte Grenze: der Eintrag wird nicht wieder angelegt, die Zurück-Geste oder Esc kann die App verlassen. Bekannt auch mit Navigation-API: ändert die App den Verlauf zwischen Zurück und Einblenden (ihr Router schreibt die URL des erreichten Eintrags per `replaceState` um, oder sie schiebt etwas und geht zurück), wird der Eintrag nicht wieder angelegt. (c) Ein Rad antippen (die Seite öffnet sich gerade) und sofort, innerhalb etwa einer Viertelsekunde, ausblenden, dann wieder einblenden. Erwartet: das Rad hängt nicht (kein stehender blauer Kreis); die angetippte Seite ist offen, Esc oder Zurück schließt sie, danach lässt sich das Rad antippen und drehen. Dasselbe mit Esc beim Schließen und mit einem Mausrad-Rastschritt mitten im Drehen: das Rad rastet auf einer Seite ein. Notieren, falls das Rad eingefroren bleibt. (d) Vorbedingung: die Radansicht ist zu sehen (die Nabenräder gibt es nur dort, keine Seite offen). Einen Shortcut setzen (ein leeres Nabenrad antippen oder Shift+Enter), ausblenden, im ausgeblendeten Zustand das System zwischen Hell und Dunkel umschalten, einblenden. Erwartet: die Farben stimmen zum neuen Modus, der Shortcut ist noch gesetzt (das Nabenrad zeigt den Namen, ein Tippen öffnet die Seite). (e) Vorbedingung: eine App, die `onOpenChange` in ein sichtbares Protokoll schreibt (Konsole oder Liste). Eine Seite öffnen (das Protokoll hat einen Eintrag mit dieser Seite), ausblenden, einblenden. Erwartet: die Seite ist noch offen und das Protokoll hat keinen zweiten Eintrag für dieselbe Seite. Danach die Seite schließen: ein neuer Eintrag (`null`, das Rad ist zu sehen). (f) Eine Seite öffnen (sie blendet beim Öffnen ein), ausblenden, einblenden. Erwartet: die Seite blendet NICHT noch einmal ein (sie steht einfach da, kein Flackern von transparent zu sichtbar). Dann die Seite schließen und eine andere öffnen: sie blendet weiterhin ein (einmal pro Erscheinen). Mit „Bewegung reduzieren“ blendet nichts ein, auch nicht danach.

## MT-03: Hell und Dunkel

**Vorbedingungen:** Gerät mit umschaltbarem Hell-/Dunkelmodus (Systemeinstellung).

**Schritte:**

1. Systemmodus Hell: Rad, Zahnräder, Namen und eine geöffnete Seite ansehen.
2. Systemmodus auf Dunkel stellen, App im Vordergrund lassen.
3. Eine Nabe ziehen (Kopie) und eine Kurzbefehl-Zuweisung ansehen.
4. Modus wieder auf Hell stellen.

**Erwartet:**

- Hell und Dunkel folgen dem System, auch beim Umschalten bei laufender App.
- Namen auf den Rädern sind in beiden Modi lesbar; eine echte Seite steht auf hellem Blatt.
- Kopie und Hervorhebung beim Ziehen sind in Dunkel gut lesbar.
- Um die Radstücke erscheint in Safari/iOS kein Tipp-Kasten und kein Fokusrahmen.

## MT-04: Reduzierte Bewegung

**Vorbedingungen:** Systemeinstellung „Bewegung reduzieren“ (iOS) bzw. „Animationen entfernen“ (Android) ist an.

**Schritte:**

1. Eine Seite antippen, dann Zurück.
2. Eine Nabe als Kurzbefehl zuweisen (Antippen einer leeren Nabe).
3. Nabe ziehen und loslassen.
4. Einstellung ausschalten und Schritte 1 bis 3 wiederholen.

**Erwartet:**

- Mit reduzierter Bewegung: Übergänge und Einblenden laufen ohne lange Animation, das blaue Aufleuchten der Nabe entfällt, die Kopie erscheint ohne Animation. Alles funktioniert weiterhin.
- Ohne: Animationen wie gewohnt.

## MT-05: Safe-Area

**Vorbedingungen:** Gerät mit Notch/Home-Indikator (iPhone); App im Hoch- und im Querformat, wenn möglich als zum Home-Bildschirm hinzugefügte Web-App.

**Schritte:**

1. Rad im Hochformat ansehen: oberer und unterer Rand.
2. Gerät ins Querformat drehen.
3. Eine Seite öffnen, am Rand tippen und wischen.
4. Im Querformat (Handy, z. B. 667×375 im Vollbild oder 667×335 mit sichtbaren Browserleisten) die obere Nabe antippen, ziehen und etwas darauf ablegen.

**Erwartet:**

- Räder, Namen und Naben liegen nicht unter Notch, Statusleiste oder Home-Indikator und sind dort nicht abgeschnitten.
- Im Querformat bleiben die seitlichen Ränder frei; nichts wird von der Notch verdeckt.
- Tippen und Wischen am Rand funktionieren, auch am unteren Bereich.
- Bekannte Einschränkung: Im Querformat auf kurzem Bildschirm liegt die obere Nabe über dem sichtbaren Bereich und lässt sich per Touch nicht antippen, ziehen oder als Ziel nutzen (per Tastatur schon). Nur notieren, was passiert.

**Hinweis (Welle 87):** Dass der Rahmen die vier Safe-Area-Abstände als Innenabstand übernimmt (Pfadleiste, Rad und kleines Rad halten Abstand), prüft `e2e/tests/layout.spec.ts` in Chromium mit emulierten Abständen. Dieser Handtest bleibt für das, was nur ein Gerät zeigt: ob Safari/iOS die Abstände wirklich liefert (Notch, Home-Indikator, Querformat, Web-App auf dem Home-Bildschirm).

## MT-06: Tastaturfokus

**Vorbedingungen:** Gerät oder Browser mit Tastatur; einmal hell, einmal dunkel (und einmal mit reduzierter Bewegung).

**Schritte:**

1. Mit Tab durch die Räder gehen: Stücke beider Ringe und die beiden Naben.
2. Mit der Maus oder dem Finger ein Stück antippen.
3. Wieder mit Tab durch die Stücke gehen und bei jedem hinsehen, auch bei Stücken des oberen Rings, die vorher außerhalb des Bildschirms lagen (Seitenverhältnis hochkant, z. B. 390×700; auch bei Zoom 200 %). Mit Umschalt+Tab rückwärts wiederholen.
4. Während eine Seite aufgeht oder zugeht und während ein Finger ein Rad hält, Tab drücken.
5. (Welle 188) Ein Stück per Tab anwählen, das Rad mit dem Mausrad oder den Pfeiltasten weiterdrehen, in ein anderes Fenster wechseln (Alt+Tab) und zurück; danach mit Tab weitergehen.

**Erwartet:**

- Das fokussierte Stück zeigt eine Kontur in seiner eigenen Form (Keilform, bei der Nabe ein Kreis), nie ein Rechteck; dunkel auf hellem Grund, im Dunkelmodus hell.
- Nach Maus- oder Fingerantippen erscheint keine Kontur (nur bei Tastaturfokus).
- Entf/Rücktaste auf einer per Tab angewählten Nabe löscht deren Kurzbefehl; auf einer per Maus oder Finger angetippten Nabe nicht, und Kombinationen mit Strg/Alt/Cmd sowie reine Umschalt-, AltGr- oder Feststelltasten zählen nicht als Tastaturbenutzung (alle Regeln und Schritte: MT-09 Schritt 9 in der `README.md`).
- Auch mit reduzierter Bewegung ist die Kontur sichtbar; sie hat keine Animation.
- (Welle 98, Schritt 3) Liegt ein per Tab angewähltes Stück außerhalb des sichtbaren Bereichs, dreht sich das Rad (200 ms, mit reduzierter Bewegung sofort), bis das Stück am Berührpunkt steht und seine Kontur zu sehen ist; liegt es schon im Bild und steht das Rad still, dreht sich nichts (ist das Rad noch unterwegs, dreht es zum Stück). Weil damit die Seite am Berührpunkt wechselt, ändert sich auch, welche Seite eine Nabe zuweist (Umschalt+Eingabetaste, Antippen einer leeren Nabe). Der Fokus bleibt dabei auf dem Stück; die Eingabetaste öffnet dessen Seite.
- (Schritt 4) Das Rad dreht sich nicht, solange eine Seite auf- oder zugeht oder ein Finger ein Rad hält; der Fokus wandert trotzdem, und die Kontur kann dann außerhalb des Bildes liegen, bis das nächste Stück angewählt wird (nur notieren). Bei gehaltener Tab-Taste (Wiederholung alle 30 bis 50 ms) endet das Rad auf dem zuletzt angewählten Stück.
- (Schritt 5) Nach der Rückkehr bleibt das Rad stehen, wo es war; das nächste Tab dreht wieder wie in Schritt 3.
- Bekannte Einschränkung: Browser ohne `:focus-visible` (in den unterstützten Browsern, Safari ab 16.2, praktisch nicht zu erwarten): Die Stücke der Ringe haben einen JavaScript-Ersatz und zeigen die Kontur dann bei jedem Fokus, also auch nach Maus- oder Fingerantippen; die beiden Naben laufen nur über CSS und zeigen die Kontur dort nie.

**Zusatzschritt (Fokus beim Öffnen/Schließen):** Ein Stück per Tastatur (Eingabetaste) öffnen, dann mit der Zurück-Geste oder dem Zurück-Weg schließen; beobachten, wo der Fokus danach liegt.

**Bekannte Einschränkung:** Der Tastaturfokus geht beim Öffnen und Schließen einer Seite verloren (die Stücke werden neu aufgebaut); danach muss mit Tab neu eingestiegen werden. Nur notieren, ob der Fokus irgendwo sinnvoll landet oder im Dokument beginnt. Dasselbe gilt beim Seitenwechsel über die Nachbar-Schaltflächen (Fokus geht verloren).

## MT-07: Nachbarseite, die einen Ring hat

**Vorbedingungen:** Baum, in dem eine Nachbarseite selbst Unterseiten hat (ein Container).

**Schritte:**

1. Auf einer Seite zur Nachbarseite wischen, die Unterseiten hat; ebenso den Nachbar-Button nutzen.
2. Dasselbe zu einer Nachbarseite ohne Unterseiten.
3. Nach Schritt 1 (Ring des Containers ist offen) einen Schritt zurück zum Ring davor gehen (Pfadleiste, oder Esc in einer App mit `keyboardEscape`; nicht die Zurück-Geste: auf einem inneren Ring ohne offene Seite verlässt sie die App, siehe MT-02).

**Erwartet:**

- Zum Container öffnet sich sein Ring (die Seite wird nicht einfach getauscht), der Ring steht auf einer ganzen Seite.
- Zur Nachbarseite ohne Unterseiten wird die Seite getauscht.
- Schritt 3: Das äußere Rad steht auf dem Container, den man gerade geöffnet hat (nicht auf der Seite, von der man gewischt hat).

## MT-08: Nabe, wenn das Sprungziel nicht auf der gezeigten Ebene liegt

**Vorbedingungen:** App mit `jumpTarget`, dessen Seite in einer anderen Ringebene liegt als der gezeigten. Zweimal prüfen: einmal mit, einmal ohne `extraAction` (die Erwartungen unterscheiden sich danach).

**Schritte:**

1. Auf die untere und die obere Nabe tippen (in beiden Durchgängen).

**Erwartet:**

- Die untere Nabe fällt auf `extraAction` zurück (ohne `extraAction`: Zuweisen der Seite am Kontakt); ein Kurzbefehl, der auf der gezeigten Ebene liegt, geht beiden Naben vor. Die untere Nabe springt nicht zu einer nicht sichtbaren Seite und tut nicht nichts.
- Die obere Nabe führt `extraAction` nur aus, wenn `jumpTarget` übergeben ist (auch wenn es außerhalb der Ebene liegt); ohne `extraAction` weist sie zu. Das Sprungziel außerhalb der Ebene schützt die untere Nabe also nicht.
- Automatisiert ist nur der Rückfall der unteren Nabe auf `extraAction` (`e2e/tests/hubs.spec.ts`); der Rest ist Handtest.
