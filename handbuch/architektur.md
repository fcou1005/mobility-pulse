# Architektur

Mobility Pulse besteht aus einem Sammler, der alle 20 Minuten offene Sharing-Daten abruft und auswertet, einem Datenstand im Branch
`data` und einem Dashboard, das diesen Datenstand im Browser liest. Es gibt keinen Server und keine Datenbank.

```text
Feeds (GBFS, MobiData BW, MOBIDROM NRW, CityBikes, …)
        │  abrufen, prüfen, zusammenführen
        ▼
scripts/collect.mjs  ── privater Zustand (Kennungen nur als HMAC) im Actions-Cache, nie im Datenstand
        │  ein Commit je Lauf, Force-Push
        ▼
Branch data  ──  raw.githubusercontent.com (300 s Cache, gzip, offenes CORS)
        │
        ▼
docs/ (GitHub Pages)  ←  web/ + lib/ gebündelt mit esbuild (scripts/build-web.mjs)
```

## Bausteine

| Ort | Aufgabe |
| --- | --- |
| `scripts/build-catalog.mjs` | Quellenkatalog `data/sources.json` aus den Verzeichnissen ([Quellen](quellen.md)) |
| `scripts/prepare-boundaries.mjs` | Gemeindegrenzen (BKG VG250) |
| `scripts/collect.mjs` | Sammler-Ablauf: ruft die Phasen in `scripts/collect/` nacheinander auf und misst je Phase die Zeit (`status.json` → `phases`) |
| `scripts/collect/NN-<phase>.mjs` | je Phase eine Funktion `run(ctx)`: Abruf, Auswertung, Dubletten, Verfolgung (Fahrten, Umsetzungen, Akkutausch), Ereignisse und Zellen, Prognose, Kalibrierung, Grenzen, Abschluss |
| `lib/pulse-*.js` | gemeinsame Rechenkerne ohne Abhängigkeiten, im Sammler und im Browser dieselben |
| `web/` | Dashboard-Quelle; `app.js` ist Einstieg und Steuerung, `app-*.js` die Teile der Startseite, Ansichten werden beim ersten Öffnen nachgeladen |
| `docs/` | gebaute Seite (nicht von Hand ändern) |
| `schemas/` | Datenverträge der wichtigsten Dateien ([Datenformate](datenformate.md)) |
| `test/` | Tests; `test/fixtures/web-data` ist ein fester Ausschnitt des Datenstands |

## Sammler in Phasen

`scripts/collect.mjs` legt ein leeres `ctx` an, ruft `scripts/collect/00-start.mjs` (Umgebung, Katalog, Vorlauf) und danach die Phasen in
fester Reihenfolge auf. Was eine Phase für spätere braucht, legt sie in `ctx` ab: Konstanten und Funktionen packen spätere Phasen am Anfang
von `run` aus, veränderliche Werte (`let`) stehen nur in `ctx` und werden dort gelesen und geschrieben. Die Phasennamen sind dieselben wie in
`status.json` → `phases` und in der Statusansicht.
Innerhalb der längsten Phasen misst das Protokoll je Teil: „ÖPNV-Zeiten der Gemeinde-Schleife“ (Phase `oepnv`, seit 12.12.2026, N-11) und
„Ereignisse-Zeiten“ (Phase `ereignisse`, seit 12.12.2026, P-5), jeweils längster Teil zuerst.

