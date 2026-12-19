# Daten und Lizenzen

Stand: 2026-12-19T11:12:12.291Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM2, CC0 1.0 Universal (CC0 1.0) Public Domain Dedication, Quelle: 2021), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- ÖPNV-Echtzeit und Haltestellen (`incidents/<Tag>.json`, `oepnv/`): Entur (NLOD 2.0, https://developer.entur.org).
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

67 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 63 | UIP Bauer Media Outdoor Norge AS, Getaround, Hertz Bildeling, Hyre, Kolumbus, Otto Mobility AS, Ryde, UIP Drift AS, Skrova Outdoor Photo Spot (SOPS), Skrova Næringsforening, Urban Sharing, VOI Technology AB |
| https://bolt.eu/en/legal/security-gbfs-license/?category=micromobility | ungeklärt (eigene Bedingungen des Betreibers) | 1 | Bolt Technology OÜ |
| Open Licence (https://developer.jcdecaux.com/#/opendata/licence) | ungeklärt (eigene Bedingungen des Betreibers) | 1 | JCDecaux |
| https://developer.jcdecaux.com/files/Open-Licence-fr.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 1 | Bysykkel |
| https://www.li.me/gbfs-terms | nein (Lime Public GBFS Terms: Nutzung nur für interne, nicht kommerzielle Zwecke) | 1 | Lime |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Getaround | 28 | 0 | 0 | 28 | ungeklärt |
| Ryde | 18 | 0 | 0 | 18 | ungeklärt |
| Voi | 9 | 0 | 0 | 9 | ungeklärt |
| Bysykkel | 4 | 0 | 0 | 4 | ungeklärt |
| Bolt | 1 | 0 | 0 | 1 | ungeklärt |
| City Bike | 1 | 0 | 0 | 1 | ungeklärt |
| Hertz | 1 | 0 | 0 | 1 | ungeklärt |
| Hyre | 1 | 0 | 0 | 1 | ungeklärt |
| Kolumbus Bysykkel | 1 | 0 | 0 | 1 | ungeklärt |
| Lime | 1 | 0 | 1 | 0 | nein |
| Otto | 1 | 0 | 0 | 1 | ungeklärt |
| Urban Sharing | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 0,0 % | 100,0 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 0,0 % | 100,0 % | 0,0 % |
| kommerziell | 0,0 % | 100,0 % | 0,0 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Oslo | 12432 | 0,0 % | Voi (fragen, 4224) |
| Stavanger | 4533 | 0,0 % | Ryde (fragen, 2327) |
| Bergen | 4404 | 0,0 % | Ryde (fragen, 4301) |
| Fredrikstad | 543 | 0,0 % | Ryde (fragen, 375) |
| Sandnes | 439 | 0,0 % | Voi (fragen, 369) |
| Ålesund | 423 | 0,0 % | Ryde (fragen, 421) |
| Larvik | 284 | 0,0 % | Ryde (fragen, 283) |
| Sola | 234 | 0,0 % | Voi (fragen, 214) |
| Tønsberg | 225 | 0,0 % | Ryde (fragen, 213) |
| Sarpsborg | 198 | 0,0 % | Ryde (fragen, 164) |
| Trondheim | 190 | 0,0 % | Hyre (fragen, 123) |
| Tromsø | 89 | 0,0 % | Getaround (fragen, 85) |
| Randaberg | 80 | 0,0 % | Voi (fragen, 77) |
| Bærum | 59 | 0,0 % | Getaround (fragen, 18) |
| Haugesund | 39 | 0,0 % | Hyre (fragen, 37) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

Keine.

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (63: Bysykkel, City Bike, Getaround, Hertz, Hyre, Kolumbus Bysykkel, Otto, Ryde, Urban Sharing, Voi). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
