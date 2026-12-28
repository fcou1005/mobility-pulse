# Laptop-Schritte

Was nur an Felix' Laptop geht (Chrome, angemeldet bei GitHub als `fcou1005`), Schritt für Schritt. Geschrieben für eine Sitzung mit einem
kleinen Modell und Zugriff auf Chrome: jede Zeile ist eine Handlung, nach jedem Block gibt es eine Prüfung.

## Start

Diesen Text in eine neue Sitzung am Laptop geben (Claude in Chrome verbunden, Felix bei GitHub als `fcou1005` angemeldet):

```text
Arbeite handbuch/laptop.md aus dem Repo fcou1005/mobility-pulse ab, Schritte L1 bis L5, in dieser Reihenfolge.
Lies zuerst die Datei unter https://github.com/fcou1005/mobility-pulse/blob/main/handbuch/laptop.md.
Halte dich an die Regeln dort. Prüfe nach jedem Schritt wie beschrieben. Wenn etwas anders aussieht als beschrieben: anhalten und mich fragen.
```

## Regeln

- Nur im Browser arbeiten, nur im Konto `fcou1005`. Steht oben rechts ein anderes Konto (z. B. `F3lixH3ni`): anhalten, Felix meldet sich um.
- Workflow-Dateien nie mit `git push` ändern, nur über die Weboberfläche. Grund: geplante Läufe laufen unter dem Konto, das die Datei
  zuletzt geändert hat; ein Push aus einer Sitzung stoppt den Zeitplan.
- Kein Passwort und keinen Code eintippen. Verlangt GitHub eine Anmeldung oder Bestätigung, macht das Felix.
- Immer die ganze Datei ersetzen, nie einzelne Zeilen von Hand ändern.
- Immer direkt auf `main` committen („Commit directly to the main branch“), keinen Pull Request anlegen.
- Stand prüfen, jederzeit und ohne Anmeldung: `node scripts/laptop-check.mjs` im Repo. Ohne Checkout: die Prüfungen unten von Hand.

## L1 Ketten-Prüfung einspielen (10 Min.)

Drei Dateien, jede gleich:

| Datei | Vorlage (Rohtext) | Bearbeiten |
| --- | --- | --- |
| `collect.yml` | <https://raw.githubusercontent.com/fcou1005/mobility-pulse/main/scripts/collect-workflow.yml> | <https://github.com/fcou1005/mobility-pulse/edit/main/.github/workflows/collect.yml> |
| `waechter.yml` | <https://raw.githubusercontent.com/fcou1005/mobility-pulse/main/scripts/waechter-workflow.yml> | <https://github.com/fcou1005/mobility-pulse/edit/main/.github/workflows/waechter.yml> |
| `chronos.yml` | <https://raw.githubusercontent.com/fcou1005/mobility-pulse/main/scripts/chronos-workflow.yml> | <https://github.com/fcou1005/mobility-pulse/edit/main/.github/workflows/chronos.yml> |

Je Datei:

1. Vorlage öffnen, den ganzen Text kopieren (Strg A, Strg C).
2. „Bearbeiten“ öffnen, in das Textfeld klicken, alles markieren (Strg A), einfügen (Strg V).
3. Prüfen: Die erste Zeile beginnt mit `# Vorlage`, die Datei endet nicht mitten in einer Zeile.
4. „Commit changes…“ → Nachricht `Ketten-Prüfung (L1)` → „Commit directly to the main branch“ → „Commit changes“.

Reihenfolge: erst `waechter.yml`, dann `chronos.yml`, zuletzt `collect.yml`.

Prüfung (wichtig, der Sammler hält sich selbst am Leben):

1. <https://github.com/fcou1005/mobility-pulse/actions/workflows/collect.yml> öffnen. Läuft kein Lauf: „Run workflow“ → „Run workflow“.
2. Warten, bis ein Lauf fertig ist (rund 10 bis 25 Min.; der letzte Schritt wartet absichtlich). Er muss grün sein.
3. Im Lauf den Schritt „Nächsten Lauf anstoßen …“ öffnen: Dort steht `collect.yml: ok (Lauf …)`.
4. Spätestens 25 Min. später steht ein neuer Lauf in der Liste.

Rückweg, falls der Sammler nach L1 nicht mehr von selbst weiterläuft: dieselben drei Dateien mit dem Stand von vor L1 ersetzen
(gleiches Vorgehen, Rohtext von hier), danach Sammler einmal von Hand starten:

- <https://raw.githubusercontent.com/fcou1005/mobility-pulse/9b2f731d603acee2395051c1884b82e09e5f9e19/.github/workflows/collect.yml>
- <https://raw.githubusercontent.com/fcou1005/mobility-pulse/9b2f731d603acee2395051c1884b82e09e5f9e19/.github/workflows/waechter.yml>
- <https://raw.githubusercontent.com/fcou1005/mobility-pulse/9b2f731d603acee2395051c1884b82e09e5f9e19/.github/workflows/chronos.yml>

## L2 Geo: Teil „wege“ (2 Min.)

Wie L1, eine Datei, Nachricht `Geo: Teil wege (L2)`. Kein Lauf nötig (läuft monatlich).

- Vorlage: <https://raw.githubusercontent.com/fcou1005/mobility-pulse/main/scripts/geo-workflow.yml>
- Bearbeiten: <https://github.com/fcou1005/mobility-pulse/edit/main/.github/workflows/geo.yml>

## L3 Neuer Workflow „ÖPNV live“ (5 Min.)

Macht Live-Karte und Abfahrtstafel alle 5 statt rund 20 Minuten aktuell. Schreibt nur in den Branch `oepnv-live`.

