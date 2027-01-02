# Daten und Lizenzen

Stand: 2027-01-02T16:33:43.367Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM4, Creative Commons Attribution 3.0 License, Quelle: ISTAT, National Institute of Statistics), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

132 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 129 | Comunicare S.r.l., Ecospazio Logiss S.r.l., IGPDecaux S.p.A., Cooltra, Bicincitta Italia S.r.l., Nextbike GmbH |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 2 | TIER Mobility SE Filiale Italiana, Corso Massimo d'Azeglio 57, 10126 Torino, Italia, nextbike GmbH, Karl-Heine-Str. 46, 04229 Leipzig |
| https://www.bird.co/wp-content/uploads/2019/03/GBFS-Data-License-Agreement-2018-09-25.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 1 | Bird Rides, Inc. |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Bicincittà | 39 | 0 | 0 | 39 | ungeklärt |
| Mi Muovo in Bici | 9 | 0 | 0 | 9 | ungeklärt |
| Bici | 3 | 0 | 0 | 3 | ungeklärt |
| Cooltra | 3 | 0 | 0 | 3 | ungeklärt |
| in Bici | 3 | 0 | 0 | 3 | ungeklärt |
| Mi Muovo in bici | 3 | 0 | 0 | 3 | ungeklärt |
| nextbike | 3 | 2 | 0 | 1 | teils |
| Bike | 2 | 0 | 0 | 2 | ungeklärt |
| e.motion | 2 | 0 | 0 | 2 | ungeklärt |
| Alba | 1 | 0 | 0 | 1 | ungeklärt |
| ARbike | 1 | 0 | 0 | 1 | ungeklärt |
| Ascoli Piceno | 1 | 0 | 0 | 1 | ungeklärt |
| Bici in | 1 | 0 | 0 | 1 | ungeklärt |
| Bici in Busto | 1 | 0 | 0 | 1 | ungeklärt |
| BICI&CO | 1 | 0 | 0 | 1 | ungeklärt |
| bicimia | 1 | 0 | 0 | 1 | ungeklärt |
| Bicin | 1 | 0 | 0 | 1 | ungeklärt |
| Biella | 1 | 0 | 0 | 1 | ungeklärt |
| BiGi | 1 | 0 | 0 | 1 | ungeklärt |
| BIKE | 1 | 0 | 0 | 1 | ungeklärt |
| Bikemi | 1 | 0 | 0 | 1 | ungeklärt |
| Bird | 1 | 0 | 0 | 1 | ungeklärt |
| BiTS | 1 | 0 | 0 | 1 | ungeklärt |
| ByBike | 1 | 0 | 0 | 1 | ungeklärt |
| Cagliari | 1 | 0 | 0 | 1 | ungeklärt |
| Carbonia | 1 | 0 | 0 | 1 | ungeklärt |
| Cassano d'Adda | 1 | 0 | 0 | 1 | ungeklärt |
| Castellucchio | 1 | 0 | 0 | 1 | ungeklärt |
| Chivasso | 1 | 0 | 0 | 1 | ungeklärt |
| Ciclopi | 1 | 0 | 0 | 1 | ungeklärt |
| Civitavecchia | 1 | 0 | 0 | 1 | ungeklärt |
| Comunità Montana Valli dell'Ossola | 1 | 0 | 0 | 1 | ungeklärt |
| Costa Blu | 1 | 0 | 0 | 1 | ungeklärt |
| Cuneo | 1 | 0 | 0 | 1 | ungeklärt |
| Enna | 1 | 0 | 0 | 1 | ungeklärt |
| FRee Bike sharing | 1 | 0 | 0 | 1 | ungeklärt |
| Gimme Bike | 1 | 0 | 0 | 1 | ungeklärt |
| GoodBike | 1 | 0 | 0 | 1 | ungeklärt |
| Gülf - das Gültsteiner Lastenrad | 1 | 0 | 0 | 1 | ungeklärt |
| in bici | 1 | 0 | 0 | 1 | ungeklärt |
| inBici | 1 | 0 | 0 | 1 | ungeklärt |
| lecce | 1 | 0 | 0 | 1 | ungeklärt |
| LonganoinBici | 1 | 0 | 0 | 1 | ungeklärt |
| Manerba in Bici | 1 | 0 | 0 | 1 | ungeklärt |
| Mar e Bici | 1 | 0 | 0 | 1 | ungeklärt |
| Meglio in Bici | 1 | 0 | 0 | 1 | ungeklärt |
| nbici | 1 | 0 | 0 | 1 | ungeklärt |
| nBici | 1 | 0 | 0 | 1 | ungeklärt |
| Novara | 1 | 0 | 0 | 1 | ungeklärt |
| Parkinbici | 1 | 0 | 0 | 1 | ungeklärt |
| Pinerolo | 1 | 0 | 0 | 1 | ungeklärt |
| PisTA! | 1 | 0 | 0 | 1 | ungeklärt |
| Pordenone | 1 | 0 | 0 | 1 | ungeklärt |
| Portofino Park and Bike | 1 | 0 | 0 | 1 | ungeklärt |
| Prata Camportaccio | 1 | 0 | 0 | 1 | ungeklärt |
| Saluzzo | 1 | 0 | 0 | 1 | ungeklärt |
| Savigliano | 1 | 0 | 0 | 1 | ungeklärt |
| Savona | 1 | 0 | 0 | 1 | ungeklärt |
| Scegli in Bici | 1 | 0 | 0 | 1 | ungeklärt |
| Sellero | 1 | 0 | 0 | 1 | ungeklärt |
| Sipedala | 1 | 0 | 0 | 1 | ungeklärt |
| Sondrio | 1 | 0 | 0 | 1 | ungeklärt |
| Speziainbici | 1 | 0 | 0 | 1 | ungeklärt |
| Terni | 1 | 0 | 0 | 1 | ungeklärt |
| Tigullionbike | 1 | 0 | 0 | 1 | ungeklärt |
| Tradate | 1 | 0 | 0 | 1 | ungeklärt |
| Treviso | 1 | 0 | 0 | 1 | ungeklärt |
| Udine | 1 | 0 | 0 | 1 | ungeklärt |
| Ugento | 1 | 0 | 0 | 1 | ungeklärt |
| Ustica | 1 | 0 | 0 | 1 | ungeklärt |
| Venezia | 1 | 0 | 0 | 1 | ungeklärt |
| Vercelli | 1 | 0 | 0 | 1 | ungeklärt |
| We Love bike | 1 | 0 | 0 | 1 | ungeklärt |
| Zena By Bike | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 4,1 % | 95,9 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 4,1 % | 95,9 % | 0,0 % |
| kommerziell | 4,1 % | 95,9 % | 0,0 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Milano | 6644 | 0,0 % | Bikemi (fragen, 4960) |
| Roma | 1440 | 0,0 % | Cooltra (fragen, 1430) |
| Bergamo | 548 | 78,1 % | BiGi (fragen, 115) |
| Verona | 424 | 0,0 % | Bike (fragen, 424) |
| Torino | 319 | 0,0 % | Cooltra (fragen, 319) |
| Pisa | 147 | 0,0 % | Ciclopi (fragen, 137) |
| Rovereto | 109 | 0,0 % | e.motion (fragen, 109) |
| Venezia | 95 | 0,0 % | Venezia (fragen, 95) |
| Senigallia | 93 | 100,0 % | – |
| Reggio nell'Emilia | 80 | 0,0 % | Mi Muovo in Bici (fragen, 80) |
| Trieste | 78 | 0,0 % | BiTS (fragen, 78) |
| Terni | 72 | 0,0 % | Terni (fragen, 72) |
| Savigliano | 70 | 0,0 % | Savigliano (fragen, 70) |
| Novara | 70 | 0,0 % | Novara (fragen, 70) |
| Forlì | 67 | 0,0 % | Mi Muovo in Bici (fragen, 67) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

Keine.

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (129: Alba, ARbike, Ascoli Piceno, Bici, Bici in, Bici in Busto, BICI&CO, bicimia, Bicin, Bicincittà, Biella, BiGi, Bike, BIKE, Bikemi, BiTS, ByBike, Cagliari, Carbonia, Cassano d'Adda, Castellucchio, Chivasso, Ciclopi, Civitavecchia, Comunità Montana Valli dell'Ossola, Cooltra, Costa Blu, Cuneo, e.motion, Enna, FRee Bike sharing, Gimme Bike, GoodBike, Gülf - das Gültsteiner Lastenrad, in bici, in Bici, inBici, lecce, LonganoinBici, Manerba in Bici, Mar e Bici, Meglio in Bici, Mi Muovo in bici, Mi Muovo in Bici, nbici, nBici, nextbike, Novara, Parkinbici, Pinerolo, PisTA!, Pordenone, Portofino Park and Bike, Prata Camportaccio, Saluzzo, Savigliano, Savona, Scegli in Bici, Sellero, Sipedala, Sondrio, Speziainbici, Terni, Tigullionbike, Tradate, Treviso, Udine, Ugento, Ustica, Venezia, Vercelli, We Love bike, Zena By Bike). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
