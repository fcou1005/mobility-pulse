# Betrieb

## Betrieb: Sammler-Kette und Wächter

Der Sammler stößt sich am Ende jedes Laufs selbst neu an (`collect.yml`, Schritt „Nächsten Lauf anstoßen“, Takt 20 Min.); der Zeitplan (`8,28,49 * * * *`) springt bei GitHub nur alle 4–8 Stunden an und taugt allein nicht als Rückfall. Am 9.11.2026 18:21 UTC startete ein angestoßener Lauf bei GitHub nicht (Fehlstart ohne Job, „workflow file issue“ bei unveränderter Datei) – die Kette stand, bis der Lauf von Hand neu gestartet wurde (19:30 UTC). Seitdem der Workflow **„Wächter“** (`.github/workflows/waechter.yml`, Vorlage `scripts/waechter-workflow.yml`, nur über die Weboberfläche ändern) als eigene Kette: prüft alle ~16 Min., ob ein Sammler-Lauf läuft oder wartet; wenn nicht (auch nach 60 s nicht), stößt er einen an (bis 6 Versuche), danach die eigene nächste Prüfung. Der Auslöser `workflow_run` taugt dafür nicht: Sammler-Läufe stößt der `GITHUB_TOKEN` an, und dessen Ereignisse starten keine anderen Workflows (getestet 9.11.2026: kein Wächter-Lauf nach drei Sammler-Läufen). Zeitplan `17,47 * * * *` nur als Rückfall, falls die Wächter-Kette selbst abreißt; Start der Kette einmal von Hand (Actions → Wächter → Run workflow). Eine zweite Kette entsteht nicht: Wächter wie Sammler hören auf, sobald ein neuerer Lauf derselben Kette wartet.

Am 7.12.2026 standen beide Ketten von 20:17 bis 0:50 Uhr: ein angestoßener Sammler endete erst nach Minuten mit „startup_failure“ (die Prüfung nach 60 s sah ihn noch wartend und hielt ihn für gestartet), und der nächste Wächter blieb ohne Job in der Warteschlange – er galt als „aktiv“, niemand stieß neu an; erst der Zeitplan des Wächters fing die Kette wieder. Seit 8.12.2026 als Vorlage **`scripts/kette.mjs`** (Regeln in `lib/pulse-kette.js`, Test `test/kette.test.mjs` gegen eine gespielte API): angestoßen heißt erst gestartet, wenn der Lauf läuft (bis 6 Min. warten, Fehlstart oder Hängen → abbrechen und neu, höchstens 8-mal); Läufe, die über 10 Min. ohne Start warten, werden abgebrochen und zählen nicht als aktiv; der Sammler prüft am Ende den Wächter (hängt er oder fehlt er seit 40 Min., neu anstoßen), der Wächter den Sammler, und Chronos-2 (Job `kette`, viermal am Tag über den Zeitplan) beide. Die Status-Seite zeigt seit 8.12.2026 die Zeiten ohne Sammler-Lauf der letzten 7 Tage (aus `runs.json`: Abstand zweier Läufe über 30 Min., gezählt ab dem 20-Min.-Takt; `lib/pulse-kette.js` `runPauses`) als Säulen je Tag und die drei längsten Pausen. Wirksam erst, wenn die drei Vorlagen `scripts/collect-workflow.yml`, `scripts/waechter-workflow.yml` und `scripts/chronos-workflow.yml` über die Weboberfläche unter `fcou1005` übernommen sind.

## Workflows

Alle Dateien unter `.github/workflows/` werden nur über die GitHub-Weboberfläche unter dem Konto `fcou1005` geändert: geplante Läufe laufen
unter dem Konto, das die Datei zuletzt geändert hat. Vorlagen liegen in `scripts/*-workflow.yml`.