1. Vorlage öffnen und ganz kopieren: <https://raw.githubusercontent.com/fcou1005/mobility-pulse/main/scripts/oepnv-live-workflow.yml>
2. Neue Datei anlegen: <https://github.com/fcou1005/mobility-pulse/new/main?filename=.github/workflows/oepnv-live.yml>
3. Oben muss als Name `.github/workflows/oepnv-live.yml` stehen. Text einfügen.
4. „Commit changes…“ → Nachricht `ÖPNV live (L3)` → direkt auf `main`.

## L4 Einmal starten und prüfen (2 Min. und rund 8 Min. warten)

1. <https://github.com/fcou1005/mobility-pulse/actions/workflows/oepnv-live.yml> → „Run workflow“ → „Run workflow“.
2. Nach rund 8 Min. öffnen: <https://raw.githubusercontent.com/fcou1005/mobility-pulse/oepnv-live/oepnv/live/index.json>.
   Dort steht JSON mit `"fast":true`. Kommt „404“, noch 5 Min. warten und neu laden; kommt es weiter, den Lauf öffnen und Felix die
   rote Zeile zeigen.
3. Der Lauf selbst bleibt rund 30 Min. gelb, das ist richtig (er ruft alle 5 Min. ab).

## L5 Beschreibung des Repos (1 Min.)

Auf <https://github.com/fcou1005/mobility-pulse> rechts neben „About“ auf das Zahnrad:

- Description: `Sharing-Daten für Deutschland aus offenen Quellen: E-Scooter, Bikesharing, Carsharing – Bestand, Prognose, Disposition`
- Website: `https://fcou1005.github.io/mobility-pulse/`
- Topics: `gbfs`, `shared-mobility`, `micromobility`, `open-data`, `germany`, `dashboard`
- „Save changes“.

## L6 Push zu „Meine Verbindungen“ (nur Felix, 3 Min., am Handy oder Laptop)

Die Vorlagen aus L1 und L3 reichen das Secret schon durch. Das Secret selbst legt Felix an (ein Modell tippt keine Secrets).

1. <https://fcou1005.github.io/mobility-pulse/?push=1#oepnv> auf dem Gerät öffnen, auf dem die Verbindungen gemerkt sind (☆ in der
   Abfahrtstafel).
2. Unter „Meine Verbindungen“ → „Push einrichten“ → „Wert kopieren“.
3. <https://github.com/fcou1005/mobility-pulse/settings/secrets/actions/new> → Name `NTFY_MEINE`, Wert einfügen → „Add secret“.
4. In der ntfy-App das angezeigte Thema abonnieren.

Prüfung: bei der nächsten Verspätung ab 5 Min. kommt die Meldung bis 45 Min. vor der Abfahrt. Nach Änderungen an den gemerkten
Verbindungen den Wert neu kopieren und das Secret ersetzen. Rückweg: Secret löschen.

## L7 Neuer Workflow „Energie“ (erledigt am 28.12.2026)

`.github/workflows/energie.yml` aus `scripts/energie-workflow.yml` anlegen, erste Zeile ersetzen durch „Nur über die GitHub-Weboberfläche
unter fcou1005 ändern …“, committen, dann Actions → Energie → Run workflow.

Prüfung: `node scripts/laptop-check.mjs`; `energie-de/stand.json` und `energie-fr/stand.json` sind höchstens 45 Minuten alt. Rückweg:
Workflow in Actions deaktivieren; nach 3 Stunden holt der Sammler die Ladestationen wieder selbst.

## Schluss

`node scripts/laptop-check.mjs` meldet „nichts offen“. Felix sagen, was erledigt ist und was nicht.

## Nur Felix selbst (kein Modell)

Diese Punkte brauchen eine Entscheidung oder Felix' Namen. Ein Modell bereitet höchstens vor.

| Punkt | Was | Warum Felix |
| --- | --- | --- |
| Lizenz Lime und Dott | Entscheiden, ob Lime- und Dott-Direktfeeds öffentlich gezeigt werden, und die Anfragen verschicken (Texte: Seite → Prüfen → Quellen → Lizenz-Assistent → „Anfrage kopieren“, danach „Als angefragt merken“) | Limes Bedingungen erlauben nur interne Nutzung; die Mail geht unter seinem Namen |
| Lizenz Münster | Bei der Open-Data-Koordination Münster eine offene Lizenz für das Busradar erfragen (ÖPNV-10) | Mail unter seinem Namen |
| Impressum | Entscheiden, ob die Seite ein Impressum bekommt (Name und Anschrift) | persönliche Angaben |
| Search Console | Optional: <https://search.google.com/search-console> → Property mit URL-Präfix `https://fcou1005.github.io/mobility-pulse/` → Bestätigung „HTML-Tag“ wählen, den Wert aus `content="…"` einer Sitzung geben (sie trägt ihn in die Seite ein), danach „Bestätigen“ und unter „Sitemaps“ `sitemap.xml` einreichen | sein Google-Konto |
| LinkedIn-Vorschau | Vor dem ersten Post: <https://www.linkedin.com/post-inspector/> mit der Adresse der Seite, damit das Vorschaubild geladen wird | sein LinkedIn-Konto |
| Alte Branches | `sprint-0` (zuletzt 13.11.) und `wip-phase1` (zuletzt 2.11.) sind alte Entwicklungszweige; wenn nichts daraus fehlt, löschen unter <https://github.com/fcou1005/mobility-pulse/branches>. `demo` bleibt (die Seite nutzt ihn mit `?demo=1`) | Löschen ist endgültig |
