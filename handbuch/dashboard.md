# Dashboard

## Bedienung und Ansichten

- **Verknüpfte Filter (seit 11.11.2026):** Anbieter- und Fahrzeugart-Auswahl der Filterleiste zeigen nur, was im gewählten Gebiet zusammenpasst (Gruppen Gemeinde|Anbieter|Art mit Fahrzeugen oder Stationen, im Live-Modus zusätzlich der Live-Abruf; Datenlücken mit `known_gaps.types`). Die zuletzt geänderte Auswahl hat Vorrang: passt der Anbieter nicht zur neuen Art, gilt „alle Anbieter“, passt die Art nicht zum neuen Anbieter, gilt „alle Arten“. Ebenso verknüpft: Anbieter-Tabelle (auch Lücken-Zeilen), Hinweise, Preise, Abdeckung, die Auswahlfelder im Bericht und bei den Strömen.
- **Suchfeld in langen Listen (seit 14.11.2026, `web/combo.js`):** Gebiet und Anbieter in der Filterleiste und die Gemeinde bei den Strömen sind Suchfelder: Tippen filtert (Groß- und Kleinschreibung, Umlaute und ß egal, mehrere Wörter, auch das Land: „bayern neu“), Treffer am Namensanfang zuerst, Pfeiltasten und Enter oder Klick wählen, Escape stellt die bisherige Wahl wieder her. Das `<select>` bleibt verdeckt die Quelle der Werte, alle `change`-Listener und Links (`?scope=`) laufen wie vorher; ARIA-Muster Combobox mit Listbox.