| Phase | Inhalt |
| --- | --- |
| `start` | Umgebung, Verfolgungs-Salt, Katalog, Grenzen, Vorlauf, Abruf-Helfer |
| `abruf`, `auswertung` | Quellen abrufen, Fahrzeuge und Stationen je Gemeinde, Feed-Prüfung |
| `preise-zonen`, `konsistenz`, `dubletten` | Tarife und Zonen, Abgleich zwischen Quellen, Dubletten und Spiegel |
| `betriebsgebiete`, `messbasis`, `obergrenzen`, `zonen-beobachtung` | Präsenz, `latest.json`, Messbasis, Obergrenzen, Zonen |
| `kalender-wetter`, `verkehr`, `baustellen`, `oepnv` | Umgebung der Prognose |
| `meine` | Push zu den gemerkten Verbindungen des Betreibers aus den Live-Dateien (nur mit Secret `NTFY_MEINE`, [ÖPNV](oepnv.md)) |
| `verfolgung`, `abdeckung`, `ereignisse` | Fahrten, Umsetzungen, Zellen, Ströme, Bestand je Land und Gemeinde, Daten nach Gebiet, Umgebung aus OpenStreetMap (`context/`) |
| `angebot` | Anbieter neu, neue Stadt, abgezogen, wieder da (`lib/pulse-angebot.js`) → `angebot.json`, Liste „Neu und abgezogen“ in der Abdeckung; die Wechsel gehen an `alarme` |
| `woche` | Wochenblick je Gemeinde für „Meine Stadt“ (E-Scooter je Tag, Standzeiten, Vergleich mit gestern) → `history/week.json` (`lib/pulse-week.js`) |
| `sport-termine`, `streiks`, `prognose`, `training` | Termine, Streiks, Prognose, Trainingsarchiv; in `sport-termine` einmal je Tag die Wirkung je Veranstaltungsort (`venue-effect.mjs`, `lib/pulse-event-places.js`) |
| `kalibrierung`, `grenzen` | Kalibrierung, Gemeindegrenzen |
| `gebiet` | Dateien je Gemeinde für die Disposition (`scripts/gebiet.mjs`): `latest-core.json`, `ops-input/cells`, `ops-input/area`, `ops-input/zones` |
| `alarme` | Alarme je Gemeinde (Obergrenze, Quelle aus, Zonen, Preise, Flottensprung, ÖPNV gestört, Nachfrage weicht ab, liefert kaum Fahrzeuge) → `auflagen/alarme.json`, Atom-Feeds `feeds/<AGS>.xml`; montags Wochenbericht → `auflagen/wochenbericht.json` (`wochenbericht.mjs`) |
| `laden` | Belegung öffentlicher Ladepunkte je Gemeinde, einmal je Stunde (`lib/pulse-laden.js`, [Ladestationen](laden.md)) → `laden/lage.json`, `laden/orte/<Land>.json`, `laden/gemeinden.json`; pausiert, solange der eigene Sammler `scripts/energie.mjs` (Branches `energie-de`, `energie-fr`, 28.12.2026) läuft |
| `datenvertraege`, `abschluss` | Formatversion, Lizenzen und `status.json` |

Die Umgebung der Disposition (`context/<AGS>.json`, Abstellflächen und Haltepunkte aus Overpass) hat ein festes Zeitbudget je Lauf
(`CONTEXT` in `lib/pulse-ops-model.js`: 60 s für alle Abrufe, je Abruf höchstens 45 s, zuerst der zuletzt erfolgreiche Spiegel) und läuft je Gemeinde
nach 7 Tagen plus 0 bis 48 Stunden Streuung ab. Bis 16.11.2026 durfte ein Abruf drei Spiegel je 120 s probieren, und die am 8. bis 10.11. geholten
Gemeinden liefen gleichzeitig ab: Phase `ereignisse` 230 bis 310 s statt 70 s, Lauf 420 s statt 160 s. Seit 12.12.2026 (Q-4) läuft dieser Teil im
Hintergrund (`ctx.contextP`), während die Phasen danach weiterrechnen; `abschluss` wartet zu Beginn auf ihn und schreibt „Umgebung: am Ende noch
N s gewartet“, wenn das länger als eine halbe Sekunde dauert. Vorher kostete er die Phase `ereignisse` rund 34 von 38 s.

## Startseite in Modulen

| Datei | Inhalt |
| --- | --- |
| `web/app.js` | Einstieg und Steuerung: Bedienelemente, Adresse, Sprungleiste, Start |
| `web/app-core.js` | Einstellungen, Formatierung, Farben, Glossar, Zustand |
| `web/app-load.js` | Dateien des Datenstands, Cache, Hinweise, Grenzen, Verlauf |
| `web/app-scope.js`, `web/app-live.js` | Gebiet, Live-Abruf |
| `web/app-router.js` | Ansichten, nachgeladene Module, nur die sichtbare Ansicht zeichnen |
| `web/app-lang.js` | Sprache, Kopfzeile, Übersicht und Leistung |
| `web/app-map.js`, `web/app-energy.js`, `web/app-signals.js` | Karte und Ebenen, Energie, Signale |
| `web/app-sources.js`, `web/app-usage.js`, `web/app-calib.js` | Quellen und Datenvertrauen; Lader und kleine Helfer für Nutzung, Umsatz und Kalibrierung |
| `web/usage-view.js`, `web/calib-view.js` | Ansichten Nutzung & Bewegung, Umsatz & Kennzahlen, Kalibrierung, Archiv, Tagesgang; nachgeladen über `mod('us')` und `mod('ca')` (V-1, 21.12.2026: Startpaket 175 → 152 KB gzip) |
| `web/app-pwa.js` | Als App: Hinweis „Als App nutzen“, neue Version, Hintergrund (Uhren nur bei sichtbarer Seite) |

