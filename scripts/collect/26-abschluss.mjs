// Sammler, Phase „abschluss“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as T from '../../lib/pulse-track.js';
import * as FE from '../../lib/pulse-flowest.js';
import * as SS from '../../lib/pulse-status.js';
import * as C from '../../lib/pulse-core.js';
import * as LZ from '../../lib/pulse-lizenz.js';
import { LAND } from '../../lib/pulse-zone.js';
import { FOOTBALL } from '../../lib/pulse-sport-land.js';
import { WORKS_LAND } from '../../lib/pulse-works-land.js';

export async function run(ctx) {
  const { DATA, HEALTH, PH, RULE, catalog, ds, dv, failing, latest, log, now, sourceOut, statusCounts, tr } = ctx;
  // Umgebung aus OpenStreetMap lief seit der Phase „ereignisse“ im Hintergrund (12.12.2026): hier abwarten, damit der Lauf vollständig endet
  if (ctx.contextP) { const t0 = Date.now(); await ctx.contextP; ctx.contextP = null; if (Date.now() - t0 > 500) log(`Umgebung: am Ende noch ${((Date.now() - t0) / 1000).toFixed(1)} s gewartet`); }
  // Namensnennung und Lizenzen des Datenstands (DATA-LICENSE.md im Datenzweig)
  {
    const md = (x) => String(x ?? '').replace(/[\r\n|]+/g, ' ').replace(/[<>]/g, '').replace(/([\[\]`*_\\])/g, '\\$1').trim(); // Text aus Feeds entschärfen (Markdown/HTML)
    const counted = sourceOut.filter(r => ['live', 'delayed', 'stale'].includes(r.status));
    const byLic = new Map();
    for (const r of counted) { const k = `${r.licenseId || r.licenseUrl || 'ohne Angabe'}|${C.commercialUse(r.licenseId, r.licenseUrl, r.url).why}`; if (!byLic.has(k)) byLic.set(k, []); byLic.get(k).push(r); }
    const lic = [...byLic].sort((a, b) => b[1].length - a[1].length);
    const CU_TXT = { ja: 'ja', nein: 'nein', ungeklaert: 'ungeklärt' }, cuOp = new Map();
    for (const r of counted) { if (r.mirror?.of) continue; const c = cuOp.get(r.operator) || { n: 0, ja: 0, nein: 0, ungeklaert: 0 }; c.n++; c[C.commercialUse(r.licenseId, r.licenseUrl, r.url).k]++; cuOp.set(r.operator, c); }
    const cuByOp = [...cuOp].sort((a, b) => b[1].n - a[1].n || String(a[0]).localeCompare(String(b[0]), 'de'));
    const sa = counted.filter(r => /^CC-BY-SA/.test(r.licenseId || ''));
    // Fahrzeuge nach Zweck (12.12.2026, S-3): Anteil des Bestands, dessen Daten für den Zweck aus mindestens einer Quelle erlaubt sind
    const pcs = (/** @type {number} */ a, /** @type {number} */ b) => (b ? `${(Math.round((a / b) * 1000) / 10).toFixed(1).replace('.', ',')} %` : '–');
    const VC = LZ.LZ_PURPOSES.map(p => /** @type {[string, ReturnType<typeof LZ.vehicleCoverage>]} */ ([p, LZ.vehicleCoverage(sourceOut, latest?.municipalities || {}, p)])), PUR = { intern: 'intern auswerten', oeffentlich: 'veröffentlichen (nicht kommerziell)', kommerziell: 'kommerziell' };
    const bigM = Object.values(latest?.municipalities || {}).map((/** @type {any} */ m) => ({ ags: m.ags, name: m.name, n: Object.values(m.operators || {}).reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (x?.total || 0), 0) })).sort((a, b) => b.n - a.n).slice(0, 15);
    const vehLines = VC[0]?.[1].total ? ['', '## Fahrzeuge nach Zweck', '',
      'Anteil des Bestands in diesem Lauf, dessen Daten für den Zweck aus mindestens einer Quelle des Anbieters in der Gemeinde erlaubt sind (ein Spiegel mit offener Lizenz zählt, auch wenn der Direktfeed sie nicht freigibt). Lizenz-Assistent in der Quellen-Ansicht.', '',
      '| Zweck | erlaubt | vorher fragen | nicht erlaubt |', '|---|---|---|---|',
      ...VC.map(([p, v]) => `| ${PUR[/** @type {keyof typeof PUR} */ (p)]} | ${pcs(v.ok, v.total)} | ${pcs(v.fragen, v.total)} | ${pcs(v.nein, v.total)} |`), '',
      '| Gemeinde | Fahrzeuge | kommerziell erlaubt | größter Rest |', '|---|---|---|---|',
      ...bigM.map(m => { const v = LZ.vehicleCoverage(sourceOut, latest.municipalities, 'kommerziell', { ags: m.ags }), r = v.byOp.find(x => x.urteil !== 'ok'); return `| ${md(m.name)} | ${m.n} | ${pcs(v.ok, v.total)} | ${r ? `${md(r.operator)} (${r.urteil === 'nein' ? 'nicht erlaubt' : 'fragen'}, ${r.n})` : '–'} |`; })] : [];
    // Lizenzänderungen der letzten 30 Tage (12.12.2026, T-1, Lizenz-Wächter in der Phase alarme): je Anbieter, Tag und Wechsel eine Zeile
    const lzCut = now - 30 * 864e5, lzRows = /** @type {Map<string, any[]>} */ (new Map());
    for (const x of (ctx.licenceLog || []).filter((/** @type {any[]} */ x) => x[0] >= lzCut)) { const k = `${new Date(x[0]).toISOString().slice(0, 10)}|${x[2]}|${x[3]}|${x[4]}`, e = lzRows.get(k) || [k.slice(0, 10), x[2], x[3], x[4], x[5], x[6], 0]; e[6]++; lzRows.set(k, e); }
    const kDe = (/** @type {string} */ k) => ({ ja: 'ja', nein: 'nein', ungeklaert: 'ungeklärt' })[k] || k;
    const lzLines = ['', '## Lizenzänderungen (30 Tage)', '', 'Erkannt vom Lizenz-Wächter: eine neue Lizenzangabe zählt, wenn sie drei Läufe in Folge gilt (nur Quellen, die im Lauf geantwortet haben).', '',
      ...(lzRows.size ? ['| Tag | Anbieter | Feeds | vorher | nachher | kommerziell |', '|---|---|---|---|---|---|', ...[...lzRows.values()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(e => `| ${e[0]} | ${md(e[1])} | ${e[6]} | ${md(LZ.lzLabel(e[2]))} | ${md(LZ.lzLabel(e[3]))} | ${kDe(e[4])} → ${kDe(e[5])} |`)] : ['Keine.'])];
    const noLic = counted.filter(r => !r.licenseId && !r.licenseUrl), badLic = counted.filter(r => !r.licenseId && /privacy|datenschutz/i.test(r.licenseUrl || ''));
    const lines = [
      '# Daten und Lizenzen', '',
      `Stand: ${new Date(now).toISOString()} · erzeugt vom Sammler (scripts/collect.mjs) bei jedem Lauf.`, '',
      'Dieser Datenzweig enthält aus offenen Quellen abgeleitete Daten: Bestände, Ereignisse (Fahrten, Umsetzungen, Akkutausch), Zellen, Archiv und Momentaufnahmen. Die Lizenzangaben stammen aus den Feeds (GBFS `system_information`: `license_id`, `license_url`, `attribution_organization_name`) bzw. aus den Verzeichnissen; maßgeblich sind die Bedingungen der jeweiligen Quelle. Je Quelle stehen sie auch in `latest.json` → `sources[]` (`licenseId`, `licenseUrl`, `attribution`, `attributionUrl`).', '',
      '## Veröffentlichung von Ereignissen und Zellen', '',
      'Ereignisse (`events/<Tag>.json`) erscheinen für den laufenden Tag erst nach Stundenende und enthalten nur abgeschlossene Stunden. Zellen (`cells/<Tag>/<Land>.json`) erscheinen erst nach dem Ende eines Tageszeit-Bands und enthalten nur abgeschlossene Bänder. Nach Tagesende folgen beide vollständig (`published.complete`). In Zellendateien ist jede Zelle × Band mit weniger als 3 Ereignissen (Fahrtbeginne + Fahrtenden) unterdrückt; diese Summen stehen je Gemeinde in `below`. Läge dort weniger als 3 (also womöglich eine einzelne Zelle), fällt zusätzlich die kleinste veröffentlichte Zelle des Bands in `below` (`suppress: 2`). Start-Ziel-Ströme (`flows/<Tag>.json`) erscheinen erst nach Tagesende und nur für Zellenpaare mit mindestens ' + T.FLOW_MIN + ' Fahrten am Tag; Wochensummen (`flows-week/<Montag>.json`, 500-m-Zellen) erst nach Ende der Kalenderwoche, ebenfalls ab ' + T.FLOW_MIN + ' Fahrten je Zeile; geschätzte Ströme (`flows-est/`) ab ' + FE.EST_MIN + ' erwarteten Fahrten aus mindestens ' + FE.EST_SUPPORT + ' Fahrtbeginnen. Fahrzeugkennungen werden nicht veröffentlicht; sie bleiben privat (HMAC mit privatem Salt). Dieselben Ereignisse stehen je Land unter `events/<Tag>/<Land>.json`, als Tagessummen je Gruppe in `events/daily-summary.json` und als Stundensummen in `events/hour-totals.json`; die Zellen einer Gemeinde der letzten 7 Tage für die Disposition unter `ops-input/<AGS>.json` (gleiche Unterdrückung wie die Landesdateien).', '',
      '## Live-Bestand und Momentaufnahmen', '',
      'Veröffentlicht wird der jeweils letzte Bestand ohne Kennung: `ops/<Land>.json` (je sichtbarem Fahrzeug Position, Anbieter, Art, Ladestand, Reichweite, Standzeit-Klasse) und `snapshot/<Quelle>.json` (Bestand von Quellen, die der Browser nicht selbst lesen kann). Reichweite in ganzen km (Quellen mit eigener Reichweiten-Skala: 0,1 km). Die Standzeit erscheint nur als Klasse: unter 6 h, 6–24 h, danach ganze Tage (auch `idle-long.json`). Eine minutengenaue Standzeit zeigte, wann an einer Adresse die letzte Fahrt endete. Frühere Bestände bleiben nicht im Datenzweig (ein Commit je Lauf ohne Vorgänger).', '',
      '## Grundlagen', '',
      `- Gemeindegrenzen: ${md(ctx.boundaries?.attribution || '© GeoBasis-DE / BKG, VG250')} – Lizenz Datenlizenz Deutschland – Namensnennung – Version 2.0 (dl-de/by-2-0, https://www.govdata.de/dl-de/by-2-0).`,
      '- Umgebung (`context/`: ÖPNV-Haltepunkte, Abstellflächen): © OpenStreetMap-Mitwirkende, Open Database License 1.0 (ODbL, https://opendatacommons.org/licenses/odbl/1-0/).',
      '- Streckenverläufe der ÖPNV-Karte (`wege/`, aufbereitet im Branch `geo`): kürzester Weg im Netz von OpenStreetMap je Verbindung des Fahrplans, © OpenStreetMap-Mitwirkende, Open Database License 1.0 (ODbL); Stationen aus dem Fahrplan von gtfs.de (CC BY 4.0).',
      '- Wetter-Cache (`weather/<Tag>.json`): Beobachtungen und Vorhersage (MOSMIX) des Deutschen Wetterdienstes (DWD Open Data), abgerufen über Bright Sky (https://brightsky.dev). Quelle: Deutscher Wetterdienst; Nutzungsbedingungen des DWD gelten (Quellenvermerk-Wortlaut noch nicht amtlich geprüft).',
      '- Umgebungsereignisse (`incidents/<Tag>.json`, nur Kennzeichen je Gemeinde und Stunde, keine Meldungstexte): Wetterwarnungen des Deutschen Wetterdienstes (DWD Open Data, über Bright Sky); Sperrungen und Staus auf Autobahnen aus der Verkehrsinformation der Autobahn GmbH des Bundes (verkehr.autobahn.de; ausdrückliche Nutzungsbedingungen der Schnittstelle nicht gefunden, Quelle: Die Autobahn GmbH des Bundes). Streiks und Veranstaltungen aus der gepflegten Liste `data/ereignisse.json` im Code-Zweig (je Eintrag mit Quelle).',
      '- Termine aus den Quellenseiten (Branch `termine`, `termine.json`; in `ereignisse.json` mit `auto: true`): offizielle Seiten von Volksfesten, Messen, Stadien und Festen aus `data/termin-quellen.json`, wöchentlich im Workflow „Termine“ gelesen (Regeln, sonst ein kleines lokales Sprachmodell); je Termin der Link zur Quelle.',
      '- Streiks im Nahverkehr und bei der Bahn (`streiks.json`): im Sammler automatisch erkannt aus der Nachrichtensuche der tagesschau-App (www.tagesschau.de/api2u, mit den Regionalmeldungen der ARD-Anstalten); gespeichert sind nur abgeleitete Angaben (Art, Tage, Gebiet, erkannte Orte und Betriebe) und der Link zur jeweiligen Meldung, keine Meldungstexte. Nutzung: Die Schnittstelle ist vom Anbieter nicht öffentlich dokumentiert, die Inhalte sind laut Beschreibung für den privaten Gebrauch; eine kommerzielle Nutzung ist ungeklärt (vor bezahlten Aufträgen klären oder mit leerem `STRIKE_URL` abschalten).',
      '- Veranstaltungsorte und Termine (`veranstaltungen.json`): Orte mit Kapazität aus Wikidata (CC0 1.0); Termine (Name, Beginn, Ort, Link) aus den öffentlichen Programmseiten und Kalendern der Orte (Quelle je Termin verlinkt; `data/veranstaltungskalender.json`), höchstens 60 Tage behalten.',
      '- Sport-Ereignisse (`sport.json`: Heimspiele 1.–3. Liga mit Anstoßzeit, daraus Veranstaltungen je Stadion-Gemeinde): Spielpläne aus OpenLigaDB (https://www.openligadb.de), Open Database License 1.0 (ODbL); `sport.json` steht unter der ODbL 1.0.',
      '- Prognose (`forecast/latest.json`, `forecast/log.json`, `forecast/series.json`; E-Roller und Carsharing je mit eigenem Modell in `forecast/moped/` und `forecast/car/`): abgeleitet aus den Ereignissen dieses Datenstands, dem Tagtyp-Kalender, dem Wetter-Cache und den Umgebungsereignissen; statistisches Modell des Projekts, keine Betreiberdaten.',
      '- Baustellen in Städten (`incidents/<Tag>.json` → `works`, nur Zahl frischer Vollsperrungen je Gemeinde und Stunde): MobiData BW (Baustellen BEMaS), Freie und Hansestadt Hamburg (Behörde für Verkehr und Mobilitätswende), Landeshauptstadt München; jeweils Datenlizenz Deutschland – Namensnennung – Version 2.0 (dl-de/by-2.0).',
      '- ÖPNV-Störungen (`incidents/<Tag>.json` → `ptN`, `ptSkip`, `ptLate`, `pt`: Halte mit Echtzeit, ausgefallene und verspätete Halte je Gemeinde und Stunde; `oepnv/haltestellen.json.gz`: Haltestelle → Gemeinde): abgeleitet aus dem GTFS-Realtime-Strom von gtfs.de (Creative Commons BY-SA 4.0, https://gtfs.de/de/realtime/, Datengeber dort aufgeführt) und dem freien deutschlandweiten GTFS-Feed von gtfs.de (Creative Commons BY 4.0). Die abgeleiteten ÖPNV-Felder stehen deshalb unter CC BY-SA 4.0.',
      '- Trainingsarchiv (`train/<Jahr>/<Tag>.json.gz`, `train-cells/<Jahr>/<Jahr>-W<KW>.json.gz`, `weather-fc/<Tag>.json`): dauerhafte Ablage der oben genannten Tagesdaten (Stundenwerte je Gemeinde, Anbieter und Fahrzeugart; Wochensummen der veröffentlichten Zellen; Wetter samt der ausgegebenen Vorhersage), abgeleitet aus denselben Quellen und unter denselben Bedingungen weiterzugeben (Namensnennung; bei CC-BY-SA-Quellen Weitergabe unter gleichen Bedingungen; Kalender ODbL). Keine Fahrzeugkennungen, keine Fahrzeugkoordinaten; Gruppen mit 1–2 Fahrtbeginnen am Tag nur als Tagessumme.',
      '- Tagtyp-Kalender (`calendar.json`: gesetzliche Feiertage und Schulferien je Land): OpenHolidays API (https://www.openholidaysapi.org), Open Database License 1.0 (ODbL); `calendar.json` steht unter der ODbL 1.0.',
      '- Umfeld (`versorgung/`, `unfall/`, `umweg/`, `pop/index.json`, `zubringer/index.json`, `abstell/`; Sprint 8, aufbereitet im Branch `geo`): Zensus 2022, Bevölkerung im 100-m-Gitter (© Statistisches Bundesamt, dl-de/by-2-0); Unfallatlas (© Statistische Ämter des Bundes und der Länder, dl-de/by-2-0); Fahrplan gtfs.de (CC BY 4.0); Fußwegenetz © OpenStreetMap-Mitwirkende (ODbL 1.0).',
      '- Tokio (`tokio/`, Reiter Vergleich): docomo bike share (System docomo-cycle-tokyo) und HELLO CYCLING (OpenStreet Corp.) über die offenen GBFS-Feeds des Public Transportation Open Data Center (ODPT, https://api-public.odpt.org), jeweils Creative Commons BY 4.0 (HELLO CYCLING bietet CC BY 4.0, ODC-BY 1.0 oder ODbL 1.0 zur Wahl; gewählt CC BY 4.0). Quelle: docomo bike share, OpenStreet Corp. (HELLO CYCLING), ODPT.',
      '- Länder außerhalb Deutschlands (`laender/<Land>/`, Überblick `welt/index.json`): je Land derselbe Datenstand wie hier, mit eigener DATA-LICENSE.md (offene GBFS-Feeds aus MobilityData und CityBikes, Gemeindegrenzen aus geoBoundaries, Wetter Open-Meteo).',
      '- Verzeichnisse: MobilityData GBFS systems.csv, MobiData BW, MOBIDROM NRW, CityBikes, Betreiber-Direktfeeds.', '',
      'Kommerzielle Nutzung der Grundlagen: ja mit Namensnennung bei Gemeindegrenzen, Zensus, Unfallatlas, Baustellen (dl-de/by-2-0), DWD Open Data, Fahrplan gtfs.de und Tokio (CC BY 4.0) und Wikidata (CC0); ja mit Weitergabe unter gleichen Bedingungen bei OpenStreetMap, OpenHolidays, OpenLigaDB (ODbL) und dem Echtzeit-Strom von gtfs.de (CC BY-SA 4.0); ungeklärt bei der Verkehrsinformation der Autobahn GmbH, der Nachrichtensuche der tagesschau-App (Streiks) und den Terminen aus Programmseiten und Quellenseiten.', '',
      '## Quellen nach Lizenz', '',
      `${counted.length} Quellen mit Daten in diesem Stand (Kopien anderer Quellen und nicht erreichbare Quellen ausgenommen).`, '',
      '| Lizenz | Kommerziell | Quellen | Namensnennung / Anbieter |', '|---|---|---|---|',
      ...lic.map(([k, list]) => { const names = [...new Set(list.map(r => r.attribution || r.systemOperator || r.operator).filter(Boolean).map(md))]; const url = list.find(r => r.licenseUrl)?.licenseUrl; const cu = C.commercialUse(list[0].licenseId, list[0].licenseUrl, list[0].url), lk = k.split('|')[0]; return `| ${md(lk)}${url && url !== lk ? ` (${md(url)})` : ''} | ${CU_TXT[cu.k]} (${cu.why}) | ${list.length} | ${names.slice(0, 25).join(', ')}${names.length > 25 ? ` u. a. (${names.length})` : ''} |`; }),
      '', '## Kommerzielle Nutzung je Anbieter', '',
      'Je Quelle eingestuft nach der Lizenz im Feed: ja (offene Lizenz, mit Namensnennung bzw. Weitergabe unter gleichen Bedingungen), nein (nicht kommerziell), ungeklärt (ohne Angabe, eigene Bedingungen des Betreibers oder Link auf eine Datenschutzerklärung). Keine Rechtsberatung; vor einem bezahlten Auftrag gelten die Bedingungen der jeweiligen Quelle. Ein Anbieter gilt als „ja“, wenn alle seine Quellen „ja“ sind, als „teils“, wenn sie gemischt sind. Spiegel einer anderen Quelle (Fahrzeuge verworfen) zählen hier nicht. Gelesene Bedingungen: Lime (Public GBFS Terms: nur interne, nicht kommerzielle Nutzung, https://www.li.me/legal/public-gbfs-terms), Dott-Direktfeeds (nur mit API-Lizenzvertrag, https://ridedott.com/api-license); Feeds über MobiData BW ohne eigene Angabe: Lizenz des Datensatzes im Portal (dl-de/by-2-0).', '',
      '| Anbieter | Quellen | ja | nein | ungeklärt | Einstufung |', '|---|---|---|---|---|---|',
      ...cuByOp.map(([op, c]) => `| ${md(op)} | ${c.n} | ${c.ja} | ${c.nein} | ${c.ungeklaert} | ${c.nein ? 'nein' : c.ja === c.n ? 'ja' : c.ja ? 'teils' : 'ungeklärt'} |`),
      ...vehLines, ...lzLines,
      '', '## Weitergabe unter gleichen Bedingungen', '',
      sa.length ? `${sa.length} Quellen stehen unter CC BY-SA (${[...new Set(sa.map(r => md(r.operator)))].join(', ')}). Daten, die aus diesen Quellen abgeleitet sind (Bestände, Ereignisse, Zellen, Archiv der betroffenen Gebiete und Anbieter), stehen unter CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).` : 'In diesem Stand liefert keine Quelle Daten unter CC BY-SA.',
      'Aus OpenStreetMap abgeleitete Datenbankteile (`context/`, `wege/`) stehen unter der ODbL 1.0.',
      '', `Quellen ohne Lizenzangabe sind oben als „ohne Angabe“ geführt (${noLic.length}${noLic.length ? `: ${[...new Set(noLic.map(r => md(r.operator)))].join(', ')}` : ''}). Ihre Lizenz ist ungeklärt; sie gelten hier nicht als gemeinfrei (CC0). Maßgeblich sind die Nutzungsbedingungen des jeweiligen Betreibers bzw. Verzeichnisses.`,
      ...(badLic.length ? [`Bei ${badLic.length} Quelle${badLic.length === 1 ? '' : 'n'} (${[...new Set(badLic.map(r => md(r.operator)))].join(', ')}) führt der Lizenz-Link zu einer Datenschutzerklärung, nicht zu einer Lizenz: Lizenz ebenfalls ungeklärt.`] : []), '',
    ];
    // Länder-Datenstand (laender/<CC>/): Grundlagen dieses Landes statt der deutschen (Grenzen, Feiertage, Wetter); Quellen nach Lizenz wie oben
    if (LAND !== 'DE') {
      const a = lines.indexOf('## Grundlagen'), b = lines.indexOf('## Quellen nach Lizenz');
      if (a >= 0 && b > a) lines.splice(a + 2, b - a - 2,
        `- Gemeindegrenzen: ${md(ctx.boundaries?.attribution || 'geoBoundaries (www.geoboundaries.org)')} – Lizenz je Land laut geoBoundaries (gbOpen, offene Lizenzen), siehe \`land.json\`.`,
        '- Feiertage und Schulferien (`calendar.json`): OpenHolidays API (ODbL 1.0, https://www.openholidaysapi.org); Länder, die OpenHolidays nicht führt: Nager.Date (MIT, https://date.nager.at, nur Feiertage); Japan: Cabinet Office (syukujitsu.csv).',
        '- Einwohner je Gemeinde: Eurostat GISCO LAU 2021 (Einwohner 2021, © EuroGeographics für die Verwaltungsgrenzen); Japan, Großbritannien und Gemeinden ohne LAU-Treffer: Wikidata (CC0).',
        ...(process.env.GEO !== '0' ? ['- Umfeld (`versorgung/`, `pop/index.json`): Einwohner im 100-m-Gitter aus GHS-POP R2023A, Epoche 2025 (© Europäische Union, JRC, CC BY 4.0, Schiavina u. a. 2023); Fahrtenden je 50-m-Zelle (`abstell/`) aus den Feeds.'] : []),
        ...(Object.hasOwn(WORKS_LAND, LAND) && process.env.WORKS !== '0' ? [`- Sperrungen in Städten (\`incidents/\`, Merkmal works): ${WORKS_LAND[/** @type {keyof typeof WORKS_LAND} */ (LAND)].name}, ${WORKS_LAND[/** @type {keyof typeof WORKS_LAND} */ (LAND)].license}.`] : []),
        ...(Object.hasOwn(FOOTBALL.leagues, LAND) && process.env.FOOTBALL_URL !== '' ? ['- Heimspiele (`sport.json`, Merkmal sport): Spielpläne aus openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), Vereine und Stadien aus Wikidata (CC0).'] : []),
        ...(process.env.WARN_LAND ? ['- Wetterwarnungen (`incidents/<Tag>.json`, Merkmal warn): MeteoAlarm (EUMETNET, CC BY 4.0, https://meteoalarm.org), Gebiete NUTS 3: Eurostat GISCO (© EuroGeographics).'] : []),
        '- Wetter-Cache (`weather/<Tag>.json`): Open-Meteo (CC BY 4.0, https://open-meteo.com), stündlich je 1°-Zelle; die freie Schnittstelle ist nur für nicht kommerzielle Nutzung.',
        ...(process.env.OEPNV !== '0' && process.env.OEPNV_SOURCE ? [`- ÖPNV-Echtzeit und Haltestellen (\`incidents/<Tag>.json\`, \`oepnv/\`): ${md(process.env.OEPNV_SOURCE)}.`] : []),
        '- Prognose und Trainingsarchiv: eigene Berechnungen aus diesem Datenstand.',
        '- Verzeichnisse: MobilityData GBFS systems.csv, CityBikes.', '');
    }
    await writeFile(path.join(DATA, 'DATA-LICENSE.md'), lines.join('\n'));
  }
  // Sammler-Monitor: ein Eintrag je Lauf, 7 Tage (Lücken, Ausfälle, Zählungen)
  {
    const f = path.join(DATA, 'runs.json');
    const doc = existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : { runs: [] };
    doc.fields = ['at', 'dauer_ms', 'quellen', 'aktuell', 'verzoegert', 'veraltet', 'fehler', 'fahrzeuge', 'stationen', 'fahrten', 'fahrtenden', 'kennungswechsel', 'ausloeser', 'zaehlt', 'regelstand'];
    const st = statusCounts;
    // zaehlt: 1 = Lauf zählt Ereignisse, 0 = Lauf nach Lücke bzw. Umzugslauf (ohne Zählung); regelstand wie events/<Tag>.json → runs[k][3]
    doc.runs.push([now, Date.now() - now - (ctx.weltWaitMs || 0), sourceOut.length, st.live || 0, st.delayed || 0, st.stale || 0, failing, dv.vehicles.length, ds.stations.length, ctx.runEv?.start ?? null, ctx.runEv?.end ?? null, ctx.runEv?.rot ?? null, process.env.GITHUB_EVENT_NAME || 'lokal', tr.gap ? 0 : 1, RULE]);
    doc.runs = doc.runs.filter(r => now - r[0] <= 7 * 86400e3).slice(-600);
    await writeFile(f, JSON.stringify(doc));
    // Ausfall-Wächter (HEALTH_FILE, z. B. für Healthchecks.io im Workflow): Zeile 1 „ok“ oder „fail“, Zeile 2 Grund. „fail“, wenn weniger als
    // HEALTH.minShare der Quellen aktuell oder verzögert liefern als im Median der letzten 7 Tage (grüner Lauf mit Teilausfall)
    if (process.env.HEALTH_FILE) {
      const okOf = (r) => (r[3] || 0) + (r[4] || 0), prev = doc.runs.slice(0, -1).map(okOf).sort((a, b) => a - b);
      const med = prev.length >= 12 ? prev[Math.floor(prev.length / 2)] : null, cur = okOf(doc.runs[doc.runs.length - 1]);
      // Audit OPS-01: auch die Fahrzeugzahl (8.11.: −29 % Fahrzeuge bei „grünem“ Lauf, weil ein ganzes Verzeichnis fehlte)
      const vPrev = doc.runs.slice(0, -1).map(r => r[7] || 0).filter(v => v > 0).sort((a, b) => a - b), vMed = vPrev.length >= 12 ? vPrev[Math.floor(vPrev.length / 2)] : null, vCur = doc.runs[doc.runs.length - 1][7] || 0;
      const failSrc = med != null && cur < HEALTH.minShare * med, failVeh = vMed != null && vCur < HEALTH.minVehShare * vMed, fail = failSrc || failVeh;
      await writeFile(process.env.HEALTH_FILE, `${fail ? 'fail' : 'ok'}\n${cur} Quellen aktuell/verzögert${med != null ? ` (Median 7 Tage ${med}, Schwelle ${Math.ceil(HEALTH.minShare * med)})` : ''} · ${dv.vehicles.length} Fahrzeuge${vMed != null ? ` (Median ${vMed}, Schwelle ${Math.ceil(HEALTH.minVehShare * vMed)})` : ''}${catalog.catalogFallback?.length ? ` · Verzeichnis nicht erreichbar: ${catalog.catalogFallback.map(x => x.dir).join(', ')}` : ''} · ${((Date.now() - now) / 1000).toFixed(0)} s\n`);
    }
  }
  // status.json v2 (S3.2): Laufzeit, Zeit je Phase, Budget und Trend aus runs.json; RUNTIME_FILE für den Workflow (Issue „laufzeit“)
  {
    const runsDoc = existsSync(path.join(DATA, 'runs.json')) ? JSON.parse(await readFile(path.join(DATA, 'runs.json'), 'utf8')) : null;
    const sd = SS.statusDoc({ at: now, generatedAt: new Date(now).toISOString(), runMs: Date.now() - now - (ctx.weltWaitMs || 0), phases: PH.list(true), counts: latest.counts, byStatus: statusCounts, runs: runsDoc?.runs || null });
    await writeFile(path.join(DATA, 'status.json'), JSON.stringify(sd));
    if (process.env.RUNTIME_FILE) await writeFile(process.env.RUNTIME_FILE, SS.runtimeLine(sd));
    log(`Laufzeit ${(sd.runMs / 1000).toFixed(0)} s (${sd.level}) · längste Phasen: ${sd.phases.slice().sort((x, y) => y[1] - x[1]).slice(0, 4).map(([n, ms]) => `${n} ${(ms / 1000).toFixed(1)} s`).join(', ')}${sd.trend?.ratio != null ? ` · Trend ${sd.trend.ratio}×` : ''}`);
  }
  log(`fertig in ${((Date.now() - now) / 1000).toFixed(1)} s · Status:`, JSON.stringify(statusCounts));
}