`web/` (gebaut nach `docs/` mit `node scripts/build-web.mjs`). Ansichten: Übersicht, Leistung, Städte, Nutzung, Disposition, Spot-Abgleich, Signale, Abdeckung, Anbieter-Vergleich, Kommunal-Bericht, Quellen (Adresse `#<ansicht>`, z. B. `#staedte`). Schriften (IBM Plex Sans/Mono, OFL) und Leaflet 1.9.4 liegen selbst gehostet unter `web/vendor/` (aus den npm-Paketen `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `leaflet`); die CSP erlaubt Skripte, Stile und Schriften nur von der eigenen Herkunft, von außen kommen nur OSM-Kacheln. `?data=` nimmt nur Pfade derselben Herkunft, `raw.githubusercontent.com/fcou1005/mobility-pulse/(data|demo)/` und – nur bei lokal geöffneter Seite – `localhost`; abweichende Datenstände kennzeichnet ein Hinweis oben.
Orientierung: vier Bereiche in der Seitenleiste (Marktbild, Prognose, Disposition, Datenqualität), je mit einer Zweckzeile statt der Aufzählung der Reiter; die Reiter eines Bereichs stehen oben als Segmentleiste (kein Brotkrumenpfad mehr). Die Filterleiste ist eine flache Zeile, die Datenlage steht rechts daneben (bei veraltetem Stand „Stand veraltet“ statt Abdeckungszahlen, das Alter nennt das Hinweisband). Ansichten mit ≥ 4 Panels zeigen unter dem Titel die Sprungleiste „Auf dieser Seite“ (`buildToc` in `web/app.js`, Knöpfe mit `scrollIntoView`, keine `#`-Links, weil der Hash die Ansicht wählt; nichts ist gefaltet, Strg+F und Druck sehen alles) und ab 900 px Scrollhöhe einen Nach-oben-Knopf. Am Telefon sind die Bereiche eine unterstrichene Reiterleiste, „Live abrufen“ und „⋯“ sitzen neben der Marke und das Lagebild steht vor der Karte. Alte Adressen (`#datenvertrauen`) bleiben als Alias erhalten.

Alle Karten sind per Tastatur bedienbar (`web/mapkeys.js`): Pfeiltasten verschieben, +/− zoomen, N/P springt durch die Objekte im Ausschnitt (zur Mitte nächste zuerst, höchstens 500, auch Canvas-Marker), hebt das Objekt hervor, öffnet Tooltip bzw. Popup und sagt den Text in einer Live-Region an; Enter wirkt wie ein Klick, Esc schließt. Ein Hinweis unter jeder Karte (per `aria-describedby`) nennt die Tasten.

## Oberfläche (Sprint 4 und 5, 14.11.2026)

- **Navigation nach Aufgaben (S5.6):** vier Gruppen Heute (Übersicht, Meine Stadt, Prognose, Signale), Planen (Disposition, Spot-Abgleich, Spots bewerten), Auswerten (Nutzung, Leistung, Städte, Vergleich, Bericht, Ausschreibungen, Abdeckung) und Prüfen (Datenauflagen, Quellen, Status, Grundlagen, Begriffe). Startansicht nach Rolle: `?rolle=stadt|betrieb|analyse` oder die Wahl auf der Erstbesuch-Karte „Wofür nutzen Sie Mobility Pulse?“ (gemerkt im Browser, später änderbar unter „Beim Öffnen“ in der Seitenleiste bzw. im Menü ⋯); ein Link mit `#ansicht` geht vor. Alte Adressen bleiben als Alias (`web/app-router.js` `VIEW_ALIAS`), der Browser-Test öffnet jede.
- **Antwort zuerst (S4.1, `web/answer.js`):** jede Hauptansicht beginnt unter der Überschrift mit genau einer Antwort: ein Satz mit Verb vorn, drei Kennzahlen mit Vergleichswert, Klappe „Wie gerechnet?“, Stand. Der Browser-Test prüft: eine Antwort vor dem ersten Diagramm, drei Kennzahlen, Antwortwert = Tabellenwert (`data-eq`), auf dem Handy (390 × 844) im ersten Bildschirm.
- **Eine Zahl, eine Quelle (S4.2):** Quellenzahlen nur aus `dataHealth()` (Kopfzeile, Übersicht, Quellen, Bericht); ein Prognose-Urteil je Bildschirm, nur aus `gradeOf()`.
- **Farben und Diagramme (S4.3, S4.6):** Palette MP-7 plus Grau in `web/tokens.js`, feste Plätze je Anbieter, übrige als „Weitere“ zusammengefasst; Hex-Werte nur dort (`test/palette.test.mjs`, prüft auch Farbsehschwäche hell und dunkel).
- **Ein Hover-Layer (S4.5, `web/charttip.js`):** Fadenkreuz, alle Reihen im Tooltip, Antippen hält fest, Pfeiltasten wandern, „Als Tabelle“ an jeder Grafik; kein SVG-`<title>` als Wertträger.
- **Typografie (S4.4):** Schriftgrößen in rem (12/14/16/20/28/36 px), Text und Tabellen 14 px, keine Versal-Labels, Mono nur für Kennungen, Formeln, Koordinaten; deutsche Texte ohne „ · “-Ketten.
- **Kartenebenen über die Form (S4.7):** Nachfrage als Rasterfläche, Spots als nummerierter Kreis, Fahrzeugzustand als Glyphe (✕ gesperrt, ▲ Akku, ○ über 24 h), Abstellverbot schraffiert, Touren über den Linienstil; Mausrad zoomt nur mit Strg/⌘; die Flotte ist anfangs ausgeblendet.
- **Leerzustände und Begriffe (S4.8):** jeder Leerzustand nennt eine Handlung oder eine Zeitangabe (Browser-Test); Dateinamen nicht ladbarer Dateien stehen nur unter Prüfen › Quellen; eigene Seite `#begriffe`.
- **Stadt-Paket (Sprint 5, `web/stadt.js`):** Meine Stadt (`#stadt`: Bestand gegen Obergrenze, Feed-Verfügbarkeit, Standzeiten über 72 h, Alarme, Feeds, Einbettcode), Datenauflagen (`#auflagen`: je Anbieter Feed, Datenalter, Verfügbarkeit im Kalenderjahr mit Ampel gegen 96 %, seit 11.12.2026 unter „Dieser Monat“ die letzten bis zu 4 Kalenderwochen „Wochen: 99 · 93 · 91 %“ aus dem Wochenbericht, unter 95 % fett, Kalenderwochen beim Darüberfahren, seit 11.12.2026 mit Ursache („KW 49: 93,0 % – rund 12 Std. aus (5 nicht erreichbar, 7 veraltet oder eingefroren)“); Zonen, Preise, Lizenz, Format; Monatsnachweis über Drucken), Ausschreibungen (`#ausschreibungen`: Fristenkalender aus `data/ausschreibungen.json`). Einbetten: `?embed=1&ags=<AGS>` zeigt die Stadtseite ohne Menü und ohne Rahmen-Warnung.
- **Kommunal-Bericht (S5.5):** Antwort und Kennzahlen vorn, Herleitung (Datenqualität, Tageswerte, Orte, Referenz, Methode) im Anhang; im Druck beginnt der Anhang auf einer neuen Seite, der Kern hat höchstens zwei A4-Seiten (Browser-Test). Monats-PDF: `node scripts/monatsbericht.mjs <Checkout data>` (Vorlage `scripts/monatsbericht-workflow.yml`, Branch `berichte`).

## Betreiber-Paket und Markt (Sprint 6 und 7, 14.11.2026)

- **Planen › Zonen (`#zonen`, `web/zonen.js`):** Zonen-Werkbank je Anbieter und Gemeinde mit Karte, Befundliste, Änderungsverlauf und Export im Backend-Format (Einzelheiten in [disposition.md](disposition.md#betreiber-paket-sprint-6-14112026)).
- **Disposition:** Schichtplan, Soll je Tageszeit und Fahrer-Link je Tour; Fahrermodus als eigene Seite `fahrer.html` (offline, Unterblatt in drei Stufen).
- **Auswerten › Markt (`#marktindex`, `web/markt.js`; `#markt` führt wie bisher zur Übersicht):** Deutschland-Index je Stadt und Fahrzeugart mit Grafik (SVG) und Druck, Grafik der Woche, offene Daten-Pakete, Wirkung von Ereignissen und Preisänderungen, Expansions-Scout, weiße Flecken je Anbieter (Anbieter wählen, nach Nachfrage oder Nähe zu eigenen Städten sortieren, CSV) ([kennzahlen.md](kennzahlen.md#deutschland-index)).

## Umfeld (Sprint 8, 14.11.2026)

- **Heute › ÖPNV (`#oepnv`, `web/oepnv.js`):** Live-Karte der Busse und Bahnen (geschätzt aus Haltezeiten), Pünktlichkeit je Tag und Stunde, Stationen mit den meisten Störungen, Wirkung von Störungen auf Sharing, Vorschläge für Sharing-Stationen ([ÖPNV](oepnv.md)).
- **Auswerten › Umfeld (`#umfeld`, `web/umfeld.js`):** Versorgung der Einwohner mit Fahrzeugen in 150, 200 und 300 m, Unfall-Schwerpunkte, ÖPNV-Zubringer, Umwegfaktor und Abstellflächen-Planer (Methoden in [umfeld.md](umfeld.md)). Der Planer lädt OpenStreetMap erst auf Knopfdruck.

- **Telefon (30.11.2026):** alle 24 Ansichten auf 390 px Breite ohne seitliches Verschieben geprüft (Stuttgart, Großbritannien). Die Ebenen-Auswahl im Kopf der Live-Karte schob die Seite um 37 px nach rechts; bis 600 px Breite steht sie in einer eigenen Zeile und füllt sie.
- **Telefon, Rundgang 14.12.2026 (Runde X):** Mit Fingerbedienung (44-px-Flächen) brauchten Kopf, Bereichsreiter, Segmente, Filter und Datenlage in
  „Auswerten“ über die Hälfte des ersten Bildschirms; die Antwort begann erst bei rund 520 px. Seitdem gilt bis 820 px Breite:
  - Die Segmente eines Bereichs stehen in einer wischbaren Zeile statt in bis zu drei. Das aktive wird mittig geholt, und ausgeblendete Ränder zeigen,
    dass es weitergeht (`segFade` in `web/app-router.js`).
  - Die Datenlage ist kurz („Datenlage gut · 10/11 Quellen“), die Filterzeile ebenso („Stuttgart (BW) · alle Anbieter · alle Arten“).
  - Die Sprungleiste „Auf dieser Seite“ bricht ihr Etikett nicht mehr Wort für Wort um.

  Bis 640 px Breite gilt zusätzlich:
  - Lange Hinweise (meist Methodik unter Karten und Tafeln) zeigen drei Zeilen, „mehr“ klappt auf (`clampNotes` in `web/app-tidy.js`). Der
    Text bleibt im Dokument und im Druck vollständig.
  - Die Anbieter-Tabelle der Übersicht hat keine Quellenspalte; die steht unter Prüfen › Quellen.
  - Die Übersicht lässt die Kacheln weg, die die Antwort wiederholen (verfügbar, gesperrt, Quellen).

  Auf Geräten mit Fingerbedienung entfallen die Tastatur-Hinweise unter den Karten. Für Hilfsmittel bleiben sie über `aria-describedby` erhalten.
- **Telefon, zweiter Rundgang 14.12.2026 (Runde Y):** Die 24 Ansichten waren auf 390 px zusammen rund 205.000 px lang, vor allem wegen langer
  Tabellen (Vergleich 100 Zeilen, Preisänderungen 48, Soll je Tageszeit 41). Texttabellen ragten seitlich weit über den Bildschirm; ihre Zeilen
  wurden bis zu 470 px hoch, weil eine schmale Spalte den langen Text trug. `web/app-tidy.js` (bis Runde AA `app-handy.js`; von `app.js`
  nachgeladen, nicht im Startpaket) ändert bis 640 px Breite nach jedem Zeichnen der Ansicht:
  - Tabellen mit mehr als 12 Zeilen zeigen 10, darunter „Alle n Zeilen zeigen“ (`tidyTables`). Tabellen mit eigenem „weitere zeigen“ werden erst ab
    30 Zeilen gekürzt.
  - Texttabellen werden zu Karten: je Zeile ein Block, die erste Zelle als Titel, jede weitere Zelle mit ihrer Spaltenüberschrift links daneben.
    Karten werden Tabellen mit 3 bis 8 Spalten, die breiter als der Bildschirm sind und lange Texte (im Mittel ab 20 Zeichen) oder hohe Zeilen
    (ab 120 px) haben. Dazu kommen zweispaltige Tabellen mit langem Text (ab 80 Zeichen), bei denen der Text unter dem Begriff steht. Betroffen
    sind z. B. Ausschreibungen, der Lizenz-Assistent, „Fehlt bei mir“ im Spot-Abgleich und „Modell“ unter Grundlagen. Zahlentabellen bleiben
    Tabellen.
  - „mehr“ kürzt jetzt auch Untertitel (`div.sub`), Methodik der Prognose (`fv-sub`), Notizen (`note`) und die Parameterzeile der Disposition,
    jeweils erst ab rund fünf Zeilen.
  - Disposition: Die Kacheln Flotte, Spots und Touren entfallen, weil die Antwort sie nennt. Unter den Deploy-Spots steht der Ort nicht doppelt,
    wenn keine Adresse gefunden wurde.

  Auf Geräten mit Fingerbedienung sind Umschalter (`*-tog`), Sprungleiste, „Als Tabelle“ und „weitere zeigen“ mindestens 40 px hoch. Deren eigene
  Regeln hatten die 44 px von oben überschrieben. Optionsfelder sind 20 px groß.

  Ergebnis (Fixture Stuttgart): 12 % kürzer insgesamt, Disposition −25 %, Grundlagen −23 %, Marktindex −31 %, Vergleich −48 %. Spot-Abgleich
  und Ausschreibungen sind länger, weil die Karten alles zeigen, was vorher seitlich verborgen war. axe am Handy: 0 Verstöße in den geänderten
  Ansichten.
- **Telefon, dritter Rundgang 14.12.2026 (Runde Z):** Diesmal ging es um die Bedienung mit dem Finger, nicht nur um die Darstellung.
  - Bis 640 px Breite stehen die vier Hauptbereiche als Leiste am unteren Rand, mit Symbol und Namen (`nav#nav`, 56 px hoch, mit Abstand zur
    Home-Leiste). Vorher lagen sie oben und waren tief in einer langen Ansicht (ÖPNV rund 14.000 px) nur über „nach oben“ erreichbar. Der Kopf
    ist dadurch rund 55 px niedriger. Ein Tipp auf den Bereich, dessen Startansicht schon offen ist, führt an den Anfang.
  - Karten fangen das Scrollen nicht mehr ab. Bei Fingerbedienung scrollt ein Finger die Seite, zwei Finger verschieben und zoomen die Karte.
    Wischt ein Finger über die Karte, erscheint „Karte mit zwei Fingern verschieben“ (`touchGate` in `web/app-touch.js`, für jede Leaflet-Karte
    über `L.Map.addInitHook`). Tippen auf Marker und Zellen wirkt wie bisher. Der Fahrermodus lädt das Modul nicht und bleibt bei einem Finger.
  - Eingabefelder und Auswahllisten haben bei Fingerbedienung 16 px Schrift. Darunter zoomt Safari beim Antippen in die Seite.
  - Was am Rechner beim Drüberfahren erscheint (`title`), zeigt bei Fingerbedienung ein Tippen als kleine Erklärung (`bindTouchTips`), z. B. die
    Aufschlüsselung hinter „Datenlage gut · 10/11 Quellen“. Das gilt nur für Elemente, die selbst nichts tun; Begriffe (`abbr`) behalten ihre
    eigene Erklärung.
  - Im Querformat hält der Kopf Abstand zur Kamera-Aussparung (`safe-area-inset-left/right`).

  `web/app-touch.js` lädt `app.js` nur bei Fingerbedienung nach. Damit die Disposition im Budget von 270 KB bleibt, entfielen 21 Wörterbuch-Schlüssel,
  die kein Code mehr benutzt (u. a. `app.methodFactorKOfficialTrips`, `html.forecastNav`).
- **Rechner, Rundgang 14.12.2026 (Runde AA):** Geprüft auf 1280, 1440 und 1920 px Breite. Tabellen lagen in eigenen Scrollkästen (bis 680 px
  hoch) in der langen Seite: zwei Scrollbalken übereinander, und das Mausrad blieb im Kasten hängen. Absätze liefen bis 190 Zeichen breit (bei 1920 px
  bis 266), die Sprungleiste „Auf dieser Seite“ stand nur am Anfang, und Tastenkürzel gab es keine. Ab 641 px Breite gilt jetzt:
  - Tabellen, die in die Breite passen, scrollen mit der Seite; ihre Kopfzeile bleibt unter der Kopfleiste stehen (`.tbl.pg`, `tidyTables` in
    `web/app-tidy.js`). Nur zu breite Tabellen (z. B. Deploy-Spots mit 11 Spalten) behalten den Kasten.
  - Tabellen mit mehr als 25 Zeilen zeigen 20, darunter „Alle n Zeilen zeigen“; mit eigenem „weitere zeigen“ erst ab 60 Zeilen.
  - Sobald die Sprungleiste aus dem Bild scrollt, steht in der Kopfleiste „Auf dieser Seite:“ mit dem aktuellen Abschnitt mit Liste aller Abschnitte (`secMenu`).
    Der Eintrag folgt dem Scrollen; Pfeiltasten, Enter und Esc bedienen die Liste. Passt das Menü nicht in die Zeile, entfällt erst das Etikett,
    dann das Menü.
  - Strg K (Mac ⌘ K), „/“ außerhalb von Eingabefeldern oder die Lupe in der Kopfleiste (am Handy die Lupe neben den Filtern) öffnen die Suche: alle
    Ansichten, ab drei Buchstaben die Abschnitte **aller** Ansichten (27.12.2026, auch mit Alltagswörtern wie „Spots erkennen“), Gemeinden ab
    zwei Buchstaben und Aktionen (Hell/Dunkel, Link kopieren, Live abrufen, Kundenansicht, Sprache). Ohne Eingabe stehen die Abschnitte der
    offenen Seite oben. Ein Treffer wechselt die Ansicht, öffnet zugeklappte Abschnitte, scrollt hin und hebt die Stelle kurz hervor; fehlt
    noch eine Wahl (Gemeinde, Haltestelle, Linie), sagt eine Meldung, was zu tun ist. Verzeichnis: `web/search-index.js` (neue Überschrift dort
    eintragen, Wörter dazu unter `pal.k.<Schlüssel>` in `web/i18n-*-12.js`; `test/suche.test.mjs` und `test/browser-suche.mjs` prüfen die
    Vollständigkeit), Sprung: `web/search-jump.js`.
  - Fließtext ist ab 821 px auf 110 Zeichen je Zeile begrenzt; Tabellen, Kacheln und Antwortkarten bleiben breit. Ab 2000 px wächst der Inhalt bis
    1760 px statt bis 1440 px.
  - Tab in die Kopf- oder Seitenleiste schob die Seite jedes Mal um eine halbe Bildschirmhöhe nach oben (`scroll-padding-top` am Dokument galt
    auch für die klebenden Leisten). Der Abstand unter der Kopfleiste hängt jetzt als `scroll-margin-top` nur am Inhalt: Sprünge und Fokus im
    Inhalt landen weiter knapp unter der Kopfleiste, die Leisten selbst verschieben nichts mehr.

  Bis 640 px bleibt alles wie in Runde X bis Z; Suche und Abschnittsmenü erscheinen am Handy nicht, dort führt die untere Leiste. Für das
  Budget der Disposition entfielen 14 weitere ungenutzte Wörterbuch-Schlüssel.
- **Erster Eindruck, 15.12.2026 (Runde AB):** Erstbesuch auf der Live-Seite mit frischem Browser gemessen (390 px mit Finger, hell und dunkel,
  1440 px), dazu dieselbe Folge mit Testdaten und um 0,7 s verzögertem `app.js`. Bis das Skript lief, zeigte das Handy Werkzeugknöpfe in zwei
  Reihen und eine auf Bildschirmhöhe gestreckte Kopfzeile; danach sprang alles um. Die Frage „Wofür nutzen Sie Mobility Pulse?“ stand oben
  im Inhalt (am Handy 278 px), die Antwort begann erst bei 699 px. Layout-Sprünge (CLS) mit Testdaten: Handy 1,03, Rechner 0,33. Jetzt:
  - Vor dem Skript steht die Seite in ihrer späteren Form: Werkzeuge, die `app.js` in Seitenleiste oder Menü ⋯ setzt, erscheinen erst dort,
    die Kopfzeile behält ihre Höhe (Platz der Segmente vorgehalten), statt leerer Flächen ruhige Platzhalter (`.boot`, leere Filterzeile).
  - Antwort-Plätze (`.view-answer`) zeigen bis zur ersten Antwort einen Platzhalter in ungefährer Endhöhe (13,5 rem, am Handy 17,5 rem).
    `clearAnswer` setzt `data-none` und beendet ihn für Ansichten ohne Antwort.
  - Die Erstbesuch-Frage ist eine Karte am unteren Rand (am Handy über der Leiste, am Rechner rechts unten), erscheint erst nach der ersten
    Antwort und wartet, bis ein Sprachvorschlag entschieden ist; × oder Esc heißt „Nicht jetzt“. Die Wahl lässt sich unter „Beim Öffnen“
    (Seitenleiste bzw. Menü ⋯) ändern; das versprach die Karte schon vorher, es gab aber keinen Ort dafür (`bindStartPick` in `web/app-terms.js`).
  - „Live abrufen“ neben der Marke am Handy als ruhiger Knopf statt grün gefüllt; im Menü ⋯ Sprache in zwei gleich breiten Hälften und
    Hell/Dunkel mit Namen.
  - Farbe der Browserleiste (`meta theme-color`) wie der Kopf, hell und dunkel getrennt, folgt auch der eigenen Wahl (`CHROME` in `web/tokens.js`).

  Ergebnis mit Testdaten: CLS Handy 0,09, Rechner 0,07; die Antwort beginnt am Handy bei 405 px.
- **Disposition am Handy, 15.12.2026 (Runde AC):** Live gemessen (Stuttgart, Voi, 390 px): rund 10.900 px Seite mit 2.660 Wörtern. Zwischen
  Antwort und Karte standen Auswahl, Regler und „Plan berechnen“ (rund 400 px) und eine acht Zeilen lange Statuszeile; Deploy-Spots hatten
  11 Spalten und einen 14-zeiligen Kopftext; je Tour vier Zeilen Reihenfolge-Vergleich. Jetzt bis 640 px:
  - Die Planungs-Auswahl ist eine Zeile wie der Filter („Voi · E-Scooter · Jetzt (Nachmittag) · Priorität mittel“, `opsFold` in
    `web/app-tidy.js`); Antippen klappt Auswahl und Parameter auf. Der Plan rechnet bei jeder Änderung selbst neu.
  - Statuszeile, Kopf der Deploy-Spots und Zählung der Einsammelliste sind auf drei Zeilen gekürzt, auch wenn sich ihr Text erst nach dem
    Rechnen füllt (`clampNotes` prüft bei geändertem Text neu; vorher blieben sie lang, weil sie beim ersten Blick noch kurz waren).
    Der Reihenfolge-Vergleich je Tour steht auf einer Zeile mit „mehr“.
  - Deploy-Spots zeigen erst Rang und Lage, Bedarf, Bestand und Fehlmenge; „Alle 11 Spalten zeigen“ holt den Rest (`fewCols`, `FEW`).
  - Die Klappe „Methode“ lädt ihren Inhalt erst beim Aufklappen (`web/ops-method.js`, Wörterbuch-Bereich `opsm`). Die Disposition lädt
    dadurch 4,5 KB weniger (Budget 265,3 statt 269,9 von 270 KB).

  Mit Testdaten: Seite 9.456 → 8.735 px, sichtbare Wörter 2.319 → 1.733, Karte beginnt bei 1.315 statt 1.715 px.
- **Auswerten und Prüfen am Handy, 15.12.2026 (Runde AD):** Alle 24 Ansichten live gemessen (Stuttgart, 390 und 1440 px). Am Handy waren
  Grundlagen & Kontrolle 24.400 px lang, ÖPNV 21.700, Quellen 18.300, Bericht 18.000, Städte und Prognose je 17.300. Der Bericht ließ sich
  seitlich verschieben (Auswahl „Zeitraum“ breiter als der Bildschirm). Jetzt:
  - Ansichten mit mindestens vier Abschnitten in der Sprungleiste zeigen bis 640 px den ersten Abschnitt offen, die übrigen nur mit Titel,
    einer Zeile Beschreibung und Pfeil. Ein Tipp auf den Kopf öffnet oder schließt, „Alle aufklappen“ steht vorn in der Sprungleiste. Der
    Zustand bleibt je Ansicht gemerkt (`localStorage` `mp-fold`, Schlüssel ohne Gebietsnamen und Zahlen). Sprungleiste, Springen (Strg K)
    und Verweise aus anderen Ansichten (`a[data-jump]`) öffnen ihr Ziel (`secFold`, `openSec` in `web/app.js`). Die Disposition bleibt
    ausgenommen (Runde AC). Zugeklappter Inhalt wird weiter in voller Breite gezeichnet, nur unsichtbar und abgeschnitten. Grafiken,
    Tabellen und Karten haben deshalb beim Öffnen schon ihre richtige Größe. Druck und breitere Fenster zeigen alles.
  - Bericht, Städte („Anbieter“) und Lizenz-Assistent: Auswahl- und Textfelder passen in Karte und Bildschirm (`.rp-ctl` darf schrumpfen,
    Anfrage-Text in Karten ohne Mindestbreite). Die Seite lässt sich nicht mehr seitlich verschieben.
  - Sprungleiste im Bericht: „Stuttgart AGS …“ und „Anhang“ sprangen an den Anfang des Kommunal-Berichts, weil sie im selben Abschnitt
    stehen. Jetzt springen sie zu ihrer eigenen Überschrift (`buildToc`).
  - Rechner: Wird der Platz für die Datenlage neben den Filtern knapp (unter 430 px), steht dort die kurze Form wie am Handy
    („Datenlage gut · 8/8 Quellen“, Container-Abfrage). Vorher brach die Zeile in „Datenlage / gut“ um.

  Mit Testdaten (Seitenhöhe am Handy vorher → nachher): Grundlagen & Kontrolle 21.932 → 2.210 px, Quellen 19.426 → 3.437, Bericht
  14.136 → 6.981, Prognose 14.074 → 2.590, ÖPNV 13.479 → 3.083, Nutzung 7.837 → 2.608, Markt 7.599 → 2.120, Leistung 6.057 → 1.491.
- **Schneller zum eigenen Gebiet, 15.12.2026 (Runde AE):** Die Bedienwege am iPhone live geprüft (Gebiet wählen, Suchen, Karte). Das
  Gebietsfeld ist schon ein Suchfeld („tüb“ → Tübingen); umständlich waren der Weg dorthin bei jedem Start und die Lage auf der Karte:
  - Ohne Gebiet im Link startet die Seite im zuletzt selbst gewählten Gebiet (`mp-scope`). Links und eingebettete Seiten behalten ihr
    Gebiet; das Gebiet aus einem Link kommt nur in die Schnellwahl, nicht als Start.
  - Schnellwahl oben in der Gebietsliste (`searchable(sel, { top })` in `web/combo.js`): „In meiner Nähe“ und bis zu fünf zuletzt gewählte
    Gebiete (`mp-recent`). Die Suche (Strg K) zeigt dieselben Gebiete ohne Eingabe oben.
  - „In meiner Nähe“ fragt den Standort im Browser ab und wählt den nächsten Ortsmittelpunkt (`municipalities[].c` aus `latest.json`) unter
    den Gebieten der Liste. Liegt er außerhalb dieses Gebiets, nennt ein Hinweis das gewählte Gebiet und die Entfernung.
  - „Fertig“ unter dem aufgeklappten Filter am Handy klappt ihn zu.
  - Karten der Übersicht und der Disposition haben unter dem Zoom „Mein Standort“ (`locateControl` in `web/mapkeys.js`, Bestimmen und
    Zeichnen in `web/maploc.js`, erst beim ersten Tipp geladen). Ergebnis: Punkt mit Genauigkeitskreis, die Karte springt hin, Hinweis oben
    auf der Karte und für Bildschirmleser.
  - Der Standort wird nirgends gespeichert oder gesendet. Die Datenschutzerklärung beschreibt das und listet alle Einträge im
    Browser-Speicher; `test/legal.test.mjs` bricht, sobald der Code einen neuen Eintrag nutzt, der dort fehlt.
- **Teilen, 15.12.2026 (Runde AF):** Die Diagramme geben ihre Werte am Handy schon per Tippen heraus (`web/charttip.js`). Schwach war
  das Teilen:
  - Geteilte Links (LinkedIn, WhatsApp, iMessage, Slack) zeigten kein Bild und keine Beschreibung. Jetzt tragen Startseite und
    Fahrermodus Open-Graph- und Twitter-Angaben mit Vorschaubild `web/icons/og-card.png` (1200 × 630). Das Bild zeigt Deutschland aus
    Punkten, einen je Gemeinde mit Fahrzeugen, die Fläche nach der Zahl der Fahrzeuge. Neu erzeugen mit
    `node scripts/og-card.mjs <latest-core.json>` (Playwright, Schriften eingebettet). `test/web-static.test.mjs` prüft Maße und Angaben.
  - Seitentitel mit Gebiet: „Prognose – Stuttgart – Mobility Pulse“ statt „Prognose – Heute – Mobility Pulse“, sobald die Ansicht ein
    Gebiet nutzt (`setTitle` in `web/app-router.js`, auch bei Gebietswechsel). Der Titel gilt für Tabs, Verlauf, Lesezeichen und Teilen.
  - Teilen am Handy: Der Knopf heißt „Link teilen“, wenn er den Teilen-Dialog öffnet (sonst weiter „Link kopieren“). Der Dialog bekommt
    den Antwortsatz der Ansicht als Text mit, ohne den Datenzustand („Verfügbar sind 529 Fahrzeuge in Tübingen, dazu 1 Auffälligkeit.“).
- **Schlechtes oder kein Netz, 15.12.2026 (Runde AG):** Ohne Netz hieß es bisher „die Seite wurde vermutlich aktualisiert, bitte neu
  laden“, und Neuladen zeigte dann gar nichts mehr. Jetzt (`web/app-net.js`, `web/sw.js`):
  - Offline: Der Knopf „Live abrufen“ wird zu „Offline“ (gesperrt), ein Hinweis nennt den angezeigten Stand. Eine Ansicht, die noch nicht
    geladen war, sagt, dass sie ohne Verbindung nicht aufgeht, und lädt von selbst, sobald das Netz zurück ist („Wieder verbunden.“).
    Mit Netz wird ein fehlgeschlagener Teil einmal still neu versucht, erst dann kommt der Hinweis auf eine neue Version mit „Neu laden“.
  - Datenstand nicht erreichbar: neuer Versuch von selbst (20 s, 40 s, 80 s, 160 s, dann alle 5 Min.) und Knopf „Jetzt erneut versuchen“.
    Das Gebiet aus dem Link bleibt dabei erhalten (vorher fiel der Link auf „Deutschlandweit“ zurück).
  - Öffnen ohne Netz: Der Service Worker `web/sw.js` hält die Seite mit ihren Startteilen und die zuletzt geladenen Dateien des Datenstands
    (höchstens 120). Die Seite öffnet dann mit dem letzten Stand und dem Hinweis „Offline“. Antwortet das Netz 8 s lang nicht, kommt die
    gespeicherte Datei (Kopfzeile `x-mp-stored`, Hinweis „Langsame Verbindung“). In Browser-Tests nur mit `?sw=1`
    (`test/browser-net.mjs`). Der Build schreibt die Startteile in `docs/sw.js`.
  - Beim Laden steht im Filter nicht mehr kurz „Deutschlandweit“, wenn das Gebiet aus Link oder Gedächtnis noch kommt.
- **Kleine Gemeinden, 15.12.2026 (Runde AH):** Alle Ansichten für Orte mit 10 bis 20 Fahrzeugen durchgesehen (Rottenburg am Neckar,
  Bad Friedrichshall, Fellbach, Hartheim am Rhein). Keine kaputten Werte (NaN, undefined), aber die Antwortsätze lasen sich bei 0 und 1
  holprig. Jetzt:
  - Zahl mit passendem Wort im Wörterbuch: `{n|# Tour|# Touren}` (eins, mehr) oder `{n|keine Tour|# Tour|# Touren}` (null, eins, mehr), `#`
    steht für den Wert (`countForm` in `web/i18n.js`). Damit „geplant ist 1 Tour“, „keiner fiel aus“, „keine Lücken oder Taschen“,
    „zusammen 1 Fahrt am Tag“. Eigene Sätze für „ohne Auffälligkeiten“, den einzigen Anbieter (Vergleich, Auflagen), Orte ohne E-Scooter
    (Meine Stadt) und „Bei Voi fehlt kein Spot“.
  - Prognose ohne eigene Reihe: Die Antwort nennt die nächsten Gemeinden mit Prognose (Luftlinie) und „Deutschland gesamt“ als Knöpfe.
  - Antworten ganz ohne Werte zeigen keine Zeile „– noch kein Wert“ mehr (`ans-none` in `web/answer.js`).
  - Disposition: „Soll … an … Spots“ zählt alle Ziele des Plans (auch ÖPNV-Lücken), nicht nur die Deploy-Spots.
- **Flüssiger am Handy, 15.12.2026 (Runde AI):** Gemessen auf einem nachgestellten Mittelklasse-Handy (iPhone-Größe, CPU vierfach gebremst).
  - Erst ein Bild, dann zeichnen (`afterPaint` in `web/app-router.js`): Nach einem Wechsel von Ansicht, Gebiet, Anbieter oder Art sind Reiter
    und Auswahl im nächsten Bild zu sehen. Die Ansicht trägt `aria-busy`, bis sie gezeichnet ist; der alte Stand wird nach 0,15 s leicht
    abgeblendet. Die Übersicht zeichnet weiter sofort (Karte und Zuschnitt hängen daran). Gebietswechsel: Rückmeldung nach rund 20 ms statt
    0,3 s (Tübingen) bzw. 0,9 s (Deutschland).
  - Zeitzonen-Rechnung je Viertelstunde gemerkt (`perQuarter` in `lib/pulse-zone.js` für `offsetMs`, `hourOf`, `dayOf`). Die Prognose
    rechnete für Tausende Termine je einmal `formatToParts`; ihre längste Aufgabe fiel von 0,83 s auf 0,31 s.
  - Punkt im Polygon mit Bandindex (`ringContains` in `lib/pulse-core-base.js`, auch von der Disposition genutzt): je Breitenband nur die
    Kanten, die es berühren. Gleiches Ergebnis, geprüft gegen das einfache Verfahren in `test/core.test.mjs`.
  - Gebietsgruppen gemerkt, bis Datenbasis, Gebiet, Anbieter oder Art wechseln (`scopeGroups`); eine MediaQueryList je Abfrage
    (`media` in `web/tokens.js`); Kürzen von Hinweisen und Tabellen liest erst alle Maße und schreibt dann (`web/app-tidy.js`).
  - Die Filterzeile zeigt die neue Wahl sofort; der Hinweis „… Quellen lieferten keine verwertbaren Live-Daten“ des alten Gebiets
    verschwindet beim Gebietswechsel. `lib/pulse-econ.js` und `lib/pulse-report-base.js` nutzen `hourOf` und `dayOf` statt eigener
    Formatierer (Disposition-Paket wieder mit Luft: 269,8 von 270 KB).
- **Englische Oberfläche, 16.12.2026 (Runde AJ):**
  - `tx()` (Texte aus `lib/` und dem Datenstand) fand im Browser bei englischer Seite nichts, weil das deutsche Wörterbuch dort nicht geladen
    ist. Der Build schreibt den deutschen Wortlaut fester `lib.*`-Texte als `libde.*` in den Kernbereich der anderen Sprachen; das deutsche
    Wörterbuch enthält nur noch `lib.*`-Schlüssel, die der Code mit `t()` aufruft (spart rund 1 KB im Startpaket).
  - Tagesbriefing und Wochenbericht schreibt der Sammler zusätzlich englisch (`briefings[AGS].textEn`, auflagen 1.13;
    `wochenbericht.json` `gemeinden[AGS].titleEn`/`textEn`), `lib/pulse-briefing.js` und `lib/pulse-weekly.js` nehmen `lang`. Feed und
    Push bleiben deutsch. „Meine Stadt“ zeigt den englischen Text, sonst den deutschen mit `lang="de"` und Hinweis.
  - Alarme in „Meine Stadt“: Art englisch (`sd.kind_*`), Titel und Text weiter deutsch mit `lang="de"`.
  - Lizenzgründe (`LICENSE_TERMS`, `commercialUse`) als `lib.lic*`; Ausschreibungs-Radar mit `verfahrenEn`, `fristArtEn`, `gebuehrenEn`,
    `hinweisEn` in `data/ausschreibungen.json`.
- **Fachbegriffe in Spaltenköpfen, 16.12.2026 (Runde AK):**
  - `web/app-gloss.js` (über `web/app-tidy.js` nachgeladen) legt um Fachbegriffe in Spaltenköpfen ein `<abbr title>`: antippen oder Enter
    zeigt die Erklärung (`bindGlossTips`). Sortierbare Köpfe behalten ihren Knopf, die Erklärung steht dann als `title` am Kopf.
  - Erklärungen im Wörterbuch-Bereich `gl` (`gl.<id>` Erklärung, `gl.<id>.l` Kopf-Texte mit `|`, `gl.<id>.n` Name auf der Seite „Begriffe“).
    Gleiche Wörter mit anderer Bedeutung („Soll“ in Disposition und Spot-Prognose) haben je Ansicht einen eigenen Eintrag; die Ansichten
    stehen in `TERMS`. Die Seite „Begriffe“ zeigt die Einträge mit eigener Erklärung mit.
  - `node test/gloss.test.mjs` prüft: Kopf-Texte und Erklärung in beiden Sprachen, jeder Kopf-Text kommt so in der Oberfläche vor, kein
    Kopf-Text in einer Ansicht doppelt belegt.
  - `perQuarter` (`lib/pulse-zone.js`) rechnet Datumstext und `Date` direkt, ohne sie zu merken.
- **Große Schrift und Tastatur am Handy, 16.12.2026 (Runde AL):**
  - Safari vergrößert über „aA“ die ganze Seite: bei 150 % hat ein 390-px-iPhone 260 px CSS-Breite, bei 200 % 195 px. Keine Ansicht
    darf dann breiter werden, sonst zoomt Safari heraus. Raster nehmen `minmax(min(…px,100%),1fr)`, Knöpfe brechen am Handy um
    (außer Inhaltsleiste und Tabellenköpfe), Umschalter-Gruppen und Auswahlzeilen brechen in die nächste Zeile, Kennzahlen der Antwort
    stehen ab etwa 115 % Schrift untereinander, Kacheln ab 200 % einspaltig. Häkchen-Beschriftungen laufen in der zweiten Zeile neben
    dem Kästchen weiter. Lange Wörter brechen (am Handy in schmalen Spalten mit Silbentrennung), Auswahllisten und Abzeichen werden nie breiter als ihr
    Platz, im Bericht-Steckbrief steht der Begriff ab etwa 115 % über dem Wert, Balkenzeilen zeigen ab 200 % den Balken unter Name
    und Wert.
  - `keyboards()` in `web/app-tidy.js`: Zahlenfelder ohne `inputmode` bekommen das Ziffernfeld (`decimal`, wenn der Schritt
    Nachkommastellen hat; Felder mit negativem Minimum behalten die volle Tastatur). Suchfelder bekommen die Taste „Suchen“, keine
    Großschreibung, keine Autokorrektur; „Suchen“ schließt bei Fingerbedienung die Tastatur.
  - `test/browser-gross.mjs` (in `node test/browser.mjs`, einzeln `VIEWS=gross`) prüft 16 Ansichten bei 260 px und 9 bei 195 px
    (Seite nicht breiter, nichts über den rechten Rand abgeschnitten; Tabellen, Karten und Leisten scrollen absichtlich) und die Felder.
- **Farben bei Farbsehschwäche, 16.12.2026 (Runde AM):** alle Paletten mit dem Prüfskript gemessen (Rot-Grün-Schwäche, Normalsicht,
  Kontrast). Wo Farbe allein eine Aussage trug, steht jetzt eine zweite Kennung daneben:
  - ÖPNV-Karte: neue Verspätungsfarben (`DELAY`), Ausfall Violett statt Magenta, Verspätung als Zahl im Schild ([ÖPNV](oepnv.md)).
  - Lückenfüller und Spot-Prognose: „passt“ bzw. „meist Sharing da“ als Ring, „fehlt“ bzw. „meist keins“ gefüllt.
  - Anschluss-Ampel: ✓, ! und ✕ statt eines farbigen Punkts.
  - Touren: Station hell Gelb statt Braun (zu nah an Werkstatt-Rot, auch bei Normalsicht).
  - Zonen-Beobachtung im Bericht: Plätze von MP-7 statt einer eigenen Reihe (Blau und Violett bei Rot-Grün-Schwäche gleich), nicht mehr zyklisch.
  - `test/palette.test.mjs` prüft Verspätung, Ausfall und Tourenarten (alle Paare), `test/browser.mjs` die Zahl im Schild.
- **Erster Bildschirm, 17.12.2026 (Runde AN):** Übersicht live gemessen (iPhone 13 und SE, 1280 und 1440 px, Erstbesuch und
  wiederkehrend). Am Handy deckte die Erstbesuch-Karte die Kennzahlen der Antwort ganz zu; „Verfügbar“, „Gesperrt“ und die Quellenzahl
  standen bis zu viermal auf dem ersten Bildschirm (Datenlage-Zeile, Antwort, Kacheln).
  - Kacheln der Übersicht nur noch „Stationen mit Angebot“ und „Energie niedrig“; reserviert und verwaist stehen an den Kennzahlen,
    leere Feeds, Datenlücken, nicht gezählte Quellen und Bestandslisten unter „Wie gerechnet?“.
  - Die Datenlage-Zeile unter den Filtern fehlt in der Übersicht (die Antwort sagt dasselbe), in den anderen Ansichten bleibt sie.
  - Am Handy ersetzt die Antwort den Einleitungssatz der Ansicht (für Screenreader bleibt er da), solange die Ansicht eine Antwort hat.
  - Erstbesuch-Karte am Handy flach: Frage und drei kurze Knöpfe nebeneinander, ohne Erklärsatz; sie lässt die Kennzahlen frei
    (`test/browser.mjs` misst den Abstand, ebenso, dass keine Kachel eine Kennzahl der Antwort wiederholt).
- **Nachtrunden 21./22.12.2026 (Liste `claude/ideen-150-mobil.md` im Projekt):**
  - Als App: Kurzbefehle am App-Symbol (Meine Stadt, ÖPNV, Disposition, Fahrermodus), Hinweis „Als App nutzen“ ab dem 3. Besuch als
    Karte unten, erst nach dem Scrollen (iPhone: Weg über „Teilen“, Android: Knopf „Installieren“), Hinweis „Neue Version“ mit „Neu laden“,
    Uhren nur bei sichtbarer Seite, nach über 20 Min. im Hintergrund sofort neuer Stand mit kurzer Meldung unten (`web/app-pwa.js`).
  - Zurechtfinden: Lupe neben der Filterzeile am Handy (Suche), Punkt an der Leiste bei kritischen Auffälligkeiten („Heute“) und
    schwacher Datenlage oder gestörtem Portal („Prüfen“), Tippen auf den aktiven Reiter führt nach oben, „Beim Öffnen: Wo ich zuletzt war“.
  - Datenlage: „… Quellen fehlen, weil das Portal MOBIDROM NRW gestört ist“ in der Antwort der Übersicht; 404-Seite mit Weg zurück.
  - Nutzung, Umsatz und Kalibrierung werden erst beim Öffnen geladen (V-1): Startpaket 175 → 152 KB gzip, Disposition 270 → 248 KB.
  - Fahrermodus: Reihenfolge nach Nähe (Standort nur im Gerät), Navi wählbar (Google, Apple Karten, Waze), Bildschirm bleibt an
    (Schalter), Zeiten in der Zeitzone der Tour, nach dem letzten Stopp Zusammenfassung mit Dauer und „Teilen“.
  - ÖPNV: Abfahrten mit „in 4 Min.“ (zählt alle 15 s mit), Tafel neu bei jeder neuen Meldung und alle 5 Min. ohne Abgefahrene,
    Knopf „Plan B“ an Fahrten mit Ausweich-Empfehlung, Meine Verbindungen ganz oben (am Handy eine Zeile je Verbindung) und als
    Karte oben in Meine Stadt (`web/oepnv-live.js` holt die Live-Datei für beide).
  - Meine Stadt: Hinweis, welche Quellen im Ort gerade fehlen, mit Namen und Grund.
  - Meine Stadt: Kasten „Ladepunkte jetzt“ (22.12.2026, [Ladestationen](laden.md)).
  - Meine Stadt (24.12.2026): neben jeder Kennzahl eine kleine Verlaufskurve der letzten Tage und eine Zeile „Seit gestern“ (Bestand zur
    gleichen Uhrzeit, Standzeiten, neue Alarme), aus `history/week.json` (Sammler-Phase `woche`, `lib/pulse-week.js`).
  - Karten (24.12.2026): Vollbild-Knopf oben rechts auf jeder Karte (`web/mapfull.js`); im Vollbild verschiebt ein Finger die Karte,
    zurück mit dem Knopf, Escape oder beim Wechsel der Ansicht.
  - Prognose (24.12.2026): „Nächste 3 Stunden“ als Karten über der Grafik; an Heiligabend, Silvester und Feiertagen (heute und zwei Tage
    voraus) ein Hinweis in Klartext, in den Schulferien eine Zeile (`lib/pulse-feiertage.js`, `web/forecast-next.js`).
  - Disposition (24.12.2026): an Feiertagen kommt die Nachfrage aus Samstagen, Sonn- und Feiertagen der Messbasis, an Silvester gibt es
    eine Nachtschicht per Knopf; ist der Stand älter als eine Stunde, steht eine Warnung dabei (`web/ops-day.js`). „Tour teilen“ öffnet das
    Teilen-Blatt, der Kalender-Export erinnert 15 Minuten vorher.
  - Menü ⋯ (24.12.2026): „Was ist neu“ (`web/news-view.js`) und „Datensparen“ (`web/app-save.js`: kein automatischer Live-Abruf,
    weniger Kartenkacheln). Am Handy zeigt ein Fragezeichen in sortierbaren Spaltenköpfen die Erklärung; leere Zustände haben einen Knopf
    für den nächsten Schritt. Anleitung: [Am Handy](handy.md).
  - ÖPNV (24.12.2026): „Haltestelle in meiner Nähe“ – nächste Station mit Gehzeit (Luftlinie mal 1,3 bei 4,8 km/h) und Abfahrtstafel.
  - Länder am Handy (24.12.2026): Ländername oben in der Zeile, Fahrzeugarten breiter.
  - Laden (28.12.2026): eigene Ansicht `#laden` unter „Heute“ ([Ladestationen](laden.md)), verlinkt aus dem Kasten in Meine Stadt.
  - Ohne gewählte Gemeinde (28.12.2026): Meine Stadt, Datenauflagen und Zonen bieten die zwölf Städte mit dem größten Bestand an
    (`web/pick-city.js`; vorher blieb die Liste leer, weil sie ein weggefallenes Feld las).
  - Tests: `test/browser-handy.mjs` (`VIEWS=handy`).

## Sprache

Oberfläche Deutsch (Standard) oder Englisch: Umschalter DE | EN in der Kopfleiste, `?lang=en|de` (wird von „Link kopieren“ mitgenommen), Wahl im Browser gespeichert; englische Browser bekommen einen Vorschlag. Wörterbuch, `t()`, Zahlen- und Datumsformat in `web/i18n.js` (Glossar der Fachbegriffe dort), statisches HTML über `data-i18n*`. Test: `node test/i18n.test.mjs`.
