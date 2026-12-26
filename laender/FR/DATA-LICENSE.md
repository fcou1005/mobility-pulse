# Daten und Lizenzen

Stand: 2026-12-26T21:39:55.507Z · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.

Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).

## Veröffentlichung von Ereignissen und Zellen

Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens 5 Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab 5 Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab 2 erwarteten Fahrten aus mindestens 5 Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).

## Live-Bestand und Momentaufnahmen

Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).

## Grundlagen

- Gemeindegrenzen: geoBoundaries (gbOpen ADM5, Open Data Commons Attribution License 1.0, Quelle: Republic of France, Regulatory Authority for Electronic Communications, Posts and Press Distribution (ARCEP)), www.geoboundaries.org – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe `land.json`.
- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).
- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).
- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.
- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).
- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).
- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.
- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.
- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.

## Quellen nach Lizenz

273 Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).

| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |
|---|---|---|---|
| ohne Angabe | ungeklärt (ohne Angabe) | 196 | 7 Vallées Vélo, Altervelo Libre-service, BreizhGo, bus 2 Roues, BYCOR, C-Vélo, CaliVélo, CapCotentin, CHATELLERAULT, Cité Cycle, Clem', Cycl'AM, Cyclolibre, Cyclovis, Cykleo SAS, Ecovelo, Estrées Saint Denis, Fifteen SAS, Getaround, Gévaudan, Impulsyon, Karu'Vélo, La Baule, Le Marcel, Le Vélo par TBM u. a. (67) |
| ODbL-1.0 (https://spdx.org/licenses/ODbL-1.0.html) | ja (Namensnennung, gleiche Bedingungen) | 23 | Veloc'Ouest, Mobil'éco, Fifteen, levélo, RTTB, Ville de Landerneau, Vélogik, Vélo Fluo Grand-Est, fifteen, Saint-Brieuc Armor Agglomération, TaM, CCBP, velogik et fifteen, vélogik, Communauté d’Agglomération d’Épinal, transdev |
| CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/) | ja (frei) | 21 | Alpes Autopartage, Citédia Services, SCIC AUPA, Alter Services, Autopartage Bourgogne Franche-Comté, Citiz Développement, Autocool, SCIC Autotrement, Régie des Transports Poitevins (RTP), Citiz La Rochelle, Lilas Autopartage, SPL Mobilités, Citiz Nantes, Mobilib, Autopartage Provence, SPL Citédia Métropole, Donkey Republic, Strasbourg Mobilités Vélo, 55 rue du Marché Gare, 67000 Strasbourg, nextbike France, 17 Avenue de Strasbourg, 68350 Brunstatt-Didenheim |
| https://www.li.me/gbfs-terms | nein (Lime Public GBFS Terms: Nutzung nur für interne, nicht kommerzielle Zwecke) | 11 | Lime |
| https://developer.jcdecaux.com/files/Open-Licence-fr.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 8 | Compte Mobilité, Naolib, Velam, VélÔ, Vélo'v, VélO2, VéloCité, VélOstan'lib |
| ohne Angabe | nein (Dott-Direktfeed ohne Lizenzangabe: Dott stellt die Daten nur unter einem API-Lizenzvertrag bereit) | 7 | Dott |
| https://www.bird.co/wp-content/uploads/2019/03/GBFS-Data-License-Agreement-2018-09-25.pdf | ungeklärt (eigene Bedingungen des Betreibers) | 6 | Bird Rides, Inc. |
| Licence Ouverte (https://www.etalab.gouv.fr/licence-ouverte-open-licence/) | ungeklärt (eigene Bedingungen des Betreibers) | 1 | Communauté d'Agglomération de La Rochelle |

## Kommerzielle Nutzung je Anbieter

Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).

| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |
|---|---|---|---|---|---|
| Getaround | 101 | 0 | 0 | 101 | ungeklärt |
| Citiz | 15 | 15 | 0 | 0 | ja |
| Pony | 13 | 0 | 0 | 13 | ungeklärt |
| Lime | 10 | 0 | 10 | 0 | nein |
| Voi | 8 | 0 | 0 | 8 | ungeklärt |
| Dott | 7 | 0 | 7 | 0 | nein |
| Bird | 6 | 0 | 0 | 6 | ungeklärt |
| Ecovelo | 4 | 0 | 0 | 4 | ungeklärt |
| Yego | 4 | 0 | 0 | 4 | ungeklärt |
| nextbike | 3 | 3 | 0 | 0 | ja |
| Vélo Modalis | 3 | 3 | 0 | 0 | ja |
| Fifteen | 2 | 0 | 0 | 2 | ungeklärt |
| Vélib' | 2 | 0 | 0 | 2 | ungeklärt |
| 7 Vallées Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| Altervelo Libre-service | 1 | 0 | 0 | 1 | ungeklärt |
| AQTA | 1 | 1 | 0 | 0 | ja |
| Auto-en-Velay | 1 | 1 | 0 | 0 | ja |
| BreizhGo | 1 | 0 | 0 | 1 | ungeklärt |
| Brennus à Vélo ( ) | 1 | 1 | 0 | 0 | ja |
| bus 2 Roues | 1 | 0 | 0 | 1 | ungeklärt |
| BYCOR | 1 | 0 | 0 | 1 | ungeklärt |
| C-Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| CaliVélo | 1 | 0 | 0 | 1 | ungeklärt |
| CapCotentin | 1 | 0 | 0 | 1 | ungeklärt |
| CHATELLERAULT | 1 | 0 | 0 | 1 | ungeklärt |
| Cité Cycle | 1 | 0 | 0 | 1 | ungeklärt |
| Citédia Services | 1 | 1 | 0 | 0 | ja |
| Clem | 1 | 0 | 0 | 1 | ungeklärt |
| Compte Mobilité | 1 | 0 | 0 | 1 | ungeklärt |
| Cycl'AM | 1 | 0 | 0 | 1 | ungeklärt |
| Cyclolibre | 1 | 0 | 0 | 1 | ungeklärt |
| Cyclovis | 1 | 0 | 0 | 1 | ungeklärt |
| DiviaVélodi | 1 | 0 | 0 | 1 | ungeklärt |
| Donkey Republic | 1 | 1 | 0 | 0 | ja |
| Estrées Saint Denis | 1 | 0 | 0 | 1 | ungeklärt |
| Gévaudan | 1 | 0 | 0 | 1 | ungeklärt |
| GraouLib' | 1 | 1 | 0 | 0 | ja |
| IDEcycle ( ) | 1 | 1 | 0 | 0 | ja |
| Impulsyon | 1 | 0 | 0 | 1 | ungeklärt |
| Karu'Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| La Baule | 1 | 0 | 0 | 1 | ungeklärt |
| Le Marcel | 1 | 0 | 0 | 1 | ungeklärt |
| Le Vélo par TBM | 1 | 0 | 0 | 1 | ungeklärt |
| LE vélo STAR | 1 | 0 | 0 | 1 | ungeklärt |
| Leo and Go | 1 | 0 | 0 | 1 | ungeklärt |
| Les Petites Reines | 1 | 0 | 0 | 1 | ungeklärt |
| levélo | 1 | 1 | 0 | 0 | ja |
| Libélo | 1 | 0 | 0 | 1 | ungeklärt |
| LOVELO Libre-service | 1 | 0 | 0 | 1 | ungeklärt |
| Marguerite - Véhicule en libre-service à | 1 | 0 | 0 | 1 | ungeklärt |
| MontenVélo | 1 | 1 | 0 | 0 | ja |
| Naolib | 1 | 0 | 0 | 1 | ungeklärt |
| Naolib Micromob' | 1 | 0 | 0 | 1 | ungeklärt |
| NemoVélo | 1 | 0 | 0 | 1 | ungeklärt |
| Ogalo Cyclette | 1 | 0 | 0 | 1 | ungeklärt |
| OLORON | 1 | 0 | 0 | 1 | ungeklärt |
| Optymo | 1 | 1 | 0 | 0 | ja |
| Optymo Auto libre-service | 1 | 0 | 0 | 1 | ungeklärt |
| PAYS D'OPALE | 1 | 0 | 0 | 1 | ungeklärt |
| PAYS DE L'ARBRESLE - VEL'PAR | 1 | 0 | 0 | 1 | ungeklärt |
| Pays des Herbiers Mobilités | 1 | 0 | 0 | 1 | ungeklärt |
| PAYS DU COQUELICOT | 1 | 0 | 0 | 1 | ungeklärt |
| Périvélo | 1 | 0 | 0 | 1 | ungeklärt |
| Porte de Vassivière | 1 | 0 | 0 | 1 | ungeklärt |
| Rhoule | 1 | 0 | 0 | 1 | ungeklärt |
| RLV'Lib | 1 | 0 | 0 | 1 | ungeklärt |
| Rubis'Velo | 1 | 0 | 0 | 1 | ungeklärt |
| Semo Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| Tempovelo | 1 | 0 | 0 | 1 | ungeklärt |
| Ti Vélo | 1 | 1 | 0 | 0 | ja |
| TLP Mobilites | 1 | 0 | 0 | 1 | ungeklärt |
| Twisto Vélolib | 1 | 1 | 0 | 0 | ja |
| V'lille | 1 | 0 | 0 | 1 | ungeklärt |
| VALLEE D'OSSAU | 1 | 0 | 0 | 1 | ungeklärt |
| Vel’in | 1 | 0 | 0 | 1 | ungeklärt |
| Vél'in | 1 | 0 | 0 | 1 | ungeklärt |
| Velam | 1 | 0 | 0 | 1 | ungeklärt |
| Velect'in | 1 | 0 | 0 | 1 | ungeklärt |
| Vélitul | 1 | 0 | 0 | 1 | ungeklärt |
| Vélivert | 1 | 1 | 0 | 0 | ja |
| VélÔ | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo d'Aqui | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo Fluo Grand-Est | 1 | 1 | 0 | 0 | ja |
| Vélo Modalis Grand | 1 | 1 | 0 | 0 | ja |
| Vélo Tanlib | 1 | 0 | 0 | 1 | ungeklärt |
| VELO VEZERE | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo'Baie | 1 | 1 | 0 | 0 | ja |
| Velo'C | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo'Cité | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo'v | 1 | 0 | 0 | 1 | ungeklärt |
| Vélo+/VéloTAO | 1 | 0 | 0 | 1 | ungeklärt |
| VélO2 | 1 | 0 | 0 | 1 | ungeklärt |
| VéloCité | 1 | 0 | 0 | 1 | ungeklärt |
| Vélomagg | 1 | 1 | 0 | 0 | ja |
| VéloMoove | 1 | 1 | 0 | 0 | ja |
| Vélonecy | 1 | 1 | 0 | 0 | ja |
| Vélopop | 1 | 1 | 0 | 0 | ja |
| VélOstan'lib | 1 | 0 | 0 | 1 | ungeklärt |
| VéloZef | 1 | 1 | 0 | 0 | ja |
| VélYcéo | 1 | 0 | 0 | 1 | ungeklärt |
| Vernou Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| Vertuose | 1 | 0 | 0 | 1 | ungeklärt |
| Viavélo | 1 | 0 | 0 | 1 | ungeklärt |
| Vilvolt | 1 | 1 | 0 | 0 | ja |
| Vivélo | 1 | 1 | 0 | 0 | ja |
| Yélo Vélo | 1 | 0 | 0 | 1 | ungeklärt |
| Zebullo | 1 | 0 | 0 | 1 | ungeklärt |

