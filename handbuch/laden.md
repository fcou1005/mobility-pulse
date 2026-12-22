# Ladestationen

Idee vom 22.12.2026: Belegung öffentlicher Ladepunkte je Gemeinde zeigen, auswerten und vorhersagen, dazu Laderouten.
Diese Seite hält fest, welche Quellen offen sind, was schon gebaut ist und was noch fehlt.

## Quellen

| Quelle | Inhalt | Zugang | Lizenz |
| --- | --- | --- | --- |
| [MobiData BW, OCPDB](https://api.mobidata-bw.de/ocpdb/documentation/public.html) | Ladepunkte in ganz Deutschland mit Status je Ladepunkt (frei, lädt, gestört), Leistung, Stecker, Betreiber, Regionalschlüssel | offen, ohne Konto | je Quelle: meist CC0 oder CC BY 4.0, einige ohne Angabe |
| Mobilithek (AFIR, DATEX II) | dieselben Echtzeitdaten der Betreiber, aus denen die OCPDB liest (EnBW, Tesla, Eco-Movement, Wirelane, chargecloud, e-clearing.net, EWE u. a.) | Konto nötig | je Angebot |
| [Bundesnetzagentur, Ladesäulenregister](https://www.bundesnetzagentur.de/ladeinfrastruktur) | alle gemeldeten Ladepunkte ohne Status | offen (CSV, Webservice) | CC BY 4.0 |
| [transport.data.gouv.fr, IRVE](https://www.data.gouv.fr/datasets/685965d0ab901919e14a4a1b) | Frankreich: Ladepunkte und Status | offen | Licence Ouverte |

Stand 22.12.2026 liefern in der OCPDB 15 Quellen Echtzeit, zusammen rund 53 000 Standorte. Die Bundesnetzagentur-Daten dort haben
keinen Status. Quellen ohne Lizenzangabe (z. B. Eulektro, Midorion, PBW) bleiben draußen, bis die Lizenz geklärt ist.

## Abruf

Rücksicht auf den öffentlichen Dienst: nicht jeder Ladepunkt bei jedem Lauf, und eine Anfrage höchstens alle 5 s (schon bei einer
Anfrage alle 3 s antwortet er teils mit HTTP 429; der Sammler holt dort auch Sharing-Feeds). Bei 429 wartet die Phase 20 bis 60 s.

- **Stamm** (Ladepunkt → Gemeinde, Leistungsklasse): Standorte der Echtzeit-Quellen aus `/v1/locations`, einmal voll, danach nur
  geänderte (`modified_since`). Gemeinde aus dem Regionalschlüssel (`official_region_code`, 12 Stellen → AGS 8 Stellen).
- **Lage** (stündlich): nur Ladepunkte, die nicht frei sind (`/v1/evses?statuses=…`), rund ein Zehntel. Frei = Bestand im Stamm
  minus belegt minus gestört.
- **Leistungsklassen:** AC (Normalladen), DC unter 150 kW, HPC ab 150 kW.

## Auswertung und Prognose

- Belegungsquote je Gemeinde und Klasse: belegt ÷ (frei + belegt); gestörte Ladepunkte gesondert.
- Profil je Wochenstunde (gleitender Mittelwert), Prognose der nächsten Stunden aus dem Profil plus Abweichung der letzten Stunde
  (wie bei der ÖPNV-Prognose). Belastbar erst nach etwa zwei Wochen Verlauf.

## Laderouten

Schnellladen entlang der Autobahnen: HPC-Ladepunkte und ihre Belegung je Abschnitt, Lücken über 50 km, typische Wartezeit je
Wochenstunde. Strecken aus OpenStreetMap wie im Geo-Lauf.

## Stand

Gebaut am 22.12.2026:

- Sammler-Phase `laden` (`scripts/collect/32-laden.mjs`, Rechenkern `lib/pulse-laden.js`, Test `test/laden.test.mjs`): einmal je
  Stunde, nur Deutschland. Solange der Stamm aufgebaut wird, nutzt ein Lauf bis zu 4 Minuten nur dafür (rund 20 Seiten mit 5 s
  Abstand, nach etwa drei Stunden vollständig); danach täglich nur Änderungen (höchstens 60 s). Lage: rund 22 Seiten mit 24 000
  nicht freien Ladepunkten, mit Abstand etwa 3 Minuten, Budget 4 Minuten. Die ersten Läufe auf GitHub (22.12.) bekamen HTTP 429
  bzw. liefen ins Budget; seitdem mit Abstand, zweitem Versuch und getrennten Schritten. Die Quellenliste des letzten Laufs dient als
  Rückfall.
- Eigener Workflow statt Phase im Sammler wäre besser (keine 3 Minuten Verzögerung je Stunde): Vorlage und Laptop-Schritt folgen (LD-9).
- Dateien im Branch `data`: `laden/lage.json` (Datenvertrag `laden` 1.0, siehe [Datenformate](datenformate.md#laden)),
  `laden/stamm.json.gz` und `laden/profil.json.gz` (Zwischenstände).
- Profil je Wochenstunde für die 400 Gemeinden mit den meisten Ladepunkten, Prognose der nächsten 12 Stunden, sobald eine
  Wochenstunde mindestens zwei Messungen hat (nach einer Woche, belastbar nach etwa zwei).
- Meine Stadt: Kasten „Ladepunkte jetzt“ mit Belegung je Klasse, gestörten Ladepunkten, Prognose der nächsten 6 Stunden und
  Namensnennung (`web/stadt-laden.js`). Läuft ohne neuen Workflow im bestehenden Sammler.

Offen (Backlog):

- LD-1 Eigene Ansicht „Laden“: Karte der Standorte mit Status, Liste der Schnellladeparks, Filter nach Klasse und Betreiber.
- LD-2 Laderouten: Schnellladen entlang der Autobahnen (Strecken aus dem Geo-Lauf), Lücken über 50 km, Belegung je Abschnitt
  und Wochenstunde, typische Wartezeit.
- LD-3 Prognose prüfen wie bei ÖPNV und Sharing (Treffer der 1- und 6-Stunden-Prognose), Feiertage und Ferien als Tagtyp,
  Kälte als Einfluss.
- LD-4 Belegung je Betreiber und je Ladepark, Wochenbericht und Alarm „Ladepark voll“ oder „viele gestört“.
- LD-5 Frankreich über IRVE dynamique (transport.data.gouv.fr), weitere Länder über ihren nationalen Zugangspunkt.
- LD-6 Quellen ohne Lizenzangabe (Eulektro, Midorion, PBW, Heilbronn Neckarbogen, Albwerk, OpenData Swiss) klären; die Anfrage
  schickt Felix.
- LD-7 `laden/lage.json` je Bundesland teilen, wenn die Datei über 300 KB wächst (Probelauf: 190 KB für 4 758 Gemeinden).
- LD-8 Ladepunkte in der Disposition (E-Mopeds und Carsharing laden) und auf der Live-Karte als Ebene.
- LD-9 Eigener Workflow `laden.yml` (stündlich, eigener Branch wie `oepnv-live`); offen: Vorlage `scripts/laden-workflow.yml` und
  Laptop-Schritt in [laptop.md](laptop.md).
- LD-10 Vektorkacheln der OCPDB (`/tiles/{z}/{x}/{y}.mvt`, Zählung je Standort: frei, belegt, unbekannt) als leichterer Abruf prüfen.
