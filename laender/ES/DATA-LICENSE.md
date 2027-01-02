# Daten und Lizenzen

Stand: 2027-01-02T16:34:46.234Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM3, Creative Commons Attribution 4.0 International (CC BY 4.0), Quelle: Open Data ESRI, IGN Central Registry of Cartography Area), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- ÖPNV-Echtzeit und Haltestellen (`incidents/<Tag>.json`, `oepnv/`): Renfe Cercanías (data.renfe.com, CC BY 4.0).
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

72 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 51 | Instituto Tecnológico de Castilla y León (ITCL), Promociones e Iniciativas Municipales de Elche, S.A., Maquiver S.L.U., Ajuntament de Castelló de la Plana, Bicicoruña, 2K SYSTEMS, S.L., Bike Works Naron, bicimad, Bicing, BicinRivas, Movilidad Urbana Sostenible SLU, Bizi, Cooltra, Dbizi, Dott, Citybike España S.L.U., Fifteen SAS, REUS MOBILITAT I SERVEIS SA, Getaround, ICNITA S.L., Bicincitta Italia S.r.l., Nextbike GmbH, Valladolid |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 15 | Donkey Republic, Nave de SUMARTE, rúa Laxobre, 19. Lugar de Laxobre, Arteixo, 15142 Arteixo, Movilidad Urbana Sostenible, S.L., c/ Manyo 24, Parque Empresarial Táctica, 46980, Patenta - Valencia, Spain, nextbike GmbH, TIER Mobility SE, Karl-Heine-Str. 46, 04229 Leipzig, Germany, UTE Bizkaiabizi LEIOA, C/ P.A.E. IBARRABARRI, PAB. 13 E,48940 LEIOA - BIZKAIA, Movilidad Urbana Sostenible S.L MOVUS, Societat Municipal d’Aparcaments i Projectes, S.A., Ctra. de Manacor, 70, 07007 Palma, Illes Balears, Spain, Exterior Plus, Ctra. del Cortijo Nr. 35, Km 26006 Logroño, UTE BICIS SANTANDER C. Peña Sagra, 4,39011 Santander, Cantabria, Spain, Avenida Alcalde José Ramirez Betancourt 33, Las Palmas de Gran Canaria, Las Palmas. 35004 Spain, C/Manyà 24, Parque Empresarial Táctica – 46980 Paterna, Valencia (España), lovesharing, Av. Rafael Cabrera 24, Portal 22b, Oficina 10, Las Palmas, Spain, C. Sierra de María, 9, 04720 El Parador de las Hortichuelas, Almería, Spanien, Leonbici nextbike GmbH y autobuses urbanos de León SA UTE, Poligono Industrial Vilecha Oeste s/n, 24192 León |
| https://www.bird.co/wp-content/uploads/2019/03/GBFS-Data-License-Agreement-2018-09-25.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 3 | Bird Rides, Inc. |
| ODbL-1.0 (https://spdx.org/licenses/ODbL-1.0.html) | ja (Namensnennung, gleiche Bedingungen) | 1 | Fifteen and Movus |
| Open Licence (https://developer.jcdecaux.com/#/opendata/licence) | ungeklärt (eigene Bedingungen des Betreibers) | 1 | JCDecaux |
| https://developer.jcdecaux.com/files/Open-Licence-fr.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 1 | Valenbisi |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| nextbike | 15 | 14 | 0 | 1 | teils |
| Getaround | 9 | 0 | 0 | 9 | ungeklärt |
| Cooltra | 4 | 0 | 0 | 4 | ungeklärt |
| Bird | 3 | 0 | 0 | 3 | ungeklärt |
| Dott | 3 | 0 | 0 | 3 | ungeklärt |
| Bizi | 2 | 0 | 0 | 2 | ungeklärt |
| Aduriz en Bici | 1 | 0 | 0 | 1 | ungeklärt |
| AlbaBici | 1 | 0 | 0 | 1 | ungeklärt |
| Betanzos | 1 | 0 | 0 | 1 | ungeklärt |
| BiBa | 1 | 0 | 0 | 1 | ungeklärt |
| Bici | 1 | 0 | 0 | 1 | ungeklärt |
| BiciAlcázar | 1 | 0 | 0 | 1 | ungeklärt |
| BiciArousa | 1 | 0 | 0 | 1 | ungeklärt |
| BiciBur | 1 | 0 | 0 | 1 | ungeklärt |
| Bicicas | 1 | 0 | 0 | 1 | ungeklärt |
| BiciCastro | 1 | 0 | 0 | 1 | ungeklärt |
| Bicicoruña | 1 | 0 | 0 | 1 | ungeklärt |
| BiciFerrolTerra | 1 | 0 | 0 | 1 | ungeklärt |
| bicimad | 1 | 0 | 0 | 1 | ungeklärt |
| Bicing | 1 | 0 | 0 | 1 | ungeklärt |
| BicinRivas | 1 | 0 | 0 | 1 | ungeklärt |
| Bicisanvi | 1 | 0 | 0 | 1 | ungeklärt |
| BikEnmedio | 1 | 0 | 0 | 1 | ungeklärt |
| Cenibici | 1 | 0 | 0 | 1 | ungeklärt |
| Clunia Volve | 1 | 0 | 0 | 1 | ungeklärt |
| Dbizi | 1 | 0 | 0 | 1 | ungeklärt |
| Donkey Republic | 1 | 1 | 0 | 0 | ja |
| en Bici | 1 | 0 | 0 | 1 | ungeklärt |
| ENKbike | 1 | 0 | 0 | 1 | ungeklärt |
| Fifteen | 1 | 0 | 0 | 1 | ungeklärt |
| Ganxeta | 1 | 0 | 0 | 1 | ungeklärt |
| Girocleta | 1 | 0 | 0 | 1 | ungeklärt |
| MIBISI | 1 | 0 | 0 | 1 | ungeklärt |
| MugiBIKE (Vitoria) | 1 | 1 | 0 | 0 | ja |
| nbici | 1 | 0 | 0 | 1 | ungeklärt |
| Pedaleando por (BeALLER) | 1 | 0 | 0 | 1 | ungeklärt |
| Sevici | 1 | 0 | 0 | 1 | ungeklärt |
| VaiBike | 1 | 0 | 0 | 1 | ungeklärt |
| Valenbisi | 1 | 0 | 0 | 1 | ungeklärt |
| Valladolid | 1 | 0 | 0 | 1 | ungeklärt |
| VerdeCiclos | 1 | 0 | 0 | 1 | ungeklärt |
| Vive | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 15,2 % | 84,8 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 15,2 % | 84,8 % | 0,0 % |
| kommerziell | 15,2 % | 84,8 % | 0,0 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Madrid | 6812 | 0,0 % | bicimad (fragen, 5729) |
| Barcelona | 4935 | 1,6 % | Bicing (fragen, 4781) |
| València | 2522 | 0,5 % | Valenbisi (fragen, 2105) |
| Sevilla | 2514 | 0,0 % | Sevici (fragen, 2187) |
| Valladolid | 1881 | 0,0 % | Valladolid (fragen, 1881) |
| Zaragoza | 1190 | 0,0 % | Bizi (fragen, 1190) |
| Elche/Elx | 822 | 0,0 % | Bici (fragen, 818) |
| Palma | 574 | 100,0 % | – |
| Bilbao | 571 | 3,9 % | Bizi (fragen, 549) |
| Pozuelo de Alarcón | 432 | 0,0 % | bicimad (fragen, 432) |
| Donostia/San Sebastián | 424 | 0,0 % | Dbizi (fragen, 424) |
| A Coruña | 381 | 2,4 % | Bicicoruña (fragen, 372) |
| León | 364 | 100,0 % | – |
| Girona | 339 | 0,0 % | Girocleta (fragen, 339) |
| Rivas-Vaciamadrid | 336 | 0,0 % | BicinRivas (fragen, 336) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

| Tag | Anbieter | Feeds | vorher | nachher | kommerziell |
|---|---|---|---|---|---|
| 2026-12-29 | Cooltra | 1 | https://developer.jcdecaux.com/files/Open-Licence-fr.pdf | ohne Angabe | ungeklärt → ungeklärt |

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (51: Aduriz en Bici, AlbaBici, Betanzos, BiBa, Bici, BiciAlcázar, BiciArousa, BiciBur, Bicicas, BiciCastro, Bicicoruña, BiciFerrolTerra, bicimad, Bicing, BicinRivas, Bicisanvi, BikEnmedio, Bizi, Cenibici, Clunia Volve, Cooltra, Dbizi, Dott, en Bici, ENKbike, Fifteen, Ganxeta, Getaround, Girocleta, MIBISI, nbici, nextbike, Pedaleando por (BeALLER), VaiBike, Valladolid, VerdeCiclos, Vive). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