Gemeinsame Bausteine der Oberfläche: `web/answer.js` (Antwort-Komponente), `web/charttip.js` (Hover-Layer für alle Diagramme), `web/tokens.js` (Farben), `web/app-terms.js` (Begriffe, Erstbesuch). Das Stadt-Paket (`web/stadt.js`) lädt wie die anderen Ansichten erst beim Öffnen.

Die nachgeladenen Ansichten sind ebenso geteilt: `web/ops.js` (Disposition), `web/report.js` (Bericht) und `web/forecast.js` (Prognose) sind
Fassaden mit `export *` aus `ops-data|plan|extra.js`, `report-core|maps|watch|avail|more.js` und `forecast-data|parts|view.js`. Erst bei
Bedarf geladen: `web/ops-method.js` (Klappe „Methode“ der Disposition, Bereich `opsm`), `web/palette.js` (Suche, Bereich `pal`; mit `web/search-index.js`, dem Verzeichnis der Abschnitte, und `web/search-jump.js`, dem Sprung dorthin) und
`web/app-tidy.js` (Aufräumen nach dem Zeichnen, am Handy auch zuklappbare Abschnitte; mit `web/app-gloss.js`, Fachbegriffe in
Spaltenköpfen, Bereich `gl`), `web/app-touch.js` (Fingerbedienung) und
`web/maploc.js` („Mein Standort“ auf der Karte). Zum Startpaket gehört `web/app-net.js` (Verbindung, Anmeldung des Service Workers
`web/sw.js`; dessen Liste der Startteile schreibt `scripts/build-web.mjs`). Das
Wörterbuch `web/i18n-dict.js` fügt `web/i18n-de-1…12.js` und `web/i18n-en-1…12.js` in der ursprünglichen Reihenfolge zusammen.

## Rechenkerne in `lib/`

Keine Datei hat mehr als 600 Zeilen. Fünf große Module sind Fassaden (`export *` aus ihren Teilen, Importe bleiben gleich):
`pulse-core.js` (`-base`, `-feeds`, `-agg`), `pulse-track.js` (`-rules`, `-run`, `-publish`), `pulse-report.js` (`-base`, `-caps`, `-city`),
`pulse-ops.js` (`-model`, `-tours`, `-places`) und `pulse-forecast.js` (`-model`, `-select`, `-series`). Der Download der Prognose-Engine
liefert die Teile mit. `pulse-event-places.js` reicht seit 11.12.2026 die Veranstaltungsziele und den Überhang aus
`pulse-event-targets.js` durch (Importe weiter über `pulse-event-places.js`).

