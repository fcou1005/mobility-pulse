# Datenformate

Erzeugt aus `schemas/*.schema.json` mit `node scripts/schemas-doc.mjs` – nicht von Hand ändern. Jede Datei dieser Familien trägt vorn
`schemaVersion` („MAJOR.MINOR“). Neue Felder erhöhen MINOR, ein weggefallenes Feld oder eine geänderte Bedeutung MAJOR; passt die
MAJOR-Version nicht zur Seite, zeigt das Dashboard einen Hinweis. Geprüft wird mit `node test/schema.mjs` (Fixture) und
`node test/schema.mjs <Checkout des Branches data>`. Felder, die hier nicht stehen, sind erlaubt, aber nicht zugesichert.

| Familie | Version | Dateien |
| --- | --- | --- |
| [status](#status) | 2.0 | `status.json` |
| [latest](#latest) | 1.6 | `latest.json` |
| [sources](#sources) | 1.1 | `sources.json` |
| [history](#history) | 1.1 | `history/index.json`, `history/<Tag>.json` |
| [events](#events) | 1.2 | `events/index.json`, `events/<Tag>.json`, `events/<Tag>/<Land>.json`, `events/hour-totals.json`, `events/daily-summary.json` |
| [cells](#cells) | 1.1 | `cells/<Tag>/<Land>.json` |
| [ops](#ops) | 1.8 | `ops/<Land>.json`, `ops-input/<AGS>.json`, `ops-input/index.json`, `ops-input/fleet/<AGS>.json`, `ops-input/fleet/index.json` |
| [boundaries](#boundaries) | 1.2 | `boundaries/index.json`, `boundaries/<Land>.json` |
| [calib](#calib) | 1.0 | `calib.json` |
| [forecast](#forecast) | 1.31 | `forecast/latest.json`, `forecast/log.json`, `forecast/series.json`, `forecast/dispo.json`, `forecast/fehlbestand.json`, `forecast/moped/…`, `forecast/car/…` |
| [auflagen](#auflagen) | 1.15 | `auflagen/verfuegbarkeit-<Jahr>.json`, `auflagen/alarme.json` |
| [markt](#markt) | 1.3 | `index/<JJJJ-MM>.json`, `index/laufend.json`, `index/index.json`, `markt/wirkung.json`, `markt/scout.json`, `markt/regen.json`, `grafik/index.json`, `offen/index.json` |
| [akku](#akku) | 1.5 | `akku/<AGS>.json`, `akku/bewertung.json` |
| [geo](#geo) | 1.4 | `versorgung/<AGS>.json`, `versorgung/index.json`, `zubringer/index.json`, `namen/<AGS>.json`, `abstell/<AGS>.json`, `unfall/<AGS>.json`, `unfall/index.json`, `umweg/<AGS>.json`, `umweg/index.json`, `pop/index.json` |
| [oepnv](#oepnv) | 1.25 | `oepnv/<AGS>.json`, `oepnv/live/<AGS>.json`, `oepnv/wirkung.json`, `oepnv/index.json` |
| [tokio](#tokio) | 1.0 | `tokio/index.json`, `tokio/stationen.json`, `tokio/stand.json`, `tokio/<Tag>.json` |
| [welt](#welt) | 1.5 | `welt/index.json` |
| [land](#land) | 1.4 | `laender/<Land>/land.json`, `laender/<Land>/schluessel.json` |
| [laden](#laden) | 1.4 | `laden/lage.json` |
| [tanken](#tanken) | 1.0 | `tanken/lage.json` |
| [angebot](#angebot) | 1.0 | `angebot.json` |

## status

status.json – Zustand des letzten Sammler-Laufs. Kleine Datei, die das Dashboard zuerst lädt: Zeitpunkt, Laufzeit, Phasen, Budget und Trend (S3.2).

Version 2.0 · Schema: [schemas/status.schema.json](../schemas/status.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^2\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `at` | ja | integer |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `complete` | ja | boolean |
| `runMs` |  | integer oder null |
| `level` |  | `"ok"` / `"warn"` / `"fail"` / `null` |
| `phases` | ja | array von array |
| `budget` | ja | object |
| `trend` |  | object oder null |
| `counts` |  | object oder null |
| `byStatus` |  | object oder null |

## latest

latest.json – Bestand des letzten Laufs. Quellen mit Status und Lizenz, Gemeinden, Gruppen je Gemeinde|Anbieter|Art, Summen und Messbasis. latest-core.json (S3.8 Rest): gleiche Datei mit Quellen nur aus den Kernfeldern und leeren groups (lite nennt sie), Start der Disposition.

Version 1.6 · Schema: [schemas/latest.schema.json](../schemas/latest.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `at` | ja | integer |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `runMs` |  | integer oder null |
| `counts` | ja | object |
| `thresholds` |  | object |
| `energy` |  | object |
| `sources` | ja | array von object |
| `municipalities` | ja | object |
| `groups` | ja | object – Je Gemeinde\|Anbieter\|Art die Zähler (emptyStats). Seit 1.4 (10.12.2026) inventory: Fahrzeuge aus Bestandslisten ohne Live-Verfügbarkeit (Quelle mit inventorySince) – im total, nicht in available; nur, wenn &gt; 0. |
| `totals` |  | object |
| `measure` |  | object |
| `presence` |  | object |
| `lite` |  | object – nur latest-core.json: sourceFields = enthaltene Felder je Quelle, groups = false (leer) |

## sources

sources.json – Quellenkatalog. Von scripts/build-catalog.mjs aus den Verzeichnissen gebaut; je Quelle Kennung, Anbieter, API und Adresse.

Version 1.1 · Schema: [schemas/sources.schema.json](../schemas/sources.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `count` | ja | integer |
| `directories` |  | object |
| `probe` |  | object – seit 1.1 (1.01.2027): Suche nach Betreiber-Direktfeeds deutscher Städte (lib/pulse-probe.js) – Zeiger in der Kandidatenliste und Treffer |
| `sources` | ja | array von object |

## history

history/ – Bestandsverlauf je Tag. index.json listet die Tage; &lt;Tag&gt;.json hat je Gruppe (Gemeinde|Anbieter|Art) Reihen über die Laufzeitpunkte t. week.json: Wochenblick je Gemeinde (E-Scooter und Standzeiten über 72 h je Tag, Vergleich mit gestern zur gleichen Uhrzeit).

Version 1.1 · Schema: [schemas/history.schema.json](../schemas/history.schema.json)

### history · index

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `fields` | ja | array von string |
| `updatedAt` | ja | integer |

### history · day

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `t` | ja | array von integer |
| `f` |  | array von `0` / `1` / `null` – je Zeitpunkt 1 = Lauf zählt, 0 = Lauf nach Lücke, null = vor Einführung des Feldes |
| `fields` | ja | array von string |
| `series` | ja | object |

### history · week

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `at` | ja | integer |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `ags` | ja | object |

## events

events/ – Ereignisse je Tag. index.json listet Tage mit Ereignissen und Zellen; &lt;Tag&gt;.json hat Läufe und je Gruppe Stundenreihen (Fahrtbeginne, Umsetzungen, …), nur abgeschlossene Stunden. Ab 1.1 (S3.8) zusätzlich &lt;Tag&gt;/&lt;Land&gt;.json (nur Gruppen des Landes, Feld state), hour-totals.json und daily-summary.json.

Version 1.2 · Schema: [schemas/events.schema.json](../schemas/events.schema.json)

### events · index

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `cellDays` |  | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `updatedAt` | ja | integer |
| `first` |  | boolean oder null |

### events · day

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `runs` | ja | array von array |
| `groups` | ja | object |
| `hourMin` |  | array |
| `vminSmall` |  | object – Seit 1.2 (8.12.2026): nur im Zwischenstand des laufenden Tags – verfügbare Fahrzeugminuten je Stunde der Gruppen, die noch unter 3 Fahrtbeginnen liegen und darum in groups fehlen (lib/pulse-track-publish.js publicEventsDoc). Keine Fahrten, nur Bestand; damit erkennt dataGaps frühmorgens keine Scheinlücken. |
| `published` |  | object – Veröffentlichungsstand; fehlt in Dateien vor dem 2. November 2026 |
| `state` |  | string (Muster `^[A-Z]{2}$`) |

### events · hourTotals

je Tag Läufe und Σ Fahrtbeginne je Stunde über alle Gruppen: das Tagesgang-Profil (lib/pulse-econ.js hourProfile) ohne die Tagesdateien

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `at` | ja | integer |
| `latestAt` |  | integer oder null |
| `days` | ja | object |

### events · summary

Tagessummen je Gruppe (Gemeinde|Anbieter|Art): groups\[key\]\[i\] = Summen der Felder fields am Tag days\[i\] oder null

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `at` | ja | integer |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `fields` | ja | array von string |
| `groups` | ja | object |

## cells

cells/&lt;Tag&gt;/&lt;Land&gt;.json – Zellen je Tageszeit-Band. Je Gemeinde und Rasterzelle Summen je Band; Zellen mit weniger als minCount Ereignissen sind unterdrückt (Summen in below).

Version 1.1 · Schema: [schemas/cells.schema.json](../schemas/cells.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `state` | ja | string (Muster `^[A-Z]{2}$`) |
| `bandMin` |  | array |
| `bandRuns` |  | array |
| `fields` | ja | string – Felder je Zelle: start,end,present,reloc,start×6,present×6,end×6; seit 1.1 (S6.3, 14.11.2026) dazu angebot×6 = Läufe mit mindestens einem verfügbaren Fahrzeug je Band (ältere Tage ohne diese Felder) |
| `munis` | ja | object |
| `below` |  | object |
| `minCount` | ja | integer |
| `suppress` |  | integer |
| `published` |  | object – Veröffentlichungsstand; fehlt in Dateien vor dem 2. November 2026 |

## ops

ops/&lt;Land&gt;.json – Bestand für die Disposition. ops/&lt;Land&gt;.json (Bestand je Land, $defs/state); ab 1.1 (S3.8) ops-input/&lt;AGS&gt;.json mit der Nachfrage-Eingabe der Disposition ($defs/input) und ops-input/index.json. Ab 1.2 ops-input/fleet/&lt;AGS&gt;.json (Bestand einer Gemeinde im Format von $defs/state, Feld ags) und ops-input/fleet/index.json.

Version 1.8 · Schema: [schemas/ops.schema.json](../schemas/ops.schema.json)

### ops · state

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `at` | ja | integer |
| `state` | ja | string (Muster `^[A-Z]{2}$`) |
| `types` | ja | array von string |
| `trackStart` |  | integer oder null |
| `vehicleFields` | ja | string |
| `stationFields` | ja | string |
| `ops` | ja | array von string |
| `munis` | ja | array von string (Muster `^\d{8}$`) |
| `vehicles` | ja | array von array von number / null |
| `stations` | ja | array von array |
| `ags` |  | string (Muster `^\d{8}$`) – nur in ops-input/fleet/&lt;AGS&gt;.json: die Gemeinde des Ausschnitts |

### ops · input

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `state` | ja | string (Muster `^[A-Z]{2}$`) |
| `bbox` |  | null oder array von number |
| `cellDays` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `cells` | ja | array von object |

### ops · inputIndex

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `at` | ja | integer |
| `cellDays` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `ags` | ja | array von string (Muster `^\d{8}$`) |
| `compact` |  | integer – S3.8 Rest: Version von ops-input/cells/&lt;AGS&gt;.json, wenn die spaltenweise Datei für alle Gemeinden geschrieben ist |
| `unwetter` |  | object – Seit 1.6 (11.12.2026, S-7): DWD-Warnungen der nächsten 12 Std., die abgestellte Fahrzeuge gefährden (lib/pulse-unwetter.js: Sturm ab Sturmböen, Glätte/Glatteis, Schnee ab markant, Gewitter ab unwetterartig), je Gemeinde mit Disposition: ags { AGS: \[\[art, text, beginn (ms), ende (ms), stufe 1–4\]\] }; at = Abruf. Fehlt, wenn in diesem Lauf keine Warnungen abgerufen wurden. |
| `standzeit` |  | object – Seit 1.5 (11.12.2026, S-2): Standzeit-Prognose je Fahrzeug (lib/pulse-ops-standzeit.js, scripts/collect/standzeit.mjs). factors: Faktor je Standzeit-Klasse (Grenzen cls in Minuten; null = noch unter 100 nachgesehenen Fahrzeugen, dann 1), gelernt aus der Stichprobe je Lauf (bewegt nach 4 Std. ja/nein); eval je Horizont (h4, h12): n, p (mittlere Chance), moved (Anteil bewegt), brier, brierCity (nur Rate der Gemeinde, ohne Zelle und Faktor), better; null unter 200. Bewegung zählt auch bei Umsetzen oder Einsammeln durch den Anbieter. Seit 1.8 (12.12.2026, N-8): opBand = Korrektur je 'Anbieter\|Band' (Band-Index wie BANDS) auf den Klassenfaktor, gelernt aus den Vormerkungen mit Anbieter (0,33–3, ab 100 nachgesehenen); evalOps je Anbieter: n, p, moved, brier (4 Std., ab 200). |

### ops · competition

Seit 1.7 (11.12.2026, S-9): Wettbewerb je Zelle (ops-input/wettbewerb/&lt;AGS&gt;.json, scripts/collect/wettbewerb.mjs). days: \[\[von, bis\] diese Woche, \[von, bis\] Woche davor\] (je bis zu 7 Ortstage), runs: Läufe je Woche; rows: \[zelle, anbieter, bestand (verfügbare Fahrzeuge im Mittel der Läufe), bestand_vorwoche, starts (Fahrtbeginne, unter 3 null), starts_vorwoche\]; ohne Autos, Zellen ab 1 Fahrzeug im Mittel, höchstens 400 je Gemeinde.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `rows` | ja | array von array |

### ops · fleetIndex

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `at` | ja | integer |
| `ags` | ja | array von string (Muster `^\d{8}$`) |

### ops · inputCompact

ops-input/cells/&lt;AGS&gt;.json (S3.8 Rest): Zellen wie ops-input/&lt;AGS&gt;.json, je Tag spaltenweise (cols: Zellschlüssel x, y als Differenzen in Originalreihenfolge, v je Feld ohne drop; seit 1.4 n = Werte je Zelle, wenn nicht 22 – 28 mit den Angebotsfeldern aus S6.3), dazu die Start-Ziel-Ströme der Gemeinde für die Zellen-Tage.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `state` | ja | string (Muster `^[A-Z]{2}$`) |
| `bbox` |  | null oder array von number |
| `cellDays` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `cells` | ja | array von object |
| `flows` | ja | object |

### ops · area

ops-input/area/&lt;AGS&gt;.json (S3.8 Rest, je Lauf): Umsatz-Eingabe der Disposition (Vorauswahl-Tag, Ereignisse der Gemeinde, Tageswerte, Tarife je Anbieter|Art und Sprache vorab, kinds der Kalibrierung, Ersatz-Bestand), Gruppen-Ereignisse der Gemeinde über alle Monate, Zonen-Dateien je Anbieter (path = Ausschnitt ops-input/zones/…, null = ganze Dateien unter zones/). zones null: Zonen-Verzeichnis unvollständig.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `at` | ja | integer |
| `zonesAt` |  | null oder integer |
| `econ` |  | null oder object |
| `groups` |  | null oder object |
| `zones` |  | null oder object |
| `parking` |  | null oder object – amtliche Abstellflächen und Abstellverbote der Gemeinde aus sources.json → parking_reference (null: Katalog fehlte) |

### ops · areaCalib

ops-input/area/calib.json (S3.8 Rest): gemeinsamer Teil der Kalibrierung für die Umsatz-Eingabe, je Sprache assume, limits, k (wie calib.json).

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `at` | ja | integer |
| `langs` | ja | object |

### ops · zoneSlice

ops-input/zones/&lt;AGS&gt;/&lt;n&gt;.json (S3.8 Rest): Geofencing-Zonen eines Anbieters (GBFS, wie zones/&lt;Datei&gt;.json) für eine Gemeinde; Features außerhalb von cover (Rahmen ± 0,02° + 200 m) sind null, Index und Anzahl bleiben. full = ganze Datei laden.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` | ja | integer |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `operator` | ja | string |
| `bbox` |  | array von number |
| `cover` | ja | array von number |
| `files` | ja | array von object |

## boundaries

boundaries/ – Gemeindegrenzen je Land. index.json mit Ländern und Begrenzungsrahmen je Gemeinde; &lt;Land&gt;.json als GeoJSON-FeatureCollection (BKG VG250, dl-de/by-2-0).

Version 1.2 · Schema: [schemas/boundaries.schema.json](../schemas/boundaries.schema.json)

### boundaries · index

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` |  | integer |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `attribution` |  | string |
| `license` |  | string |
| `bboxFields` |  | string |
| `states` | ja | object |

### boundaries · state

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `type` | ja | `"FeatureCollection"` |
| `state` | ja | string (Muster `^[A-Z]{2}$`) |
| `attribution` |  | string |
| `license` |  | string |
| `generatedAt` |  | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `features` | ja | array von object |

## calib

calib.json – Kalibrierung. Vorgerechnete Kalibrierung (Faktor k je Gemeinde, Prüfwerte, Strukturbrüche) für Bericht und Prognose.

Version 1.0 · Schema: [schemas/calib.schema.json](../schemas/calib.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` |  | integer |
| `at` | ja | integer |
| `latestAt` |  | integer oder null |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `breaks` |  | object |
| `kinds` |  | object |
| `own` | ja | object |
| `langs` |  | object |

## forecast

forecast/ – Prognose. latest.json (nächste 24 Stunden, Güte, Entscheidung), log.json (Selbstprüfung, Live-Abgleich), series.json (Stundenreihen fürs Dashboard); gleiche Dateien je Fahrzeugfamilie in forecast/moped/ und forecast/car/.

Version 1.31 · Schema: [schemas/forecast.schema.json](../schemas/forecast.schema.json)

### forecast · latest

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` |  | integer |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `status` | ja | string |
| `active` |  | string oder null |
| `scores` |  | object oder null |
| `horizon` |  | object oder array oder null |
| `totals` |  | object oder array oder null |
| `corrections` |  | array von string – Seit 1.2: in die veröffentlichte Prognose eingerechnete Korrekturen (nowcast, stoerung), nur mit Freigabe (log.gates) |
| `stoerung` |  | object – Störungskorrektur ÖPNV: Regel, Lernstand, Live-Abgleich; seit 1.2 gate (Freigabe: on, why, n, cases, ratio, p, need), now (gerade gestörte Gemeinden: Faktor und Prognose ohne Korrektur je Wirkstunde) und applied |
| `einschr` |  | object – Seit 1.29 (11.12.2026, ÖPNV-6b): Kandidat angekündigte ÖPNV-Einschränkung – Regel (EINADJ), Zahl der Gemeinden mit Einschränkung heute, Live-Abgleich, gate (CORR_GATE.einschr), now (Faktor und Prognose ohne Korrektur je Stunde bis Tagesende) und applied |
| `nowcast` |  | object – Tageskorrektur: Regel, Live-Abgleich; seit 1.2 gate, now (Stunden, Gruppen, Verhältnis Ist ÷ Modell heute) und applied |
| `ens` |  | object / null – Seit 1.4: Kombination aller Modelle (Kandidat ens, lib/pulse-forecast-ens.js) – upto (letzter gelernter Tag), days, bases (Basismodelle), all und types (Gewichte aller Gruppen und je Fahrzeugart, Summe 1), groups/own (Gruppen im Lernstand, davon mit eigener Erfahrung), ownShare, spread (mittlere Abweichung der eigenen Gewichte), activeFrom (wählbar ab); seit 1.5 withoutChronos (true: noch keine Zeile mit Chronos gelernt, all und types sind dann die Gewichte ohne Chronos); null ohne Lernstand. Die Kandidaten ens und mittel stehen zudem in evals, decision und den Schattenprognosen. |
| `memory` |  | object – Langzeitgedächtnis der Wirkungen (memorySummary in lib/pulse-forecast-model.js): upto, days, oldDays, windowDays, since, halfLifeDays; effects\[Wirkung\] = {b (log-Wirkung), se, lo, hi (90-%-Bereich als Faktor), n (Gemeinde-Stunden), days}. Seit 1.6: b und Bereich mit Vorwissen WX_PRIOR (prior: true) und festgelegten Vorzeichen (fixed: true = Daten zeigen das Gegenteil, b = 0 wie im Modell). Seit 1.7 zusätzlich wind und dark (Wind, Dunkelheit). Seit 1.14 (Länder): seed = { from, at, days, deDays } – Vorwissen aus der deutschen Prognose für Wetter und Dunkelheit (lib/pulse-forecast-seed.js), je Wirkung seedN und seedDays (übernommene Gemeinde-Stunden und Tage, getrennt von n und days). |
| `outages` |  | object – Seit 1.7: Ausfallstunden im Trainingsfenster (lib/pulse-forecast-outage.js) – days (Tage mit Ausfall), groupHours (Gruppen-Stunden, die nicht mitlernen und in der Selbstprüfung nicht zählen). |
| `dataGaps` |  | array von object – Seit 1.20: Datenausfälle der letzten 8 Tage zum Anzeigen (dataGaps in lib/pulse-forecast-outage.js) – je Eintrag day, scope ('DE' = ganzes Land, sonst Gemeinde), op (Anbieter), mask (Bitmaske der Ortsstunden mit weniger als der Hälfte der üblichen Fahrzeugminuten derselben Stunde der 7 Tage davor), vh (fehlende Fahrzeugstunden), share (Anteil fehlend in diesen Stunden); höchstens 300, größte zuerst ausgewählt. |
| `pauses` |  | array von object – Seit 1.22 (8.12.2026): Sammler-Pausen der letzten 8 Tage (lib/pulse-kette.js pauseHours aus runs.json) – je Ortstag mask (Bitmaske der Ortsstunden mit mindestens 30 Minuten ohne Lauf) und min (Pausenminuten des Tages, über 20-Minuten-Takt hinaus); gilt für alle Gebiete und Anbieter, die Stunden fehlen in dataGaps. |
| `spikes` |  | object – Seit 1.16: Fahrt-Spitzen im Trainingsfenster (lib/pulse-forecast-outage.js spikeMasks): groupHours, starts (gezählte Fahrtbeginne darin) und list (die letzten 12 als \[Tag, Ortsstunde, Gruppe, gezählt, üblich zur selben Stunde\]); diese Gruppen-Stunden lernen wie Ausfallstunden nicht mit. |
| `week` |  | object / null – Seit 1.17: Wochenausblick – erwartete Fahrtbeginne je Tag für morgen bis +7 (days, Ortstage), model (pooledWx oder pooled, ohne KI), cls (Tagtyp je Tag: 0 Werktag, 1 Ferien-Werktag, 2 Samstag, 3 Sonn-/Feiertag), DE, op (je Anbieter), ty (je Art), ags (Gemeinden ab 140 Fahrtbeginnen in der Woche). Morgen aus der Live-Prognose, die übrigen Tage auf deren Niveau gebracht. Seit 1.18: acc = Treffsicherheit je Vorlauf { since, n, DE: \[\[Vergleiche, mittlere Abweichung, Verzerrung\] je Vorlauf +1…+7\], ty: { Art: \[…\] } } aus den festgehaltenen Morgenständen der letzten 28 Tage gegen vollständige Tage (gezählt), null ohne Vergleich. Seit 1.19: acc.skipped = Tage mit Datenausfall (beobachtete Fahrzeugstunden um mehr als −20 %/+25 % anders als angenommen), nicht gewertet. Seit 1.20: fleet = { assumed (Fahrzeuge im Tagesmittel, mit denen der erste Tag rechnet), seen (beobachtet am letzten vollständigen Tag), seenDay }. |
| `env` |  | object – Einflüsse (Umgebungsmerkmale): keys, ready (genug Daten, GATES.ctxMinRows an ctxMinDays Tagen), active (im Algorithmus), support\[Merkmal\] = {rows, days, memRows, memDays, pending?}, sources, pendingFrom. Seit 1.10: since\[Merkmal oder weather\] = Zeitpunkt, seit dem es ununterbrochen greift. Seit 1.11: chronos = { days, with, without } – Chronos-2 mit (Schatten chronosEnv) und ohne eingerechnete Einflüsse über dieselben reifen Tage der Selbstprüfung (Abweichung wie scoreOf), null ohne Tage. Seit 1.12: chronos zusätzlich on (Einflüsse bei Chronos im Betrieb) und decided (ab CHRONOS_ENV.minDays Prüftagen entschieden: on nur, wenn with ≤ without; davor on). Seit 1.14 (Länder): na = Merkmale ohne Quelle im Land (nur deutsche Gemeinden), von der Seite als „keine Quelle im Land“ gezeigt. Seit 1.18: profile = { days, with, without, on, decided, tol } wie chronos für das Profil (Schatten profileEnv: Profil mal Faktor der Einflüsse, envRelFactor); on = Profil rechnet mit Einflüssen. |
| `aiFree` |  | object / null – Seit 1.13 (28.11.2026): Prognose ohne KI – bestes Modell ohne Chronos-Lauf nach der Selbstprüfung (AI_FREE: klassik, adaptive, hybrid, pooledWx, pooled, profile): { model, score, days, active, activeScore, chronos } (score wie scoreOf; chronos = Chronos-Lauf für diese Ausgabe nutzbar). Ohne Chronos-Lauf rechnet statt chronos, blend oder ens dieses Modell (decision.why.noAi = ursprünglich gewähltes). Modell klassik = Kombination ohne KI (lib/pulse-forecast-ens.js KLASSIK), in evals auch ensK (ohne Niveau). |

### forecast · log

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` |  | integer |
| `evals` |  | object |
| `issued` |  | object |
| `live` |  | object |
| `history` |  | array |
| `gates` |  | object – Seit 1.2: Stand der Freigabe je Korrektur (lib/pulse-forecast-select.js CORR_GATE) |
| `feedbackE` |  | object – Seit 1.4: Lernstand der Kombination aller Modelle (v, upto, days; all und types\[Art\] = \[Starts, Σ y², Σ x·y je Basismodell, Σ x_i·x_j oberes Dreieck\], groups\[Gruppe\] = \[Starts, Σ y², Σ x·y, Σ x² je Basismodell\], nur Gruppen ab ENS.minGroupY Starts; Halbwertszeit 7 Tage; seit 1.5 Fassung v 2: nur Zeilen, in denen alle Basismodelle echte Werte haben, dazu allR und typesR\[Art\] wie all und types aus Zeilen, in denen nur Chronos fehlt) |
| `verlauf` |  | object – Seit 1.30 (28.12.2026): Lernkurve über Monate, je geprüftem Tag \[Modell des Plans, Wertung (Mittel aus Gruppe je Tag und Gruppe je Stunde), Wertung „wie gestern“ oder null, Zufallsgrenze oder null, Stunden mit Messloch\]; vorhandene Tage ändern sich nicht |
| `ptScore` |  | object – Seit 1.2: gezielter Abgleich der Störungskorrektur je Ortstag und Gemeinde \[Ist, Fehler ohne, Fehler mit, Stunden\] |
| `ptPending` |  | object – Seit 1.2: vorgemerkte Prognosen gestörter Gemeinden für den gezielten Abgleich |
| `week` |  | object – Seit 1.18: Wochenausblick je Ausgabetag (Morgenstand bis WEEK_ACC.freezeHour Ortszeit) { days, DE, ty } für die Treffsicherheit je Vorlauf (lib/pulse-forecast-week.js), 35 Tage Seit 1.19: v (2 = gezählt mit korrigiertem countedFactor; ältere Ausgaben zählen nicht) und vh (Fahrzeugstunden je Tag, mit denen der Ausblick rechnete). Seit 1.31: Trefferquote je Stadt in latest.week.acc.ags\[AGS\] = \[Vergleiche, Abweichung, Verzerrung\]; die dafür gemerkten Stadtwerte liegen in forecast/week-cities.json (nur für den Sammler). |

### forecast · series

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR; MAJOR steigt bei unverträglichen Änderungen, MINOR bei neuen Feldern |
| `version` |  | integer |
| `generatedAt` | ja | string (Muster `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}`) |
| `tz` | ja | string |
| `today` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `tomorrow` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `status` | ja | string |
| `active` |  | string oder null |
| `plans` |  | object |
| `days` | ja | object |

### forecast · dispo

Für die Disposition (seit 1.1): je Gemeinde die Prognose der nächsten 24 Stunden und das Mittel der gemessenen Fahrtbeginne derselben Ortsstunde an den letzten Tagen (baseDays), beide aus derselben Quelle; Faktor eines Tageszeit-Bands = Summe Prognose ÷ Summe Mittel

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) |
| `at` |  | string / null |
| `from` |  | number / null |
| `local` | ja | array von array |
| `baseDays` |  | array von string |
| `fields` |  | array von string |
| `ags` | ja | object |
| `corrections` |  | object – Seit 1.2: Korrekturen der Prognose – je Korrektur on (in prognose eingerechnet) und gate (Stand der Freigabe); Störungskorrektur mit cities (Faktor je gerade gestörter Gemeinde), maxLeadH, tauH, learnUntil; Tageskorrektur mit ratio |
| `today` |  | object – Seit 1.3: je Gemeinde heute bisher \[gezählt, Plan\] über die Stunden mit beiden Werten; liegt gezählt ≥ 1,15 × Plan, senkt die Disposition den Bedarf nicht (lib/pulse-ops-extern.js DISPO_FC.holdAbove). |
| `ptRisk` |  | object / null – Seit 1.9: Einfluss der ÖPNV-Prognose (Merkmal ptRisk) für den Reiter ÖPNV: state on (im Modell) oder off, b gelernte Wirkung auf die Nachfrage (log, Faktor exp(b), wie memory.effects), n Fälle wie in der Einflüsse-Tabelle; null, solange die Prognose das Merkmal nicht kennt |
| `events` |  | object – Seit 1.15: Angekündigtes im Horizont je Gemeinde (Spiel, Messe, Streik; aus latest.env.sources.upcoming, nach Gebiet gefiltert), höchstens 3 je Gemeinde als \[von, bis, Titel\] in Ortszeit; die Disposition nennt sie unter dem Plan. |
| `week` |  | object / null – Seit 1.18: Wochenausblick für den Schichtplan: days (Ortstage ab morgen), today, ags\[AGS\] = erwartete Fahrtbeginne je Tag (latest.week.ags, gezählt), todayTotal\[AGS\] = heute insgesamt (gezählt bis jetzt, danach Live-Prognose). Seit 1.28 (11.12.2026, S-5): after\[AGS\] = \[\[Tag-Index in days, Fahrzeuge Überhang (vorgemerkt, gelernter Faktor), Anteil je Anbieter oder null, Ort, Titel\]\] – Termine der Woche, nach denen Abholungen anfallen |
| `venues` |  | object – Seit 1.21 (8.12.2026): Veranstaltungs-Ziele der Disposition je Gemeinde – Orte mit Termin in den nächsten 8 Stunden und gemessener Wirkung (veranstaltungen.json wirkung) als \[lat, lon, Ort, Titel, Beginn UTC ms, Mehrbedarf = gemessene Fahrtbeginne im Fenster minus Grundlinie\]; lib/pulse-ops-extern.js eventSpots. Seit 1.22 als 7. Wert der Faktor aus den Treffern früherer Ziele (lib/pulse-event-places.js targetFactors, 1 = ungelernt), im Mehrbedarf schon enthalten. Seit 1.23 dazu Ende (UTC ms oder null), Spitze der Abreise in Minuten nach dem Ende und Dauer in Stunden (veranstaltungen.json wirkung.kurven, sonst null) – die Disposition setzt daraus die Uhrzeit (lib/pulse-ops-extern.js eventReadyAt). Seit 1.24 als 11. Wert die Anreise (zusätzliche Fahrtenden vor Beginn, veranstaltungen.json wirkung.anreise, sonst 0) – Ziel der Disposition = (Mehrbedarf − Anreise) × Anteil Seit 1.26 (9.12.2026) als 12. Wert der Überhang am Ort (wirkung.anreise, ab 10 Fahrzeugen, sonst null): die Disposition merkt die Abholung ab Ende + 2 h vor. Seit 11.12.2026 × gelernter Faktor aus den Nachmessungen (auflagen/veranstaltungsziele.json after), null, wo die letzten 3 Nachmessungen „unnötig“ ergaben. Seit 1.27 (11.12.2026) als 13. Wert der gelernte Anteil je Anbieter am Überhang ({ Anbieter: Anteil }, lib/pulse-event-places.js overhangOpShares, sonst null) – die Disposition teilt den Überhang danach statt nach Flottengröße. |
| `venuesAfter` |  | object – Seit 1.25 (8.12.2026): Termine, die in den letzten 12 Stunden geendet haben, an Orten mit Überhang (meist mehr Fahrzeuge angekommen als danach abgefahren, veranstaltungen.json wirkung.anreise, ab 10) je AGS: \[lat, lon, Ort, Titel, Ende UTC ms, Überhang\] – die Disposition erinnert ans Einsammeln. Seit 11.12.2026 Überhang × gelernter Faktor (wie venues), Orte ohne Vormerkung fehlen. Seit 1.27 als 7. Wert der Anteil je Anbieter (wie venues) oder null. |

### forecast · fehlbestand

Seit 1.8: Wo laut Prognose Fahrzeuge fehlen (lib/pulse-fehlbestand.js, Spot-Bewertung wie Prognose › Spots) – rows je Gemeinde × Anbieter mit Fehlbestand: missing, missingAB (an Spots der Klasse A und B), spotsMissing, spots, have, expected (erwartete Fahrtbeginne im Horizont), horizonH, prelim, top (größte Lücken: label, lat, lon, missing, cls).

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) |
| `generatedAt` | ja | string |
| `forecastAt` |  | string / null |
| `rows` | ja | array von object |

## auflagen

auflagen/ – Datenauflagen-Check und Alarme. Jahresbuch der Feed-Verfügbarkeit je Quelle (auflagen/verfuegbarkeit-&lt;Jahr&gt;.json, S5.1) und Alarmprotokoll je Gemeinde (auflagen/alarme.json, S5.2; daraus die Atom-Feeds feeds/&lt;AGS&gt;.xml).

Version 1.15 · Schema: [schemas/auflagen.schema.json](../schemas/auflagen.schema.json)

### auflagen · ledger

Verfügbarkeit im Kalenderjahr: Läufe, verfügbare Läufe (aktuell oder leicht verzögert), Fehler – letzte Tage einzeln, ältere je Monat

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `year` | ja | integer – Kalenderjahr |
| `at` | ja | integer – Stand (ms seit 1970) |
| `sources` | ja | object – Quelle (id) → Buch |

### auflagen · alarms

Alarme der letzten 60 Tage, neueste zuerst; Zustand für den Vergleich mit dem nächsten Lauf

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | integer – Stand (ms seit 1970) |
| `items` | ja | array von object |
| `state` |  | object – Stand des letzten Laufs für den Vergleich (Obergrenzen, Quellenstatus, Zonen, Preise, Flotte) |
| `briefings` |  | object – Seit 1.2 (F32): Tagesbriefing je Gemeinde (lib/pulse-briefing.js), Einträge wie items mit kind „briefing“; erneuert einmal je Ortstag ab 6 Uhr |
| `briefingDay` |  | string / null – Seit 1.2: Ortstag des letzten Tagesbriefings |

## markt

Markt – Deutschland-Index, Wirkung, Scout, Regen-Elastizität, Grafik der Woche, offene Daten (Sprint 7). index/&lt;JJJJ-MM&gt;.json und index/laufend.json (Deutschland-Index je Gemeinde und Fahrzeugart, S7.1), index/index.json, markt/wirkung.json (Ereignis- und Preis-Wirkung, S7.2/S7.3), markt/scout.json (Expansions-Scout, S7.4), markt/regen.json (Regen-Elastizität je Stadt und Fahrzeugart, F34), grafik/index.json (Grafik der Woche) und offen/index.json (Monatspakete, S7.5).

Version 1.3 · Schema: [schemas/markt.schema.json](../schemas/markt.schema.json)

### markt · index

Monatswerte je Gemeinde und Fahrzeugart über alle Anbieter; complete = Monat abgeschlossen (sonst vorläufig)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `month` | ja | string (Muster `^\d{4}-\d{2}$`) |
| `complete` | ja | boolean |
| `days` | ja | array von string |
| `firstDay` |  | string / null |
| `lastDay` |  | string / null |
| `rows` | ja | array von object |
| `de` | ja | object – Summen Deutschlands je Fahrzeugart: tripsDay, fleet, tvd, cities |
| `operatorLevel` |  | boolean – false: keine Werte je Anbieter |
| `at` |  | integer – Stand (ms seit 1970) |

### markt · indexList

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `months` | ja | array von object |

### markt · wirkung

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` |  | integer – Stand (ms seit 1970) |
| `version` |  | integer |
| `events` | ja | array von object – Ereignis-Wirkung: Ist − Prognose im Zeitfenster, 90-%-Band aus den übrigen Tagen |
| `prices` | ja | array von object – Preis-Wirkung: Differenz der Differenzen gegen die übrigen Anbieter der Gemeinde, je 7 Tage davor und danach |

### markt · scout

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` |  | integer – Stand (ms seit 1970) |
| `minPop` |  | integer |
| `radiusKm` |  | number |
| `candidates` | ja | integer |
| `sharing` |  | integer |
| `weights` |  | object |
| `rows` | ja | array von object |

### markt · grafik

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `weeks` | ja | array von object |

### markt · offen

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `packages` | ja | array von object |

### markt · regen

Regen-Elastizität (F34): Fahrten in Stunden mit ≥ 0,5 mm Regen gegen das Mittel trockener Stunden gleicher Uhrzeit und Tagart, 7–21 Uhr, aus den letzten 42 Tagen von train/; Intervall 90 % aus Bootstrap über die Regentage. Einmal je Ortstag neu.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` |  | integer – Stand (ms seit 1970) |
| `version` | ja | integer – Rechenregel (lib/pulse-markt-regen.js REGEN.version) |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) – Ortstag der Rechnung |
| `rule` |  | object – Schwellen: wetMm (Regenstunde ab mm/h), hours \[von, bis), minWetHours, minWetDays, minTripsDay, level (Intervall) |
| `days` | ja | integer – gelesene Tage aus train/ |
| `first` |  | string / null |
| `last` |  | string / null |
| `rows` | ja | array von object – je Gemeinde und Fahrzeugart mit Ergebnis, nach Fahrten je Tag absteigend |
| `de` | ja | array von object – je Fahrzeugart über alle Städte mit Ergebnis gepoolt (ab 5 Städten) |

### markt · anbieter

Seit 1.3 (13.12.2026, U-1): Weiße Flecken je Anbieter – Gemeinden, in denen Wettbewerber mit denselben Fahrzeugarten (ohne Auto) zusammen mindestens 50 Fahrzeuge haben und der Anbieter keine 20; Nachfrage = Fahrtbeginne der Wettbewerber je Tag über die letzten 7 vollen Tage (events/daily-summary.json); Cluster = eigene Städte, über Ketten von höchstens clusterKm verbunden. Nur Anbieter mit mindestens 3 eigenen Städten; je Anbieter die 20 Gemeinden mit der größten Nachfrage. Einmal je etwa 20 Stunden.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` |  | integer – Stand (ms seit 1970) |
| `days` | ja | array von string – erster und letzter Tag der Nachfrage |
| `clusterKm` | ja | number |
| `fields` | ja | array von string |
| `ops` | ja | object |

## akku

Akku-Prognose – Modell und Zonen je Gemeinde, Trefferquote (S6.5). akku/&lt;AGS&gt;.json (Modell je Anbieter und Fahrzeugart, Zonen mit Fahrzeugen, die bis zum nächsten Morgen 8 Uhr unter 20 % fallen) und akku/bewertung.json (Selbstprüfung je Nacht, Rückblick auf die goldenen Tage). Keine Fahrzeugkennungen.

Version 1.5 · Schema: [schemas/akku.schema.json](../schemas/akku.schema.json)

### akku · ags

Gemeinden mit mindestens 20 Fahrzeugen mit absolutem Ladestand; je Lauf neu

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `at` | ja | number – Zeitpunkt des Laufs (ms) |
| `low` | ja | number – Schwelle in % (20) |
| `targetHour` | ja | integer – Zielstunde Ortszeit Berlin (8) |
| `target` | ja | number – nächster Zeitpunkt targetHour:00 (ms) |
| `groupFields` |  | array von string |
| `locks` |  | object – Seit 1.4 (11.12.2026, S-6): Akku-Schwelle je Anbieter der Gemeinde → \[gesperrt bis % (lib/pulse-akku-schwelle.js: obere Grenze der höchsten 5-%-Stufe, bis zu der jede Stufe überwiegend gesperrt ist; null = sperrt nicht nach Ladestand), Untergrenze der Ausblendung % (latest sources batteryFloor, null = blendet nicht aus)\]. Aus allen Fahrzeugen des Anbieters bundesweit. |
| `groups` | ja | object – 'Anbieter\|Art' → \[drain (Prozentpunkte je Stunde Standzeit), trip (Prozentpunkte je Fahrt), Herkunft drain, Herkunft trip ('gruppe' \| 'art' \| 'startwert'), Fahrten je verfügbarer Fahrzeugstunde für die Ortsstunden 0–23, ab 1.2 Entladung je Ortsstunde 0–23 (Prozentpunkte je Stunde, zum Mittel geglättet), ab 1.3 drei Faktoren auf diese Entladung nach Ladestand (unter 30 %, 30–49 %, ab 50 %)\] |
| `zones` | ja | object |
| `totals` | ja | object |
| `cuts` |  | object – Seit 1.5 (29.12.2026): Abendgrenze je Anbieter, höchster Ladestand um 20 Uhr, der bis 8 Uhr voraussichtlich unter 20 % fällt (nur wo besser als das Modell) |

### akku · night

Ergebnis einer Nacht: Zählwerte (getroffen tp, falsch fp, übersehen fn, richtig nein tn), getauscht/unbekannt zählen nicht, ausgeblendet zählt als unter 20 %; late = Prüfung verpasst

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `late` |  | boolean |
| `tp` |  | integer |
| `fp` |  | integer |
| `fn` |  | integer |
| `tn` |  | integer |
| `precision` |  | number / null |
| `recall` |  | number / null |
| `stay` |  | object – ab 1.1: dieselben Zählwerte nur für Fahrzeuge, die am Morgen weniger als 200 m vom Abendort stehen (dazu ausgeblendete), mit precision, recall, base |
| `moved` |  | object – ab 1.1: Zählwerte für gefahrene oder umgesetzte Fahrzeuge (≥ 200 m vom Abendort) |
| `bins` |  | object – ab 1.1: je Anbieter und Abend-Ladestand \[am Ort, davon unter 20 %, gefahren, davon unter 20 %\] |
| `modell` |  | object – Seit 1.5: Zählwerte derselben Nacht nur nach dem Modell, ohne Abendgrenze |
| `byOpM` |  | object – Seit 1.5: wie byOp, nur nach dem Modell |

### akku · bewertung

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number |
| `rule` | ja | string – Prüfregel im Wortlaut |
| `nights` | ja | array von Werten |
| `total` | ja | object – Summe der geprüften Nächte mit precision (Treffer), recall (Abdeckung) und base (Vergleichsregel) |
| `backtest` |  | object / null – Rückblick auf die goldenen Tage (private Rohstände weniger Gruppen), einmal am Tag: nights, total, floors, groups, from, to |
| `models` | ja | object – 'Anbieter\|Art' → \[drain je Stunde, Verbrauch je Fahrt, Standstunden, Fahrten\] (gelernte Summen, Halbwertszeit 7 Tage) |
| `open` |  | object / null – abgelegte, noch nicht geprüfte Prognose: day, target, n |
| `cuts` |  | object – Seit 1.5 (29.12.2026): Abendgrenze je Anbieter, höchster Ladestand um 20 Uhr, der bis 8 Uhr voraussichtlich unter 20 % fällt (nur wo besser als das Modell) |

## geo

Geo – Versorgung, Zubringer, Abstellorte, Unfälle, Umwegfaktor, Zensus-Abgleich (Sprint 8). Vom Sammler (Phase geo) aus dem Branch geo (Workflow „Geo“) und den privaten Positionen eines Laufs. Keine Fahrzeugkennungen, Fahrtenden je 50-m-Zelle erst ab 3.

Version 1.4 · Schema: [schemas/geo.schema.json](../schemas/geo.schema.json)

### geo · versorgung

S8.2 je Gemeinde: Einwohneranteil mit Fahrzeug in 150/200/300 m, mindestens 50 % der Zeit 7–22 Uhr, Gini, je Tag (days) und vorläufig heute (today); cells = Anteil je 250-m-Zelle für den letzten vollen Tag

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `pop` | ja | integer |
| `radii` | ja | array von integer |
| `days` | ja | array von object |
| `today` |  | object / null |
| `cells` |  | object |
| `missingOps` |  | array von string – Anbieter mit Genehmigung ohne offenen Feed: Versorgung unterschätzt |
| `letzteMeile` |  | object / null – Letzte Meile (seit 1.2): Einwohner weiter als stopM von jeder Haltestelle mit mindestens minDep Abfahrten am Stichtag, Anteil davon mit Sharing-Fahrzeug in vehM (Mittel der Läufe 7–22 Uhr des Tages day), Einwohner ohne beides, Zellen mit den meisten unversorgten Einwohnern |

### geo · versorgungIndex

S8.2 Übersicht je Gemeinde

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `fields` | ja | array |
| `ags` | ja | object |

### geo · zubringer

S8.5 ÖPNV-Zubringer-Index der größten Flottenstädte

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `cities` | ja | array von object |
| `rule` | ja | string |

### geo · abstell

S8.4 Fahrtenden je 50-m-Zelle im Monat (ab minCount)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `month` | ja | string (Muster `^\d{4}-\d{2}$`) |
| `cells` | ja | object |

### geo · unfall

S8.3 Unfälle je 250-m-Zelle: Summen je Kategorie über die Jahre, EB-Rate, Gi*-z, Schwerpunkt

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `years` | ja | array |
| `fields` | ja | array |
| `rows` | ja | array |
| `overlap` |  | number / null |

### geo · unfallIndex

S8.3 Übersicht: Jahre, fehlende Jahre, Abgleich, Schwerpunkte je Gemeinde

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `years` | ja | array |
| `missingYears` |  | array |
| `landsByYear` |  | object – Jahr → erfasste Länder (zweistelliger AGS-Anfang, mindestens ein Fünftel des stärksten Jahres); eine Gemeinde nutzt nur die Jahre ihres Landes (ab 1.1) |
| `ags` | ja | object |

### geo · umweg

S8.6 Umwegfaktor je bewohnter 100-m-Zelle

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `fields` | ja | array |
| `rows` | ja | array |
| `median` |  | number / null |

### geo · umwegIndex

S8.6 Übersicht je Stadt mit Stichproben gegen einen Router

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `cities` | ja | object |

### geo · popIndex

S8.1 Zensus 2022 gegen VG250-EW je Gemeinde

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `maxDev` | ja | number |
| `ags` | ja | object |
| `within` |  | integer |
| `withinAdj` |  | integer – Gemeinden innerhalb ±maxDev nach Abzug des Landes-Medians von Zensus ÷ VG250-EW (Stichtagsunterschied); ab 1.1 |
| `landFactor` |  | object – Land (zweistelliger AGS-Anfang) → Median von Zensus ÷ VG250-EW; ab 1.1 |
| `n` |  | integer |

### geo · wege

Seit 1.3: Streckenverläufe für die Live-Karte im Reiter ÖPNV – je Verbindung Station → Station des Fahrplans der kürzeste Weg im OpenStreetMap-Netz (ODbL). segs: Schlüssel „Netz:latA,lonA|latB,lonB“ (r = Schiene, s = Straße; Lage wie in oepnv/live) → Polyline (Google-Kodierung, 5 Nachkommastellen); fehlende Verbindungen zeigt die Karte als Luftlinie

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `at` |  | number |
| `day` |  | string |
| `attribution` |  | string |
| `license` |  | string |
| `stats` |  | object |
| `segs` | ja | object |

### geo · wegeIndex

Seit 1.3: Übersicht der Streckenverläufe je Stadt (Verbindungen, mit Verlauf, zu kurz, ohne Weg, zu lang, Größe)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `cities` | ja | object |

### geo · namen

Seit 1.4 (29.12.2026): namen/&lt;AGS&gt;.json, Haltestellen der Gemeinde als Ortsnamen für Tabellen (Fahrplan gtfs.de, CC BY 4.0)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string |
| `attribution` |  | string |
| `fields` |  | array von string |
| `rows` | ja | array von array – \[Breite, Länge, Name\] |

## oepnv

ÖPNV – Halte je Station, geschätzte Fahrzeugwege, Wirkung auf Sharing (Reiter ÖPNV). oepnv/&lt;AGS&gt;.json (Stationen und Stunden einer Gemeinde), oepnv/live/&lt;AGS&gt;.json (geschätzte Fahrzeugwege der nächsten Minuten), oepnv/wirkung.json und oepnv/index.json. Quelle: GTFS-Realtime von gtfs.de (CC BY-SA 4.0), Fahrplan und Haltestellen CC BY 4.0 (seit 1.9 auch Fahrten ohne Echtzeit nach Fahrplan). Fahrzeugwege sind aus Haltezeiten geschätzt, keine Ortung. Keine Fahrzeugkennungen, keine Fahrgastzahlen.

Version 1.25 · Schema: [schemas/oepnv.schema.json](../schemas/oepnv.schema.json)

### oepnv · ags

Stationen einer Gemeinde mit Flotte (höchstens 300, nach Halten) und Halte je Stunde der letzten 8 Tage; je Lauf neu

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `at` | ja | number – Zeit des Laufs (ms) |
| `feedAt` |  | number / null – Zeit des Echtzeit-Stroms (ms) |
| `license` |  | string |
| `attribution` |  | string |
| `halfLifeDays` |  | number – Halbwertszeit der Summen in Tagen |
| `days` |  | number – Tage in der Summe (mit Halbwertszeit gewichtet); Halte je Tag = halte ÷ days |
| `stations` |  | integer – Stationen der Gemeinde im Fahrplan |
| `fields` | ja | array von string – Spalten von rows: station, name, lat, lon, halte, ausgefallen, verspaetet (ab 5 Minuten), verspaetung_min (Mittel der Halte mit Angabe), halte_heute, ausgefallen_heute, verspaetet_heute |
| `rows` | ja | array von array |
| `hours` | ja | object – je Tag 24 Ortsstunden: Halte mit Echtzeit, ausgefallen, verspätet, Kennzeichen gestört; cancel = ganz ausgefallene Fahrten des Tages |
| `lines` |  | object – Linien der Gemeinde (höchstens 80, nach Halten), Summe wie rows; seit 1.1 |
| `profile` |  | object / null – Tagesgang je Ortsstunde, Mittel der Tage vor heute: ÖPNV-Halte mit Echtzeit gegen Sharing-Fahrtbeginne; gap = Stunden mit ÖPNV unter gapShare des Höchstwerts und mindestens minSharing Fahrtbeginnen; seit 1.1 |
| `jetzt` |  | object – Stationen, die in den letzten windowH Stunden gestört waren (ab minN Halten, mindestens 30 % ausgefallen oder verspätet oder 15 % ausgefallen); seit 1.3 |
| `gebiet` |  | object / null – Seit 1.8 (19.11.2026): Geschäftsgebiet der Sharing-Anbieter – Zellen (≈ 280 × 250 m), in denen in den letzten days Tagen ein verfügbares Fahrzeug stand, plus ring Zellen Rand. outside = Station-IDs der Gemeinde außerhalb (sichtbar, aber kein Bedarf an Sharing-Fahrzeugen: Jetzt gestört, Stationsvorschläge, Disposition), names = bis zu 12 davon mit den meisten Halten. null bei unter 10 bedienten Zellen (dann zählt jede Station). |
| `abschnitte` |  | object / null – Seit 1.16 (11.12.2026, ÖPNV-4): wo Verspätung entsteht (lib/pulse-oepnv-abschnitt.js). Zuwachs der gemeldeten Verspätung zwischen zwei aufeinanderfolgenden Halten einer Linie (höchstens 20 Min. auseinander), Halbwertszeit 7 Tage. tag: die 10 Abschnitte mit dem größten Zuwachs in Summe über den Tag, bands: dasselbe je Tageszeit-Band (0–6, 6–9, 9–12, 12–15, 15–19, 19–24 Uhr). Zeile: \[linie, art, von, nach, latVon, lonVon, latNach, lonNach, fahrten (abklingend), zuwachs_min (je Fahrt), summe_min\]; nur ab minN Fahrten und 0,3 Min. je Fahrt. null ohne Liste. |
| `anschluss` |  | object / null – Seit 1.19 (12.12.2026, N-5): Anschluss-Hotspots (lib/pulse-oepnv-umstieg.js). Paare aus Halten zweier Linien an derselben Station mit minPlan–maxPlan Minuten geplanter Umstiegszeit, geplatzt bei weniger als minLeft Minuten nach den gemeldeten Verspätungen, abklingend gezählt (7 Tage); rows = \[station, lat, lon, paare, geplatzt, anteil, linien (häufigste geplatzte Umstiege A&gt;B)\] ab minPairs Paaren, höchstens 10; gesamt = \[Paare, geplatzt\] der Gemeinde. Seit 1.21 (Q-3) achtes Feld spitze: Stunden \[von, bis) der geplanten Abfahrt, in denen die meisten Umstiege platzen (ein Drei-Stunden-Band ab 35 % oder zwei benachbarte ab 50 % der geplatzten), \[\] wenn über den Tag verteilt, null unter 5 geplatzten mit Tageszeit; fields nennt es als spitze. |
| `fahrplanwechsel` |  | object / null – Seit 1.19 (12.12.2026, N-3): Fahrplanwechsel-Vergleich (lib/pulse-oepnv-fpw.js). tag = erster Tag nach dem Wechsel, vorher/nachher = verglichene Werktage, gesamt = \[übliche Fahrten Mo–Fr vorher, nachher\], neu/weg = Zahl der Linien, rows = \[linie, art, vorher, nachher\] (neue, entfallene, um mindestens 20 % geänderte ab 4 Fahrten, höchstens 30), sharing = { vorher, nachher, de, wirkung } (Fahrtbeginne 7 Tage davor und ab dem Wechsel, wirkung gegen Deutschland) oder null; bis 35 Tage nach dem Wechsel. Seit 1.20 (12.12.2026, P-2): halte = \[\[Name, lat, lon, Abfahrten im Fenster\]\] – die meistbedienten Halte (höchstens 6) der Linien, die um mindestens 20 % und 8 Fahrten je Werktag seltener fahren oder entfallen; Ziele der Disposition in den 14 Tagen ab dem Wechsel. Seit 1.21 (12.12.2026, Q-1): ab dem Wechsel wird nachher aus jedem neueren Fahrplan neu gerechnet (gegen das gemerkte Vorher); korrigiert = \[\[Linie, 'echtzeit' \| 'fahrplan'\]\] – Linien, die die erste Fassung als entfallen nannte, die aber laut Echtzeit oder nachgemeldetem Fahrplan fahren (zählen nicht mehr als entfallen). Seit 1.22 (13.12.2026, T-3): sharing.tage = Zahl der verglichenen Tage; solange die 7 Tage nach dem Wechsel nicht voll sind, ab 2 vollen Tagen vorläufig (vorlaeufig: true), je Tag gegen denselben Wochentag der Vorwoche; der angebrochene heutige Tag zählt nicht. Seit 1.23 (13.12.2026, V-1): luecke = Anteil der Echtzeit-Fahrten, die der Fahrplan kennt (Feld fahrplan), wenn er unter 50 % liegt und der Fahrplan nachher weniger als 60 % der Fahrten vorher nennt – dann sind „entfallene“ Linien unsicher und halte bleibt leer; teilweise = true, wenn das Vorher aus dem alten Zustand (nur die gemeldeten Zeilen) übernommen wurde (gesamt\[0\] ist die gemeldete Summe, übrige Linien gelten als unverändert). Seit 1.24 (13.12.2026, V-2b): lueckeArt = 'fahrplan' (luecke ist der Anteil der Echtzeit-Fahrten im Fahrplan) oder 'vorwoche' (luecke ist der Anteil der Echtzeit-Halte heute gegen denselben Wochentag der Vorwoche, Feld rueckgang) – fehlt ein Verbund in Fahrplan und Echtzeit zugleich, sieht nur der Rückgang die Lücke. |
| `echtzeit` |  | object / null – Seit 1.21 (12.12.2026, Q-2): Echtzeit-Abdeckung – Anteil der laufenden Fahrten mit Echtzeit an allen laufenden Fahrten (mit Echtzeit und nur nach Fahrplan), summiert über die Läufe je Tag (letzte 8 Tage, nur Läufe mit geladenem Fahrplan). anteil über alle Tage, duenn = anteil unter 0,5 (Pünktlichkeit beruht dann auf einem kleinen Teil des Verkehrs), tage = \[\[Tag, Anteil \| null, gezählte Fahrten\]\]. Fehlt unter 200 gezählten Fahrten. |
| `fahrplan` |  | object / null – Seit 1.23 (13.12.2026, V-2): Fahrplan-Abdeckung – Anteil der Echtzeit-Fahrten (je Lauf im Strom, über die Läufe summiert), die der veröffentlichte Fahrplan kennt (Linie und Zeiten), über die letzten 2 Tage (ab 200 Fahrten). luecke = unter 50 % (ein Verbund fehlt im Fahrplan, z. B. nach einem Fahrplanwechsel noch nicht gemeldet: Tafel, Prognose je Fahrt, Taktlücken und Fahrplanwechsel sind unvollständig), schwach = unter 85 %; tage = \[\[Tag, Anteil, gezählte Fahrten\]\] (letzte 8 Tage). |
| `rueckgang` |  | object / null – Seit 1.24 (13.12.2026, V-2b): Echtzeit gegen Vorwoche – Echtzeit-Halte heute von 0 Uhr bis einschließlich Stunde bis (letzte volle Ortsstunde) gegen dieselben Stunden desselben Wochentags der Vorwoche (ab 1.000 Halten der Vorwoche). luecke = anteil unter 30 %: Ein Verbund fehlt in den Daten (Fahrplan und Echtzeit, z. B. HVV und VVO nach dem Fahrplanwechsel am 13.12.2026) oder sein Echtzeit-Strom ist ausgefallen. |
| `luecken` |  | object / null – Seit 1.17 (11.12.2026, ÖPNV-9): Taktlücken je Haltestelle (lib/pulse-oepnv-luecken.js). Je Tagesart (0 Mo–Fr, 1 Sa, 2 So; days: Fahrplantag je Art) Zeiten mit mehr als gapMin Minuten ohne Abfahrt zwischen 5 und 24 Uhr an Stationen mit tagsüber (7–19 Uhr) mindestens denseH Abfahrten je Stunde; rows: \[station, lat, lon, tagesart, von, bis (Minuten ab Mitternacht), dichte (Abfahrten je Stunde tagsüber), beobachtet (Sammler-Läufe in der Lücke), mit_sharing (Anteil dieser Läufe mit mindestens einem verfügbaren Fahrzeug in radiusM, ab minObs Läufen, sonst null), fahrzeuge (Mittel, ab minObs)\]; höchstens 80 Zeilen. |
| `einschraenkungen` |  | object / null – Seit 1.15 (11.12.2026, ÖPNV-6): angekündigte Einschränkungen aus dem Fahrplan des Zwischenspeichers (lib/pulse-oepnv-einschr.js, 14 Tage ab gestern, nur Stationen mit Flotte). rows: \[linie, art, tag, fahrten, ueblich\] – Tage ab heute, an denen die Linie höchstens halb so oft fährt wie der Median der Tage derselben Art (Mo–Fr, Sa, So) im Fenster, üblich mindestens 8 Fahrten; höchstens 40, more = weitere. sev: \[linie, art, von, bis, fahrten\] für Linien mit „SEV“ oder „Ersatzverkehr“ im Namen. skipped: Tage ohne Vergleich (in der Gemeinde fahren die meisten Linien deutlich weniger, oder bundesweit mehr als dreimal so viele Linien wie üblich: Feiertag, Ferien, Fahrplanwechsel, Ende oder Lücke der Daten). Vergleich mit dem Median der übrigen Tage derselben Art; Fernverkehr zählt nicht. null ohne Fahrplan. Seit 1.18 (ÖPNV-6b): tage = \[Tag, Anteil weniger Fahrten der Gemeinde (fehlende Fahrten eingeschränkter Linien ÷ übliche Fahrten aller Linien), Linien mit den meisten fehlenden Fahrten (höchstens 3), Fahrten im Ersatzverkehr\] für Tage mit Einschränkung oder Ersatzverkehr; daraus Feed-Eintrag „ÖPNV eingeschränkt“ und der Prognose-Kandidat „einschr“. Seit 1.19 (12.12.2026, N-2): fünftes Feld halte = \[\[Name, lat, lon, Abfahrten im Fenster\]\] der eingeschränkten Linien und des Ersatzverkehrs, nur heute und morgen ab 5 % weniger Fahrten oder mit Ersatzverkehr (höchstens 5), für die Einschränkungs-Ziele der Disposition. |
| `ankunft` |  | object / null – Seit 1.14 (11.12.2026, ÖPNV-2): Ankunfts-Prognose entlang der Fahrt (lib/pulse-oepnv-ankunft.js). Gelernt, wie sich die gemeldete Verspätung einer Fahrt bis zu späteren Halten ändert (Halbwertszeit 7 Tage), je Verkehrsart, Klasse der Verspätung jetzt (d0, Minuten-Grenzen) und Klasse des Abstands (dt, Minuten-Grenzen). rows: \[art, verspaetung (Klasse), abstand (Klasse), n (Paare, abklingend), mittel, p10, p50, p90 (Änderung in Minuten), quelle ('stadt' oder 'land' = alle Gemeinden, wenn die Gemeinde unter 30 Paaren hat)\]; hist je Zeile die Anteile der Änderungsklassen (Grenzen edges in Minuten). eval: Median gegen „Verspätung bleibt gleich“ an Halten seit dem letzten Lauf: n, maeMin, maeConstMin, band (Anteil in p10–p90), better (Fehler mindestens 2 % kleiner); null unter 200 Paaren. null ohne Tabelle. |
| `abfahrt` |  | object / null – Seit 1.13 (11.12.2026, ÖPNV-1): Abfahrts-Prognose je Fahrt (lib/pulse-oepnv-abfahrt.js) – rechnet im Browser aus prognose.next, lines und rows; hier nur die Selbstprüfung und die Parameter. eval: Halte mit gemeldeter Verspätung seit dem jeweils letzten Lauf gegen die Prognose aus der Datei des vorigen Laufs, letzte days Tage: n, late (Anteil ≥ 5 Min.), p (mittlere Prognose), brier, brierCity (nur Stadtwert der Stunde), better (brier mindestens 2 % kleiner), maeMin (mittlere Abweichung der Minuten); null unter 200 Halten. k (Halte, zum Stadtmittel gezogen), stationExp (Gewicht der Haltestelle). Seit 1.18 (11.12.2026, Kalibrierung je Stadt): eval.pRaw = mittlere unkalibrierte Prognose, eval.cal = (eingetreten + 30) ÷ (Σ unkalibrierte Prognose + 30) über die letzten 7 Tage, begrenzt auf 0,4–2,5; der Browser multipliziert die Prognose damit. Seit 1.19 (12.12.2026, N-9): eval.calNacht und eval.calTag = derselbe Faktor nur aus Halten nachts (Ortsstunde 22–6) bzw. tagsüber, null unter 3.000 Halten des Teils (dann gilt cal); eval.teile = { nacht, tag: \[Halte, Anteil eingetreten, mittlere unkalibrierte Prognose\] } (nur aus Tagen seit dem 12.12.2026). |
| `prognose` |  | object / null – Seit 1.7 (F28): Verspätungsprognose der Gemeinde (lib/pulse-oepnv-prog.js). next: \[Tag, Ortsstunde, Anteil verspätet ≥ 5 Min., Anteil ausgefallen, Halte erwartet\] für die nächsten 24 Stunden; eval: Selbstprüfung der letzten Tage (mae, maeNaive = „wie gestern“, als Anteil, days, hours, better); mean: Mittel der Tage vor heute; lines: \[Linie, Art, erwartet verspätet, erwartet ausgefallen\] für die nächsten 3 Stunden. Seit 1.10: eval zusätzlich maeSkip, maeSkipNaive (Ausfälle), byDay \[Tag, mae, maeNaive, maeSkip, maeSkipNaive, Stunden\] und series \[Tag, Ortsstunde, Prognose verspätet, Ist verspätet, „wie gestern“\] der letzten drei geprüften Tage. Seit 27.11.2026 hängen an series die Stunden des laufenden Tages bis zur laufenden Stunde (Prognose aus den Vortagen; Ist null für die laufende Stunde, „wie gestern“ null ohne Wert); sie zählen nicht in mae. Seit 1.11 (PTP v 3): next mit Tageskorrektur aus der letzten vollen Stunde (Abweichung × nowBeta^Abstand), Tagtyp mit Feiertagen und Schulferien (calendar.json); eval.nowcast { lead, beta, hours, mae, maeBase, maeSkip, maeSkipBase } = Rückblick mit und ohne diese Korrektur lead Stunden voraus (null ohne Stunden); eval.adj { lvl, rain, days } = Lage aller Städte (Median der Reste der letzten days Tage, Regen-Aufschlag je Regenanteil), in next, series und mae enthalten; gelernt je Prüftag nur aus den Tagen davor. |

### oepnv · live

Geschätzte Fahrzeugwege ab at für aheadMin Minuten; je Lauf neu

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `ags` | ja | string (Muster `^\d{8}$`) |
| `at` | ja | number |
| `feedAt` |  | number / null |
| `aheadMin` | ja | number |
| `license` |  | string |
| `attribution` |  | string |
| `fields` | ja | array von string – Spalten von trips: linie (oder null), art ('bus' \| 'tram' \| 'ubahn' \| 'sbahn' \| 'regio' \| 'fern' \| 'sonst'; bis 1.1 'bahn' für alle Bahnen), verspaetung_s am nächsten Halt (oder null), weg = \[lat, lon, Sekunden nach at, …\] je Station; seit 1.5 ausgefallene_halte = \[lat, lon, …\] der ausgefallenen Halte zwischen erstem und letztem Punkt des Wegs (nur wenn welche); seit 1.6 ziel (Fahrtziel aus trip_headsign, sonst letzter Halt im Strom, oder null) und halte (je Punkt des Wegs der Index in names); seit 1.9 quelle ('echtzeit' = Fahrt im Echtzeit-Strom, Weg mit den Halten aus dem Fahrplan, Zeiten mit gemeldeter oder übernommener Verspätung; 'fahrplan' = Fahrt ohne Echtzeit, Zeiten laut Fahrplan, verspaetung_s null) |
| `trips` | ja | array von array |
| `ausfall` |  | object / null – Seit 1.5: ganz ausgefallene Fahrten laut Echtzeit-Strom. rows = \[linie, art, weg\] für Fahrten mit Zeit im Fenster (30 Minuten zurück bis aheadMin voraus); lines = \[linie, art, fahrten, ohne_zeit\] je Linie über alle abgesagten Fahrten im Strom (ohne_zeit: nur Fahrt und Betriebstag bekannt); seit 1.6 rows mit ziel als viertem Feld |
| `names` |  | array von string – Seit 1.6: Namen der Stationen, auf die halte in trips zeigt |

### oepnv · wirkung

Sharing-Fahrtbeginne in gestörten Stunden gegen die übrigen Stunden derselben Gemeinde

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number |
| `days` |  | array von string |
| `rule` |  | string / null |
| `pooled` |  | object / null |
| `cities` | ja | array von object |
| `learn` |  | object – Passiv gelernte Wirkung je Stadt (seit 1.4): Tageswerte bis 60 Tage zurück, je Stadt mit k Tagen zur Gesamtwirkung gezogen; since = Beginn des Lernens, until = frühestens einschalten |

### oepnv · index

Übersicht je Gemeinde

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number |
| `datenlage` |  | array von array – Seit 1.25 (14.12.2026, W-3): Gemeinden mit Datenlücke, nach Anteil aufsteigend: \[AGS, Art, Anteil, seit\]. Art 'fahrplan' = Fahrplan-Abdeckung unter 50 % (Feld fahrplan der Gemeinde-Datei), 'echtzeit' = Echtzeit-Halte unter 30 % derselben Stunden der Vorwoche (Feld rueckgang); seit = erster Tag der Lücke (bleibt, solange sie höchstens 2 Tage nicht erkannt wird). |
| `feedAt` |  | number / null |
| `license` |  | string |
| `attribution` |  | string |
| `feeds` |  | array von string – Seit 1.12: Netze eines Landes ohne landesweiten Strom (Frankreich: tbm, filbleu), je Netz eigene Haltestellen und Zwischenstände; fehlt bei einem Netz |
| `aheadMin` |  | number |
| `days` |  | number |
| `trips` |  | integer – Fahrzeugwege im Lauf |
| `withRoute` |  | integer – davon mit Linie |
| `fields` | ja | array von string |
| `plan` |  | object / null – Seit 1.9: Fahrplan der Live-Karte (freier Fahrplan von gtfs.de). builtAt = Stand der Tabelle (ms), feed = Stand des Fahrplans (Last-Modified), trips = Fahrten nach Fahrplan im Lauf, merged = Fahrten im Strom, deren Weg aus dem Fahrplan ergänzt wurde; null ohne Fahrplan. Seit 1.19 (12.12.2026, zur Fehlersuche): tabelle = \[aktive Dienste, Zeilen trips.txt, davon ohne aktiven Dienst, ohne Linie, Fahrten in der Tabelle, Muster, Zeilen stop_times.txt, davon an Stationen mit Flotte\] (null, wo vor dem 12.12. gebaut) |
| `cities` | ja | object – Je Gemeinde die Werte nach fields; seit 1.9 als sechster fahrzeuge_fahrplan (Fahrten ohne Echtzeit), fahrzeuge zählt nur Fahrten im Echtzeit-Strom; seit 1.21 als siebter (wenn vorhanden) der Anteil laufender Fahrten mit Echtzeit der letzten 8 Tage (echtzeit.anteil der Gemeinde-Datei); seit 1.23 als achter (wenn vorhanden) der Anteil der Echtzeit-Fahrten, die der Fahrplan kennt (fahrplan.anteil, V-2) – der siebte ist dann null, wenn die Echtzeit-Abdeckung fehlt |

## tokio

Tokio – stationsgebundene Leihräder (Reiter Vergleich, 28.11.2026). tokio/index.json, tokio/stationen.json, tokio/stand.json und tokio/&lt;Tag&gt;.json: docomo bike share (docomo-cycle-tokyo) und HELLO CYCLING (Ports mit Adresse 東京都) aus den offenen GBFS-Feeds der ODPT (api-public.odpt.org), CC BY 4.0. Zeiten der Tagesdateien in Ortszeit Tokio (JST). Abgänge/Zugänge = Summe der Bestandsänderungen je Port zwischen zwei Läufen (Untergrenze der Fahrten, Umsetzungen zählen mit).

Version 1.0 · Schema: [schemas/tokio.schema.json](../schemas/tokio.schema.json)

### tokio · index

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `at` | ja | number – Zeitpunkt des Laufs (ms) |
| `tz` | ja | `"Asia/Tokyo"` |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) – heutiger Tag in Ortszeit |
| `systems` | ja | array von object |
| `totals` | ja | object |
| `days` | ja | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) – vorhandene Tagesdateien (höchstens 14) |
| `stationsAt` |  | object – System (docomo, hello) → Zeitpunkt (ms) |
| `firstDay` |  | string – erster Tag der Sammlung |

### tokio · stationen

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `at` | ja | object – System → Zeitpunkt der Portliste (ms) |
| `tz` |  | `"Asia/Tokyo"` |
| `fields` | ja | array von string |
| `rows` | ja | array von array – \[System, Port-Kennung, lat, lon, Plätze (null = ohne Angabe), Name\] |

### tokio · stand

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `at` | ja | object – System (docomo, hello) → Zeitpunkt (ms) |
| `fields` | ja | array von string |
| `rows` | ja | array von array – \[System, Port-Kennung, ausleihbare Räder, freie Plätze, Zustand (Bit 1 keine Ausleihe, Bit 2 keine Rückgabe)\] |

### tokio · day

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `tz` | ja | `"Asia/Tokyo"` |
| `fields` | ja | array von string |
| `sys` | ja | object – System → Zeilen \[Stunde (Ortszeit), Läufe, Σ Räder, Σ Ports, Σ leere Ports, Σ volle Ports, Abgänge, Zugänge, Minuten mit Vergleich\] (Summen über die Läufe der Stunde) |

## welt

Länder außerhalb Deutschlands (Reiter Länder, Stufe 1, 28.11.2026). welt/index.json, welt/&lt;Land&gt;/latest.json, welt/&lt;Land&gt;/&lt;Tag&gt;.json und welt/&lt;Land&gt;/punkte.json: Sharing-Bestand je Land, Stadt und System aus den offenen GBFS-Feeds des MobilityData-Verzeichnisses (systems.csv, ohne Systeme mit Zugangsdaten; Japan über die ODPT). Ein Prozess je Land (scripts/welt.mjs). Lizenz je System laut system_information. Abgänge/Zugänge geschätzt (Position bzw. Station, Umsetzungen zählen mit). Ab 1.3 (28.11.2026): jedes Land hat einen vollen Datenstand unter laender/&lt;CC&gt;/ (gleiche Dateien wie die Wurzel); welt/index.json ist der Überblick, welt/&lt;Land&gt;/… wird nicht mehr geschrieben.

Version 1.5 · Schema: [schemas/welt.schema.json](../schemas/welt.schema.json)

### welt · index

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `at` | ja | number |
| `source` |  | string |
| `ms` |  | number |
| `ran` |  | integer – Länder in diesem Lauf |
| `failedProcs` |  | integer – Länder-Prozesse mit Fehler |
| `countries` | ja | array von object |

### welt · land

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `land` | ja | string (Muster `^[A-Z]{2}$`) – Land (ISO 3166-1 alpha-2) |
| `region` |  | `"eu"` / `"jp"` |
| `tz` | ja | string |
| `at` | ja | number |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `ms` |  | number |
| `systemsListed` |  | integer |
| `ok` |  | integer |
| `failed` |  | integer |
| `skipped` |  | integer |
| `fields` | ja | array von string |
| `systems` | ja | array von array – \[Kennung, Name, Stadt laut Verzeichnis, Anbieter, in diesem Lauf gelesen, Fahrzeuge verfügbar, gesperrt, Stationen (ohne virtuelle), leere Stationen, volle Stationen, Fahrzeugart → verfügbar, Lizenz, Lizenz-URL, Zeitpunkt des Stands (ms), Fehler, ab 1.2 Kopie von (Kennung des behaltenen Systems oder „Sammelfeed“; zählt nicht in Summen, Städten, Stunden und Karte)\] |
| `cityFields` |  | array von string |
| `cities` | ja | array von array – \[Stadt, Systeme, Fahrzeuge verfügbar, Stationen, Anbieter, Fahrzeugart → verfügbar\] |
| `totals` | ja | object |
| `today` | ja | object |
| `days` |  | array von string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `forecast` |  | object – ab 1.1: Profil-Prognose für den Rest von heute und morgen (Ortszeit): je Stunde Median der gleichen Tagtypen (W Werktag, S Samstag, H Sonn- und Feiertag) der letzten Tage, ohne Wetter und Ereignisse |

### welt · day

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `land` | ja | string (Muster `^[A-Z]{2}$`) – Land (ISO 3166-1 alpha-2) |
| `day` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) |
| `tz` | ja | string |
| `fields` | ja | array von string |
| `sys` | ja | object – System → Zeilen \[Stunde (Ortszeit), Läufe, Σ verfügbar, Σ Stationen, Σ leere Stationen, Σ volle Stationen, Abgänge, Zugänge, Minuten mit Vergleich\] |

### welt · punkte

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `land` | ja | string (Muster `^[A-Z]{2}$`) – Land (ISO 3166-1 alpha-2) |
| `at` | ja | number |
| `stationFields` |  | array von string |
| `stations` | ja | array von array – \[System, lat, lon, Räder ausleihbar, freie Plätze (−1 = ohne Angabe), Zustand (Bit 1 keine Ausleihe, Bit 2 keine Rückgabe)\] |
| `cellFields` |  | array von string |
| `cells` | ja | array von array von number – Zellen frei abgestellter, verfügbarer Fahrzeuge \[lat, lon (Zellmitte), Anzahl\]; keine Einzelpositionen |

## land

Länder-Datenstand – Beschreibung und Gemeindeschlüssel (28.11.2026). laender/&lt;CC&gt;/land.json und laender/&lt;CC&gt;/schluessel.json: Jedes Land außerhalb Deutschlands hat unter laender/&lt;CC&gt;/ einen vollen Datenstand mit denselben Dateien wie die Wurzel (scripts/land.mjs). land.json beschreibt ihn (Zeitzone, Regionen, Herkunft der Gemeindegrenzen, Feiertage); schluessel.json hält die achtstelligen Schlüssel der Gemeinden ('9' + 7 Ziffern statt AGS) und die zweistelligen Kürzel der Regionen.

Version 1.4 · Schema: [schemas/land.schema.json](../schemas/land.schema.json)

### land · meta

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `land` | ja | string (Muster `^[A-Z]{2}$`) – Land (ISO 3166-1 alpha-2) |
| `zone` | ja | string – IANA-Zeitzone: Ortstage und Ortsstunden des Datenstands |
| `at` | ja | number |
| `regions` | ja | object – Kürzel (Feld state der Gemeinden) → Name der Region (erste Verwaltungsebene) |
| `features` |  | object – Seit 1.3: welche Auswertungen es im Land gibt – oepnv (offener Echtzeit-Feed, lib/pulse-land.js OEPNV_LAND), works (Sperrungen in Städten, lib/pulse-works-land.js), sport (Fußball-Heimspiele, lib/pulse-sport-land.js), seit 1.4 geo (Umfeld mit Einwohnern aus GHS-POP, pop/index.json vorhanden; Japan nicht); die Seite lädt Dateien ohne Quelle im Land nicht. |
| `boundaries` |  | object / null – Herkunft der Gemeindegrenzen (geoBoundaries gbOpen: Ebene, Lizenz, Quelle, Zahl der Flächen, letzter Fehler) |
| `pop` |  | object / null – Seit 1.2: Einwohner je Gemeinde (lib/pulse-land-pop.js) – source, at, matched (über den Namen bzw. die Lage), merged (zusammengelegte Städte), total (Gemeinden), pop (Summe), letzter Fehler |
| `holidays` |  | string / null – Quelle der Feiertage in calendar.json |
| `keepDays` |  | integer – Tage, die Tagesdateien in diesem Datenstand bleiben |
| `ms` |  | number – Dauer des Länder-Laufs (ms), ab 1.1 |
| `errors` |  | array von string – Fehler des letzten Laufs (Katalog, Feiertage, Grenzen, Sammler), ab 1.1 |
| `log` |  | array von string – letzte Zeilen des Sammler-Protokolls (nur Zählwerte), ab 1.1 |

### land · schluessel

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `version` | ja | integer |
| `land` | ja | string (Muster `^[A-Z]{2}$`) |
| `at` |  | number |
| `cities` |  | object – Schlüssel → \[Name, Länge, Breite\] (Mittelpunkt bei der Vergabe); Schlüssel bleiben, auch wenn Grenzen neu geladen werden |
| `regions` |  | object – Kürzel → Name der Region |

## laden

Ladepunkte – Belegung je Gemeinde (22.12.2026). laden/lage.json: Belegung öffentlicher Ladepunkte je Gemeinde aus der OCPDB von MobiData BW (api.mobidata-bw.de/ocpdb, offen; Echtzeit der Betreiber aus der Mobilithek, AFIR). Nur Quellen mit Echtzeit und Lizenz CC0 oder CC BY 4.0. Einmal je Stunde (scripts/collect/32-laden.mjs). Klassen: ac (Normalladen), dc (unter 150 kW), hpc (ab 150 kW). Belegungsquote = belegt ÷ (Bestand − gestört − unbekannt). Seit 1.3 (28.12.2026) auch Frankreich (Gemeindeschlüssel INSEE, 5 Stellen; Base nationale IRVE, Licence Ouverte 2.0) und aus einem eigenen Sammler (scripts/energie.mjs, Branches energie-de und energie-fr).

Version 1.4 · Schema: [schemas/laden.schema.json](../schemas/laden.schema.json)

### laden · lage

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt der Lage (ms) |
| `tz` | ja | string – Zeitzone der Wochenstunden |
| `quellen` | ja | array von object |
| `stamm` | ja | object |
| `sum` | ja |  – Summen über alle Gemeinden |
| `g` | ja | object – je Gemeinde (AGS) und Klasse |
| `prog` | ja | object – Prognose der Belegungsquote für die nächsten 12 vollen Stunden ab at (null: Profil noch zu dünn) Seit 1.2 (28.12.2026): aus dem deutschen Tagesverlauf, dem Niveau der Gemeinde und der Belegung jetzt (lib/pulse-laden-orte.js); Schlüssel DE = Deutschland, 24 Stunden. Gemeinden ohne Eintrag leitet die Seite aus DE ab. |
| `treffer` |  | object – LD-3 (ab 1.1): Treffer der Prognose je Horizont in Stunden ("1", "6"), erst ab 100 Vergleichen: n Vergleiche, mae mittlerer Abstand der Quote, naiv derselbe Abstand bei „wie jetzt“ |
| `stoer` |  | array von object – seit 1.4: Gemeinden, in denen gerade deutlich mehr Ladepunkte gestört sind als dort üblich |
| `profilWochen` | ja | integer – höchste Zahl an Messungen einer Wochenstunde (≈ Wochen Verlauf) |
| `betreiber` |  | array von array – Seit 1.2 (28.12.2026): die 60 größten Betreiber \[Name, Standorte, Ladepunkte, belegt, gestört, ohne Meldung, davon HPC\] |
| `woche` |  | object – Seit 1.3: typische Belegungsquote des Landes je Klasse und Wochenstunde (0 = Montag 0 Uhr) |
| `niveau` |  | object – Seit 1.3: Abstand der Gemeinde zum Landesmittel je Klasse, geschrumpft (nur Gemeinden mit eigenem Profil) |

### laden · orte

Seit 1.2 (28.12.2026): laden/orte/&lt;Land&gt;.json, Standorte eines Bundeslands (erste zwei Stellen des Gemeindeschlüssels) mit Stand jetzt, stündlich.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `fertig` | ja | boolean – alle Quellen eingelesen; false: Aufbau läuft, Standorte fehlen noch |
| `op` | ja | array von string – Betreiber |
| `o` | ja | array von array – je Standort \[Breite, Länge, Adresse, Index in op, AGS, AC, AC belegt, DC, DC belegt, HPC, HPC belegt, gestört, ohne Meldung\] |

### laden · gemeinden

Seit 1.2 (28.12.2026): laden/gemeinden.json, Name und Mittelpunkt der Ladestandorte je Gemeinde; nur neu, wenn sich der Stamm ändert.

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number |
| `g` | ja | object – \[AGS\] = \[Name, Breite, Länge\] |

### laden · schnell

Seit 1.3: laden/schnell.json, alle Schnelllade-Standorte (DC und HPC) aus Register und Echtzeit für Strecken und Fahrtplanung

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `stand` |  | string – Stand des Registers (JJJJ-MM-TT) |
| `op` | ja | array von string |
| `o` | ja | array von array – \[Breite, Länge, Adresse, Index in op, Gemeinde, HPC, DC, kW, gemeldet, belegt, Niveau gegenüber dem Land, Anteil der Stunden 7–21 Uhr mit allen Ladepunkten belegt (null unter 24 Stunden)\] |

### laden · strecken

Seit 1.3: laden/strecken.json, Autobahn-Strecken mit Schnelllade-Standorten ab 150 kW bis 2,5 km neben der Strecke

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `stand` |  | string – Stand des Registers (JJJJ-MM-TT) |
| `r` | ja | array von object |

### laden · ausbau

Seit 1.3: laden/ausbau.json, Bestand aus dem Register und fehlende Ladepunkte je Gemeinde (lib/pulse-laden-plan.js needs)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `stand` |  | string – Stand des Registers (JJJJ-MM-TT) |
| `quelle` |  | string |
| `bestand` | ja | array |
| `median` | ja | array von array – Ladepunkte je 10.000 Einwohner \[AC, DC, HPC\] je Einwohner-Klasse |
| `groessen` | ja | array von number |
| `ziel` | ja | object – Belegung in der Spitzenstunde, ab der eine Klasse als knapp gilt |
| `zubau` |  | object – Inbetriebnahmen je Monat (24 Monate, die letzten zwei fehlen), letzte und vorletzte 12 Monate, Bestand in 12 Monaten beim selben Tempo |
| `g` | ja | array von array – \[Gemeinde, Name, Einwohner, AC, DC, HPC, Spitze AC, Spitze DC, Spitze HPC, fehlt AC, fehlt DC, fehlt HPC\] |

### laden · verlauf

Seit 1.3: laden/verlauf.json, Belegung des Landes je Stunde in Promille, höchstens 60 Tage

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `ab` | ja | integer – Stunde (ms ÷ 3.600.000) des ersten Werts |
| `ac` | ja | array von number / null |
| `dc` | ja | array von number / null |
| `hpc` | ja | array von number / null |

## tanken

Tankstellen in Frankreich (28.12.2026). tanken/ im Branch energie-fr: Kraftstoffpreise aller Tankstellen in Frankreich (data.economie.gouv.fr, Prix des carburants – flux instantané v2, Licence Ouverte 2.0), alle 30 Minuten (scripts/energie/tanken-fr.mjs), und Preisprognose für 14 Tage (lib/pulse-tanken.js). Sorten: gazole, e10, sp98, sp95, e85, gplc.

Version 1.0 · Schema: [schemas/tanken.schema.json](../schemas/tanken.schema.json)

### tanken · lage

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `tz` |  | string |
| `stationen` |  | integer |
| `sum` | ja | object – je Sorte Stationen, Mittel, 10 % günstigste und teuerste, Stationen ohne Kraftstoff |
| `verlauf` | ja | object |
| `prog` | ja | object – erwartete Änderung des Mittelpreises (€) nach 1 bis 14 Tagen |
| `treffer` |  | object – Rückblick der letzten 180 Tage je Sorte und Horizont: n, mae, naiv („Preis bleibt“), p80 (€) |
| `namen` |  | object – Name je Département |
| `dep` |  | object – Mittelpreis je Département und Sorte |

### tanken · orte

tanken/orte/&lt;Département&gt;.json

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `o` | ja | array von array – \[Breite, Länge, Adresse, Ort, Autobahn 0/1, \[Preis je Sorte; 0 = führt sie nicht, −1 = leer\], Zeit der letzten Preismeldung in Minuten seit 1970\] |

## angebot

angebot.json – Anbieter neu, abgezogen, wieder da. Sammler, Phase angebot (lib/pulse-angebot.js): je Gemeinde und Anbieter, was je gesehen wurde, und die Wechsel der letzten 90 Tage. Neu erst an zwei Tagen ab 10 Fahrzeugen; abgezogen nach drei vollen Tagen bei laufendem Feed; bei gestörtem Feed nach 21 Tagen „keine Daten mehr“.

Version 1.0 · Schema: [schemas/angebot.schema.json](../schemas/angebot.schema.json)

| Feld | Pflicht | Typ |
| --- | --- | --- |
| `schemaVersion` | ja | string (Muster `^1\.\d+$`) – Formatversion MAJOR.MINOR |
| `since` | ja | string (Muster `^\d{4}-\d{2}-\d{2}$`) – erster Tag der Beobachtung (Ausgangsstand ohne Meldungen) |
| `at` | ja | number – Zeitpunkt des Stands (ms) |
| `pairs` | ja | object – Schlüssel „AGS\|Anbieter“: Zustand für den Vergleich |
| `items` | ja | array von object – Wechsel, neueste zuerst |
