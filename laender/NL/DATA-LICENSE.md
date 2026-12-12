# Daten und Lizenzen

Stand: 2026-12-12T18:16:54.509Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM2, CC0 1.0 Universal (CC0 1.0) Public Domain Dedication, Quelle: National Georegister), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Sperrungen in Städten (`incidents/`, Merkmal works): NDW – Tijdelijke verkeersmaatregelen: Afsluitingen (DATEX II 3), NDW Open Data, frei nachnutzbar (https://english.ndw.nu/our-data).
- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- ÖPNV-Echtzeit und Haltestellen (`incidents/<Tag>.json`, `oepnv/`): OVapi (gtfs.ovapi.nl, CC0 1.0).
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

35 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 27 | Check, Check Technologies, Cooltra, GoAbout, NS Groep NV |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 7 | Donkey Republic |
| CC-BY-SA-3.0 (https://creativecommons.org/licenses/by-sa/3.0/nl/) | ja (Namensnennung, gleiche Bedingungen) | 1 | NS |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Check Technologies | 16 | 0 | 0 | 16 | ungeklärt |
| Donkey Republic | 7 | 7 | 0 | 0 | ja |
| Felyx | 6 | 0 | 0 | 6 | ungeklärt |
| Check | 1 | 0 | 0 | 1 | ungeklärt |
| GoAbout | 1 | 0 | 0 | 1 | ungeklärt |
| NS OV Fiets | 1 | 1 | 0 | 0 | ja |
| OV-fiets | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 48,9 % | 51,1 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 48,9 % | 51,1 % | 0,0 % |
| kommerziell | 48,9 % | 51,1 % | 0,0 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Rotterdam | 4471 | 5,7 % | Felyx (fragen, 2276) |
| 's-Gravenhage | 2133 | 51,7 % | Check Technologies (fragen, 573) |
| Amsterdam | 1865 | 18,9 % | Check Technologies (fragen, 796) |
| Breda | 787 | 38,9 % | Check Technologies (fragen, 481) |
| Utrecht | 692 | 97,3 % | GoAbout (fragen, 19) |
| Tilburg | 607 | 41,0 % | Check Technologies (fragen, 358) |
| Delft | 509 | 65,4 % | Check Technologies (fragen, 92) |
| Groningen | 463 | 19,4 % | Check Technologies (fragen, 373) |
| Amersfoort | 422 | 51,7 % | Check Technologies (fragen, 204) |
| Dordrecht | 402 | 100,0 % | – |
| Schiedam | 372 | 6,2 % | Check Technologies (fragen, 196) |
| Leiden | 366 | 100,0 % | – |
| Apeldoorn | 322 | 100,0 % | – |
| Eindhoven | 304 | 2,0 % | Felyx (fragen, 298) |
| Arnhem | 276 | 100,0 % | – |

## Weitergabe unter gleichen Bedingungen

1 Quellen stehen unter CC BY-SA (NS OV Fiets). Daten, die aus diesen Quellen abgeleitet sind (Bestände, Ereignisse, Zellen, Archiv der betroffenen Gebiete und Anbieter), stehen unter CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (27: Check, Check Technologies, Felyx, GoAbout, OV-fiets). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
