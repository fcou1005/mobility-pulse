# Mobility Pulse

Sharing-Daten für Deutschland (E-Scooter, Bikesharing, Lastenräder, E-Roller, Carsharing frei und stationsgebunden) aus offenen
Quellen – gesammelt, geprüft, zusammengeführt. Ein Sammler prüft alle 20 Minuten rund 490 Quellen (rund 330 eigenständige, der Rest Dubletten und abgeschaltete), zählt Bestand, Fahrten,
Umsetzungen und Akkutausch je Gemeinde, Anbieter und Fahrzeugart und veröffentlicht nur Summen. Das Dashboard zeigt Marktbild,
Prognose, Disposition und Datenqualität für jede Gemeinde. Seit 28.11.2026 dasselbe für die übrigen Länder Europas und Japan
(Filter „Land“, ein Sammler-Lauf je Land, Datenstand `laender/<Land>/`, [Quellen](handbuch/quellen.md#länder-filter-land)).

- **Dashboard:** GitHub Pages aus `docs/` (gebaut aus `web/` und `lib/`).
- **Branch `main`:** Code – Katalog-Builder, Sammler, Rechenkerne, Dashboard, Tests.
- **Branch `data`:** Datenstand, alle 20 Minuten als ein Commit ohne Verlauf neu geschrieben ([Datenstand](handbuch/datenstand.md)).
- **Branch `geo`:** Zensus, Unfallatlas, Fahrplan und Fußwegenetz, monatlich vom Workflow „Geo“ aufbereitet ([Umfeld](handbuch/umfeld.md)).

## Handbuch

| Seite | Inhalt |
| --- | --- |
| [Architektur](handbuch/architektur.md) | Bausteine, Datenfluss, Rechenkerne, Dashboard, Datenschutz |
| [Datenstand](handbuch/datenstand.md) und [Datenformate](handbuch/datenformate.md) | Dateien im Branch `data`, Datenverträge |
| [Quellen](handbuch/quellen.md) und [Regeln](handbuch/regeln.md) | woher die Daten kommen und wie gezählt wird |
| [Kennzahlen](handbuch/kennzahlen.md), [Disposition](handbuch/disposition.md), [Prognose](handbuch/prognose.md) | Methoden der Ansichten |
| [Dashboard](handbuch/dashboard.md) | Bedienung, Ansichten, Sprache |
| [Am Handy](handbuch/handy.md) | Installieren, Bedienen, offline, Push |
| [Betrieb](handbuch/betrieb.md) | Workflows, Sammler-Kette, lokal arbeiten, Tests |
| [Laptop-Schritte](handbuch/laptop.md) | was nur im Browser unter `fcou1005` geht, Schritt für Schritt (`node scripts/laptop-check.mjs`) |
| [Entscheidungen](handbuch/entscheidungen.md) | warum etwas so gebaut ist |
| [Offene Punkte](handbuch/offen.md) und [Ladestationen](handbuch/laden.md) | Backlog in Kurzform, Belegung öffentlicher Ladepunkte |

## Schnellstart

```sh
npm ci                               # nur für Build und Tests; der Sammler läuft ohne Abhängigkeiten
node scripts/collect.mjs             # Sammler (Datenstand nach data/)
node scripts/build-web.mjs --budget  # Dashboard nach docs/
node scripts/test-all.mjs            # alle Testdateien ohne Netz
node test/browser.mjs                # alle Ansichten mit festem Datenstand
```

Mehr in [Betrieb](handbuch/betrieb.md). Hinweise für Änderungen am Repository stehen in `CLAUDE.md`.

## Lizenz und Datenschutz

Die Daten stammen aus offenen Quellen; Namensnennung und Lizenzen je Quelle stehen im Datenstand (`DATA-LICENSE.md`,
`latest.json` → `sources[]`). Fahrzeugkennungen werden nicht veröffentlicht. Datenschutzerklärung des Dashboards: `web/datenschutz.html`.
