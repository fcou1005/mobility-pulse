# Ladestationen

Idee vom 22.12.2026: Belegung öffentlicher Ladepunkte je Gemeinde zeigen, auswerten und vorhersagen, dazu Laderouten.
Diese Seite hält fest, welche Quellen offen sind, was schon gebaut ist und was noch fehlt.

## Quellen

| Quelle | Inhalt | Zugang | Lizenz |
| --- | --- | --- | --- |
| [MobiData BW, OCPDB](https://api.mobidata-bw.de/ocpdb/documentation/public.html) | Ladepunkte in ganz Deutschland mit Status je Ladepunkt (frei, lädt, gestört), Leistung, Stecker, Betreiber, Regionalschlüssel | offen, ohne Konto | je Quelle: meist CC0 oder CC BY 4.0, einige ohne Angabe |
| Mobilithek (AFIR, DATEX II) | dieselben Echtzeitdaten der Betreiber, aus denen die OCPDB liest (EnBW, Tesla, Eco-Movement, Wirelane, chargecloud, e-clearing.net, EWE u. a.) | Konto nötig | je Angebot |
| [Bundesnetzagentur, Ladesäulenregister](https://www.bundesnetzagentur.de/ladeinfrastruktur) | alle gemeldeten Ladepunkte ohne Status | offen (CSV, Webservice) | CC BY 4.0 |
| [transport.data.gouv.fr, IRVE](https://www.data.gouv.fr/datasets/685965d0ab901919e14a4a1b) | Frankreich: Ladepunkte und Status | offen | Licence Ouverte |

Stand 22.12.2026 liefern in der OCPDB 15 Quellen Echtzeit, zusammen rund 53 000 Standorte. Die Bundesnetzagentur-Daten dort haben
keinen Status. Quellen ohne Lizenzangabe (z. B. Eulektro, Midorion, PBW) bleiben draußen, bis die Lizenz geklärt ist.

## Abruf

Rücksicht auf den öffentlichen Dienst: Anfragen mit `offset` oder `limit` ab 500 drosselt er je Gerät (HTTP 429). Zwischen zwei
Anfragen liegen 5 s, zwischen zwei Seiten des Stamms 12 s (seit 28.12.2026). Bei 429 wartet die Phase bis zu 60 s; lehnt der Dienst eine
Seite zweimal ab, macht erst der nächste Lauf weiter.

- **Stamm** (Ladepunkt → Gemeinde, Leistungsklasse, Kennung): Standorte der Echtzeit-Quellen aus `/v1/locations`, einmal voll, danach
  nur geänderte (`modified_since`). Gemeinde aus dem Regionalschlüssel (`official_region_code`, 12 Stellen → AGS 8 Stellen).
  Die Kennung ist ein kurzer Hash aus `original_id` des Standorts und `original_uid` des Ladepunkts.
- **Lage** (stündlich): ein einziger Abruf aller Status als DATEX II (`/datex/v3.5/json/realtime?source_uids=…&limit=1000000`,
  rund 5 MB gepackt, 15 s, rund 150 000 Einträge). Zuordnung zum Stamm über die Kennung, sonst über die EVSE-ID. Frei = Bestand
  minus belegt minus gestört minus unbekannt; entfernte und geplante zählen nicht zum Bestand.
- **Schutz:** Deckt der Abruf weniger als die Hälfte des Bestands ab, wird nichts veröffentlicht.
- **Leistungsklassen:** AC (Normalladen), DC unter 150 kW, HPC ab 150 kW.

Den ganzen Bestand auf einmal liefert der DATEX-Export nicht (`/json/static` bricht nach 300 s ab), deshalb bleibt der Stamm bei
`/v1/locations`.

## Auswertung und Prognose

- Belegungsquote je Gemeinde und Klasse: belegt ÷ (frei + belegt); gestörte Ladepunkte gesondert.
- Prognose (seit 28.12.2026, `lib/pulse-laden-orte.js`): Verlauf aller Ladepunkte in Deutschland je Wochenstunde, dazu das übliche Niveau
  der Gemeinde und die Abweichung von jetzt, die von Stunde zu Stunde abklingt. Eigene Messungen der Gemeinde zählen mit, sobald es für
  die Wochenstunde genug gibt. Vorher brauchte jede Gemeinde für jede Wochenstunde eigene Werte, deshalb erschien die Prognose nirgends.
- Gemeinden ohne eigenes Profil (alle außer den 400 größten) rechnet die Seite selbst aus dem deutschen Ausblick (`outlookFrom`).
- Rückrechnung mit den Daten vom 22. bis 27.12.2026 (Prozentpunkte daneben, in Klammern „bleibt wie jetzt“): ab 150 kW +1 Std. 5,8 (6,2),
  +6 Std. 7,2 (12,8), +12 Std. 7,8 (17,4); Normalladen +1 Std. 1,83 (1,70), +6 Std. 3,4 (4,7). Für die nächste Stunde ist „wie jetzt“ beim
  Normalladen also etwas besser. Der Zeitraum liegt in den Feiertagen; mit normalen Wochen neu prüfen.

Nachgeschärft am 28.12.2026 abends: Live lag die Prognose eine Stunde voraus schlechter als „bleibt wie jetzt“ (7,3 gegen 5,2 Punkte).
Jetzt mischt `outlook` die Belegung von jetzt mit ein (`ORTE.keep`: nach einer Stunde 70 % bei AC und DC, 30 % ab 150 kW, danach rasch
weniger). Rückblick für Orte ab 60 Ladepunkten, +1 Std.: AC 1,39 statt 1,57 (wie jetzt 1,42), DC 2,19 statt 2,39 (2,28), HPC 3,66 statt 3,76
(4,01); ab +6 Std. unverändert. Der Vergleich in `treffer` hat eine Fassung (`CHECK.v`), Werte der alten Rechnung zählen nicht mehr mit.

## Eigener Sammler je Land

`scripts/energie.mjs` läuft seit 28.12.2026 in `.github/workflows/energie.yml` (Vorlage `scripts/energie-workflow.yml`) alle 30 Minuten, je
Land ein Auftrag, und veröffentlicht in eigene Branches mit einem Commit: `energie-de`, `energie-fr`. Weil GitHub Zeitpläne oft um Stunden
verschiebt, stößt der große Sammler ihn nach jedem Lauf mit an (`KETTE.neben`, `scripts/kette.mjs`). Der große Sammler überspringt seine
Phase `laden`, solange `energie-de/stand.json` höchstens 3 Stunden alt ist, und springt sonst wieder ein. Die Seite nimmt den Stand aus dem
eigenen Branch, sonst den aus `data` (`web/laden-data.js`).

| Land | Ladestationen | Register | Tankstellen |
| --- | --- | --- | --- |
| Deutschland | OCPDB (51.999 Standorte, 148.439 Ladepunkte) | Ladesäulenregister, wöchentlich geprüft (216.661 Ladepunkte) | keine offene Quelle für Sammelabfragen |
| Frankreich | IRVE dynamisch und statisch, transport.data.gouv.fr (124.018 mit Live-Meldung) | IRVE statisch (184.000) | `data.economie.gouv.fr`, 9.400 Tankstellen |

Weiteres Land: `matrix.land` im Workflow, Zweig in `scripts/energie.mjs`, Land in `ENERGIE_LANDS` (`web/laden-data.js`).

- Mehrere Aufträge gegen die OCPDB (etwa je Bundesland) sind bewusst nicht vorgesehen: Der Dienst begrenzt Massenabfragen je Gerät, ein
  Aufteilen würde diese Grenze umgehen. Ein Abruf liefert ohnehin alle Status.
- Gemeinde im deutschen Register aus Ortsname und Lage (`communeFinder`; Stichprobe an 6.052 Einrichtungen: 97 % gleich mit der OCPDB).
  In Frankreich fehlt der INSEE-Code bei 49.000 Ladepunkten; dort aus Adresse und Lage (`communeByPlace`, 85 % gleich).
- IRVE: „belegt“ älter als 2 Tage und „frei“ älter als 30 Tage gelten als unbekannt.

## Strecken, Fahrt und Ausbau

Rechnung in `lib/pulse-laden-plan.js`, Ansicht `web/laden-plan.js` (Teile „Strecke planen“ und „Ausbau“).

- **Strecken:** 47 Autobahn-Strecken in Deutschland, 37 in Frankreich (`data/laderouten.json`, `data/laderouten-FR.json`, einmal aus OSRM).
  Standorte ab 150 kW bis 2,5 km neben der Strecke; Lücke = längstes Stück ohne Standort mit mindestens 4 Ladepunkten.
- **Fahrt:** Route vom OSRM-Demoserver, Auswahl der Stopps nach Gesamtzeit aus Laden, Umweg, Halt (5 Min.) und erwarteter Wartezeit
  (Anteil der Zeit, in der alles belegt ist, mal 20 Min.). Laden bis 80 %, Ankunft mit mindestens 10 %. Höhe, Wetter und Verbrauch des Autos
  stecken nur in der eingegebenen Reichweite. Die Fahrtrichtung einer Raststätte ist nicht bekannt.
- **Belegung je Standort:** Ausblick des Landes, eigenes Niveau (`siteLevels`, geschrumpft) und Abweichung von jetzt.
  „Alles belegt“ aus r^(n^0,55), angepasst an 5.900 Standorte vom 28.12.2026; die Näherung beruht auf einem einzigen Zeitpunkt.
- **Ausbau:** je Gemeinde und Klasse das Größere aus Abstand zum Median gleich großer Gemeinden und Mehrbedarf, damit die Spitzenstunde auf
  40 % (AC 50 %) sinkt. Die Zielwerte sind Annahmen, keine amtlichen Vorgaben. Zubau aus den Inbetriebnahmen des Registers.

## Störungen

Seit 30.12.2026 (`lib/pulse-laden-stoer.js`): Viele Gemeinden haben dauerhaft viele gestörte Ladepunkte (31 von 668 Gemeinden ab 40 Ladepunkten bei
mindestens 15 %). Gemeldet wird deshalb nur ein Anstieg gegenüber dem Üblichen der Gemeinde (Mittel je Stunde, rund drei Tage): mindestens 40
Ladepunkte, 10 gestörte, 15 % und 10 Punkte über dem Üblichen, frühestens nach 24 Stunden Beobachtung. Die Störung endet unter Üblich + 5 Punkte;
dauert sie an, wird sie in etwa zwei Wochen zum Üblichen. Ergebnis in `laden/lage.json` (`stoer`), Kasten in der Ansicht „Laden“, einmalige Meldung
im Feed der Gemeinde (Thema `laden`, nur Gemeinden mit Sharing-Feed) und im Alarm-Protokoll. Zustand: `laden/stoer.json.gz`.

## Tankstellen

Frankreich: `lib/pulse-tanken.js`, `scripts/energie/tanken-fr.mjs`, Ansicht `web/tanken.js` (nur mit `?land=FR#laden`). Prognose des
Mittelpreises für 14 Tage: gedämpfte Fortsetzung der mittleren Tagesveränderung. Rückblick März bis Dezember 2026, mittlerer Fehler in Cent
(in Klammern „Preis bleibt“): Diesel +1 Tag 0,73 (0,88), +3 Tage 1,9 (2,4), +7 Tage 3,9 (4,9); E10 +7 Tage 2,1 (2,8).

Deutschland: Die Preise der Markttransparenzstelle gibt es frei nur über Tankerkönig. Dessen Bedingungen verbieten Sammel- und
Dauerabfragen und die Weitergabe, neue Schlüssel gibt es derzeit nicht. Ohne Vereinbarung bleibt Deutschland ohne Tankstellen.

## Stand

Gebaut am 22.12.2026:

- Sammler-Phase `laden` (`scripts/collect/32-laden.mjs`, Rechenkern `lib/pulse-laden.js`, Test `test/laden.test.mjs`): einmal je
  Stunde, nur Deutschland. Solange der Stamm aufgebaut wird, nutzt ein Lauf bis zu 4 Minuten nur dafür und veröffentlicht keine
  neue Lage (dann geht es schon nach 15 Minuten weiter statt nach einer Stunde); danach täglich nur Änderungen (höchstens 60 s). Die Lage braucht rund 30 s. Gelesen wird in Seiten zu 5.000 Standorten
  (seit 24.12.2026; mit Seiten zu 1.000 schaffte ein Lauf in Actions nur 4 Seiten, also 4.000 Standorte).
- Am 24.12.2026 auf den Sammelabruf umgestellt: Das Blättern durch `/v1/evses` (23 Seiten) scheiterte regelmäßig an der Drosselung,
  die Zahlen blieben stundenlang alt. Ein eigener Workflow (früher LD-9) ist damit nicht nötig.
- Die Seite zeigt eine Lage nur, wenn sie höchstens 6 Stunden alt ist.
- Dateien im Branch `data`: `laden/lage.json` (Datenvertrag `laden` 1.1, siehe [Datenformate](datenformate.md#laden)),
  `laden/stamm.json.gz` und `laden/profil.json.gz` (Zwischenstände).
- Profil je Wochenstunde für die 400 Gemeinden mit den meisten Ladepunkten, Prognose der nächsten 12 Stunden, sobald eine
  Wochenstunde mindestens zwei Messungen hat (nach einer Woche, belastbar nach etwa zwei).
- Treffer der Prognose (24.12.2026): für die 100 Gemeinden mit den meisten Ladepunkten werden die Vorhersagen für +1 und +6 Stunden
  gemerkt und beim Erreichen der Stunde mit der Messung verglichen (`checkForecast`). Ab 100 Vergleichen steht in `laden/lage.json`
  (`treffer`, Datenvertrag 1.1) der mittlere Abstand, daneben derselbe Abstand bei „wie jetzt“; Meine Stadt nennt den 1-Stunden-Wert.
- Meine Stadt: Kasten „Ladepunkte jetzt“ mit Belegung je Klasse, gestörten Ladepunkten, Prognose der nächsten 6 Stunden und
  Namensnennung (`web/stadt-laden.js`). Läuft ohne neuen Workflow im bestehenden Sammler.

Gebaut am 28.12.2026 (LD-1, LD-4 erster Teil):

- Ansicht „Laden“ (`web/laden.js`, `#laden`): eigene Ortswahl über alle Gemeinden mit Meldung, Karte der Standorte (frei, belegt, gestört,
  ohne Meldung; Form und Farbe), Filter nach Art und „nur mit freiem Ladepunkt“, Prognose der nächsten 12 Stunden, Liste der freien
  Ladestationen mit Route, Betreiber. Deutschlandweit: Karte je Gemeinde, Städte im Vergleich, die 60 größten Betreiber.
- Stamm in Version 3 mit Standorten (Lage, Adresse, Betreiber). Solange er neu eingelesen wird, bleibt die Lage je Gemeinde aktuell.
- Neue Dateien: `laden/orte/<Land>.json` (Standorte mit Stand jetzt, je Bundesland) und `laden/gemeinden.json` (Name und Mittelpunkt);
  `laden/lage.json` trägt zusätzlich den deutschen Ausblick (`prog.DE`) und `betreiber` (Datenvertrag 1.2).

Offen (Backlog):

- LD-3 (Treffer seit 24.12.2026 gebaut, siehe oben) Feiertage und Ferien als Tagtyp, Kälte als Einfluss.
- LD-4 (Belegung je Betreiber und Standort seit 28.12.2026, Alarm „viele gestört“ seit 30.12.2026) Wochenbericht und Alarm „Ladepark voll“.
- LD-5 (Frankreich seit 28.12.2026) weitere Länder über ihren nationalen Zugangspunkt.
- LD-6 Quellen ohne Lizenzangabe (Eulektro, Midorion, PBW, Heilbronn Neckarbogen, Albwerk, OpenData Swiss) klären; die Anfrage
  schickt Felix.
- LD-7 `laden/lage.json` je Bundesland teilen, wenn die Datei über 300 KB wächst (Probelauf: 190 KB für 4 758 Gemeinden).
- LD-8 (seit 30.12.2026 gebaut, `web/laden-map.js`) Ladestationen als zuschaltbare Ebene auf der Live-Karte und in der Disposition, je Gebiet
  (Deutschland und Frankreich); noch ohne Auswahl nach Ladefahrt einzelner Fahrzeuge.
- LD-10 Vektorkacheln der OCPDB (`/tiles/{z}/{x}/{y}.mvt`, Zählung je Standort: frei, belegt, unbekannt) als leichterer Abruf prüfen.