| Datei | Inhalt |
| --- | --- |
| `pulse-core.js` | Feeds lesen, Bestand, Dubletten, Energie, sichere Texte |
| `pulse-track.js` | Verfolgung: Fahrten, Umsetzungen, Zellen, Ströme, Veröffentlichungsregeln |
| `pulse-econ.js` | Kennzahlen, Tagesgang, Tagtypen, Messbasis |
| `pulse-anzeige.js` | Anbieter-Schalter (ausgeblendete Anbieter) |
| `pulse-feiertage.js` | besondere Tage mit Namen, Schulferien, Wintermonate |
| `pulse-calib.js`, `pulse-report.js` | Kalibrierung, Kommunal-Bericht, Obergrenzen |
| `pulse-ops.js`, `pulse-idle.js` | Disposition: Nachfragemodell, Spots, Touren; Standzeit-Klassen |
| `pulse-forecast.js`, `pulse-context.js`, `pulse-chronos.js` | Prognose, Umgebung (Wetter, Veranstaltungen, Verkehr), Chronos-Band |
| `pulse-flowest.js` | geschätzte Ströme für rotierende Kennungen |
| `pulse-status.js` | Laufzeit-Budget und `status.json` |
| `pulse-schema.js` | Formatversion je Dateifamilie |
| `pulse-split.js` | Daten nach Gebiet (Ereignisse je Land, Stundensummen, `ops-input`, Ausschnitte je Gemeinde, `latest-core.json`) |
| `pulse-coverage.js`, `pulse-compare.js`, `pulse-spots.js` | Abdeckung (Anbieter-Website gegen Feeds), Anbieter-Vergleich, Spot-Abgleich |
| `pulse-angebot.js`, `pulse-probe.js` | Angebotswechsel erkennen; neue Betreiber-Direktfeeds deutscher Städte portionsweise suchen (`build-catalog`) |
| `pulse-welt.js` | Länder außerhalb Deutschlands: Verzeichnis je Land, Feiertagsquellen, Sammelfeeds (Phasen `welt-start`/`welt`, Überblick `welt/index.json`, `web/welt.js`) |
| `pulse-land.js` | Länder-Datenstände `laender/<CC>/` (`scripts/land.mjs`): geoBoundaries-Ebene wählen, Gemeinden ins Format der deutschen Grenzen, stabile Schlüssel `9…`, Regionen-Kürzel, `calendar.json` je Land, Aufräumen alter Tage |
| `pulse-zone.js` | Land und Zeitzone des Datenstands (`?land=` auf der Seite, `MP_LAND` im Sammler), `LAND_ZONES`, Ortszeit → UTC für jede Zone (`offsetsAround`) |
| `pulse-tokio.js` | Tokio im Reiter Länder: Ports, Stand, Abgänge/Zugänge, Stunden in Ortszeit (Sammler-Phase `tokio`, `web/tokio.js`) |
| `pulse-strike.js`, `pulse-termine.js`, `pulse-oepnv.js` | Streiks, Termine aus Quellenseiten, ÖPNV-Störungen (Umgebung der Prognose) |
| `pulse-train.js` | Langzeitarchiv der Trainingsdaten (`train/`, `train-cells/`) |
| `pulse-track-next.js` | Kandidat der Fahrterkennung im Schattenbetrieb (`shadow/`) |

## Dashboard

`scripts/build-web.mjs` bündelt `web/app.js` mit esbuild (ESM, Code-Splitting). Das Startpaket enthält die Übersicht; Disposition,
Bericht, Ströme, Abdeckung, Vergleich, Spots, Prognose, Status und (seit 6.12.2026, `SRCM` in `web/app-router.js`) die Quellen-Ansicht `web/app-sources.js` samt Preisen und Versorgung an Haltestellen kommen per `import()` beim ersten Öffnen (Start 180 → 167 KB). Die Texte liegen je Sprache
und Bereich in `docs/i18n/<de|en>/<bereich>.json` (Quelle `web/i18n-dict.js`). Budgets: Start höchstens 180 KB, Disposition höchstens
270 KB gzip (`--budget`).

Dateien des Datenstands lädt die Seite über einen gemeinsamen Cache je Datenstand (`web/app.js` `cached`). Passt die MAJOR-Version
einer Datei nicht, erscheint ein Hinweis ([Datenformate](datenformate.md)). Für eine Gemeinde liest die Disposition nur Dateien dieser
Gemeinde unter `ops-input/` ([Entscheidungen](entscheidungen.md#aufteilung-der-daten)). Öffnet jemand die Seite direkt in der Disposition,
startet sie mit `latest-core.json` (Quellen ohne Prüfdetails, ohne `groups`); jede andere Ansicht lädt vor dem Zeichnen `latest.json`
(`web/app-load.js` `ensureFullLatest`).

Auffindbarkeit (seit 12.12.2026, R-3): `web/index.html` trägt eine kanonische Adresse und eine Dataset-Beschreibung (schema.org, JSON-LD, für
Suchmaschinen und Google Dataset Search; die CSP blockiert sie nicht, weil sie nicht ausgeführt wird); der Build schreibt `docs/sitemap.xml`
(Startseite, englische Fassung, Datenschutz). Eine `robots.txt` unter `/mobility-pulse/` läsen Suchmaschinen nicht; die Sitemap wird in der
Search Console eingereicht. Fehler melden (R-2): Link in der Fußzeile, der beim Klick ein vorausgefülltes GitHub-Issue öffnet (Ansicht,
Gebiet, Datenstand, Sprache, schmaler oder breiter Bildschirm; `bugUrl` in `web/app-lang.js`).

## Datenschutz

Fahrzeugkennungen verlassen den Sammler nur als HMAC mit privatem Salt und nur im privaten Zustand (Actions-Cache). Veröffentlicht werden
Summen: Ereignisse erst nach Stundenende, Zellen erst nach Ende eines Tageszeit-Bands und unter 3 Ereignissen nur als Summe, Standzeit nur
als Klasse. Einzelheiten: [Datenstand](datenstand.md), [Regeln](regeln.md), `web/datenschutz.html`.
