# ÖPNV (16.11.2026)

Ansicht Heute › ÖPNV (`#oepnv`, `web/oepnv.js`; Kurzlinks `#nahverkehr`, `#verspaetung`, `#transit`). Busse und Bahnen in den Gemeinden mit Sharing-Flotte: Live-Karte, Pünktlichkeit je Tag und Stunde, Stationen mit den meisten Störungen, Wirkung von Störungen auf die Sharing-Nachfrage und Vorschläge für Sharing-Stationen. Formate: [Datenformate](datenformate.md) (Familie `oepnv`).

## Quelle und Lizenz

- Länder (`?land=…`): nur mit offenem Echtzeit-Feed ohne Anmeldung (`OEPNV_LAND` in `lib/pulse-land.js`: Norwegen, Niederlande, Finnland, Spanien; seit 1.12.2026 Frankreich mit einzelnen Netzen: TBM Bordeaux und Fil Bleu Tours aus transport.data.gouv.fr, Licence Ouverte etalab-2.0). Ein Land ohne landesweiten Strom bekommt eine Liste von Netzen (`feeds`, Umgebung `OEPNV_FEEDS`); die Phase `oepnv` rechnet je Netz mit eigenen Zwischenständen (`haltestellen-<id>.json.gz`, `oepnv-netz-<id>.json.gz`), `index.json` sammelt die Städte aller Netze (`feeds`, Quellen und Lizenzen zusammen). Statische Feeds ohne Größe im Kopf oder ohne Teilabruf (Mecatran, Umleitungen von data.gouv.fr) lädt sie für Netze mit id am Stück bis 80 MB (`OEPNV.fullMax`); Deutschland bleibt beim Teilabruf. Test: `test/oepnv-multi.test.mjs`. Den Fahrplan der Live-Karte bauten die Länder anfangs nicht (stop_times zu groß für die Frist). Seit 2.12.2026 zuerst Norwegen: Entur liefert alle Halte nur mit Verspätung und ohne Uhrzeit, ohne Fahrplan blieb Norwegen seit 28.11. ganz leer (2.12.: 202.534 Halte, keiner mit Zeit); der Bau dauerte 10,6 s für 9,4 Mio. Halte (146.255 Fahrten an Stationen mit Flotte), danach 130.693 Halte mit Zeit aus Fahrplan und Verspätung in 55 Gemeinden. Seit dem Abend desselben Tags baut jedes Land mit ÖPNV den Fahrplan (Niederlande, Finnland, Spanien, beide Netze in Frankreich; `plan: false` in `OEPNV_LAND` schaltet ihn für ein Land ab): Fahrzeuge nach Fahrplan ohne Echtzeit auf der Karte und Wege aus dem Fahrplan. In allen anderen Ländern sagt die Ansicht seit 30.11.2026, dass es dort keine ÖPNV-Auswertung gibt, statt „Die Liste füllt sich mit dem nächsten Lauf“.
- Echtzeit: freier GTFS-Realtime-Strom von gtfs.de (`realtime-free.pb`, DELFI e. V. u. a., CC BY-SA 4.0), ein Abruf je Sammler-Lauf (Phase `oepnv`, `scripts/collect/13-oepnv.mjs`). Der Abruf ist derselbe wie für die Störungsmerkmale der [Prognose](prognose.md); es kommt kein zweiter dazu.
- Haltestellen und Linien: `stops.txt` und `routes.txt` aus dem Deutschland-Fahrplan von gtfs.de (CC BY 4.0), per Bereichsabruf aus dem Zip, neu nur bei geändertem Fahrplan.
- Kennungen (`route_id`, `service_id`, `trip_id`, `stop_id`) werden seit 12.12.2026 (R-1) am Rand von Leerzeichen befreit (`idt` in `lib/pulse-oepnv-plan.js`, `routeIndex`, `tripTable`). Anlass: Spanien (Renfe Cercanías) – beim Neubau am 12.12. 03:12 UTC fanden alle 60.385 Fahrten mit aktivem Dienst keine Linie (`plan.tabelle` = 195 Dienste, 132.260 Zeilen trips.txt, 71.834 ohne aktiven Dienst, 60.385 ohne Linie, 0 Fahrten), darum auch keine Liniennamen in der Echtzeit. Vermutete Ursache: aufgefüllte Felder. Findet beim Neubau mehr als die Hälfte der Fahrten keine Linie, schreibt der Lauf „ÖPNV-Fahrplan-Prüfung: … z. B. route_id "…" gegen ["…"]“ ins Protokoll.
- Fahrplan der Live-Karte (seit 20.11.2026): `trips.txt`, `calendar.txt`, `calendar_dates.txt` und `stop_times.txt` aus demselben Zip, siehe [Fahrplan auf der Live-Karte](#fahrplan-auf-der-live-karte).
- Die Dateien unter `oepnv/` sind aus dem Strom abgeleitet und stehen deshalb unter CC BY-SA 4.0, abweichend vom übrigen Datenstand. Jede Datei trägt `license` und `attribution`.
- Keine Fahrgastzahlen, keine Ortung. Fahrten ohne Echtzeit fehlen im Strom und damit in Pünktlichkeit, Stationen, Linien und Wirkung; die Live-Karte zeigt sie seit 20.11.2026 nach Fahrplan.

## Zählung (`lib/pulse-oepnv-netz.js`)

- Haltestellen mit gleicher `parent_station` bilden eine Station; fehlt sie, zählen die ersten drei Teile der DELFI-Kennung (`de:08111:6115:1:2` → `de:08111:6115`). Gezählt wird je Station und je Gemeinde (Punkt-in-Polygon gegen VG250).
- Ein Halt zählt als verspätet ab 5 Minuten, als ausgefallen bei `SKIPPED` oder ausgefallener Fahrt. Jeder Halt zählt einmal je 6-Stunden-Block, auch wenn mehrere Läufe ihn sehen.
- Summen je Station altern mit 7 Tagen Halbwertszeit (`NETZ.halfLifeDays`); `days` in der Datei ist die gewichtete Zahl der Tage, Halte je Tag = `halte ÷ days`. Veröffentlicht werden je Gemeinde höchstens 300 Stationen nach Halten.
- Stunden: 24 Ortsstunden je Tag über 8 Tage. Gestört heißt ab 20 Halten mit Echtzeit mindestens 15 % ausgefallen oder 30 % verspätet (gleiche Regel wie die Störungsmerkmale der Prognose).

## Live-Karte (`lib/pulse-oepnv-karte.js`)

- Der Strom enthält Haltezeiten, keine Fahrzeugpositionen. Der Sammler schreibt je Fahrt die Stationen der nächsten 70 Minuten mit Ankunftszeit inklusive Verspätung (`oepnv/live/<AGS>.json`, höchstens 1.500 Fahrten je Gemeinde, 24 Punkte je Fahrt).
- Die Seite setzt das Fahrzeug zwischen zwei Stationen gleichmäßig auf den Streckenverlauf, wo er bekannt ist (`positionAlong` in `lib/pulse-oepnv-wege.js`, Anteil der Zeit = Anteil der Länge); ohne Verlauf steht es an der näheren der beiden Stationen (seit 18.11.2026, vorher quer auf der Luftlinie), und rechnet die Lage jede Sekunde neu (bei „Bewegung reduzieren“ alle 15 Sekunden, bei verdecktem Fenster gar nicht). Jede Minute fragt sie nach einer neueren Meldung; der Sammler liefert etwa alle 20 Minuten eine.
- Fahrzeuge sind Schildchen mit dem Liniennamen (`web/oepnv-karte.js`), Rand nach Verspätung am nächsten Halt: pünktlich, ab 2 Minuten, ab 5 Minuten, ohne Angabe. Unter Zoomstufe 13 werden daraus Punkte, ab Zoomstufe 15 steht das Ziel mit auf dem Schildchen. Darüberfahren zeigt Linie, Ziel, nächsten Halt mit Uhrzeit und Verspätung; Klick listet die nächsten bis zu 10 Halte mit Uhrzeit (Verspätung eingerechnet). Ziel und Haltenamen seit Format 1.6 (17.11.2026): `ziel` je Fahrt aus `trip_headsign` des Fahrplans (Fahrtentabelle `LINIEN` Version 2, `OEPNV.version` 3 erzwingt den Neubau), sonst der Name der letzten Station im Strom; `halte` je Fahrt verweist auf `names`, die Namensliste der Datei.
- Verkehrsmittel (`modeClass`, seit Format 1.2) aus `route_type` und Linienname: Bus, Straßenbahn, U- und Stadtbahn, S-Bahn, Regionalbahn, Fernverkehr; je Verkehrsmittel ein Schalter.
- Linienwege (`segmentsOf`): jede Verbindung Station → Station aus den Fahrzeugwegen der letzten Meldung, Farbe nach Verkehrsmittel. Es sind nur die Abschnitte, die in den nächsten 70 Minuten befahren werden. Gezeichnet wird ein Abschnitt nur im Streckenverlauf; Luftlinien von Halt zu Halt ergaben ein unlesbares Strichgewirr (seit 17.11.2026 nicht mehr). Ohne Verlauf zeigt die Karte nur Fahrzeuge (an der näheren Station) und Stationen.
- Streckenverläufe (seit 17.11.2026, `wege/<AGS>.json`): Der freie Fahrplan von gtfs.de hat keine `shapes.txt` (Mobility Database, Feed nv_free ohne „Shapes“). Der Geo-Lauf (Teil `wege`, `scripts/geo/wege.mjs`, `lib/pulse-geo-wege.js`, monatlich) nimmt jede Verbindung Station → Station, die am Stichtag im Fahrplan vorkommt (Stationen wie die Live-Datei aus `oepnv/haltestellen.json.gz`), und legt den kürzesten Weg im OpenStreetMap-Netz ab: Bahnen auf Gleisen (`railway` rail, light_rail, subway, tram, narrow_gauge; ohne Abstell- und Rangiergleise, in Kacheln von 0,5° × 0,75°, die sich benachbarte Städte teilen), Busse auf Straßen mit Einbahnregeln (Busse frei bei `oneway:bus=no`, Busspuren dabei). Für Busse zählt die Straßenart (`costOf`, `ROAD_COST`): Länge × 1 auf Bundes-, Haupt- und Nebenstraßen, × 1,1 Kreisstraßen, × 1,25 sonstige, × 1,4 Wohnstraßen, × 2 Erschließungswege, × 2,5 verkehrsberuhigt, × 0,8 Busstraßen und für Busse ausgewiesene Wege, × 0,9 Straßen mit Busspur; so folgt der Weg der Hauptstraße statt einer kürzeren Abkürzung durchs Wohngebiet. Die Station hängt an allen Netzknoten bis 300 m (Gleis) bzw. 120 m (Straße), damit große Bahnhöfe das richtige Gleis finden. Ein Weg gilt nur bis 2,5 × Luftlinie + 3 km; vereinfacht auf 8 m (Gleis) bzw. 4 m (Straße). Für alle Städte ab 100 Sharing-Fahrzeugen (seit 19.11.2026, 99 Städte; vorher die 30 größten, Tübingen auf Platz 42 fehlte), Straßennetz Stadt + 6 km (bis 18.11.2026: 2 km; Linien wie die 92 nach Leonberg fehlten), Gleisnetz Stadt + 25 km und Verbindungen bis 130 km. Das Netz kommt seit 18.11.2026 aus den Landesextrakten von Geofabrik (`.osm.pbf` je Land, das ein Ausschnitt berührt; `scripts/geo/wege-osm.mjs`, Ausschneiden mit pyosmium in `scripts/geo/osm-extract.py`, Ausgabe im Format einer Overpass-Antwort): Der öffentliche Overpass-Server war am 18.11.2026 voll ausgelastet und lieferte in 3 Stunden für keine Stadt ein Netz. Antwortet Geofabrik nicht (19.11.2026: ECONNREFUSED), lädt der Lauf das Land von openstreetmap.fr. Overpass bleibt Rückfall, wenn das Ausschneiden scheitert, und Quelle der Tests (`GEO_OVERPASS`); scheitern dort die ersten zwei Städte, bricht der Teil ab, statt stundenlang zu warten. Liefert der Teil für keine Stadt einen Verlauf, endet der Workflow rot statt „ok“. Verbindungen unter 100 m liegen gerade im Datensatz. Lässt die Echtzeit Halte aus (Abschnitt Feuerbach → Zuffenhausen), setzt die Karte den Verlauf aus bekannten Abschnitten über höchstens 8 Stationen zusammen (Schiene seit 20.11.2026 über bis zu 40: Bahnen meldet der Strom oft nur mit erstem und letztem Halt, Karlsruhe 20.11. abends 0 von 32 Straßenbahn-Abschnitten mit Verlauf), wenn der Umweg höchstens 1,5 × Luftlinie + 300 m ist (`CHAIN` in `lib/pulse-oepnv-wege.js`; Stuttgart 18.11. 23:16: 79 % → 85 % der Abschnitte mit Verlauf). Die Statuszeile unter der Karte nennt den Anteil der Abschnitte im Streckenverlauf; der Rest wird nicht gezeichnet (Städte ohne Lauf, Verbindungen über ausgefallene Halte, neue Stationen seit dem Stichtag).
- Ausfälle (seit 17.11.2026, Format 1.5) getrennt von Verspätungen, eigene Farbe und eigene Form: ausgefallener Halt einer fahrenden Fahrt als × an der Station (`ausgefallene_halte` je Fahrt, zwischen erstem und letztem Punkt des Wegs), Fahrten mit ausgefallenen Halten mit Ring ums Schildchen, ganz ausgefallene Fahrten (`ausfall`) gestrichelt auf ihrem Weg, wenn der Strom eine Zeit im Fenster von 30 Minuten zurück bis 70 Minuten voraus nennt. Bei gtfs.de nennen die meisten abgesagten Fahrten nur Fahrt und Betriebstag; sie stehen gezählt je Linie unter der Karte. Stationen mit Störung: Ring in der Ausfall-Farbe, wenn mindestens 15 % der Halte ausgefallen sind, sonst in der Farbe „ab 5 Minuten verspätet“. Schalter „Ausfälle zeigen“.
- Farben der Verspätung (seit 16.12.2026, Runde AM, `DELAY` und `PT_CANCEL` in `web/tokens.js`): pünktlich Petrol, 2–5 Min. Gelb, ab 5 Min.
  Rot, Ausfall Violett, ohne Echtzeit Grau; geprüft auf Farbsehschwäche (alle Paare, `test/palette.test.mjs`). Ab 2 Min. steht die Verspätung
  zusätzlich als Zahl im Schild („S8 +7“), damit die Stufe nicht an der Farbe allein hängt.
- Sharing-Fahrzeuge lassen sich einblenden (`ops-input/fleet/<AGS>.json`).
- Geschäftsgebiet (seit 19.11.2026, `lib/pulse-oepnv-gebiet.js`, Feld `gebiet` in `oepnv/<AGS>.json`): Als Bedarf an Sharing-Fahrzeugen zählen nur Haltestellen im Gebiet der Anbieter: „Jetzt gestört“ (Haltestellen außerhalb stehen in der Liste, ohne Bedarfshinweis), Stationsvorschläge und Ziele an gestörten Stationen in der Disposition. Karte, Suche und übrige Listen zeigen alle Haltestellen der Gemeinde. Gemessen: Zellen (≈ 280 × 250 m), in denen in den letzten 7 Tagen ein verfügbares Fahrzeug stand (`cells/<Tag>/<Land>.json`, Feld `present`), plus eine Zelle Rand; einmal je Tag gelesen. Tübingen 19.11.: 192 von 224 Stationen innen, außen Kilchberg, Pfrondorf, Hirschau, Unterjesingen, Hagelloch, Weilheim, Bebenhausen. Unter 10 bedienten Zellen gilt kein Gebiet. Die Störungskorrektur der Prognose nutzt weiter die Lage der ganzen Gemeinde.
- Grenzen: echtes Tempo ist unbekannt (gleichmäßig zwischen zwei Stationen); der Streckenverlauf ist der günstigste Weg im Netz (Gleise nach Länge, Straßen nach Länge und Straßenart), nicht die gefahrene Route (Umleitungen, Schleifen und Wenden fehlen); ohne Verlauf springt das Fahrzeug von Station zu Station, die Linie dazu fehlt. Nach dem Ende der 70 Minuten ohne neuen Lauf sagt die Karte das und zeigt keine Fahrzeuge mehr.
- Verworfen: Fahrzeugpositionen von Transitous (nur für nicht-kommerzielle Open-Source-Projekte freigegeben).

## Fahrplan auf der Live-Karte

`lib/pulse-oepnv-plan.js`, Phase `oepnv`, seit 20.11.2026.

- Anlass: Der Strom von gtfs.de enthält nicht alle Fahrten. In Tübingen waren es am 20.11.2026 rund 15.000 Halte gegen 21.844 Abfahrten im Fahrplan (68 %), die Linien 6 und 11 fehlten ganz. Viele Fahrten meldet der Strom nur mit zwei oder drei Halten. gtfs.de selbst nennt den Busverkehr bei NVBW und VRR teilweise unvollständig.
- Tabelle: Der Sammler liest `stop_times.txt` (rund 37 Mio. Zeilen) zeilenweise aus dem Zip, ohne den Eintrag ganz in den Speicher zu laden. Er behält nur Halte an Stationen in Gemeinden mit Flotte, und zwar von Fahrten, deren Dienst in den 14 Tagen ab gestern fährt.
  - Gleiche Stationsfolge mit gleichen Fahrzeiten bildet ein Muster, das sich viele Fahrten teilen.
  - Die Tabelle liegt nur im Zwischenspeicher des Sammlers (`oepnv-fahrplan.bin.gz`, Stand in `oepnv-fahrplan.json`), nicht im Datenstand.
  - Neu gebaut wird sie mit dem Stationsindex: bei neuem Fahrplan, bei neuer Gemeinde mit Flotte, oder wenn weniger als 3 Tage übrig sind. Nach einem Fehlschlag frühestens nach 20 Stunden wieder. `OEPNV_PLAN=0` schaltet sie ab.
- Fahrten im Strom: Sie bekommen den ganzen Weg aus dem Fahrplan.
  - Die Zuordnung läuft über dieselbe `trip_id` (gtfs.de: Strom und Fahrplan passen zusammen), den Betriebstag aus `start_date`, sonst den Tag, dessen Zeiten zu den gemeldeten Halten passen.
  - Gemeldete Halte behalten ihre Zeit. Alle anderen bekommen den Fahrplan plus die Verspätung des letzten gemeldeten Halts davor, vor dem ersten gemeldeten Halt dessen Verspätung.
  - Ausgefallene Halte bleiben ausgefallen.
  - Liegt eine Meldung mehr als eine Stunde neben dem Fahrplan, bleibt es beim Weg aus dem Strom.
- Fahrten ohne Echtzeit: Sie stehen mit `quelle` = `fahrplan` in der Live-Datei (Format 1.9), ohne Verspätung und hinter den Fahrten mit Echtzeit (zusammen höchstens 1.500 je Gemeinde). Doppelt erscheint nichts:
  - Gleiche Fahrt am selben Betriebstag im Strom, auch abgesagt: kein Eintrag nach Fahrplan.
  - Für Fahrten im Strom mit fremder `trip_id` zählt dieselbe Linie an derselben Station zur selben Plan-Minute (± 2 Minuten).
- Karte: Fahrten nach Fahrplan haben ein gestricheltes Schildchen (Legende „nach Fahrplan, ohne Echtzeit“). Der Schalter „Fahrten ohne Echtzeit zeigen“ blendet sie aus. Tooltip, Klick und Abfahrtstafel sagen „nach Fahrplan“. Die Statuszeile nennt, wie viele der Fahrzeuge nach Fahrplan fahren.
- Zählungen: Pünktlichkeit, Stationen, Linien und Wirkung zählen weiter nur Halte mit Echtzeit. `oepnv/index.json` trennt `fahrzeuge` (im Strom) von `fahrzeuge_fahrplan`; `plan` nennt Stand und Zahl der Fahrten.

## Jetzt gestört (`recentCounter`, `hotspots`, `hotspotHints`)

- Je Lauf: Stationen mit mindestens 8 Halten mit Echtzeit in den letzten 2 Stunden, von denen mindestens 30 % ausgefallen oder verspätet oder 15 % ausgefallen sind (`jetzt` in `oepnv/<AGS>.json`, seit Format 1.3, höchstens 40 je Gemeinde).
- Die Seite zählt die verfügbaren Sharing-Fahrzeuge im Umkreis von 300 m (`ops-input/fleet/<AGS>.json`) und sortiert: kein Fahrzeug, höchstens zwei, genug vor Ort. Auf der Karte ein Kreis je Station, kräftig, wenn kein Fahrzeug in der Nähe steht.
- Ein Hinweis für die Disposition, keine Prognose: wie stark Störungen die Nachfrage einer Stadt heben, steht unter Wirkung auf Sharing und ist nur in einzelnen Städten belegt.
- Darunter (seit 16.11.2026 abends) die Prognose bei dieser Störung: Störungskorrektur der Prognose für die Stadt, in Prozent und Fahrtbeginnen für die nächsten 3 Stunden, aus `forecast/dispo.json` `corrections`. Solange sie in der Probe ist, steht dabei, dass sie noch nicht eingerechnet ist, mit Lernzeit oder bewerteten Tagen; Freigabe wie in [Prognose](prognose.md).

## Linien (`lib/pulse-oepnv-linien.js`)

- Der Strom nennt je Fahrt nur `trip_id`. Die Linie kommt aus `trips.txt` des Fahrplans: bei jedem neuen Fahrplan baut der Sammler eine Tabelle Fahrt → Linie (zwei 32-Bit-Hashes je Fahrt, 12 Bytes je Fahrt) und legt sie im Zwischenspeicher ab (`TRACK_DIR/oepnv-fahrten.bin.gz`), nicht im Datenstand. Scheitert der Abruf, bleiben Fahrzeuge ohne Liniennamen bis zum nächsten Fahrplan.
- Zählung je Linie wie je Station (Schlüssel Gemeinde, Art, Linienname; 6-Stunden-Blöcke, 7 Tage Halbwertszeit), nur Halte im Stadtgebiet. Veröffentlicht werden je Gemeinde 80 Linien (`lines` in `oepnv/<AGS>.json`). Linien gleichen Namens verschiedener Betreiber fallen zusammen.
- Die Ansicht zeigt die 15 Linien mit dem höchsten Anteil ausgefallener und verspäteter Halte ab 40 Halten.

## Tagesgang und Nachtnetz-Lücke (`dayProfile`)

- Mittel je Ortsstunde über die vollen Tage im 8-Tage-Fenster: ÖPNV-Halte mit Echtzeit gegen Sharing-Fahrtbeginne (`forecast/series.json`).
- Lücke: ÖPNV unter 25 % seines Tageshöchstwerts und mindestens 3 Sharing-Fahrtbeginne in der Stunde. Die Ansicht nennt die Stunden und den Anteil der Sharing-Fahrten darin.
- Halte ohne Echtzeit fehlen; in Städten mit wenig Echtzeit wirkt der ÖPNV dünner, als er ist.

## Alarm „Nachfrage weicht ab“ (`lib/pulse-alarme.js` `DEMAND`, seit 1.12.2026)

- Fahrtbeginne einer Gemeinde heute bisher gegen den Plan der Prognose (`forecast/series.json`, nur volle Stunden mit beiden Werten, nur bei aktiver Prognose): ab ±40 % bei mindestens 300 geplanten Fahrtbeginnen und 6 Stunden ein Eintrag im Atom-Feed `feeds/<AGS>-demand.xml` (und `feeds/<AGS>.xml`), höchstens einer je Gemeinde und Tag. Darüber: „Fahrzeuge werden knapp“ (Veranstaltung, ÖPNV-Ausfall, Wetter); darunter: Quelle, Unwetter, Sperrung prüfen.
- Rückblick 24.–30.11.2026: Essen und Dortmund lagen jeden Tag 35–48 % unter Plan – nicht die Nachfrage, sondern die Prognose: Lime (Quelle MOBIDROM seit 17.11. ausgefallen) stand mit dem zuletzt beobachteten Bestand weiter im Plan. Seit 1.12.2026 plant die Prognose Gruppen ohne Fahrzeug seit mehr als 2 Tagen nicht mehr (`EXPOSURE.maxGap`). Die übrigen Städte lagen in der Woche höchstens 37 % daneben (Frankfurt 29.11. mit der Fahrt-Spitze von Lime).

## Alarm „ÖPNV gestört“ (`lib/pulse-alarme.js`)

- Thema `oepnv` in den Alarmen und Feeds je Gemeinde: Die letzte volle Stunde wechselt auf stark gestört, das heißt mindestens 15 % der Halte ausgefallen oder 50 % verspätet (`PT_ALARM`; strenger als das Kennzeichen „gestört“, weil im Feierabendverkehr des 16.11. 13 Großstädte in einem Lauf bei 30 bis 44 % verspätet lagen). Nur Gemeinden ab 100 Fahrzeugen und 150 Halten mit Echtzeit in der Stunde (mit 20 Fahrzeugen ohne Halte-Grenze kamen am 16.11. in drei Stunden 42 Alarme, 34 aus Kleinstädten), höchstens ein Alarm je Gemeinde in 6 Stunden, der erste Lauf meldet nichts.
- Der Text nennt Stunde, Anteile und die verfügbaren Sharing-Fahrzeuge im Stadtgebiet; Push über ntfy wie bei den anderen Themen.
- Datenlücke ist keine Störung (seit 14.12.2026, W-2, `PT_GAP` in `lib/pulse-oepnv.js`): Hat eine Stunde weniger als 30 % der Echtzeit-Halte derselben
  Stunde eine Woche vorher (ab 300 Halten), ist der Rest keine Stichprobe des Netzes. Am 13.12. um 6 Uhr meldete der Alarm „ÖPNV in Hamburg gestört
  (58 % verspätet)“ aus 170 Halten, fast nur verspäteten Zügen, weil der HVV in den Daten fehlte. Solche Stunden bekommen kein Kennzeichen `pt`/`ptg`
  (die Zahlen bleiben stehen) und keinen Alarm. Damit fließen sie weder in die Störungswirkung noch in die Prognose-Merkmale noch in das Lernen.
  Protokollzeile „ÖPNV: n Stunden mit Datenlücke nicht als gestört gezählt“.

## Geschäftsgebiet in den Rechnungen (27.11.2026)

- Seit 19.11. zählen in „Jetzt gestört“, den Stationsvorschlägen und der Disposition nur Haltestellen im Geschäftsgebiet. Seit 27.11. auch im Alarm „ÖPNV gestört“, in „Was Störungen mit Sharing machen“ (samt gelernter Störungskorrektur) und in den ÖPNV-Merkmalen der Sharing-Prognose (`ptOut`, `ptRisk`): Zählung `ptNg`/`ptSkipg`/`ptLateg`/`ptg` je Gemeinde-Stunde, Einzelheiten in [Prognose](prognose.md).
- Angezeigt werden weiter alle Haltestellen. Gestörte Stationen draußen sind auf der Karte grau, in der Liste „Stationen mit den meisten Störungen“ steht „außerhalb Geschäftsgebiet“, die CSV hat die Spalte `im_geschaeftsgebiet` (1/0, leer ohne gemessenes Gebiet).

## ÖPNV-Prognose (`lib/pulse-oepnv-prog.js`, Tafel `#pt-prog`)

- Rechnung: siehe [Prognose](prognose.md) (PTP v 2: gleiche Stunde an Tagen desselben Typs der letzten drei Wochen, Ausfälle zur Hälfte vom Vortag). Sie steht je Gemeinde in `oepnv/<AGS>.json` `prognose`.
- PTP v 3 (27.11.2026), alle drei Teile im Rückblick 13.–27.11. geprüft (285 Städte mit mindestens 5 Tagen, mittlere Abweichung der verspäteten Halte in Prozentpunkten):
  - **Tagtyp mit Kalender:** Feiertage des Landes und Heiligabend rechnen wie Sonntag, Silvester wie Samstag, Schulferien-Werktage als eigener Typ (ohne Ferientag im Fenster wie Werktag); Kalender `calendar.json` wie bei der Sharing-Prognose, Land aus der Gemeindekennzahl (`typeOfFor`). Am 18.11. (Bayern Ferientag, Sachsen Buß- und Bettag) 5,87 → 5,58.
  - **Lage aller Städte:** Die Tagesprognose ist ein Mittel über Tage und liegt darum über dem typischen Wert; verschoben wird um den Median der Reste aller Städte der letzten 7 Tage (zuletzt −1,25), bei Regen (Bright Sky, `weather/<Tag>.json`, ab dem Abruf Vorhersage) um +1,92 mehr. Gelernt je Prüftag nur aus den Tagen davor (`learnAdj`), daher ehrlich in `eval` enthalten: 5,43 → 5,30. Veranstaltungen, Volksfeste, Heimspiele (+0,01) und Unwetterwarnungen (0) halfen nicht und sind nicht eingebaut.
  - **Tageskorrektur:** Die nächsten Stunden schärft die Abweichung der letzten vollen Stunde nach, je Stunde Abstand halb so stark (`nowBeta` 0,5): 2 Stunden voraus (erste Zeile von `next`) 5,17 → 5,08, Ausfälle 0,70 → 0,65. Rückblick dazu in `eval.nowcast`, Lage in `eval.adj`; beides nennt die Tafel unter dem Diagramm.
  - Ebenfalls geprüft (27.11. nachts), ohne Nutzen und darum nicht eingebaut: Lage je Land (5,383 statt 5,379) oder je Stadt (geschrumpft 5,365, roh 5,481) statt aller Städte; Lage für Ausfälle (0,774 vorher wie nachher).
  - `ptRisk` für die Sharing-Prognose bleibt die reine Tagesprognose (mit Kalender, ohne Lage und Tageskorrektur), damit das Merkmal über die Tage gleich bleibt.
- Tafel (seit 26.11.2026 abends, direkt unter „Jetzt gestört“): zuerst das Urteil aus der Selbstprüfung der letzten 7 Tage (`eval`: Abweichung in Prozentpunkten gegen „wie gestern“, Verspätungen und Ausfälle), dann ein Diagramm: verspätete Halte je Stunde der letzten 3 geprüften Tage (tatsächlich, Prognose, „wie gestern“; `eval.series`), heute bis zur letzten vollen Stunde tatsächlich (`hours`), danach die Prognose der nächsten 24 Stunden (`next`). Darunter die Genauigkeit je Tag (`eval.byDay`), die nächsten 12 Stunden als Tabelle und die Linien.
- Einfluss auf die Sharing-Prognose: Die Tafel nennt das Merkmal `ptRisk` (Stunden mit erwartet ab 20 % verspäteten Halten) mit Zustand und gelernter Wirkung aus `forecast/dispo.json` `ptRisk` (seit Format 1.9, vom Sammler bei jedem Prognose-Lauf aus `env` und `memory.effects` geschrieben), wie die Einflüsse-Tabelle der Prognose. Bis 27.11.2026 mittags suchte die Tafel diese Angaben in `dispo.json`, wo sie fehlten, und zeigte darum dauerhaft „erscheint mit dem nächsten Prognose-Lauf“. Stand 26.11.: aus, weil es die Sharing-Prognose im Nachrechnen nicht genauer gemacht hat.

## Abfahrts-Prognose je Fahrt (`lib/pulse-oepnv-abfahrt.js`, seit 11.12.2026)

- Frage: „Kommt dieser Bus zu spät?“ – für jede Abfahrt der Tafel (Suche nach einer Station) und für jede Stunde einer Linie (Suche „Linie …“: „Prognose Linie U6: 7 Uhr +2 min · 4 % · 8 Uhr +2 min · 7 % …“, die nächsten 12 Stunden der Stadtprognose). Arbeitsliste vom 11.12.2026, Punkt ÖPNV-1.
- Rechnung im Browser aus `oepnv/<AGS>.json`, kein neuer Abruf: Anteil ≥ 5 Min. verspätet = Stadtprognose der Ortsstunde (`prognose.next`; die laufende Stunde steht dort nicht, sie kommt aus `prognose.eval.series`) × Linie ÷ Stadt × (Haltestelle ÷ Stadt)^0,5. Linie (`lines.rows`) und Haltestelle (`rows`) werden zum Stadtmittel gezogen (`ABF.k` = 50 Halte); die Haltestelle zählt nur halb, weil sie oft fast nur von derselben Linie bedient wird. Erwartete Minuten: Verspätung der Linie (ebenso gezogen) × √(Stunde ÷ Stadt) × √(Haltestelle ÷ Stadt). Außerhalb davon das Mittel der Vortage. Ohne die laufende Stunde rechnete der erste Lauf am 11.12. nachts mit dem Tagesmittel (Hamburg 7,9 % statt gemessen 0,8 %); seit dem zweiten Commit vom 11.12. behoben. Linien außerhalb der 80 meistbedienten und Haltestellen außerhalb der 300 meistbedienten rechnen mit dem Stadtwert.
- Tafel: Spalte „Prognose“ („+2 min · 25 %“, ▲ ab 30 %); ist für die Fahrt schon eine Verspätung ab 5 Minuten gemeldet, steht „schon gemeldet“ – die Meldung des Verkehrsbetriebs gilt.
- Selbstprüfung (`abfEvalRun`, `abfSummary`, Feld `abfahrt.eval`, oepnv 1.13): jeder Lauf nimmt die Halte mit gemeldeter Verspätung seit dem letzten Lauf (höchstens 40 Minuten zurück, `abfCollector`) und prüft sie gegen das Modell aus der Datei des vorigen Laufs, also ohne Vorgriff. Brier-Wert (mittleres Quadrat Prognose − eingetreten) gegen „nur der Stadtwert der Stunde“, letzte 7 Tage, ab 200 Halten; „besser“ ab 2 % kleinerem Fehler. Die Tafel nennt das Ergebnis unter der Tabelle. Zustand je Gemeinde im Sammler-Zwischenspeicher (`st.abf`, 14 Tage).
- Kalibrierung je Stadt (seit 11.12.2026 abends, oepnv 1.18): Nach dem ersten Tag lag die Prognose in vielen Städten auf falschem Niveau (Bonn 11,0 % vorhergesagt gegen 4,5 % eingetreten, Stuttgart 4,5 gegen 3,0, Berlin 5,0 gegen 6,3; bundesweit 9,8 gegen 8,1). Seitdem wird sie je Stadt mit `cal` = (eingetreten + 30) ÷ (Summe der unkalibrierten Prognosen + 30) aus den letzten 7 Tagen multipliziert, begrenzt auf 0,4–2,5; die 30 ziehen kleine Städte zu 1. Die Selbstprüfung schreibt die unkalibrierte Prognose mit (`pRaw`), damit der Faktor sich nicht selbst wegregelt; der Brier-Wert misst die kalibrierte. Die Tafel nennt den Faktor, wenn er mehr als 5 % von 1 abweicht. Entscheidung über das Lernen je Linie × Haltestelle (ÖPNV-1b) nach einer Woche damit.
- Nachts und tagsüber getrennt (seit 12.12.2026, N-9): Die Selbstprüfung zählt Halte nachts (Ortsstunde 22–6) und tagsüber getrennt mit; sobald ein Teil in den letzten 7 Tagen mindestens 3.000 Halte hat, gilt dort sein eigener Faktor (`calNacht`, `calTag`, gleiche Formel und Grenzen), sonst der Stadtfaktor. Liegen beide Niveaus gleich, sind beide Faktoren etwa `cal`; die Tafel nennt sie erst, wenn sie um mindestens 0,1 auseinanderliegen. `teile` zeigt je Teil Halte, Anteil eingetreten und mittlere unkalibrierte Prognose.
- Grenzen: Die Linie zählt über alle Fahrtrichtungen und Tageszeiten; eine eigene Zählung je Linie × Stunde × Tagtyp (genauer, aber Zwischenspeicher rund zehnmal so groß) ist der nächste Schritt, sobald die Selbstprüfung zeigt, wo das Modell danebenliegt.

## Ankunfts-Prognose entlang der Fahrt (`lib/pulse-oepnv-ankunft.js`, seit 11.12.2026)

- Frage: „Wann ist dieses Fahrzeug an den nächsten Halten?“ – im Fenster eines Fahrzeugs der Live-Karte je Halt „meist 12:36 (12:35–12:39)“,
  auf der Abfahrtstafel für Fahrten mit Echtzeit statt der Prognose aus ÖPNV-1. Arbeitsliste vom 11.12.2026, Punkt ÖPNV-2.
- Der Strom schreibt die gemeldete Verspätung meist unverändert auf alle folgenden Halte fort. Gelernt wird, wie sie sich tatsächlich entwickelt:
  Paare aus einem passierten Halt und einem später passierten Halt derselben Fahrt (Zielhalt seit dem letzten Lauf, je Abstandsklasse nur der
  nächstgelegene frühere Halt), je Gemeinde des früheren Halts, Verkehrsart, Verspätung jetzt (unter 0, 0–2, 2–5, 5–10, ab 10 Min.) und Abstand
  (unter 10, 10–20, 20–40, 40–70 Min.). Gespeichert als Verteilung der Änderung in elf Klassen (Grenzen −5 … 10 Min.), Halbwertszeit 7 Tage, im
  Zustand des Sammlers (`st.ank`).
- `oepnv/<AGS>.json` Feld `ankunft`: Median und Band p10–p90 je Klasse; unter 30 Paaren in der Gemeinde die Werte aller Gemeinden (`quelle`
  `land`, im Fenster vermerkt). Die Tafel rechnet „Chance auf ≥ 5 Min.“ aus den Klassenanteilen (`hist`).
- Annahme: Die gemeldeten Zeiten künftiger Halte sind Fahrplan + Verspätung jetzt. Gibt ein Verkehrsbetrieb eigene Vorhersagen je Halt weiter,
  zählt die gelernte Änderung dort teilweise doppelt.
- Selbstprüfung: jedes neue Paar vor dem Einrechnen gegen den Median (Fehler in Minuten) und gegen „Verspätung bleibt gleich“ (Änderung 0, das
  zeigt der Strom), dazu der Anteil im Band; ab 200 Paaren unter der Tafel.

## Anschluss-Ampel (`lib/pulse-oepnv-anschluss.js`, seit 11.12.2026)

- Unter der Abfahrtstafel einer Station: Ankunft wählen (Fahrten der nächsten 30 Minuten) und Umstiegszeit (2, 3, 5, 8 Min.); je anderer Linie und
  Ziel die erste Abfahrt mit Chance, dass der Umstieg klappt: „klappt“ ab 90 %, „knapp“ ab 60 %, sonst „wackelt“. Arbeitsliste 11.12.2026, ÖPNV-3.
- Rechnung: Ankunft A + Änderung A + Umstiegszeit ≤ Abfahrt B + Änderung B, beide Änderungen aus der Ankunfts-Prognose (Verteilung je Verkehrsart,
  Verspätung jetzt, Abstand; vier Stützstellen je Klasse), als unabhängig gerechnet. Fahrten ohne Echtzeit mit Verspätung 0 jetzt.
- Ohne Lernwerte nur der Puffer aus den gemeldeten Zeiten (ab 3 Min. „klappt“, ab 1 Min. „knapp“), als solcher vermerkt.
- Abfahrten früher als Umstiegszeit − 1 Min. nach der Ankunft, dieselbe Linie und hier endende Fahrten stehen nicht in der Liste.

## Angekündigte Einschränkungen (`lib/pulse-oepnv-einschr.js`, seit 11.12.2026)

- Frage: „Fährt die S1 nächste Woche wie immer?“ Tafel „Angekündigte Einschränkungen“ im Reiter ÖPNV einer Stadt. Arbeitsliste 11.12.2026, ÖPNV-6.
- Aus dem Fahrplan im Zwischenspeicher (14 Tage ab gestern, nur Stationen mit Flotte): Fahrten je Gemeinde, Linie und Tag. Eingeschränkt ist ein
  Tag ab heute, an dem die Linie höchstens halb so oft fährt wie der Median der Tage derselben Art im Fenster (Mo–Fr, Sa, So), bei üblich
  mindestens 8 Fahrten. Linien mit „SEV“ oder „Ersatzverkehr“ im Namen stehen mit ihren Tagen als Ersatzverkehr darüber.
- Tage, an denen in der Gemeinde mindestens 60 % der häufigen Linien deutlich weniger fahren (Feiertag, Ende der Fahrplandaten), bleiben ohne
  Vergleich und werden genannt; ebenso Tage, an denen bundesweit mehr als dreimal so viele Linien eingeschränkt wären wie an einem üblichen Tag
  (mindestens 0,5 %; `einNational`, nach dem ersten Live-Lauf am 11.12.: 756 Gemeinden mit Meldungen, gehäuft heute, am 19. und 23.12. –
  Ferien, Fahrplanwechsel, Lücken im Fahrplan). Verglichen wird mit dem Median der übrigen Tage derselben Art. Fernverkehr zählt nicht.
- Verglichen wird nur innerhalb derselben Fahrplanperiode (`fwPeriods`: Fahrplanwechsel am zweiten Sonntag im Dezember und im Juni) und mit dem
  Tagtyp der Gemeinde aus dem Kalender (Schulferien-Werktage als eigene Art). Anlass: Im ersten Lauf mit Feed (11.12.2026 abends) galt der 11.12. in
  104 Städten als eingeschränkt, weil nach dem Fahrplanwechsel am 13.12. mehr fährt; 20 Feed-Einträge daraus wurden einmalig entfernt und neu bewertet.
- Gemeldet wird ein Tag nur mit mindestens 2 Vergleichstagen derselben Art und Periode (danach blieben am 11.12. noch 17 Städte, die den Freitag
  nur mit dem Donnerstag verglichen).
- Je Tag (`tage`, seit 11.12.2026 abends, ÖPNV-6b): Anteil weniger Fahrten der Gemeinde (fehlende Fahrten der eingeschränkten Linien ÷ übliche
  Fahrten aller Linien desselben Tages), die drei Linien mit den meisten fehlenden Fahrten und Fahrten im Ersatzverkehr.
- Feed „ÖPNV eingeschränkt“ (`lib/pulse-alarme.js`, Thema `einschr`, eigener Feed je Stadt): heute oder morgen mindestens 5 % weniger Fahrten oder
  20 Fahrten Ersatzverkehr, Gemeinden ab 50 Fahrzeugen, je Gemeinde und Tag einmal; ab 15 % als Warnung, sonst als Hinweis.
- Sharing-Prognose: Kandidat „einschr“ (`EINADJ` in `lib/pulse-forecast-series.js`, siehe [Prognose](prognose.md)).

## Ausweich-Empfehlung (`lib/pulse-oepnv-ausweich.js`, seit 11.12.2026)

- Unter der Abfahrtstafel einer Station: Fahrten der nächsten Stunde mit mindestens 10 Min. Verspätung (Echtzeit) oder ganz ausgefallen, dazu die
  verfügbaren Sharing-Fahrzeuge in 300 m je Art und die Fahrzeit mit der schnellsten Art vor Ort zu den nächsten drei Halten der Linie (bis 25 Min.),
  neben der Zeit, zu der die verspätete Fahrt dort wäre. Arbeitsliste 11.12.2026, ÖPNV-7.
- Fahrzeit = Luftlinie × 1,35 ÷ Tempo (E-Scooter 15, Rad 13, E-Bike 18, Roller 25 km/h, Art ungeklärt wie Rad) + 2 Min. Entsperren. Ausgefallene
  Fahrten haben keine Stationsnamen; die Station wird über die Lage erkannt (80 m), die weiteren Halte über die Stationen der Live-Datei.

## Wo entsteht Verspätung (`lib/pulse-oepnv-abschnitt.js`, seit 11.12.2026)

- Tafel „Wo entsteht Verspätung“ im Reiter ÖPNV: die 10 Abschnitte zwischen zwei Halten einer Linie mit dem größten Zuwachs der gemeldeten
  Verspätung (Summe über die Fahrten), ganzer Tag oder je Tageszeit-Band; „Auf der Karte zeigen“ zeichnet sie rot auf die Live-Karte (dicker =
  mehr). Kandidaten für Busspuren und Vorrang an Ampeln. Arbeitsliste 11.12.2026, ÖPNV-4.
- Gezählt wie die Ankunfts-Prognose: aufeinanderfolgende passierte Halte derselben Fahrt mit Verspätung, höchstens 20 Min. auseinander, Zielhalt
  seit dem letzten Lauf; je Gemeinde des ersten Halts, Linie und Band, Schlüssel über die Kennung der Station, Halbwertszeit 7 Tage, höchstens
  120.000 Abschnitte im Zwischenspeicher. In der Liste ab 15 Fahrten und 0,3 Min. je Fahrt.
- Grenze: Meldet der Strom die Verspätung nur selten neu, landet der Zuwachs gesammelt auf dem Abschnitt der nächsten Meldung.

## Echtzeit-Abdeckung (`lib/pulse-oepnv-rt.js`, seit 12.12.2026)

- Pünktlichkeit und Ausfälle zählen nur Halte mit Echtzeit. Wie viel des Verkehrs das ist, misst der Anteil der laufenden Fahrten mit Echtzeit an
  allen laufenden Fahrten (mit Echtzeit und nur nach Fahrplan), summiert über die Läufe je Tag, die letzten 8 Tage (Feld `echtzeit`, oepnv 1.21;
  in `index.json` als siebter Wert je Stadt). Gezählt nur in Läufen mit geladenem Fahrplan, ab 200 gezählten Fahrten. Arbeitsliste Q-2.
- Anzeige: „Fahrten mit Echtzeit“ nennt den Anteil, die Städteliste hat die Spalte „Echtzeit“; unter 50 % sagt die Antwort der Stadt, dass die
  Werte nur für diesen Teil gelten. Der Wochenbericht trägt den Anteil der Woche (`gemeinden[AGS].oepnv.rt`, siebter Wert in `verlaufPt`) und
  schreibt unter 50 % „Echtzeit gab es nur für 30,0 % der laufenden Fahrten; die Werte gelten für diesen Teil.“; der ÖPNV-Städtevergleich zeigt
  ihn als Spalte. Stand 12.12.2026 (Momentaufnahme eines Laufs): Berlin 25 %, München 85 %, Stuttgart 67 %.

## Fahrplan-Abdeckung (`planDoc` in `lib/pulse-oepnv-rt.js`, seit 13.12.2026)

- Umgekehrt zur Echtzeit-Abdeckung: Anteil der Echtzeit-Fahrten, die der veröffentlichte Fahrplan kennt (`abfCollector.cover`): jede nicht
  ausgefallene Fahrt des Stroms einmal je Lauf und Gemeinde ihrer Halte, „bekannt“ mit Linie (über `route_id` oder die Fahrt im Fahrplan) und Uhrzeit
  (aus dem Strom oder Fahrplanzeit plus Verspätung). Bewertet über die letzten 2 Tage ab 200 Fahrten, damit eine Nachlieferung schnell wirkt (Feld
  `fahrplan`, oepnv 1.23; in `index.json` als achter Wert je Stadt, der siebte ist dann `null`, wenn die Echtzeit-Abdeckung fehlt). `luecke` unter
  50 %, `schwach` unter 85 %. In vollständig gemeldeten Städten liegt der Anteil bei 100 %. Arbeitsliste V-2.
- Anlass: Nach dem Fahrplanwechsel am 13.12.2026 fehlten HVV (Hamburg) und VVO (Dresden) im Fahrplan von gtfs.de. Ihre Fahrzeuge fuhren, der Strom
  meldet für sie aber nur Verspätungen ohne Uhrzeit, und ohne Fahrt im Fahrplan fehlt die Zeit: Diese Halte fielen überall heraus (Protokoll
  „… ohne Zeit“, am 13.12. mittags rund 41.000 je Lauf). Hamburg zählte am Sonntagmittag rund 170 Echtzeit-Halte je Stunde, eine Woche vorher 4.000 bis 8.000. Alles aus dem
  Fahrplan Gerechnete war dort unvollständig: Abfahrtstafel, Prognose je Fahrt, Taktlücken, Linienwerte und der Fahrplanwechsel-Vergleich
  (31.141 → 2.319 Werktagsfahrten, 239 „entfallene“ Linien).
- Echtzeit gegen Vorwoche (seit 13.12.2026, V-2b, `rtDrop`): Fehlt ein Verbund in Fahrplan und Echtzeit zugleich, sieht die Fahrplan-Abdeckung nichts –
  so war es am 13.12. bei gtfs.de (HVV, VVO: Hamburg 95 % Abdeckung, weil die übrigen Fahrten bekannt waren). Darum zusätzlich: Echtzeit-Halte heute
  bis zur letzten vollen Ortsstunde gegen dieselben Stunden desselben Wochentags der Vorwoche (`ptN` der Tagesdateien), ab 1.000 Halten der Vorwoche
  (Feld `rueckgang`, oepnv 1.24). `luecke` unter 30 % – Feiertage liegen meist deutlich darüber, ein fehlender Verbund bei wenigen Prozent. Die Antwort
  der Stadt nennt Halte heute und in der Vorwoche; der Fahrplanwechsel-Vergleich übernimmt die Lücke (`lueckeArt: 'vorwoche'`). Protokollzeile
  „ÖPNV-Echtzeit gegen Vorwoche“.
- Datenlage (seit 14.12.2026, W-3, `gapRows`): `index.json` → `datenlage` listet die Gemeinden mit eigener ÖPNV-Datei und Lücke als `[AGS, Art, Anteil, seit]` (Art
  `fahrplan` oder `echtzeit`). Der Beginn bleibt erhalten, wenn die Lücke einzelne Läufe nicht erkannt wird (früh am Morgen unter 1.000 Halten der
  Vorwoche), höchstens 2 Tage lang. Die Deutschland-Ansicht des Reiters ÖPNV zeigt die Liste als Tafel „Datenlage“ über der Städteliste.
- Anzeige: Bei `luecke` sagt die Antwort der Stadt im Reiter ÖPNV, dass ein Verbund im Fahrplan fehlt und was dadurch unvollständig ist, bei
  `schwach` ein kurzer Hinweis. Der Wochenbericht nennt den Anteil der Woche unter 50 %. Das Protokoll listet je Lauf die Gemeinden mit Lücke
  („ÖPNV-Fahrplan-Abdeckung: …“).

## Anschluss-Hotspots (`lib/pulse-oepnv-umstieg.js`, seit 12.12.2026)

- Tafel „Anschluss-Hotspots“ im Reiter ÖPNV einer Stadt: Stationen, an denen Umstiege am häufigsten platzen, mit Anteil, Zahl der gezählten
  Umstiege und den drei Umstiegen (Linie A → Linie B), die dort am häufigsten platzen; „Auf der Karte“ zeigt sie als rote Kreise. Arbeitsliste
  12.12.2026, N-5.
- Gezählt aus den Halten mit gemeldeter Verspätung seit dem letzten Lauf: je Station jedes Paar aus einem Halt der Linie A und einem späteren Halt
  einer anderen Linie B mit 2–10 Minuten geplanter Umstiegszeit; geplatzt, wenn nach beiden Verspätungen weniger als 1 Minute bleibt. Abklingend
  (Halbwertszeit 7 Tage) im Zwischenspeicher (`oepnv-umstieg.json.gz`), gezeigt ab 30 Umstiegen je Station, höchstens 10 (Feld `anschluss`).
- Tageszeit (seit 12.12.2026, Q-3, `umsPeak`): Der Zwischenspeicher zählt die geplatzten Umstiege je Station zusätzlich je Drei-Stunden-Band der
  geplanten Abfahrt der Anschlusslinie (Ortszeit). Spalte „vor allem“ der Tafel und Feld `spitze` (oepnv 1.21): ein Band, wenn dort mindestens
  35 % der geplatzten liegen, sonst zwei benachbarte ab 50 % („6–12 Uhr“); „über den Tag“, wenn keins reicht; leer, solange weniger als 5
  geplatzte mit Tageszeit gezählt sind (ältere Einträge des Zwischenspeichers haben noch keine).
- Grenze: Jeder Halt zählt als Ankunft und Abfahrt; Richtung und Bahnsteig kennt der Strom hier nicht.

## Fahrplanwechsel (`lib/pulse-oepnv-fpw.js`, seit 12.12.2026)

- Tafel „Fahrplanwechsel“ im Reiter ÖPNV einer Stadt: übliche Fahrten eines Werktags (Median Mo–Fr) je Linie vor und nach dem Wechsel (zweiter
  Sonntag im Dezember und im Juni), genannt neue, entfallene und um mindestens 20 % geänderte Linien ab 4 Fahrten, dazu die Summe aller Linien.
  Arbeitsliste 12.12.2026, N-3.
- Rechnen geht nur, solange das Fahrplanfenster (ab dem Tag vor dem Bau der Tabelle, 14 Tage) Werktage auf beiden Seiten hat. Der Sammler merkt sich
  das Ergebnis (`oepnv-fpw.json.gz` im Zwischenspeicher), ersetzt es nur durch eines mit mindestens so vielen Werktagen vor dem Wechsel und zeigt es
  35 Tage nach dem Wechsel.
- Feed „Fahrplanwechsel“ (seit 12.12.2026, P-1, `fpwAlarms`, Art `fahrplan`): je Gemeinde ab 50 Sharing-Fahrzeugen einmal, vom Tag vor dem Wechsel
  bis 3 Tage danach, wenn Linien neu sind, entfallen oder sich um mindestens 8 Fahrten je Werktag ändern („Fahrplanwechsel in Stuttgart: Linien
  1 neu, 3 entfallen, …“ mit Summe und Linien).
- Gezählt wird je Linienname über alle Verkehrsarten (seit 12.12.2026): Manche Linien wechseln mit dem Fahrplan ihre Art im Feed (RE1, Berliner
  M-Linien) und standen im ersten Lauf zugleich als entfallen und neu da; diese Einträge wurden einmalig ersetzt. Push gibt es für den
  Fahrplanwechsel nur in den Gemeinden des Tagesbriefings (`BRIEFING_AGS`), sonst nur im Feed. Grundlage ist der heute veröffentlichte Fahrplan:
  Trägt ein Verbund Fahrten erst später nach, erscheinen sie bis dahin als entfallen.
- Halte für die Disposition (P-2): die bis zu 6 meistbedienten Halte der Linien, die entfallen oder um mindestens 20 % und 8 Fahrten je Werktag
  seltener fahren (Feld `halte`, oepnv 1.20).
- Nachrechnen ab dem Wechsel (seit 12.12.2026, Q-1, `fpwRefresh`): Der Sammler merkt sich die Fahrten je Linie vor und nach dem Wechsel und rechnet
  „nachher“ ab dem Wechseltag in jedem Lauf aus dem aktuellen Fahrplan neu, sobald dieser mindestens 2 Werktage ab dem Wechsel enthält. Linien mit
  Echtzeit-Halten seit dem Wechsel gelten nicht als entfallen, auch wenn der Fahrplan für sie (noch) keine Fahrten nennt. Nennt die erste Fassung
  eine Linie als entfallen, die doch fährt, steht sie im Feld `korrigiert` ([Linie, `echtzeit` | `fahrplan`]), die Tafel sagt „Anders als zuerst
  gemeldet fahren weiter: …“, und der Feed meldet einmal je Gemeinde „Fahrplanwechsel in Berlin: 3 Linien fahren doch“ (Kennung
  `fpw-korr:<AGS>:<Tag>`, bis 14 Tage nach dem Wechsel). Die Halte für die Disposition werden dann neu bestimmt. Anlass: Berlin meldete am
  12.12.2026 U1, U3 und U4 ohne Fahrten nach dem 13.12. – vermutlich fehlten die Daten der BVG.
- Übernahme des alten Zustands (seit 13.12.2026, V-1, `fpwMigrate`): Q-1 lief bis dahin nie. Der Vergleich war am 12.12. um 01:07 UTC im alten
  Format (ohne Fahrten je Linie) gespeichert worden, und kein späterer Lauf ersetzte ihn, weil das Fahrplanfenster danach weniger Werktage vor dem
  Wechsel enthielt. Jetzt kommen Vorher und die erste Liste entfallener Linien aus den gemeldeten Zeilen (höchstens 30). Linien außerhalb der Zeilen
  gelten als unverändert, die Summe vorher bleibt die gemeldete (`teilweise`, Hinweis unter der Tafel).
- Fahrplanlücke (V-1): Liegt die Fahrplan-Abdeckung der Gemeinde unter 50 % und nennt der Fahrplan nachher weniger als 60 % der Fahrten vorher,
  bekommt der Vergleich das Feld `luecke` (Anteil). „Entfallene“ Linien
  gelten dann als unsicher: keine Halte als Ziele der Disposition, keine Feed-Meldung „Linien entfallen“, dafür einmal „Fahrplan für Hamburg
  unvollständig gemeldet“ (Kennung `fpw-luecke:<AGS>:<Tag>`, bis 14 Tage nach dem Wechsel); Tafel und Wochenbericht sagen es ebenso. Liefert der Verbund
  nach, fällt `luecke` weg, und Q-1 rechnet mit dem neuen Fahrplan nach.
- Wirkung auf Sharing: Fahrtbeginne der Gemeinde in den 7 Tagen ab dem Wechsel gegen die 7 Tage davor, geteilt durch dasselbe Verhältnis für ganz
  Deutschland (aus `events/daily-summary.json`), ab 7 Tagen danach; ohne Bereinigung von Wetter und Ferien (Weihnachtsferien beginnen kurz danach).
  Seit 13.12.2026 (T-3): vorher ab 2 vollen Tagen vorläufig – jeder volle Tag ab dem Wechsel gegen denselben Wochentag der Vorwoche (`sharing.vorlaeufig`,
  `sharing.tage`, oepnv 1.22; Tafel „Vorläufig (3 Tage …)“). Der angebrochene heutige Tag zählt nicht mehr mit (vorher am 6. Tag nach dem Wechsel).

## Taktlücken (`lib/pulse-oepnv-luecken.js`, seit 11.12.2026)

- Tafel „Taktlücken“ im Reiter ÖPNV einer Stadt: dicht bediente Haltestellen (tagsüber 7–19 Uhr im Median der Stunden mindestens 4 Abfahrten je Stunde) mit
  mehr als 30 Minuten ohne Abfahrt zwischen 5 und 24 Uhr, je Tagesart (Mo–Fr, Sa, So), längste und dichteste zuerst. „Lückenfüller auf der
  Karte“ zeichnet die Haltestellen auf die Live-Karte. Für Städte: wo fängt Sharing den Abend, die Nacht und das Wochenende auf? Arbeitsliste
  11.12.2026, ÖPNV-9.
- Fahrplan aus dem Zwischenspeicher (`lib/pulse-oepnv-plan.js`, nur Gemeinden mit Flotte): je Tagesart der erste Fahrplantag ab heute dieser Art,
  der nicht bundesweit auffällig ist (wie bei den Einschränkungen). Bahnsteige mit gleichem Namen in der Gemeinde zählen als eine Station; hier
  endende Fahrten zählen nicht als Abfahrt. Höchstens 80 Lücken je Stadt (Feld `luecken` in `oepnv/<AGS>.json`).
- Sharing in der Lücke: jeder Sammler-Lauf, dessen Uhrzeit in einer Lücke der heutigen Tagesart liegt, zählt die verfügbaren Fahrzeuge in 300 m
  (ohne gesperrte und reservierte, dazu buchbare Räder an Stationen ohne Fahrzeugliste). Gezeigt ab 3 Läufen: Anteil der Läufe mit mindestens
  einem Fahrzeug und mittlere Zahl. Karte ab 50 % grüner Ring, darunter gefüllter roter Kreis, unbeobachtet grau gestrichelt (die Form trägt die Aussage, Runde AM). Zustand 28 Tage im Zwischenspeicher
  (`oepnv-luecken.json.gz`); die Lücken selbst werden einmal je Fahrplantag gerechnet (erster Live-Lauf: rund 60 s) und dort gemerkt.

## Meine Verbindungen (`lib/pulse-oepnv-meine.js`, seit 11.12.2026)

- ☆ neben der Linie in der Abfahrtstafel merkt Station, Linie und Abfahrtszeit als Pendelstrecke; die Liste „Meine Verbindungen“ steht über der
  Suche im Reiter ÖPNV (höchstens 10, nur in diesem Browser gespeichert, nichts geht an einen Server). Arbeitsliste 11.12.2026, ÖPNV-8.
- Je Eintrag zwei Ampeln. Jetzt: die Abfahrt dieser Linie an der Station höchstens 30 Min. von der gemerkten Uhrzeit in der Live-Datei; mit
  gemeldeter Verspätung unter 2 Min. „klappt“, unter 5 Min. „knapp“, sonst „wackelt“ (dazu die Chance aus der Ankunfts-Prognose), ohne Echtzeit
  nach der Prognose je Fahrt. Morgen: Prognose je Fahrt zur gemerkten Uhrzeit, Chance auf ≥ 5 Min. Verspätung unter 15 % „klappt“, unter 30 %
  „knapp“, sonst „wackelt“.
- Push (seit 24.12.2026, N-12, nur für den Betreiber): `?push=1#oepnv` zeigt „Push einrichten“. Die Seite erzeugt ein zufälliges
  ntfy-Thema und den Wert für das Secret `NTFY_MEINE` (Thema und gemerkte Strecken). Sammler (Phase `meine`) und ÖPNV-live-Lauf
  (`scripts/oepnv-meine-push.mjs`) prüfen ab 45 Min. vor der gemerkten Uhrzeit die Live-Datei: Meldung ab 5 Min. Verspätung, erneut je
  10 Min. mehr, dazu „möglicher Ausfall“, wenn die Abfahrt fehlt und auf der Linie Ausfälle gemeldet sind. Im Protokoll stehen nur
  Zahlen. Einrichtung: [Laptop-Schritte](laptop.md), L6. Ohne Secret passiert nichts.

## Wirkung auf Sharing (`ptEffect`)

- Je Stunde zwischen 6 und 22 Uhr: Sharing-Fahrtbeginne ÷ Prognose des Vortags − 1. Je Gemeinde und Tag ein Wert: Mittel der gestörten Stunden minus Mittel der übrigen Stunden desselben Tages.
- 90-%-Intervall (Student-t) aus den Tageswerten, je Gemeinde ab 3 Tagen mit Störung, über alle Gemeinden ab 5 Stadt-Tagen. Urteil „mehr“ oder „weniger“ nur, wenn das Intervall die Null nicht enthält.
- Passives Lernen (`mergeDaily`, `learnEffects`, seit 16.11. abends): Die Tageswerte je Stadt bleiben im Zustand des Sammlers bis 60 Tage, über das 8-Tage-Fenster hinaus. Je Stadt: Mittel ihrer gestörten Tage, mit 5 Tagen zur Wirkung aller Städte gezogen (unter 5 Stadt-Tagen insgesamt zur Null). Spalte „gelernt“ in der Tabelle; die Prognose rechnet damit nur im Schatten ([Prognose](prognose.md)).
- Zusammenhang, keine Ursache: Wetter und Großereignisse bewegen beide Seiten. Die Prognose zeigt die Störungskorrektur an und rechnet sie erst ein, wenn sie im gezielten Abgleich gewinnt ([Prognose](prognose.md), Freigabe der Korrekturen).

## Letzte Meile (`farMask`, `lastMile` in `lib/pulse-geo-cover.js`)

- Fern vom ÖPNV heißt: weiter als 400 m Luftlinie von jeder Haltestelle mit mindestens 20 Abfahrten am Stichtag des Fahrplans (gebündelte Haltestellen aus dem Branch `geo`). Gezählt werden die Einwohner des Zensus 2022 im 100-m-Gitter.
- Für diese Einwohner zählt der Anteil der Läufe zwischen 7 und 22 Uhr, in denen ein verfügbares Sharing-Fahrzeug in 200 m stand (dieselben Zählfelder wie die Versorgung in [Umfeld](umfeld.md)). Einwohner „ohne beides“ = fern vom ÖPNV × (1 − dieser Anteil).
- Die Sammler-Phase `geo` schreibt den Wert des laufenden Tages mit jedem Stundenwechsel nach `versorgung/<AGS>.json` (`letzteMeile`, Familie `geo` 1.2), dazu die 40 Zellen (250 m) mit den meisten Einwohnern ohne beides.
- Grenzen: Luftlinie statt Fußweg; Anbieter ohne offenen Feed fehlen, dort steht mehr, als die Zahl zeigt; Rufbusse und Haltestellen unter 20 Abfahrten zählen nicht als Angebot.

## Vorschläge für Sharing-Stationen (`hubCandidates`)

- Kandidaten: Stationen ab 30 Halten je Tag ohne Abstellinsel eines Anbieters in 50 m (Inseln aus den Zonen-Feeds, `parkingIslands`).
- Punkte = 40 % ÖPNV-Halte (log), 30 % Störquote (ausgefallen + verspätet ÷ Halte), 30 % Sharing-Fahrtenden im Umkreis von 150 m (log, Monatszählung je 50-m-Zelle aus `abstell/<AGS>.json`), jeweils als z-Wert unter den Stationen der Gemeinde. Gezeigt werden die 20 besten, mit CSV.
- Der Vorschlag kennt weder Gehwegbreite noch Eigentum; er ersetzt keine Ortsbegehung. Flächen mit Geometrie plant der Abstellflächen-Planer in [Umfeld](umfeld.md).

## Tests

- `node test/oepnv.test.mjs` (Zählung, Stationsbündelung, Wege, Wirkung), Browser-Test `oepnv` gegen den synthetischen Stand aus `scripts/oepnv-fixture.mjs` (`test/fixtures/oepnv-synth`).
