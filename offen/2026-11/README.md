# Mobility Pulse – Sharing in Deutschland, November 2026

Fahrten und Bestand der Sharing-Anbieter mit offenem GBFS-Feed, je Gemeinde und Fahrzeugart über alle Anbieter summiert; nur volle Messtage (mindestens 20 Stunden gemessen).

Zeitraum: 2026-11-01 bis 2026-11-30 (30 Tage). Erstellt: 2026-11-30T23:01:50.895Z.

## Dateien

### tage.csv

Tageswerte je Gemeinde und Fahrzeugart

| Spalte | Typ | Bedeutung |
|---|---|---|
| tag | date | Ortstag (Europe/Berlin) |
| ags | string | Amtlicher Gemeindeschlüssel |
| gemeinde | string | Name der Gemeinde |
| art | string | Fahrzeugart (scooter, bike, ebike, cargo, moped, car, other) |
| fahrten | integer | Fahrtbeginne am Tag, alle Anbieter |
| fahrzeuge | number | Fahrzeuge im Feed im Tagesmittel (verfügbar und gesperrt), alle Anbieter |
| umsetzungen | integer | Umsetzungen durch den Betrieb |
| akkutausch | integer | erkannte Akkutausche |
| anbieter | integer | Zahl der Anbieter mit vollem Messtag |

### monat.csv

Monatswerte (Deutschland-Index) je Gemeinde und Fahrzeugart

| Spalte | Typ | Bedeutung |
|---|---|---|
| monat | string | Monat (JJJJ-MM) |
| ags | string | Amtlicher Gemeindeschlüssel |
| gemeinde | string | Name der Gemeinde |
| art | string | Fahrzeugart |
| tage | integer | volle Messtage |
| fahrten_je_tag | number | Mittel der Fahrtbeginne je vollem Messtag |
| fahrzeuge | number | Mittel der Fahrzeuge im Feed |
| fahrten_je_fahrzeug_tag | number | Fahrten je Fahrzeug und Tag |
| anbieter | integer | Zahl der Anbieter |
| veraenderung_fahrten | number | Veränderung der Fahrten je Tag zum Vormonat (Anteil) |

## Methode

Fahrten sind gezählte Fahrtbeginne aus aufeinanderfolgenden Abrufen der Feeds (etwa alle 18 Minuten); bei Anbietern mit wechselnden Kennungen sind sie geschätzt. Ein Tag zählt je Anbieter nur mit mindestens 20 gemessenen Stunden (ältere Tage: 1.200 beobachtete Minuten). Methodik: https://github.com/fcou1005/mobility-pulse/blob/main/handbuch/kennzahlen.md

## Lizenz

Abgeleitet aus den offenen Feeds der Anbieter und Verzeichnisse; maßgeblich sind die Bedingungen der jeweiligen Quelle (siehe DATA-LICENSE.md im Datenzweig). Gemeindenamen: © GeoBasis-DE / BKG, dl-de/by-2-0.