| Workflow | Vorlage | Aufgabe |
| --- | --- | --- |
| `collect.yml` (Sammler) | `scripts/collect-workflow.yml` | Datenstand alle 20 Min., stößt sich selbst neu an; vor dem Push `scripts/data-guard.mjs` |
| `waechter.yml` (Wächter) | `scripts/waechter-workflow.yml` | startet den Sammler, wenn die Kette steht; Hinweis-Issue nach 60 Min. ohne Lauf |
| `chronos.yml` | `scripts/chronos-workflow.yml` | Chronos-Vorhersage (Python) für die Prognose |
| `termine.yml` | `scripts/termine-workflow.yml` | Termine und Veranstaltungen |
| `backup.yml` | `scripts/backup-workflow.yml` | Sicherung des Datenstands als Vorabversion |
| `geo.yml` | `scripts/geo-workflow.yml` | Zensus, Unfallatlas, Fahrplan, Fußwegenetz für die Ansicht Umfeld in den Branch `geo`, monatlich ([Umfeld](umfeld.md#datenfluss)) |
| `test.yml` | `scripts/test-workflow.yml` | Tests, Typprüfung, Build-Budget, Browser, Barrierefreiheit, Lighthouse |

Sammler-Läufe von Hand nur über Actions → Sammler → Run workflow.

## Lokal

```sh
npm ci                               # nur Build und Tests (der Sammler braucht keine Abhängigkeiten)
node scripts/build-catalog.mjs       # data/sources.json
node scripts/prepare-boundaries.mjs  # braucht gdal-bin, unzip
node scripts/collect.mjs
node scripts/build-web.mjs --budget  # web/ → docs/ (esbuild), Größenbudget
```

## Tests

| Befehl | Prüft |
| --- | --- |
| `node scripts/test-all.mjs` | alle `test/*.test.mjs` und den Fixture-Test `test/run.mjs` (Port 8765), ohne Netz |
| `node scripts/typecheck.mjs` | Typprüfung: `lib/` fehlerfrei, sonst nicht mehr Fehler als `typecheck-baseline.json` |
| `node test/browser.mjs` | alle Ansichten mit festem Datenstand (`test/fixtures/web-data`, Port 8766), Byte-Budget je Ansicht |
| `node test/a11y.mjs` | axe ohne Verstöße auf Live, Disposition, Bericht, Prognose, Quellen; Referenz-Screenshots (Port 8768) |
| `npx @lhci/cli@0.16.1 autorun` | Lighthouse: Skript ≤ 300 KB, Barrierefreiheit ≥ 0,95 (Port 8767) |
| `node test/schema.mjs [Datenstand]` | Datenverträge gegen `schemas/` ([Datenformate](datenformate.md)) |
| `MP_DATA=<Datenstand> node test/split.test.mjs` | Daten nach Gebiet liefern dieselben Ergebnisse wie die großen Dateien |

Fixture neu schneiden: `node scripts/make-fixture.mjs <Checkout des Branches data>`, danach `UPDATE_SCREENSHOTS=1 node test/a11y.mjs`.

## Alarme, Feeds und Monatsberichte (Sprint 5)

- Phase `alarme` des Sammlers (`scripts/collect/24-alarme.mjs`, `lib/pulse-alarme.js`) vergleicht jeden Lauf mit dem vorigen (Quelle aus erst nach 2 Läufen in Folge `error`/`gone`/`auth`, `SRC_RUNS` seit 6.12.2026 – MOBIDROM NRW fiel 2.–6.12. zwei- bis dreimal am Tag für einen einzigen Lauf aus und erzeugte jedes Mal 69 Meldungen; Zähler `state.src[id].down`, dieselbe Störung meldet nur einmal; fällt derselbe Anbieter im selben Lauf in mindestens 3 Gemeinden aus, bekommt jeder Eintrag den Verweis auf die gemeinsame Störung und `bundle`, Push und Protokoll fassen sie zu einer Meldung „Anbieter: N Feeds in M Gemeinden nicht erreichbar“ mit den Gemeinden zusammen, `BUNDLE`, `bundleItems`) und schreibt `auflagen/alarme.json` sowie Atom-Feeds `feeds/<AGS>.xml` und `feeds/<AGS>-<cap|source|zone|price|fleet>.xml` in den Datenzweig (nur bei geändertem Inhalt). Push über ntfy (seit 14.11.2026 aktiv): Repository-Variable `NTFY_TOPIC`, im Sammler-Workflow `NTFY_TOPIC: ${{ vars.NTFY_TOPIC }}` unter `env` des Schritts „Sammeln“; empfangen in der ntfy-App mit „Thema abonnieren“ und dem Wert der Variable (steht bewusst nicht im Repo).
- Alarm „Liefert kaum Fahrzeuge“ (`gap`, seit 7.12.2026, `auflagen` 1.5): Die Quelle läuft, liefert aber in einer Gemeinde seit mindestens 3 Stunden weniger als die Hälfte der üblichen Fahrzeuge (`forecast/latest.json` `dataGaps`, dieselbe Erkennung wie die grauen Bänder in der Prognose). Nicht, solange derselbe Anbieter als „Quelle aus“ gemeldet ist; dieselbe Lücke meldet nur einmal und bleibt bis 6 Stunden nach ihrem Ende im Zustand; ab 3 Gemeinden desselben Anbieters eine gebündelte Meldung („Anbieter: in N Gemeinden kaum Fahrzeuge“). Unter „Quellen“ steht dazu die Karte „Liefern gerade kaum Fahrzeuge“ (`#src-gaps`). Am 8.12.2026 um 5 Uhr kamen 184 Fehlalarme: im Tagesstand fehlen früh am Morgen alle Gruppen, die noch keine Fahrt hatten, und galten als „100 % fehlen“. Seitdem gilt für den laufenden Tag eine Lücke nur, wenn auch der letzte Lauf (`latest.json`, Fahrzeuge gesamt je Gemeinde und Anbieter) weniger als die Hälfte des Bezugs zeigt (`dataGaps` Option `present`; 163 → 8 Einträge, darunter RegioRad Stuttgart). Zusätzlich enthält der Zwischenstand des laufenden Tags seit 8.12.2026 den Bestand dieser Kleinstgruppen (`events` 1.2, Feld `vminSmall`: verfügbare Fahrzeugminuten je Stunde, keine Fahrtwerte; je Land mit aufgeteilt) – damit fehlt frühmorgens nicht mehr die halbe Flotte.
- Alarm „Veranstaltung ohne Fahrzeuge“ (`event`, seit 8.12.2026, `auflagen` 1.6, `scripts/collect/event-supply.mjs`): höchstens 2,5 Stunden vor Beginn eines Termins an einem Ort mit gemessener Wirkung, wenn im Umkreis von 500 m weniger verfügbare Fahrzeuge stehen (frei stehende plus buchbare Räder an Stationen ohne Fahrzeugliste) als dort zuletzt zusätzliche Fahrten begannen (Ist − Grundlinie, mindestens 20); einmal je Termin. Push-Titel gehen nur noch in Latin-1 an ntfy („–“ ließ den Abruf scheitern).
- Wochenbericht am Montag (seit 7.12.2026, `lib/pulse-weekly.js`, `scripts/collect/wochenbericht.mjs`, Teil der Phase `alarme`): ab 6 Uhr Ortszeit (fällt der Montag aus, am Dienstag) je Gemeinde mit mindestens 100 Fahrten die abgelaufene Woche gegen die Vorwoche – Fahrten (`events/daily-summary.json`), die drei größten Anbieter, Fahrten je verfügbares Fahrzeug und Tag (aus den Fahrzeugminuten `vmin`), Alarme der Woche nach Art und die größten Termine der neuen Woche mit der gemessenen Wirkung am Ort. Ergebnis `auflagen/wochenbericht.json` (Schlüssel der Woche `woche.key`, einmal je Woche), Push über ntfy an dieselben Gemeinden wie das Tagesbriefing (`BRIEFING_AGS`, Vorgabe Stuttgart), in „Meine Stadt“ als Karte bis zum nächsten Montag. Seit 8.12.2026 mit Verlauf (`verlauf`: Fahrten und Fahrten je Fahrzeug je vollständiger Kalenderwoche, bis 12 Wochen, aus `events/daily-summary.json` und fortgeschrieben; Säulen in „Meine Stadt“) und als Feed `feeds/<AGS>-woche.xml` (letzte 6 Berichte, `archiv`). Seit 8.12.2026 je Anbieter auch die Auslastung (Zeile „Fahrten je Fahrzeug und Tag: Voi 2,1 (Vorwoche 1,9), …“, in `gemeinden[AGS].anbieter` als [Anbieter, Fahrten, Vorwoche, je Fahrzeug und Tag, Vorwoche], nur wo Fahrzeugminuten gemessen sind) und im Bereich „Städte“ der **Städtevergleich der Woche** (`weekRanking`, `web/report-woche.js`): Rangliste aller Gemeinden mit mindestens 700 Fahrten nach Fahrten je verfügbares Fahrzeug und Tag der letzten vollständigen Kalenderwoche, mit Wert und Rang der Vorwoche, Veränderung und Ansichten „Aufsteiger“ und „Absteiger“ (KW 49: Marburg 3,76 vor Hilden 2,96, +34 %, und Tübingen 2,81).
- Phase `akku` (`scripts/collect/28-akku.mjs`, läuft nach `verfolgung`): Akku-Prognose (S6.5) – lernt je Lauf, schreibt `akku/<AGS>.json` und `akku/bewertung.json`; Zustand privat in `TRACK_DIR/akku-state.json.gz` (gesalzene Kennungen wie `state.json.gz`).
- Phase `geo` (`scripts/collect/29-geo.mjs`, läuft nach `akku`): Versorgung, Zubringer und Fahrtenden je 50-m-Zelle (Sprint 8); liest den Branch `geo` alle 6 Stunden, Zustand privat in `TRACK_DIR/geo-state.json.gz` ([Umfeld](umfeld.md#datenfluss)). Ohne Branch `geo` entstehen nur `abstell/` (Fahrtenden brauchen weder Zensus noch Fahrplan) und ein leeres `zubringer/index.json`.
- Phase `markt` (`scripts/collect/27-markt.mjs`, läuft nach `alarme`): Deutschland-Index und Daten-Paket des Vormonats im ersten Lauf ab dem 1. (`index/`, `offen/`), laufender Monat `index/laufend.json`, Grafik der Woche (`grafik/`), Ereignis- und Preis-Wirkung (`markt/wirkung.json`), Expansions-Scout einmal am Tag (`markt/scout.json`), Regen-Elastizität einmal je Ortstag aus `train/` (`markt/regen.json`). Der Workflow „Monatsbericht“ (Vorlage `scripts/monatsbericht-workflow.yml`, über die Weboberfläche anlegen) druckt zusätzlich `deutschland-index.pdf`.
- Jahresbuch der Feed-Verfügbarkeit: Phase `ereignisse` schreibt `auflagen/verfuegbarkeit-<Jahr>.json` (`lib/pulse-auflagen.js`; letzte zehn Tage einzeln, ältere je Monat).
- Monats-Steckbrief: Workflow `.github/workflows/monatsbericht.yml` (seit 14.11.2026, Vorlage `scripts/monatsbericht-workflow.yml`); am 1. des Monats um 5:41 UTC entstehen die PDFs des Vormonats im Branch `berichte`, von Hand über Actions → Monatsbericht → Run workflow.
