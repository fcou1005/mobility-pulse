# Daten und Lizenzen

Stand: 2026-12-19T11:11:51.303Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM2, CC0 1.0 Universal (CC0 1.0) Public Domain Dedication, Quelle: Wikipedia), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

20 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 13 | Município de Almeirim, Wegoshare, Lda, Município de Ovar, Share2Go - Mobilidade Partilhada, Sociedade Unipessoal Lda, Município de Leiria, Share2Go - Mobilidade Partilhada, Sociedade Unipessoal Lda, Bora, SOLTRÁFEGO, SA, Município de Figueira da Foz, Wegoshare, Lda, EMEL, CIM Médio Tejo, Município de Rio Maior, Wegoshare, Lda, Infralobo, Wegoshare, Lda, Município de Trofa, Share2Go - Mobilidade Partilhada, Sociedade Unipessoal Lda, Município de Fafe, Share2Go - Mobilidade Partilhada, Sociedade Unipessoal Lda |
| https://www.bird.co/wp-content/uploads/2019/03/GBFS-Data-License-Agreement-2018-09-25.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 5 | Bird Rides, Inc. |
| https://www.li.me/gbfs-terms | nein (Lime Public GBFS Terms: Nutzung nur für interne, nicht kommerzielle Zwecke) | 1 | Lime |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 1 | Minho Bus - Transportes do Minho Soc. Unip. Lda Praça da Estação Rodoviária, 4700 - 377 Braga |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Bird | 5 | 0 | 0 | 5 | ungeklärt |
| AlGira | 1 | 0 | 0 | 1 | ungeklärt |
| BIA | 1 | 0 | 0 | 1 | ungeklärt |
| biclis | 1 | 0 | 0 | 1 | ungeklärt |
| Bora | 1 | 0 | 0 | 1 | ungeklärt |
| BUGA | 1 | 0 | 0 | 1 | ungeklärt |
| Figas | 1 | 0 | 0 | 1 | ungeklärt |
| Gira | 1 | 0 | 0 | 1 | ungeklärt |
| Lime | 1 | 0 | 1 | 0 | nein |
| meioB | 1 | 0 | 0 | 1 | ungeklärt |
| nextbike | 1 | 1 | 0 | 0 | ja |
| Pombike | 1 | 0 | 0 | 1 | ungeklärt |
| RMBikes | 1 | 0 | 0 | 1 | ungeklärt |
| Smart Bikes by Infralobo | 1 | 0 | 0 | 1 | ungeklärt |
| Trofinetes | 1 | 0 | 0 | 1 | ungeklärt |
| Vitelinhas | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 79,3 % | 20,7 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 6,8 % | 20,7 % | 72,5 % |
| kommerziell | 6,8 % | 20,7 % | 72,5 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Lisboa | 1478 | 0,0 % | Lime (nicht erlaubt, 1478) |
| Barcelos | 139 | 100,0 % | – |
| Aveiro | 86 | 0,0 % | BUGA (fragen, 86) |
| Golega | 37 | 0,0 % | meioB (fragen, 37) |
| Figueira da Foz | 36 | 0,0 % | Figas (fragen, 36) |
| Leiria | 24 | 0,0 % | biclis (fragen, 24) |
| Rio Maior | 19 | 0,0 % | RMBikes (fragen, 19) |
| Ourem | 19 | 0,0 % | meioB (fragen, 19) |
| Gaviao | 19 | 0,0 % | meioB (fragen, 19) |
| Torres Novas | 18 | 0,0 % | meioB (fragen, 18) |
| Ferreira do Zezere | 16 | 0,0 % | meioB (fragen, 16) |
| Serta | 15 | 0,0 % | meioB (fragen, 15) |
| Tomar | 15 | 0,0 % | meioB (fragen, 15) |
| Chamusca | 14 | 0,0 % | meioB (fragen, 14) |
| Ovar | 13 | 0,0 % | BIA (fragen, 13) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

Keine.

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (13: AlGira, BIA, biclis, Bora, BUGA, Figas, Gira, meioB, Pombike, RMBikes, Smart Bikes by Infralobo, Trofinetes, Vitelinhas). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
