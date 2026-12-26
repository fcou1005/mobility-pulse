# Daten und Lizenzen

Stand: 2026-12-26T21:39:43.393Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM3, Federal Office of Topography swisstopo License, Quelle: Federal Office of Topography swisstopo), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

32 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ja (Namensnennung, Lizenz des Datensatzes bei MobiData BW (dl-de/by-2-0)) | 9 | Bolt Technology OÜ, Mobilitätsakademie AG des TCS, mybuxi, PickeBike, Velospot, VOI |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 8 | Donkey Republic, EPFL, nextbike GmbH, Karl-Heine-Str. 46, 04229 Leipzig |
| ohne Angabe | nein (Dott-Direktfeed ohne Lizenzangabe: Dott stellt die Daten nur unter einem API-Lizenzvertrag bereit) | 5 | Dott |
| https://www.li.me/gbfs-terms | nein (Lime Public GBFS Terms: Nutzung nur für interne, nicht kommerzielle Zwecke) | 5 | Lime |
| https://www.bird.co/wp-content/uploads/2019/03/GBFS-Data-License-Agreement-2018-09-25.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 3 | Bird Rides, Inc. |
| Open Use (https://opendata.swiss/en/dataset/standorte-und-verfugbarkeit-von-shared-mobility-angeboten) | ungeklärt (eigene Bedingungen des Betreibers) | 1 | PickeBike |
| ohne Angabe | ungeklärt (ohne Angabe) | 1 | Swiss Federal Office of Energy |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Donkey Republic | 6 | 6 | 0 | 0 | ja |
| Dott | 5 | 0 | 5 | 0 | nein |
| Lime | 5 | 0 | 5 | 0 | nein |
| PickeBike | 4 | 3 | 0 | 1 | teils |
| Bird | 3 | 0 | 0 | 3 | ungeklärt |
| Bolt | 2 | 2 | 0 | 0 | ja |
| nextbike | 2 | 2 | 0 | 0 | ja |
| carvelo eCargo-Bike Sharing | 1 | 1 | 0 | 0 | ja |
| MyBuxi | 1 | 1 | 0 | 0 | ja |
| sharedmobility.ch | 1 | 0 | 0 | 1 | ungeklärt |
| Velospot | 1 | 1 | 0 | 0 | ja |
| Voi | 1 | 1 | 0 | 0 | ja |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 30,1 % | 69,9 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 24,5 % | 69,9 % | 5,5 % |
| kommerziell | 24,5 % | 69,9 % | 5,5 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Zürich | 11199 | 20,5 % | sharedmobility.ch (fragen, 6806) |
| Basel | 2534 | 8,8 % | sharedmobility.ch (fragen, 1995) |
| Bern | 1814 | 18,3 % | sharedmobility.ch (fragen, 1482) |
| Genève | 1403 | 49,8 % | sharedmobility.ch (fragen, 704) |
| Winterthur | 1186 | 50,0 % | sharedmobility.ch (fragen, 593) |
| Luzern | 859 | 49,9 % | sharedmobility.ch (fragen, 430) |
| Biel/Bienne | 796 | 19,3 % | sharedmobility.ch (fragen, 642) |
| St. Gallen | 568 | 0,2 % | sharedmobility.ch (fragen, 284) |
| Neuchâtel | 410 | 50,0 % | sharedmobility.ch (fragen, 205) |
| Chur | 395 | 49,9 % | sharedmobility.ch (fragen, 198) |
| Frauenfeld | 366 | 50,0 % | sharedmobility.ch (fragen, 183) |
| Thun | 345 | 50,4 % | sharedmobility.ch (fragen, 171) |
| Opfikon | 333 | 26,1 % | sharedmobility.ch (fragen, 188) |
| Yverdon-les-Bains | 269 | 51,3 % | sharedmobility.ch (fragen, 131) |
| Allschwil | 266 | 22,9 % | sharedmobility.ch (fragen, 149) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

Keine.

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (15: Bolt, carvelo eCargo-Bike Sharing, Dott, MyBuxi, PickeBike, sharedmobility.ch, Velospot, Voi). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