## Fahrzeuge nach Zweck

Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.

| Zweck | erlaubt | vorher fragen | nicht erlaubt |
|---|---|---|---|
| intern auswerten | 28,1 % | 71,9 % | 0,0 % |
| veröffentlichen (nicht kommerziell) | 10,9 % | 71,9 % | 17,2 % |
| kommerziell | 10,9 % | 71,9 % | 17,2 % |

| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |
|---|---|---|---|
| Paris | 21785 | 0,0 % | Lime (nicht erlaubt, 7718) |
| Marseille | 6882 | 35,5 % | Voi (fragen, 2065) |
| Lyon | 5741 | 2,6 % | Vélo'v (fragen, 2769) |
| Bordeaux | 4131 | 2,0 % | Le Vélo par TBM (fragen, 1309) |
| Toulouse | 3811 | 2,5 % | VélÔ (fragen, 3227) |
| Lille | 2251 | 2,5 % | V'lille (fragen, 1206) |
| Nice | 2054 | 0,0 % | Lime (nicht erlaubt, 874) |
| Nantes | 1699 | 0,6 % | Voi (fragen, 1500) |
| Grenoble | 1229 | 6,7 % | Voi (fragen, 1117) |
| Le Havre | 1131 | 0,0 % | Voi (fragen, 1131) |
| Villeurbanne | 934 | 1,6 % | Vélo'v (fragen, 813) |
| Angers | 849 | 2,6 % | Pony (fragen, 764) |
| Poitiers | 678 | 2,4 % | Pony (fragen, 651) |
| Roubaix | 665 | 0,5 % | Lime (nicht erlaubt, 522) |
| Villeneuve-d'Ascq | 637 | 0,5 % | Lime (nicht erlaubt, 410) |

## Lizenzänderungen (30 Tage)

Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).

Keine.

## Weitergabe unter gleichen Bedingungen

In diesem Stand liefert keine Quelle Daten unter CC BY-SA.
Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.

Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (203: 7 Vallées Vélo, Altervelo Libre-service, BreizhGo, bus 2 Roues, BYCOR, C-Vélo, CaliVélo, CapCotentin, CHATELLERAULT, Cité Cycle, Clem, Cycl'AM, Cyclolibre, Cyclovis, DiviaVélodi, Dott, Ecovelo, Estrées Saint Denis, Fifteen, Getaround, Gévaudan, Impulsyon, Karu'Vélo, La Baule, Le Marcel, Le Vélo par TBM, LE vélo STAR, Leo and Go, Les Petites Reines, Libélo, LOVELO Libre-service, Marguerite - Véhicule en libre-service à, Naolib Micromob', NemoVélo, Ogalo Cyclette, OLORON, Optymo Auto libre-service, PAYS D'OPALE, PAYS DE L'ARBRESLE - VEL'PAR, Pays des Herbiers Mobilités, PAYS DU COQUELICOT, Périvélo, Pony, Porte de Vassivière, Rhoule, RLV'Lib, Rubis'Velo, Semo Vélo, Tempovelo, TLP Mobilites, V'lille, VALLEE D'OSSAU, Vel’in, Vél'in, Velect'in, Vélib', Vélitul, Vélo d'Aqui, Vélo Tanlib, VELO VEZERE, Velo'C, Vélo'Cité, Vélo+/VéloTAO, VélYcéo, Vernou Vélo, Vertuose, Viavélo, Voi, Yego, Zebullo). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.
