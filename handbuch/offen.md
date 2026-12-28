# Offene Punkte

Stand 24.12.2026. Kurzfassung des Backlogs für Sitzungen ohne Zugriff auf die Projekt-Dokumente (vollständige Listen im Projekt:
`claude/ideen-150-mobil.md`, `claude/backlog-2026-12-11.md`, `claude/backlog-ux-runden.md`, `claude/durchsicht-2026-12-17.md`).
Erledigtes steht in [dashboard.md](dashboard.md) (Abschnitt Nachtrunden) und im git log.

## Nachtplan vom 21.12.2026

Die Runden 1–8, N-12, der Anbieter-Schalter und die Punkte „wenn Zeit bleibt“ (E1, N2, M2) sind seit dem 24.12.2026 live.
L1–L5 sind am 24.12. um 19:50 Uhr in Felix’ Chrome eingespielt (`scripts/laptop-check.mjs`: nichts offen). Der neue Job „kette“ in Chronos lief am 24.12. um 21:14 Uhr grün.

| Rest | Stand |
| --- | --- |
| A4 Zahl am App-Symbol | zurückgestellt (braucht Push) |
| A5 Bildschirmfotos im Manifest | offen |
| C3 Push mit einem Tipp je Stadt | zurückgestellt (öffentliche ntfy-Themen je Stadt: Grenzen je IP, Actions teilt IPs) |

Die übrigen Ideen der 150er-Liste (ohne ★) waren nicht Teil des Go und sind offen.

## Ladestationen (Idee vom 22.12.2026)

Gebaut: Sammler-Phase `laden`, Kasten in Meine Stadt, eigene Ansicht „Laden“, Messung der Prognose-Treffer (LD-3, erster Teil). Offen ([laden.md](laden.md#stand)):

| Punkt | Warum noch offen |
| --- | --- |
| LD-2 Rest: Fahrtrichtung der Raststätten, Höhe und Wetter in der Reichweite | Strecken, Fahrt und Ausbau seit 28.12.2026 |
| LD-3 Rest: Feiertage, Kälte | sinnvoll erst mit einigen Wochen Verlauf |
| LD-4 Rest: Wochenbericht, Alarm | Ansicht „Laden“ zeigt Betreiber und Standorte seit 28.12.2026 |
| LD-5 weitere Länder | Frankreich seit 28.12.2026 (Branch `energie-fr`) |
| Tankstellen in Deutschland | Tankerkönig verbietet Sammelabfragen; Anfrage nur durch Felix |
| LD-7 Datei je Bundesland | `laden/lage.json` 317 KB (ungepackt), teilen wenn die Ansicht spürbar langsamer öffnet |
| LD-8 Disposition und Live-Karte | Standorte liegen seit 28.12.2026 vor (`laden/orte/`) |
| LD-10 Vektorkacheln prüfen | offen |

## Braucht Felix

- L6: Secret `NTFY_MEINE` selbst anlegen ([laptop.md](laptop.md)), damit der Push für „Meine Verbindungen“ läuft.
- Entscheidungen E-1 bis E-4 (Projekt-Dokument `claude/durchsicht-2026-12-17.md`): E-1 Lime – der Schalter ist gebaut
  (`lib/pulse-anzeige.js`), Lime ist sichtbar.
- Lizenzanfragen (auch LD-6), Impressum mit seinen Angaben.
- Datenfeld entfernen oder Bedeutung ändern (MAJOR).
