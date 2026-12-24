// ÖPNV-Störungen aus gtfs.de (lib/pulse-oepnv.js): Protobuf, ZIP-Teilabruf, Haltestellen → Gemeinde, Zählung, Eintrag
import { inflateRawSync } from 'node:zlib';
import * as OE from '../lib/pulse-oepnv.js';
import * as T from '../lib/pulse-track.js';
import * as CX from '../lib/pulse-context.js';
import * as AN from '../lib/pulse-oepnv-ankunft.js';
import { encodeFeed, makeZip, pbInt, pbMsg } from './fixtures/gtfs.mjs';

let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); fails++; } else { console.log('ok:', m); oks++; } };

// Protobuf: negatives int32 (Verspätung −60 s) und große Zeiten
{
  const b = Buffer.concat([pbInt(1, -60), pbInt(2, 1794470361), pbMsg(3, 'abc')]), f = [...OE.pbFields(b)];
  assert(f[0][3] === -60 && f[1][2] === 1794470361 && f[2][1] === 2 && b.subarray(...f[2][2]).toString() === 'abc', 'Protobuf: negatives int32 exakt, int64-Zeit, Längenfeld');
}

// Halte einer Fahrt: ausgefallener Halt ohne Zeit erbt die Zeit davor, Fahrt ohne Zeiten nimmt den Fahrtbeginn, abgesagte Fahrt = alle ausgefallen
{
  const t0 = Date.parse('2026-11-12T07:00:00Z');
  const buf = encodeFeed([
    { id: 'a', stops: [{ stop: 1, t: t0, delay: 30 }, { stop: 2, t: null, skipped: true }, { stop: 3, t: t0 + 600e3, delay: 420 }] },
    { id: 'b', startDate: '20261112', startTime: '08:15:00', stops: [{ stop: 4, t: null, skipped: true }] },
    { id: 'c', canceled: true, stops: [{ stop: 5, t: t0 + 60e3 }, { stop: 6, t: t0 + 120e3 }] },
  ], { ts: t0, alerts: 2 });
  const seen = []; const head = OE.forEachStop(buf, (s, t, sk, d) => seen.push([s, t, sk, d]));
  assert(head.trips === 3 && head.stops === 6 && head.alerts === 2 && head.canceled === 1 && head.ts === t0 && head.incr === 0, 'Kopf und Zähler (3 Fahrten, 6 Halte, 2 Meldungen, 1 abgesagt)');
  assert(seen[1][0] === '2' && seen[1][1] === t0 && seen[1][2] === true, 'ausgefallener Halt ohne Zeit: Zeit des Halts davor');
  assert(seen[2][3] === 420 && seen[0][3] === 30 && seen[2][2] === false, 'Verspätung je Halt');
  assert(seen[3][1] === Date.parse('2026-11-12T07:15:00Z') && seen[3][2], 'Fahrt ohne Zeiten: Fahrtbeginn aus start_date/start_time (Ortszeit)');
  assert(seen[4][2] && seen[5][2], 'abgesagte Fahrt: alle Halte ausgefallen');
}

// ZIP: nur stops.txt aus dem Ende lesen und entpacken
{
  const stops = 'stop_name,parent_station,stop_id,stop_lat,stop_lon,location_type,platform_code\n"Hbf, Gleis 1",9,10,48.7840,9.1820,,1\nHbf,,9,48.7841,9.1817,1,\n"Tübingen ""Mitte""",,20,48.5200,9.0550,0,\nAusland,,30,47.0,8.0,,\nOhne Lage,,40,,,,\n';
  const zip = makeZip({ 'agency.txt': 'agency_id\n1\n', 'stops.txt': stops, 'trips.txt': 'x\n' }), tailAt = Math.max(0, zip.length - 250);
  const e = OE.zipEntries(zip.subarray(tailAt), tailAt).find(x => x.name === 'stops.txt'), start = OE.zipDataStart(zip.subarray(e.at, e.at + 30), e.at);
  const text = inflateRawSync(zip.subarray(start, start + e.csize)).toString('utf8');
  assert(e.method === 8 && e.size === Buffer.byteLength(stops) && text === stops, 'ZIP: Verzeichnis aus dem Ende, lokaler Kopf mit Extrafeld, Inhalt gleich');
  assert(JSON.stringify(OE.csvLine('"a, b",,"c ""d"""')) === JSON.stringify(['a, b', '', 'c "d"']), 'CSV mit Kommas und doppelten Anführungszeichen');
  const ix = OE.stopIndex(text, (lat) => (lat > 48.7 ? '08111000' : lat > 48 ? '08416041' : null));
  assert(ix.rows === 5 && ix.stops === 4 && ix.mapped === 2 && ix.ags.join() === '08111000,08416041' && ix.id.join() === '10,20', 'Haltestellen: Stationen (location_type 1), Ausland und Halte ohne Lage fallen weg');
  const lk = OE.stopLookup(ix); assert(lk.get('10') === '08111000' && lk.get('20') === '08416041' && !lk.has('9'), 'Suche stop_id → AGS');
}

// Zählen: Fenster [now − 26 h, now), künftige Halte zählen nicht, nur Gemeinden mit Flotte (keep); Kennzeichen ab 20 Halten
{
  const now = Date.parse('2026-11-12T09:30:00Z'), h0 = Date.parse('2026-11-12T08:00:00Z'), lookup = new Map([['1', '08111000'], ['2', '08416041'], ['3', '09162000']]);
  const stops = [...Array(25)].map((_, i) => ({ stop: 1, t: h0 + i * 60e3, delay: i < 3 ? 400 : 0, skipped: i >= 20 }));
  stops.push({ stop: 1, t: now + 600e3 }, { stop: 1, t: now - 30 * 3600e3 }, { stop: 2, t: h0 + 5e3 }, { stop: 3, t: h0 + 5e3 }, { stop: 99, t: h0 });
  const buf = encodeFeed([{ id: 'x', stops: stops.filter(s => !s.skipped || true).map(s => (s.skipped ? { ...s, t: null } : s)) }]);
  const { by, stats } = OE.ptCounts(buf, lookup, now, { keep: new Set(['08111000', '08416041']) });
  const c = by.get('08111000')?.get(h0);
  assert(c && c[0] === 25 && c[1] === 5 && c[2] === 3, `Stuttgart 9 Uhr: 25 Halte, 5 ausgefallen, 3 verspätet (${c})`);
  assert(stats.unmatched === 1 && stats.matched === 29 && stats.inWindow === 26 && !by.has('09162000') && by.get('08416041')?.get(h0)?.[0] === 1, 'Zuordnung, Fenster und Gemeinden ohne Flotte');
  const docs = new Map(), w = OE.addPt(docs, by), d = docs.get(T.dayOf(h0)), h = T.hourOf(h0);
  assert(d.ags['08111000'].ptN[h] === 25 && d.ags['08111000'].pt[h] === 1 && d.ags['08416041'].pt[h] === 0 && w.flagged === 1 && w.cells === 2, 'Eintrag: 20 % ausgefallen → pt = 1; ein Halt reicht nicht');
  // späterer Lauf sieht beendete Fahrten nicht mehr: weniger Halte überschreiben nicht
  OE.addPt(docs, new Map([['08111000', new Map([[h0, [10, 0, 0]]])]]));
  assert(d.ags['08111000'].ptN[h] === 25 && d.ags['08111000'].ptSkip[h] === 5 && d.ags['08111000'].pt[h] === 1, 'Maximum über die Läufe: späterer Lauf mit weniger Halten ändert nichts');
  OE.addPt(docs, new Map([['08111000', new Map([[h0, [40, 1, 2]]])]]));
  assert(d.ags['08111000'].ptN[h] === 40 && d.ags['08111000'].pt[h] === 0, 'mehr Halte: neue Zahlen, Kennzeichen neu berechnet');
  // W-2 (14.12.2026): Datenlücke – unter 30 % der Halte derselben Stunde der Vorwoche kein Kennzeichen „gestört“, darüber wie bisher
  { const day = T.dayOf(h0), wk = new Date(Date.parse(`${day}T12:00:00Z`) - 7 * 86400e3).toISOString().slice(0, 10), pw = new Map([[wk, { ags: { '08111000': { ptN: Array(24).fill(2000) }, '08416041': { ptN: Array(24).fill(100) } } }]]);
    const dd = new Map(), wg = OE.addPt(dd, new Map([['08111000', new Map([[h0, [170, 0, 100]]])], ['08416041', new Map([[h0, [20, 0, 15]]])]]), new Map(), { prevWeek: (d) => pw.get(new Date(Date.parse(`${d}T12:00:00Z`) - 7 * 86400e3).toISOString().slice(0, 10)) });
    const dx = dd.get(day), d2 = new Map(); OE.addPt(d2, new Map([['08111000', new Map([[h0, [700, 0, 400]]])]]), new Map(), { prevWeek: (d) => pw.get(new Date(Date.parse(`${d}T12:00:00Z`) - 7 * 86400e3).toISOString().slice(0, 10)) });
    assert(dx.ags['08111000'].pt[T.hourOf(h0)] === 0 && dx.ags['08111000'].ptN[T.hourOf(h0)] === 170 && wg.gaps === 1 && dx.ags['08416041'].pt[T.hourOf(h0)] === 1 && d2.get(day).ags['08111000'].pt[T.hourOf(h0)] === 1,
      `W-2: Datenlücke nicht gestört, Zahlen bleiben; Vorwoche unter 300 Halten oder über 30 % wie bisher (${JSON.stringify(wg)})`); }
  // Gebietszählung (27.11.2026): Halt 1 liegt draußen, Halt 2 drinnen; nur Gemeinden mit Gebiet bekommen ptNg…, das Dokument ptGebiet
  { const inArea = new Map([['1', false], ['2', true]]), rg = OE.ptCounts(buf, lookup, now, { keep: new Set(['08111000', '08416041']), inArea });
    const cs = rg.by.get('08111000')?.get(h0), ct = rg.by.get('08416041')?.get(h0), dg = new Map(); OE.addPt(dg, rg.by, new Map(), { areaAgs: new Set(['08111000']) });
    const dd = dg.get(T.dayOf(h0)), aS = CX.ptArea(dd, '08111000'), aT = CX.ptArea(dd, '08416041');
    assert(cs.join() === '25,5,3,0,0,0' && ct.join() === '1,0,0,1,0,0' && dd.ptGebiet === 1 && dd.ags['08111000'].ptNg[h] === 0 && dd.ags['08111000'].pt[h] === 1 && dd.ags['08111000'].ptg[h] === 0
      && !dd.ags['08416041'].ptNg && aS.n[h] === 0 && aS.flag[h] === 0 && aT.n[h] === 1 && CX.ptArea(d, '08111000') === null,
      `Gebietszählung: Stuttgart 25 Halte alle draußen → im Gebiet 0, nicht gestört; Tübingen ohne Gebiet zählt ganz; altes Dokument liest null (${cs} | ${ct})`); }
  assert(OE.ptFlag(20, 0, 6) === 1 && OE.ptFlag(19, 19, 19) === 0 && OE.ptFlag(100, 14, 29) === 0, 'Kennzeichen: Schwellen 15 % ausgefallen oder 30 % verspätet ab 20 Halten');
  assert(OE.OEPNV.keys.every(k => !CX.CTX_KEYS.includes(k)), 'ÖPNV-Felder sind keine Modellmerkmale (Lernphase)');
  // ganz ausgefallene Fahrten ohne Zeit (nur trip_id und start_date): je Betriebstag und Gemeinde, Fahrten einmal je Gemeinde
  const cbuf = encodeFeed([{ id: 'k1', startDate: '20261112', stops: [{ stop: 1, t: null, skipped: true }, { stop: 1, t: null, skipped: true }, { stop: 2, t: null, skipped: true }] },
    { id: 'k2', startDate: '20261112', stops: [{ stop: 1, t: null, skipped: true }] }, { id: 'k3', startDate: '20260101', stops: [{ stop: 1, t: null, skipped: true }] }, { id: 'k4', stops: [{ stop: 1, t: null, skipped: true }] }]);
  const r = OE.ptCounts(cbuf, lookup, now, { keep: new Set(['08111000', '08416041']) });
  assert(r.cancel.get('08111000')?.get('2026-11-12')?.join() === '2,3' && r.cancel.get('08416041')?.get('2026-11-12')?.join() === '1,1' && r.stats.cancelTrips === 3 && r.stats.noTime === 6 && r.by.size === 0,
    'ausgefallene Fahrten ohne Zeit: Stuttgart 2 Fahrten/3 Halte, Tübingen 1/1; alter Tag und Fahrt ohne Datum fallen weg');
  const cd = new Map([['2026-11-12', CX.emptyIncidentDoc('2026-11-12')]]); OE.addPt(cd, r.by, r.cancel); OE.addPt(cd, new Map(), new Map([['08111000', new Map([['2026-11-12', [1, 1]]])]]));
  assert(cd.get('2026-11-12').ptDay['08111000'].join() === '2,3' && cd.size === 1, 'ptDay: Maximum über die Läufe, kein neuer Tag ohne Grund');
}

// ---------- Reiter ÖPNV (lib/pulse-oepnv-netz.js): Stationen, Zählung, Fahrzeugwege, Wirkung, Vorschläge ----------
{
  const NZ = await import('../lib/pulse-oepnv-netz.js');
  const stops = 'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nde:08111:10:1:1,Hauptbahnhof,48.7840,9.1820,,\nde:08111:10:2:3,Hauptbahnhof,48.7844,9.1824,,\nde:08111:20:0:1,Stadtmitte,48.7760,9.1730,,\np1,Uni,48.7500,9.1000,,par\nde:08416:5:0:1,Tübingen Hbf,48.5160,9.0550,,\n';
  const ix = OE.stopIndex(stops, (lat) => (lat > 48.7 ? '08111000' : '08416041'), new Set(['08111000']));
  assert(ix.st.id.join() === 'de:08111:10,de:08111:20,par' && ix.st.name[0] === 'Hauptbahnhof' && ix.st.lat[0] === 48.7842 && ix.s.join() === '0,0,1,2,-1' && OE.stationLookup(ix).size === 4 && OE.stationKey('abc') === 'abc',
    'Stationen: Steige einer DELFI-Kennung zusammen, parent_station geht vor, Lage = Mittel, nur Gemeinden mit Flotte');
  ix.routes = OE.routeIndex('route_id,route_short_name,route_long_name,route_type\nr1,U6,,400\nr2,,Stadtbus 42,3\n');
  assert(ix.routes.r1.join() === 'U6,400' && ix.routes.r2[0] === 'Stadtbus 42' && NZ.typeClass(400) === 'bahn' && NZ.typeClass(3) === 'bus' && NZ.typeClass(900) === 'tram' && NZ.typeClass(null) === 'sonst', 'Linien: Kurzname, sonst Langname; Art aus route_type');
  const now = Date.parse('2026-11-16T10:00:00Z'), m = 60e3; // 11 Uhr Ortszeit
  const feed = encodeFeed([
    { id: 'a', route: 'r1', stops: [{ stop: 'de:08111:10:1:1', t: now - 4 * m, delay: 360 }, { stop: 'de:08111:20:0:1', t: now + 6 * m, delay: 360 }, { stop: 'p1', t: now + 70 * m, delay: 300 }] },
    { id: 'b', route: 'r2', stops: [{ stop: 'de:08111:20:0:1', t: now - 30 * m, delay: 0 }, { stop: 'de:08111:10:2:3', t: now - 20 * m, delay: 60 }] },
    { id: 'c', canceled: true, stops: [{ stop: 'de:08111:10:1:1', t: now - 10 * m }, { stop: 'de:08111:20:0:1', t: now + 5 * m }] },
    { id: 'd', stops: [{ stop: 'de:08111:10:1:1', t: now + 2 * m, delay: 0 }, { stop: 'zzz', t: now + 4 * m }, { stop: 'de:08111:20:0:1', t: null, skipped: true }, { stop: 'p1', t: now + 12 * m, delay: 0 }] },
    { id: 'e', route: 'r2', canceled: true, stops: [{ stop: 'de:08111:20:0:1', t: null }, { stop: 'p1', t: null }] },
    { id: 'f', route: 'r1', stops: [{ stop: 'de:08111:10:1:1', t: null, skipped: true }, { stop: 'de:08111:20:0:1', t: null, skipped: true }] },
  ], { ts: now });
  const lk = OE.stationLookup(ix), counter = NZ.stationCounter(lk, ix.st.id), paths = NZ.pathCollector(lk, ix, now);
  OE.ptCounts(feed, OE.stopLookup(ix), now, { onStop: counter.onStop, onTrip: paths.onTrip });
  const cnt = counter.result(), blk = cnt['2026-11-16|10'];
  assert(Object.keys(cnt).join() === '2026-11-16|10' && blk['de:08111:10'].join() === '3,1,1,420,2' && blk['de:08111:20'].join() === '1,0,0,0,1', `Zählung je Station in der Stunde 10–11 Uhr: Hbf 3 Halte, 1 ausgefallen, 1 verspätet (${JSON.stringify(blk)})`);
  const pr = paths.result(), tr = pr.by.get('08111000');
  assert(pr.trips === 2 && pr.withRoute === 1 && tr.length === 2 && tr[0][0] === 'U6' && tr[0][1] === 'ubahn' && tr[0][2] === 360 && tr[0][3].join() === '48.7842,9.1822,-240,48.776,9.173,360,48.75,9.1,4200' && tr[1][0] === null && tr[1][3].length === 6,
    `Fahrzeugwege: laufende Fahrten ab dem letzten Halt, abgesagte und beendete fehlen, ausgefallener Halt und unbekannte Station übersprungen (${JSON.stringify(tr)})`);
  const cd = NZ.cancelDoc(pr.cancel.get('08111000'));
  assert(tr[0].length === 8 && tr[0][7] === 'echtzeit' && tr[0][4] === null && tr[1][4]?.join() === '48.776,9.173' && pr.skipped === 1, `Ausgefallene Halte einer fahrenden Fahrt im Fenster als eigenes Feld (${JSON.stringify(tr[1][4])})`);
  const lr = NZ.liveRows(tr, ix);
  assert(tr[0][5] === 'Uni' && tr[0][6].join() === '0,1,2' && lr.names.join() === 'Hauptbahnhof,Stadtmitte,Uni' && lr.trips[0][6].join() === '0,1,2' && lr.trips[1][6].join() === '0,2' && lr.trips[1][5] === 'Uni',
    `Ziel ohne Fahrtziel im Fahrplan = letzter Halt im Strom; Stationen je Punkt als Index in die Namen der Datei (${JSON.stringify(lr.names)})`);
  // Häufigerer Abruf (11.12.2026, ÖPNV-5, scripts/oepnv-live.mjs): dieselben Live-Zeilen wie die Phase oepnv, eigene Dateien je Gemeinde und index.json
  { const { liveFiles } = await import('../scripts/oepnv-live.mjs'), os = await import('node:os'), fsp = await import('node:fs/promises'), out = await fsp.mkdtemp(`${os.tmpdir()}/mp-live-`);
    const res = await liveFiles(feed, ix, { out, at: now }), L = JSON.parse(await fsp.readFile(`${out}/oepnv/live/08111000.json`, 'utf8')), I = JSON.parse(await fsp.readFile(`${out}/oepnv/live/index.json`, 'utf8'));
    assert(res.files === 1 && L.at === now && L.fast === true && JSON.stringify(L.trips) === JSON.stringify(lr.trips) && L.names.join() === lr.names.join() && I.cities['08111000'] === 2 && I.everyMin === 5,
      `ÖPNV-5: schneller Lauf schreibt oepnv/live/<AGS>.json wie der Sammler (${res.files} Gemeinde, ${res.vehicles} Fahrzeuge) und index.json`);
    await fsp.rm(out, { recursive: true, force: true }); }
  { const P2 = NZ.pathCollector(lk, ix, now, { routeOf: (id) => (id === 'a' ? ['U6', 400, 'Uni über Stadtmitte'] : null) }); OE.ptCounts(feed, OE.stopLookup(ix), now, { onTrip: P2.onTrip });
    assert(P2.result().by.get('08111000')[0][5] === 'Uni über Stadtmitte', 'Ziel aus der Fahrten-Tabelle (trip_headsign) geht vor'); }
  assert(pr.canceled === 3 && cd.rows.length === 1 && cd.rows[0][0] === null && cd.rows[0][2].join() === '48.7842,9.1822,-600,48.776,9.173,300' && cd.lines.map(l => l.join(':')).join() === 'Stadtbus 42:bus:1:1,U6:ubahn:1:1,:sonst:1:0' && NZ.cancelDoc(undefined) === null,
    `Ganz ausgefallene Fahrten: abgesagt oder jeder Halt ausgefallen (wie gtfs.de), mit Zeit im Fenster als Weg, alle je Linie gezählt, ohne Zeit gesondert (${JSON.stringify(cd)})`);
  const w = tr[0][3], p0 = NZ.positionAt(w, 0), pEnd = NZ.positionAt(w, 5000), d = tr[1][3];
  assert(Math.abs(p0[0] - (48.7842 + (48.776 - 48.7842) * 0.4)) < 1e-9 && pEnd === null && NZ.positionAt(d, 0).join() === '48.7842,9.1822' && NZ.positionAt(d, -200) === null && NZ.positionAt(w, 360).join() === '48.776,9.173', 'Lage: 4 von 10 Minuten zwischen zwei Stationen, vor der Abfahrt höchstens 2 Minuten am ersten Halt, nach dem Ende weg');
  // Zustand: je Stunde der Lauf mit den meisten Halten, 3 Stunden nach ihrem Ende in die Summe, Summe altert
  const st = NZ.emptyNetzState(); NZ.mergeCounts(st, cnt, now); NZ.mergeCounts(st, { '2026-11-16|10': { 'de:08111:10': [2, 0, 0, 0, 2], 'de:08111:20': [5, 1, 0, 60, 4] } }, now + 20 * m);
  assert(st.open['2026-11-16|10']['de:08111:10'][0] === 3 && st.open['2026-11-16|10']['de:08111:20'][0] === 5 && st.days === 0 && Math.abs(NZ.netzDays(st, now + 20 * m) - 1 / 24) < 1e-9, 'Zustand: je Block und Station gilt der Lauf mit den meisten Halten');
  const t1 = NZ.stationTotals(st, '2026-11-16'), rows = NZ.stationRows(ix, NZ.stationsByAgs(ix).get('08111000'), t1);
  assert(rows.length === 2 && rows[0][0] === 'de:08111:20' && rows[0].join() === 'de:08111:20,Stadtmitte,48.776,9.173,5,1,0,0.3,5,1,0' && rows[1][7] === 3.5, `Zeilen je Station, nach Halten (${rows[0].join()})`);
  const r2 = NZ.mergeCounts(st, {}, Date.parse('2026-11-17T02:30:00Z'));
  assert(r2.closed === 1 && !st.open['2026-11-16|10'] && Math.abs(st.tot['de:08111:10'][0] - 3) < 1e-9 && Math.abs(st.days - 1 / 24) < 1e-9 && NZ.stationTotals(st, '2026-11-17').get('de:08111:10').day[0] === 0, 'Stunde 3 Stunden nach ihrem Ende in der Summe (1/24 Tag)');
  NZ.mergeCounts(st, { '2026-11-16|10': { 'de:08111:10': [9, 0, 0, 0, 9] } }, Date.parse('2026-11-17T02:50:00Z'));
  assert(!st.open['2026-11-16|10'] && Math.abs(st.tot['de:08111:10'][0] - 3) < 1e-9, 'Eine Stunde, die schon in der Summe steht, zählt kein zweites Mal');
  NZ.mergeCounts(st, {}, Date.parse('2026-11-24T10:00:00Z'));
  assert(Math.abs(st.tot['de:08111:10'][0] - 1.5) < 1e-9 && Math.abs(st.days - 1 / 48) < 1e-9, 'Summe halbiert sich nach 7 Tagen');
  // Lücken im Echtzeit-Strom (Sa 14.11.2026 Stuttgart): Stunden unter einem Viertel des Medians der übrigen Tage
  { const day = (v) => new Array(24).fill(0).map((_, h) => (h >= 6 ? v : 0)), lowSat = day(4000).map((x, h) => (h >= 11 && h < 19 ? 360 : x)), today = day(4000).map((x, h) => (h > 17 ? 0 : h === 17 ? 900 : x));
    const g = NZ.gapHours([day(4000), day(4200), lowSat, day(3900), today]);
    assert(g[2].slice(11, 19).every(x => x === 1) && g[2][10] === 0 && g[0].every(x => x === 0) && g[4][18] === 0 && g[4][17] === 1 && NZ.gapHours([lowSat, day(4000)])[0][12] === 0,
      `Lücken: 8 Stunden am Samstag erkannt, leere Stunden (noch nicht vorbei) zählen nicht, erst ab 3 Vergleichstagen (${g[2].join('')})`); }
  // Stunden aus den Störungs-Dokumenten
  const doc = (day, flagH, mult) => ({ ptGebiet: 1, ags: { '08111000': { ptN: new Array(24).fill(100), ptSkip: new Array(24).fill(0).map((_, h) => (flagH.includes(h) ? 20 : 2)), ptLate: new Array(24).fill(5), pt: new Array(24).fill(0).map((_, h) => (flagH.includes(h) ? 1 : 0)) } }, ptDay: { '08111000': [4, 30] }, mult });
  const days = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'], docs = new Map(days.map((d, i) => [d, doc(d, i < 3 ? [8, 9, 17] : [], 1)]));
  const hrs = NZ.hoursOf(docs, '08111000', [...days, '2026-11-14']);
  assert(hrs.days.length === 4 && hrs.skip[0][8] === 20 && hrs.flag[3][8] === 0 && hrs.cancel.join() === '4,4,4,4', 'Stunden je Tag aus den Störungs-Dokumenten, Tag ohne Daten fehlt');
  // Wirkung: gestörte Stunden +20 % Fahrten gegen die Prognose, sonst ±0 (mit kleinem Rauschen je Tag)
  const series = { days: Object.fromEntries(days.map((d, i) => [d, { 'ags:08111000': { p: new Array(24).fill(100), a: new Array(24).fill(0).map((_, h) => (i < 3 && [8, 9, 17].includes(h) ? 120 + i : 100 + (h % 3) - 1)) } }])) };
  const eff = NZ.ptEffect(docs, series, { today: '2026-11-14' }), c = eff.cities[0];
  assert(eff.cities.length === 1 && c.days === 3 && c.hours === 9 && c.verdict === 'mehr' && Math.abs(c.effect - 0.21) < 0.005 && c.ci[0] > 0.15 && eff.pooled === null, `Wirkung: +21 % in gestörten Stunden, je Tag ein Wert, Intervall über der Null (${JSON.stringify(c)})`);
  // nur Haltestellen im Gebiet (27.11.2026): Tage ohne Gebietszählung fehlen; wo ptNg steht, zählt dessen Kennzeichen
  { const old = new Map([...docs].map(([k, v]) => [k, { ...v, ptGebiet: undefined }])), area = new Map([...docs].map(([k, v]) => [k, { ...v, ags: { '08111000': { ...v.ags['08111000'], ptNg: v.ags['08111000'].ptN, ptg: new Array(24).fill(0) } } }]));
    assert(NZ.ptEffect(old, series, { today: '2026-11-14' }).cities.length === 0 && NZ.ptEffect(area, series, { today: '2026-11-14' }).cities.length === 0, 'Wirkung: nur gestörte Stunden an Haltestellen im Gebiet; ohne Gebietszählung kein Tag'); }
  assert(NZ.ptEffect(docs, series, { today: '2026-11-11' }).cities[0].verdict === 'zu wenig Tage' && NZ.ptEffect(new Map(), series).cities.length === 0, 'Wirkung: unter 3 gestörten Tagen kein Urteil');
  // Vorschläge für Sharing-Stationen
  const sr = [['a', 'Viel und gestört', 48.78, 9.18, 4000, 400, 800, 3, 0, 0, 0], ['b', 'Viel, pünktlich', 48.79, 9.19, 4000, 10, 40, 1, 0, 0, 0], ['c', 'Hat Fläche', 48.77, 9.17, 5000, 500, 900, 3, 0, 0, 0], ['d', 'Klein', 48.76, 9.16, 40, 0, 0, 0, 0, 0, 0]];
  const hub = NZ.hubCandidates(sr, { days: 4, demand: [[48.7801, 9.1801, 50], [48.7901, 9.1901, 5], [48.90, 9.3, 999]], vehicles: [{ lat: 48.7802, lon: 9.1802 }, { lat: 48.5, lon: 9 }], existing: [[48.7701, 9.1701, 10]] });
  assert(hub.rows.length === 2 && hub.rows[0].id === 'a' && hub.rows[0].ends === 50 && hub.rows[0].vehicles === 1 && hub.rows[0].perDay === 1000 && hub.rows[0].stoer === 0.3 && hub.withArea === 1 && hub.stations === 3 && hub.rows[0].score > hub.rows[1].score,
    `Vorschläge: viel ÖPNV, oft gestört, Nachfrage vorhanden zuerst; Station mit Fläche zählt nicht, unter 30 Halten je Tag fällt weg (${hub.rows.map(x => x.id + ' ' + x.score).join(', ')})`);
}

// ---------- Linien aus trips.txt, Zählung je Linie, Tagesgang (lib/pulse-oepnv-linien.js) ----------
{
  const LN = await import('../lib/pulse-oepnv-linien.js'), NZ = await import('../lib/pulse-oepnv-netz.js');
  const routes = OE.routeIndex('route_id,route_short_name,route_long_name,route_type\nr1,U6,,400\nr2,,Stadtbus 42,3\nr3,U6,,400\nr4,,,\n');
  const many = Array.from({ length: 5000 }, (_, i) => `r${1 + i % 3},svc,trip-${i},"Ziel, mit Komma"`).join('\r\n');
  const tt = LN.tripTable(Buffer.from(`﻿route_id,service_id,trip_id,trip_headsign\n${many}\nr4,svc,ohne-linie,x\nr9,svc,unbekannt,x\n`), routes);
  const lk = LN.tripLookup(LN.packTrips(tt));
  assert(tt.n === 5000 && tt.lines === 5002 && tt.routes.length === 2 && lk.n === 5000 && lk.of('trip-0').join('|') === 'U6|400|Ziel, mit Komma' && tt.headsigns === 5000 && lk.of('trip-1')[0] === 'Stadtbus 42' && lk.of('trip-2')[0] === 'U6' && lk.of('trip-4999')[0] === (4999 % 3 === 1 ? 'Stadtbus 42' : 'U6') && lk.of('ohne-linie') === null && lk.of('gibt-es-nicht') === null,
    `Fahrten-Tabelle: 5.000 Fahrten gepackt und gefunden, mit Fahrtziel (trip_headsign, Komma in Anführungszeichen), gleiche Linie und gleiches Ziel zusammen, Linie ohne Namen und unbekannte Fahrt = null (${tt.n}, ${tt.routes.length})`);
  let threw = false; try { LN.tripLookup(Buffer.from('XXXX0000')); } catch { threw = true; } assert(threw, 'Fahrten-Tabelle: fremdes Format wird abgelehnt');
  const stops = 'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nde:08111:10:1:1,Hauptbahnhof,48.7840,9.1820,,\nde:08111:20:0:1,Stadtmitte,48.7760,9.1730,,\n';
  const ix = OE.stopIndex(stops, () => '08111000', new Set(['08111000'])); ix.routes = {};
  const now = Date.parse('2026-11-16T10:00:00Z'), m = 60e3, of = (id) => (id === 'a' ? ['U6', 400] : id === 'b' ? ['42', 3] : null);
  const feed = encodeFeed([
    { id: 'a', stops: [{ stop: 'de:08111:10:1:1', t: now - 20 * m, delay: 400 }, { stop: 'de:08111:20:0:1', t: now - 10 * m, delay: 60 }, { stop: 'de:08111:10:1:1', t: now + 10 * m, delay: 60 }] },
    { id: 'b', stops: [{ stop: 'de:08111:10:1:1', t: now - 5 * m }, { stop: 'de:08111:20:0:1', t: null, skipped: true }] },
    { id: 'c', stops: [{ stop: 'de:08111:10:1:1', t: now - 5 * m, delay: 0 }] },
  ], { ts: now });
  const sl = OE.stationLookup(ix), lines = LN.lineCounter(sl, ix, now, { routeOf: of }), paths = NZ.pathCollector(sl, ix, now, { routeOf: of }), abc = LN.abfCollector(sl, ix, { routeOf: of, from: now - 15 * m, to: now }), ank = AN.ankCollector(sl, ix, { routeOf: of, from: now - 15 * m, to: now });
  OE.ptCounts(feed, OE.stopLookup(ix), now, { onTrip: (id, rid, canc, stu) => { lines.onTrip(id, rid, canc, stu); paths.onTrip(id, rid, canc, stu); abc.onTrip(id, rid, canc, stu); ank.onTrip(id, rid, canc, stu); } });
  // Ankunfts-Prognose (ÖPNV-2): ein Paar – U6 vor 20 Min. 6,7 Min. spät (Anker), vor 10 Min. 1 Min. (im Fenster); künftiger Halt und Halte ohne Verspätung nicht
  { const r = ank.result().get('08111000'), l = r?.get('ubahn|3|1'); assert(r?.size === 1 && l?.length === 1 && Math.abs(l[0] - (60 - 400) / 60) < 1e-9, `Ankunfts-Prognose: Paare aus vergangenen Halten derselben Fahrt (${JSON.stringify(r && [...r])})`); }
  // Abfahrts-Prognose (11.12.2026): Selbstprüfungs-Halte nur im Abschnitt seit dem letzten Lauf (U6 vor 20 Min. fällt heraus), mit Verspätungsangabe, Linie; ausgefallene und Fahrten ohne Linie nicht
  { const ev = abc.result().get('08111000') || []; assert(ev.length === 2 && ev[0].join() === `U6,ubahn,Stadtmitte,${now - 10 * m},60` && ev[1].join() === `42,bus,Hauptbahnhof,${now - 5 * m},0`, `Abfahrts-Prognose: Halte für die Selbstprüfung (${JSON.stringify(ev)})`); }
  // Fahrplan-Abdeckung (V-2): alle Halte im Abschnitt, auch ohne Verspätung; Fahrt c ohne Linie im Fahrplan zählt als „ohne Linie“, ausgefallene Halte nicht
  assert(JSON.stringify(abc.cover().get('08111000')) === '[2,1]', `Fahrplan-Abdeckung: Fahrten bekannt und unbekannt, je Gemeinde einmal (${JSON.stringify([...abc.cover()])})`);
  // mit agsLk (alle Halte, auch ohne Station): Halt ohne Station zählt mit; Linie bekannt, aber nur Verspätung ohne Uhrzeit (Fahrt nicht im Fahrplan) = unbekannt
  { const lk = new Map([...OE.stopLookup(ix), ['de:02000:99', '02000000']]), ab2 = LN.abfCollector(sl, ix, { routeOf: of, from: now - 15 * m, to: now, agsLk: lk });
    ab2.onTrip('z', null, false, [{ stop: 'de:02000:99', t: now - 3 * m, delay: 0 }, { stop: 'unbekannt', t: now - 2 * m }]); ab2.onTrip('a', null, false, [{ stop: 'de:02000:99', delay: 60 }]);
    assert(JSON.stringify(ab2.cover().get('02000000')) === '[0,2]' && ab2.cover().size === 1, `Fahrplan-Abdeckung: über agsLk, Fahrt ohne Uhrzeit unbekannt (${JSON.stringify([...ab2.cover()])})`); }
  { const RTC = await import('../lib/pulse-oepnv-rt.js'), S = /** @type {Record<string, any[][]>} */ ({}); for (const [d, a, b] of /** @type {Array<[string, number, number]>} */ ([['2026-12-10', 900, 100], ['2026-12-11', 950, 50], ['2026-12-12', 900, 100], ['2026-12-13', 20, 980]])) RTC.rtAdd(S, 'H', d, a, b);
    const p = RTC.planDoc(S.H, '2026-12-13'), q = RTC.planDoc(S.H, '2026-12-12'), few = RTC.planDoc([['2026-12-13', 10, 90]], '2026-12-13');
    assert(p.anteil === 0.46 && p.luecke && p.schwach && q.anteil === 0.925 && !q.luecke && !q.schwach && p.tage.length === 4 && few === null,
      `Fahrplan-Abdeckung: letzte 2 Tage, Lücke unter 50 %, schwach unter 85 %, unter 200 Fahrten nichts (${p.anteil}, ${q.anteil})`);
    // W-3: Datenlage-Zeilen mit Beginn; ein Lauf ohne Erkennung behält den Beginn höchstens 2 Tage
    { const G = {}, P1 = new Map([['14511000', { luecke: true, anteil: 0.01 }], ['08111000', { luecke: false, anteil: 1 }]]), D1 = new Map([['02000000', { luecke: true, anteil: 0.12 }]]);
      const r1 = RTC.gapRows(G, P1, D1, '2026-12-13'), r2 = RTC.gapRows(G, new Map(), new Map(), '2026-12-14'), r3 = RTC.gapRows(G, P1, D1, '2026-12-15'), r4 = RTC.gapRows(G, new Map(), new Map(), '2026-12-18'), r5 = RTC.gapRows(G, P1, new Map(), '2026-12-18');
      assert(JSON.stringify(r1) === '[["14511000","fahrplan",0.01,"2026-12-13"],["02000000","echtzeit",0.12,"2026-12-13"]]' && r2.length === 0 && r3[1][3] === '2026-12-13' && r4.length === 0 && r5[0][3] === '2026-12-18',
        `Datenlage: Beginn bleibt bei kurzer Pause, fällt nach 2 Tagen weg (${JSON.stringify(r3)})`); }
    // V-2b: Echtzeit-Halte heute bis zur letzten vollen Stunde gegen die Vorwoche (Hamburg 13.12.: 170 statt 7.000 je Stunde)
    const pv = Array.from({ length: 24 }, (_, h) => (h >= 6 ? 7000 : 500)), td = pv.map((x, h) => (h < 4 ? x : 170)), dr = RTC.rtDrop(td, pv, 12);
    assert(dr.vorwoche === 3000 + 7 * 7000 && dr.heute === 2000 + 9 * 170 && dr.luecke && dr.bis === 12 && RTC.rtDrop(null, pv, 12).anteil === 0 && RTC.rtDrop(td, pv.map(() => 10), 12) === null && !RTC.rtDrop(pv.map(x => x * 0.6), pv, 12).luecke,
      `Echtzeit gegen Vorwoche: Rückgang, ohne Daten heute 0, unter 1.000 Halten der Vorwoche nichts, Feiertag (60 %) keine Lücke (${JSON.stringify(dr)})`); }
  const st = NZ.emptyNetzState(); NZ.mergeCounts(st, lines.result(), now);
  const rows = LN.lineRows(NZ.stationTotals(st, '2026-11-16')).get('08111000');
  assert(lines.trips() === 2 && rows.length === 2 && rows[1].join() === 'U6,ubahn,2,0,1,3.8,2,0,1' && rows[0].slice(0, 5).join() === '42,bus,2,1,0',
    `Linien: nur vergangene Halte, Fahrt ohne Linie fällt weg, ausgefallener Halt zählt, verspätet ab 5 Minuten (${JSON.stringify(rows)})`);
  const alt = new Map([['08111000|bahn|S1', { tot: [10, 1, 2, 300, 5], day: [0, 0, 0, 0, 0] }], ['08111000|sbahn|S1', { tot: [6, 0, 1, 60, 6], day: [6, 0, 1, 60, 6] }], ['08111000|bahn|RE5', { tot: [4, 0, 0, 0, 4], day: [0, 0, 0, 0, 0] }]]), lr = LN.lineRows(alt).get('08111000');
  assert(lr.length === 2 && lr[0].join() === 'S1,sbahn,16,1,3,0.5,6,0,1' && lr[1].slice(0, 2).join() === 'RE5,regio', `Linien: alte Summen mit Art „bahn“ zählen zur Art aus dem Namen, keine Linie doppelt (${JSON.stringify(lr)})`);
  assert(paths.result().withRoute === 1 && paths.result().by.get('08111000')[0][0] === 'U6', 'Fahrzeugwege: Linie aus der Fahrten-Tabelle, wenn der Strom keine nennt');
  const day = (n, a) => ({ ags: { '08111000': { ptN: n } }, _a: a }), ptN = Array.from({ length: 24 }, (_, h) => (h >= 5 && h < 23 ? 400 : h === 23 ? 60 : 0)), sh = Array.from({ length: 24 }, (_, h) => (h < 2 ? 12 : h < 5 ? 1 : h === 23 ? 20 : 30));
  const docs = new Map([['2026-11-14', day(ptN)], ['2026-11-15', day(ptN)], ['2026-11-16', day(ptN.map(x => x * 9))]]), series = { days: { '2026-11-14': { 'ags:08111000': { a: sh } }, '2026-11-15': { 'ags:08111000': { a: sh } } } };
  const pf = LN.dayProfile(docs, series, '08111000', { today: '2026-11-16' });
  assert(pf.days === 2 && pf.pt[8] === 400 && pf.sharing[0] === 12 && pf.gap.join() === '0,1,23' && LN.dayProfile(docs, null, '08111000') === null,
    `Tagesgang: Mittel ohne den laufenden Tag; Lücke = ÖPNV unter 25 % des Höchstwerts und ≥ 3 Fahrtbeginne (${pf.gap.join()})`);
}

// ---------- Verkehrsmittel und Linienwege (Format 1.2) ----------
{
  const K = await import('../lib/pulse-oepnv-karte.js'), mc = K.modeClass;
  assert(mc(3, '42') === 'bus' && mc(700, 'X60') === 'bus' && mc(900, '4') === 'tram' && mc(0, 'U2') === 'ubahn' && mc(400, 'U6') === 'ubahn' && mc(1, '5') === 'ubahn' && mc(109, 'S1') === 'sbahn' && mc(2, 'S 60') === 'sbahn'
    && mc(2, 'RE1') === 'regio' && mc(106, 'MEX13') === 'regio' && mc(100, 'RB 16') === 'regio' && mc(2, 'IC87') === 'fern' && mc(101, '') === 'fern' && mc(2, 'ICE 512') === 'fern' && mc(null, 'RE5') === 'regio' && mc(null, 'Fähre') === 'sonst' && mc(3, 'S1') === 'bus',
    'Verkehrsmittel: Bus, Straßenbahn, U-/Stadtbahn, S-Bahn, Regionalbahn, Fernverkehr aus route_type und Linienname');
  const seg = K.segmentsOf([['U6', 'ubahn', 0, [1, 1, 0, 2, 2, 60, 3, 3, 120]], ['U7', 'ubahn', 0, [3, 3, 0, 2, 2, 60, 2, 2, 90]], ['42', 'bus', 0, [1, 1, 0, 2, 2, 60]]]);
  assert(seg.get('ubahn').length === 2 && seg.get('ubahn').find(s => s.a[0] === 2).lines.join() === 'U6,U7' && seg.get('bus').length === 1,
    'Linienwege: jede Verbindung einmal je Verkehrsmittel, beide Richtungen zusammen, Halt am selben Ort zählt nicht');
}

// ---------- Jetzt gestört (Format 1.3) ----------
{
  const LN = await import('../lib/pulse-oepnv-linien.js'), K = await import('../lib/pulse-oepnv-karte.js');
  const stops = 'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nA,Alpha,48.7800,9.1800,,\nB,Beta,48.7900,9.1900,,\nC,Gamma,48.8000,9.2000,,\n';
  const ix = OE.stopIndex(stops, () => '08111000', new Set(['08111000'])), now = Date.parse('2026-11-16T10:00:00Z'), m = 60e3, rc = LN.recentCounter(OE.stationLookup(ix), now);
  for (let i = 0; i < 10; i++) { rc.onStop('A', now - (5 + i) * m, i < 2, i < 5 ? 400 : 0); rc.onStop('B', now - (5 + i) * m, false, i < 2 ? 400 : 0); }
  for (let i = 0; i < 5; i++) rc.onStop('C', now - 10 * m, true, null); rc.onStop('A', now - 3 * 3600e3, true, null); rc.onStop('A', now + m, true, null);
  const hot = LN.hotspots(ix, rc.result()).get('08111000');
  assert(hot.length === 1 && hot[0].join() === 'A,Alpha,48.78,9.18,10,2,3', `Jetzt gestört: nur Halte der letzten 2 Stunden, ab 8 Halten und 30 % (${JSON.stringify(hot)})`);
  const rows = [['A', 'Alpha', 48.78, 9.18, 10, 2, 3], ['B', 'Beta', 48.79, 9.19, 20, 6, 6], ['C', 'Gamma', 48.80, 9.20, 12, 4, 0]];
  const h = K.hotspotHints(rows, [{ lat: 48.7801, lon: 9.1801 }, { lat: 48.7802, lon: 9.1802 }, { lat: 48.7803, lon: 9.18 }, { lat: 48.7902, lon: 9.19 }]);
  assert(h.map(x => `${x.id}${x.vehicles}${x.level}`).join() === 'C0none,B1few,A3ok' && K.hotspotHints(rows, null)[0].level === 'unknown' && K.hotspotHints(rows, null)[0].id === 'B',
    'Hinweis: Sharing-Fahrzeuge in 300 m gezählt; ohne Fahrzeug zuerst, ohne Bestand nach gestörten Halten');
}

// ---------- Passives Lernen der Wirkung (Format 1.4) ----------
{
  const NZ2 = await import('../lib/pulse-oepnv-netz.js');
  let L = NZ2.mergeDaily(null, { A: { '2026-11-12': [0.2, 3], '2026-11-13': [0.1, 2], '2026-11-16': [0.9, 1] }, B: { '2026-11-13': [-0.1, 4] } }, '2026-11-16');
  L = NZ2.mergeDaily(L, { A: { '2026-11-13': [0.3, 2] }, C: { '2026-11-14': [0, 2], '2026-11-15': [0.1, 1] } }, '2026-11-17');
  assert(L.since === '2026-11-16' && Object.keys(L.days.A).join() === '2026-11-12,2026-11-13' && L.days.A['2026-11-13'][0] === 0.3 && !L.days.A['2026-11-16'],
    'Lernen: Tageswerte über das Fenster hinaus, neuer Wert desselben Tags ersetzt den alten, der laufende Tag zählt nicht');
  const old = NZ2.mergeDaily(JSON.parse(JSON.stringify(L)), {}, '2027-01-20');
  assert(!Object.keys(old.days).length && old.since === '2026-11-16', 'Lernen: Tage älter als 60 Tage fallen weg');
  const E = NZ2.learnEffects(L), M = (0.2 + 0.3 - 0.1 + 0 + 0.1) / 5;
  assert(E.since === '2026-11-16' && E.until === '2026-11-23' && Math.abs(E.pooled.effect - M) < 1e-3 && E.pooled.cityDays === 5
    && Math.abs(E.cities.A[1] - (2 * 0.25 + 5 * M) / 7) < 1e-3 && E.cities.A[0] === 2 && E.cities.A[2] === 0.25 && Math.abs(E.cities.B[1] - (-0.1 + 5 * M) / 6) < 1e-3,
    `Lernen: je Stadt mit 5 Tagen zur Wirkung aller Städte gezogen, frühestens einschalten nach 7 Tagen (${JSON.stringify(E.cities)})`);
  assert(NZ2.learnEffects(NZ2.mergeDaily(null, { A: { '2026-11-12': [0.4, 1] } }, '2026-11-16')).cities.A[1] === Math.round(0.4 / 6 * 1000) / 1000, 'Lernen: unter 5 Stadt-Tagen zieht die Schätzung zu null');
}

// ---------- Abfahrtstafel, Suche, Linie entlang (F29/F35, lib/pulse-oepnv-tafel.js) ----------
{
  const TF = await import('../lib/pulse-oepnv-tafel.js');
  const at = Date.parse('2026-11-18T16:00:00Z'), now = at + 5 * 60e3;
  const live = { at, names: ['Hbf', 'Stadtmitte', 'Uni', 'Vaihingen'], trips: [
    ['U6', 'ubahn', 120, [48.784, 9.182, 0, 48.776, 9.173, 600, 48.74, 9.1, 1200], null, 'Uni', [0, 1, 2]],
    ['U6', 'ubahn', 0, [48.74, 9.1, 400, 48.776, 9.173, 1000, 48.784, 9.182, 1600], null, 'Hbf', [2, 1, 0]],
    ['42', 'bus', null, [48.776, 9.173, 900, 48.73, 9.11, 1500], null, 'Vaihingen', [1, 3]],
  ], ausfall: { rows: [['S1', 'sbahn', [48.784, 9.182, 300, 48.73, 9.11, 900], 'Herrenberg']] } };
  const ix = TF.searchIndex(live), dep = TF.departures(live, 'Stadtmitte', now), hbf = TF.departures(live, 'Hbf', now);
  assert(ix.lines.map(l => `${l.name}:${l.n}`).join() === 'U6:2,42:1' && ix.stations[0].name === 'Stadtmitte' && ix.stations[0].n === 3, `Suche: Linien und Stationen nach Häufigkeit (${ix.stations.map(s => s.name).join(', ')})`);
  assert(dep.map(d => `${new Date(d.at).toISOString().slice(11, 16)} ${d.linie} ${d.ziel}`).join(' | ') === '16:10 U6 Uni | 16:15 42 Vaihingen | 16:16 U6 Hbf' && hbf.length === 1 && hbf[0].endet,
    `Abfahrtstafel: nach Zeit, Verspätung im Weg, Ankunft am Ziel hinten (${dep.length})`);
  // E1 (24.12.2026): nächste Haltestelle zum Standort, mit Gehzeit (Umweg 1,3, 4,8 km/h); weiter als 3 km: keine
  const nb = TF.nearestStation(ix.stations, { lat: 48.7771, lon: 9.173 });
  assert(nb?.station.name === 'Stadtmitte' && nb.m >= 120 && nb.m <= 125 && nb.min === 2, `nächste Haltestelle: ${nb?.station.name}, ${nb?.m} m, ${nb?.min} Min.`);
  assert(TF.nearestStation(ix.stations, { lat: 48.9, lon: 9.4 }) === null && TF.nearestStation([], { lat: 48.78, lon: 9.17 }) === null, 'zu weit weg oder keine Haltestellen: nichts');
  const fleet = [{ lat: 48.7761, lon: 9.1731 }, { lat: 48.7762, lon: 9.1732 }, { lat: 48.7845, lon: 9.1825 }];
  const al = TF.alongLine(live, 'U6', fleet), s1 = TF.alongLine(live, 'S1', fleet);
  assert(al.map(r => `${r.name}:${r.vehicles}:${r.low ? 'wenig' : 'ok'}`).join() === 'Hbf:1:wenig,Stadtmitte:2:ok,Uni:0:wenig' && s1.length === 2 && s1[0].name === null,
    `Linie entlang: Stationen mit Sharing in 300 m, ausgefallene Linie aus ihrem Weg (${al.map(r => r.name).join(' → ')})`);
  const cl = TF.cancelledLines([['S4', 'sbahn', 600, 180, 240, 5.9, 120, 40, 50], ['U6', 'ubahn', 6000, 40, 190, 1.3, 1893, 0, 30], ['X', 'bus', 10, 5, 0, 0, 8, 4, 0]]);
  assert(cl.length === 1 && cl[0].linie === 'S4' && Math.abs(cl[0].share - 1 / 3) < 1e-9, 'Schnellwahl: Linien mit mindestens 10 % Ausfall heute ab 20 Halten');
  const as = TF.atStops([{ name: 'Hbf', lat: 48.784, lon: 9.182 }, { name: 'Hbf', lat: 48.78401, lon: 9.18201 }, { name: 'Uni', lat: 48.74, lon: 9.1 }],
    [{ lat: 48.78405, lon: 9.18205, operator: 'Voi', type: 'scooter' }, { lat: 48.78408, lon: 9.1821, operator: 'Bolt', type: 'scooter' }, { lat: 48.7841, lon: 9.182, operator: 'stadtmobil', type: 'car' }, { lat: 48.785, lon: 9.182, operator: 'Voi', type: 'scooter' }]);
  assert(as.total === 2 && as.rows.length === 1 && as.rows[0].name === 'Hbf' && as.rows[0].ops.Voi === 1 && as.rows[0].ops.Bolt === 1, 'An Haltestellen: E-Scooter und Räder bis 15 m, Autos und Fahrzeuge in 110 m nicht, doppelte Station einmal');
}

// ---------- Verspätungsprognose (F28, lib/pulse-oepnv-prog.js) ----------
{
  const PG = await import('../lib/pulse-oepnv-prog.js');
  const day = (i) => new Date(Date.parse('2026-11-18T12:00:00Z') - i * 86400e3).toISOString().slice(0, 10);
  const docs = new Map();
  for (let i = 14; i >= 0; i--) { const d = day(i), we = ['S', 'H'].includes(PG.dayType(d)), n = new Array(24).fill(0).map((_, h) => (h >= 5 ? (we ? 2000 : 4000) : 0));
    const late = n.map((x, h) => Math.round(x * (h === 17 ? 0.2 : we ? 0.03 : 0.06) * (1 + 0.1 * ((i * 7 + h) % 3 - 1))));
    docs.set(d, { ags: { A: { ptN: n, ptLate: late, ptSkip: n.map(x => Math.round(x * 0.01)) } } }); }
  const days = PG.cityDays(docs, 'A'), p = PG.predictDay(days, day(0)), sat = PG.predictDay(days, '2026-11-21');
  assert(PG.dayType('2026-11-18') === 'W' && PG.dayType('2026-11-21') === 'S' && PG.dayType('2026-11-22') === 'H' && Math.abs(p.late[17] - 0.2) < 0.02 && Math.abs(p.late[10] - 0.06) < 0.01 && sat.late[10] < p.late[10] && p.late[2] === null,
    `Prognose: Stunde 17 mit 20 % Verspätung, Werktag 6 %, Samstag weniger (${sat.late[10]}), Nacht ohne Halte ohne Wert`);
  const out = PG.cityOutlook(docs, 'A', Date.parse('2026-11-18T09:20:00Z'), [['S4', 'sbahn', 600, 180, 240, 5.9, 120, 40, 50], ['U6', 'ubahn', 30, 1, 2, 1, 5, 0, 0]]);
  assert(out && out.next[0][0] === '2026-11-18' && out.next[0][1] === 11 && out.eval && out.eval.hours > 0 && out.eval.mae <= out.eval.maeNaive && out.lines.length === 1 && out.lines[0][0] === 'S4',
    `Ausblick: ab der nächsten vollen Ortsstunde, Selbstprüfung ${JSON.stringify(out?.eval)}, Linien ab 40 Halten`);
  // heute im Diagramm (27.11.2026): Prognose aus den Vortagen für die Stunden bis jetzt, gezählt nur volle Stunden – sonst fehlte die Prognose für heute
  { const td = (out?.eval?.series || []).filter(r => r[0] === day(0)), h9 = td.find(r => r[1] === 9), h10 = td.find(r => r[1] === 10);
    assert(td.length === 6 && td[0][1] === 5 && h9 && Math.abs(+h9[2] - p.late[9]) < 1e-9 && Math.abs(+h9[3] - docs.get(day(0)).ags.A.ptLate[9] / 4000) < 1e-3 && h10 && h10[3] === null && h10[2] != null,
      `Diagramm heute: Prognose 5–10 Uhr, laufende Stunde ohne Zählung (${JSON.stringify(td.slice(-2))})`); }
  assert(PG.cityOutlook(new Map([...docs].slice(-2)), 'A', Date.now(), []) === null, 'Ohne mindestens drei Tage keine Prognose');
  // Ausfälle (v 2): halten über Tage – am Vortag 10 % statt 1 % ausgefallen → Prognose zur Hälfte Vortagsstunde, zur Hälfte Vortagsmittel
  { const d2 = new Map(docs), last = day(0), a0 = docs.get(last).ags.A; d2.set(last, { ags: { A: { ...a0, ptSkip: a0.ptN.map((x, h) => Math.round(x * (h === 8 ? 0.3 : 0.1))) } } });
    const q = PG.predictDay(PG.cityDays(d2, 'A'), '2026-11-19'), lvl = (0.3 + 0.1 * 18) / 19;
    assert(Math.abs(q.skip[8] - (0.5 * 0.3 + 0.5 * lvl)) < 0.002 && Math.abs(q.skip[12] - (0.5 * 0.1 + 0.5 * lvl)) < 0.002 && PG.PTP.k === 1,
      `Ausfälle aus dem Vortag: Stunde 8 ${q.skip[8]} (Vortag 30 %, Mittel ${lvl.toFixed(3)}), Stunde 12 ${q.skip[12]}`); }
  // Tageskorrektur (PTP v 3, 27.11.2026): letzte volle Ortsstunde (9 Uhr bei 10:20) 30 % statt ~6 % → nächste Stunden höher, halbiert je Stunde Abstand
  { const d3 = new Map(docs), a0 = docs.get(day(0)).ags.A; d3.set(day(0), { ags: { A: { ...a0, ptLate: a0.ptLate.map((x, h) => (h === 9 ? Math.round(a0.ptN[h] * 0.3) : x)) } } });
    const now = Date.parse('2026-11-18T09:20:00Z'), o3 = PG.cityOutlook(d3, 'A', now, []), q = PG.predictDay(PG.cityDays(d3, 'A'), day(0)), dev = 0.3 - q.late[9];
    const r11 = o3.next.find(r => r[1] === 11), r14 = o3.next.find(r => r[1] === 14), base = PG.nextHours(PG.cityDays(d3, 'A'), now, /** @type {any} */ ({ ...PG.PTP, nowBeta: 0 }));
    assert(PG.PTP.nowBeta === 0.5 && Math.abs(r11[2] - (q.late[11] + 0.25 * dev)) < 2e-4 && Math.abs(r14[2] - (q.late[14] + 0.5 ** 5 * dev)) < 2e-4 && base.find(r => r[1] === 11)[2] === q.late[11],
      `Tageskorrektur: 11 Uhr ${r11[2]} (Profil ${q.late[11]}, Abweichung ${dev.toFixed(3)}), 14 Uhr ${r14[2]}, ohne Korrektur unverändert`);
    const ev = PG.backtest(PG.cityDays(docs, 'A'), day(0));
    assert(ev.nowcast && ev.nowcast.lead === 2 && ev.nowcast.hours > 0 && ev.nowcast.maeBase > 0, `Rückblick mit und ohne Tageskorrektur: ${JSON.stringify(ev.nowcast)}`); }
  // Tagtyp mit Kalender (PTP v 3): Feiertag wie Sonntag, Schulferien eigener Typ (ohne Ferientag im Fenster wie Werktag), Land aus der Gemeindekennzahl
  { const cal = { from: '2026-01-01', to: '2027-12-31', states: { BY: { '2026-11-18': 'F' }, SN: { '2026-11-18': 'H' } } }, tBY = PG.typeOfFor('09162000', cal), tSN = PG.typeOfFor('14612000', cal), tBW = PG.typeOfFor('08111000', cal);
    const days = PG.cityDays(docs, 'A'), hol = PG.predictDay(days, day(0), { ...PG.PTP, typeOf: tSN }), fer = PG.predictDay(days, day(0), { ...PG.PTP, typeOf: tBY });
    assert(tBY('2026-11-18') === 'F' && tSN('2026-11-18') === 'H' && tBW('2026-11-18') === 'W' && PG.typeOfFor('08111000', null)('2026-12-25') === 'H' && tBW('2026-12-24') === 'H' && tBW('2026-12-31') === 'S',
      'Kalender: BY Ferien, SN Feiertag, BW Werktag; 25.12. ohne Kalender Feiertag, Heiligabend wie Sonntag, Silvester wie Samstag');
    assert(Math.abs(hol.late[10] - 0.03) < 0.01 && Math.abs(fer.late[10] - p.late[10]) < 1e-9, `Feiertag rechnet wie Sonntag (${hol.late[10]}), Ferientag ohne Ferientag im Fenster wie Werktag (${fer.late[10]})`); }
  // Lage aller Städte (PTP v 3): Median der Reste, Regen-Aufschlag, je Tag nur aus den Tagen davor gelernt
  { const rows = /** @type {Array<[string, number, number]>} */ ([]); for (let i = 1; i <= 9; i++) { const d = `2026-11-${17 + i}`; for (let k = 0; k < 400; k++) rows.push([d, k % 4 ? -0.01 : 0.02, k % 4 ? 0 : 1]); }
    const adj = PG.learnAdj(rows, '2026-11-27'), A = adj.get('2026-11-27'), first = [...adj.keys()][0];
    const days = PG.cityDays(docs, 'A'), raw = PG.predictDay(days, day(0)), q = PG.predictAdj(days, day(0), { ...PG.PTP, adj: new Map([[day(0), { lvl: -0.01, rain: 0.03, n: 1, nRain: 1 }]]), rainOf: (d, h) => (h === 10 ? 1 : 0) });
    assert(A && A.lvl === -0.01 && A.rain === 0.03 && A.n === 2800 && first === '2026-11-23' && Math.abs(q.late[10] - (raw.late[10] + 0.02)) < 1e-9 && Math.abs(q.late[9] - (raw.late[9] - 0.01)) < 1e-9,
      `Lage: Niveau ${A?.lvl}, Regen ${A?.rain} aus ${A?.n} Stunden der 7 Tage davor, erst ab 2.000 Stunden (${first}); Regenstunde 10 Uhr +2, sonst −1 Prozentpunkt`);
    const rr = PG.residualRows(days, day(0), { ...PG.PTP, rainOf: () => 1 });
    assert(rr.length > 100 && rr.every(r => r[0] < day(0) && r[2] === 1), `Reste aus den Tagen vor heute (${rr.length})`); }
  // Einfluss ptRisk für die Sharing-Prognose: erwartete Verspätung ab 20 % setzt das Merkmal, auch für kommende Tage
  { const CX = await import('../lib/pulse-context.js'), L = CX.ctxLookup([], [], { ptRisk: (ags, d, h) => (h === 17 ? 0.25 : 0.05) }), i = CX.CTX_KEYS.indexOf('ptRisk');
    assert(L('A', '2026-11-30', 17)[i] === 1 && L('A', '2026-11-30', 10)[i] === 0 && CX.ctxLookup([], [])('A', '2026-11-30', 17)[i] === 0, 'ptRisk: ab 20 % erwarteter Verspätung, ohne Prognose 0'); }
  // ptOut und ptRisk nur aus Haltestellen im Geschäftsgebiet (27.11.2026): Kennzeichen aller Halte zählt nicht; Tage ohne Gebietszählung auch nicht
  { const CX = await import('../lib/pulse-context.js'), i = CX.CTX_KEYS.indexOf('ptOut'), z = () => new Array(24).fill(0), one = () => new Array(24).fill(1), n = () => new Array(24).fill(200);
    const dA = { day: '2026-11-27', ptGebiet: 1, ags: { A: { ptN: n(), pt: one(), ptNg: n(), ptg: z() }, B: { ptN: n(), pt: one() } } }, dOld = { day: '2026-11-26', ags: { A: { ptN: n(), pt: one() } } };
    const L = CX.ctxLookup([dA, dOld], []);
    assert(L('A', '2026-11-27', 9)[i] === 0 && L('B', '2026-11-27', 9)[i] === 1 && L('A', '2026-11-26', 9)[i] === 0, 'ptOut: Gebietskennzeichen statt aller Halte; Gemeinde ohne Gebiet zählt ganz; Tag davor ohne Fall');
    const m = new Map([['2026-11-26', dOld], ['2026-11-27', dA]]), all = PG.cityDays(m, 'A'), ar = PG.cityDays(m, 'A', { area: true });
    assert(all.size === 2 && ar.size === 1 && ar.get('2026-11-27').n[9] === 200, 'ÖPNV-Prognose für ptRisk: nur Tage mit Gebietszählung'); }
}

// Abfahrts-Prognose je Fahrt (11.12.2026, lib/pulse-oepnv-abfahrt.js): relatives Risiko aus Stadt-Stunde, Linie, Haltestelle; Selbstprüfung
{
  const AB = await import('../lib/pulse-oepnv-abfahrt.js'), at = Date.parse('2026-12-11T16:30:00Z'); // 17:30 Ortszeit
  const city = { prognose: { next: [['2026-12-11', 17, 0.2, 0.01, 5000], ['2026-12-11', 18, 0.1, 0.01, 4000]], mean: { late: 0.1, skip: 0.01 } },
    lines: { rows: [['42', 'bus', 1000, 5, 300, 4, 0, 0, 0], ['U6', 'ubahn', 3000, 3, 150, 1, 0, 0, 0], ['7', 'tram', 10, 0, 8, 6, 0, 0, 0]] },
    rows: [['a', 'Hauptbahnhof', 48.78, 9.18, 2000, 4, 400, 3, 0, 0, 0], ['b', 'Stadtmitte', 48.77, 9.17, 1000, 1, 50, 1, 0, 0, 0]] };
  const M = AB.abfModel(city), c = 458 / 4010, f42 = AB.departureForecast(M, { line: '42', art: 'bus', station: 'Hauptbahnhof', at }), fU = AB.departureForecast(M, { line: 'U6', art: 'ubahn', station: 'Stadtmitte', at });
  const f7 = AB.departureForecast(M, { line: '7', art: 'tram', at }), fx = AB.departureForecast(M, { line: 'X', at }), fLate = AB.departureForecast(M, { line: '42', art: 'bus', at: at + 3600e3 }), fOut = AB.departureForecast(M, { line: '42', art: 'bus', at: at + 86400e3 });
  const rL = (300 + 50 * c) / 1050 / c, rS = Math.sqrt((400 + 50 * c) / 2050 / c), H = AB.lineHours(M, '42', 'bus', at, 12);
  assert(Math.abs(M.c - c) < 1e-9 && Math.abs(f42.p - Math.round(0.2 * rL * rS * 1000) / 1000) < 1e-9 && f42.p > fU.p && fU.p < 0.2 && f7.p > 0.2 && f7.p < 0.2 * (8 / 10) / c && Math.abs(fx.p - 0.2) < 1e-3
    && fLate.p < f42.p && Math.abs(fOut.p - Math.round(0.1 * rL * 1000) / 1000) < 1e-9 && f42.min > fU.min && H.length === 2 && H[0].hour === 17 && AB.abfModel({}) === null && AB.departureForecast(null, { at }) === null,
    `Abfahrts-Prognose: Linie 42 am Hbf ${f42.p} (+${f42.min} min), U6 Stadtmitte ${fU.p}, Linie 7 mit 10 Halten zum Mittel gezogen ${f7.p}, unbekannte Linie = Stadt, ohne Stadtstunde Mittel`);
  const ev = [['42', 'bus', 'Hauptbahnhof', at, 400], ['42', 'bus', 'Hauptbahnhof', at + 60e3, 30], ['U6', 'ubahn', 'Stadtmitte', at, 0], ['U6', 'ubahn', 'Stadtmitte', at + 3600e3, 0]];
  const run = AB.abfEvalRun(M, ev), merged = AB.mergeAbfEval(AB.mergeAbfEval(null, run), run), sum1 = AB.abfSummary(merged), many = AB.abfSummary([['2026-12-11', 300, 30, 36, 24, 27, 300]]);
  assert(run.length === 1 && run[0][1] === 4 && run[0][2] === 1 && merged[0][1] === 8 && sum1 === null && many?.n === 300 && many.late === 0.1 && many.brier === 0.08 && many.brierCity === 0.09 && many.better && many.maeMin === 1
    && AB.mergeAbfEval(Array.from({ length: 20 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, 1, 0, 0, 0, 0, 0]), []).length === 14,
    `Abfahrts-Prognose Selbstprüfung: ${JSON.stringify(run)} · ${JSON.stringify(many)}`);
  // Kalibrierung je Stadt (11.12.2026): Faktor aus eingetreten ÷ unkalibrierter Prognose, wirkt im nächsten Lauf; die Selbstprüfung misst weiter die unkalibrierte (kein Wegregeln)
  { const big = AB.abfSummary([['2026-12-10', 20000, 900, 2000, 0, 0, 0], ['2026-12-11', 20000, 900, 1000, 0, 0, 0, 2000]]), small = AB.abfSummary([['2026-12-11', 300, 3, 30, 0, 0, 0, 30]]);
    const Mc = AB.abfModel({ ...city, abfahrt: { eval: { cal: 0.5 } } }), fc = AB.departureForecast(Mc, { line: '42', art: 'bus', station: 'Hauptbahnhof', at }), runC = AB.abfEvalRun(Mc, ev);
    const capped = AB.abfSummary([['2026-12-11', 50000, 10, 5000, 0, 0, 0, 5000]]);
    assert(big.pRaw === 0.1 && Math.abs(big.cal - (1800 + 30) / (4000 + 30)) < 1e-3 && big.p === 0.075 && Math.abs(small.cal - 33 / 60) < 1e-3 && capped.cal === 0.4 && M.cal === 1
      && Math.abs(fc.p - Math.round(f42.p * 0.5 * 1000) / 1000) < 2e-3 && Math.abs(fc.pRaw - f42.pRaw) < 1e-9 && Math.abs(Number(runC[0][3]) - Number(run[0][3]) * 0.5) < 4e-3 && Math.abs(Number(runC[0][7]) - Number(run[0][7])) < 1e-9,
      `Kalibrierung: 1.800 eingetreten gegen 4.000 erwartet → ×${big.cal} (alte Zeile ohne pRaw zählt p), kleine Stadt zur 1 gezogen (×${small.cal}), Grenze 0,4; wirkt auf p, nicht auf pRaw`); }
  // nachts und tagsüber getrennt (12.12.2026, N-9): Teile in der Selbstprüfung, Faktor je Teil ab 3.000 Halten, sonst der Stadtfaktor
  { const night = Date.parse('2026-12-11T22:30:00Z'), rN = AB.abfEvalRun(M, [['42', 'bus', 'Hauptbahnhof', night, 400], ['42', 'bus', 'Hauptbahnhof', at, 0]]);
    const S2 = AB.abfSummary([['2026-12-10', 1000, 50, 100, 0, 0, 0, 100], ['2026-12-11', 20000, 1100, 2000, 0, 0, 0, 2000, 5000, 400, 1000, 15000, 1000, 1000]]);
    const Mn = AB.abfModel({ ...city, abfahrt: { eval: { cal: 1, calNacht: 0.5, calTag: null } } }), fD = AB.departureForecast(Mn, { line: '42', art: 'bus', at }), fN = AB.departureForecast(Mn, { line: '42', art: 'bus', at: night });
    const fN1 = AB.departureForecast(M, { line: '42', art: 'bus', at: night });
    assert(AB.isNight(night) && !AB.isNight(at) && rN[0].length === 14 && rN[0][8] === 1 && rN[0][9] === 1 && rN[0][11] === 1 && rN[0][12] === 0
      && Math.abs(S2.calNacht - (400 + 30) / (1000 + 30)) < 1e-3 && Math.abs(S2.calTag - (1000 + 30) / (1000 + 30)) < 1e-3 && JSON.stringify(S2.teile) === '{"nacht":[5000,0.08,0.2],"tag":[15000,0.0667,0.0667]}'
      && AB.abfSummary([['2026-12-11', 20000, 1100, 2000, 0, 0, 0, 2000, 100, 10, 10, 19900, 1090, 1990]]).calNacht === null && Math.abs(fD.p - Math.round(fD.pRaw * 1000) / 1000) < 1e-9 && Math.abs(fN.p - Math.round(fN1.pRaw * 0.5 * 1000) / 1000) < 1e-9,
      `Kalibrierung nachts/tags: ×${S2.calNacht} nachts, ×${S2.calTag} tags (${JSON.stringify(S2.teile)})`); }
  // laufende Stunde steht nicht in next, sondern in eval.series (Befund 11.12.: nachts Tagesmittel 7,9 % statt 0,8 %)
  const cNow = { ...city, prognose: { ...city.prognose, eval: { series: [['2026-12-11', 16, 0.05, 0.04, null], ['2026-12-11', 17, 0.9, null, null]] } } };
  const fNow = AB.departureForecast(AB.abfModel(cNow), { line: 'X', at: at - 3600e3 }), fNext = AB.departureForecast(AB.abfModel(cNow), { line: 'X', at });
  assert(Math.abs(fNow.pCity - 0.05) < 1e-9 && Math.abs(fNext.pCity - 0.2) < 1e-9, `Abfahrts-Prognose: laufende Stunde aus eval.series (${fNow.pCity}), next hat Vorrang (${fNext.pCity})`);
}

// Ankunfts-Prognose entlang der Fahrt (11.12.2026, ÖPNV-2, lib/pulse-oepnv-ankunft.js): Verteilung, Abklingen, Selbstprüfung, Rückfall aufs Land
{
  const now = Date.parse('2026-12-11T10:00:00Z'), st = AN.emptyAnk(), half = AN.ANK.halfLifeDays * 86400e3;
  const r1 = AN.mergeAnk(st, new Map([['g1', new Map([['bus|1|0', [...Array(20).fill(0.5), ...Array(20).fill(2.5)]]])]]), now), s1 = AN.histStats(st.cells.g1['bus|1|0']);
  assert(r1.pairs === 40 && r1.checked === 0 && Math.abs(s1.p50 - 1) < 1e-9 && Math.abs(s1.p10 - 0.2) < 1e-9 && Math.abs(s1.p90 - 2.8) < 1e-9 && Math.abs(s1.mean - 1.5) < 1e-9 && AN.histAbove(st.cells.g1['bus|1|0'], 0) === 1,
    `Ankunfts-Prognose: Verteilung aus Klassen (${JSON.stringify(s1)})`);
  const r2 = AN.mergeAnk(st, new Map([['g1', new Map([['bus|1|0', Array(10).fill(1.5)]])]]), now + half), a = st.cells.g1['bus|1|0'], e = st.ev.g1;
  assert(r2.checked === 10 && a[0] === 30 && e.join() === '10,5,15,10', `Ankunfts-Prognose: erst prüfen (Median 1 gegen „bleibt gleich“), dann abklingen und addieren (${a[0]}, ${e})`);
  const nat = AN.ankNational(st), d1 = AN.ankDoc(st, nat, 'g1', ['bus', 'bus', 'tram']), d2 = AN.ankDoc(st, nat, 'g2', ['bus']), b = AN.arrivalBand(d1, 'bus', 1, 5);
  assert(d1.rows.length === 1 && d1.rows[0].slice(0, 4).join() === 'bus,1,0,30' && d1.rows[0][8] === 'stadt' && d1.eval === null && d2.rows[0][8] === 'land' && AN.ankDoc(st, nat, 'g3', ['tram']) === null
    && Math.abs(b.mid - 2.5) < 1e-9 && b.p === 0 && b.lo < b.mid && b.hi > b.mid && AN.arrivalBand(d1, 'tram', 1, 5) === null && AN.arrivalBand(d1, 'bus', 1, -1) === null,
    `Ankunfts-Prognose: Tabelle je Gemeinde, Rückfall aufs Land, Band am Halt (${JSON.stringify(b)})`);
  st.ev.g1 = [300, 150, 300, 240]; const d3 = AN.ankDoc(st, nat, 'g1', ['bus']);
  assert(d3.eval?.maeMin === 0.5 && d3.eval.maeConstMin === 1 && d3.eval.band === 0.8 && d3.eval.better, `Ankunfts-Prognose Selbstprüfung: ${JSON.stringify(d3.eval)}`);
}

// Anschluss-Ampel (11.12.2026, ÖPNV-3, lib/pulse-oepnv-anschluss.js): Chance aus beiden Verteilungen, ohne Lernwerte nur der Puffer
{
  const AS = await import('../lib/pulse-oepnv-anschluss.js'), now = Date.parse('2026-12-11T10:00:00Z'), m = 60e3;
  const flat = [0, 0, 0, 0, 0.5, 0.5, 0, 0, 0, 0, 0], late = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5];
  const doc = { rows: [['bus', 1, 0, 50, 0, -0.8, 0, 0.8, 'stadt'], ['ubahn', 1, 0, 50, 0, -0.8, 0, 0.8, 'stadt'], ['bus', 3, 0, 50, 8, 5.5, 9, 14, 'stadt']], hist: [flat, flat, late] };
  const arr = { at: now + 2 * m, art: 'bus', linie: '42', verspaetung_s: 60, ziel: 'X' }, mk = (min, o = {}) => ({ at: now + min * m, art: 'ubahn', linie: 'U6', ziel: 'Y', verspaetung_s: 0, ...o });
  const wide = AS.connectChance(doc, arr, mk(7), { now }), tight = AS.connectChance(doc, arr, mk(5), { now }), lateA = AS.connectChance(doc, { ...arr, verspaetung_s: 360 }, mk(7), { now });
  const none = AS.connectChance(null, arr, mk(8), { now }), noneT = AS.connectChance(null, arr, mk(6.5), { now });
  const L = AS.connections(doc, [arr, mk(9), mk(6), mk(4, { linie: '42', art: 'bus' }), mk(6, { ziel: 'Z' }), mk(40), mk(8, { endet: true, linie: 'U1' })], arr, { now });
  assert(wide.p === 1 && wide.level === 'ok' && tight.p > 0.3 && tight.p < 0.7 && tight.level === 'wackelt' && lateA.p === 0 && none.p === null && none.level === 'ok' && !none.learned && noneT.level === 'knapp'
    && L.length === 2 && L[0].dep.ziel === 'Y' && L[0].dep.at === now + 6 * m && L[1].dep.ziel === 'Z',
    `Anschluss-Ampel: 2 Min. Puffer sicher, 0 Min. wackelt (${tight.p}), Ankunft 6 Min. spät verpasst, ohne Lernwerte Puffer; je Linie und Ziel die erste, gleiche Linie, endende und zu späte nicht (${L.length})`);
}

// Angekündigte Einschränkungen (11.12.2026, ÖPNV-6, lib/pulse-oepnv-einschr.js): Fahrten je Linie und Tag aus dem Fahrplan, gegen Tage derselben Art
{
  const EI = await import('../lib/pulse-oepnv-einschr.js'), all = 0x1fff, routes = [['S1', 109, 'X'], ['42', 3, 'Z'], ['SEV S1', 3, 'Y']];
  const tr = [...Array(15).fill([0, all & ~(1 << 5)]), ...Array(5).fill([0, all]), ...Array(10).fill([1, all]), ...Array(3).fill([2, 1 << 5])];
  const svc = [...new Set(tr.map(x => x[1]))], P = { trips: tr.length, days: 14, day0: '2026-12-10', routes, svc, tSvc: tr.map(x => svc.indexOf(x[1])), tRoute: tr.map(x => x[0]), tPat: tr.map(() => 0), pOff: [0, 3], pQ: [0, 1, 2] };
  const C = EI.planDayCounts(P, (q) => (q < 2 ? 'A' : 'B')), E = EI.einschraenkungen(C.get('A'), P.day0, '2026-12-11');
  assert(C.get('A').get('S1|sbahn')[5] === 5 && C.get('A').get('S1|sbahn')[0] === 20 && C.get('B').get('42|bus')[0] === 10 && E.rows.length === 1 && E.rows[0].join() === 'S1,sbahn,2026-12-15,5,20'
    && E.sev.length === 1 && E.sev[0].join() === 'SEV S1,bus,2026-12-15,2026-12-15,3' && E.skipped.join() === '2026-12-23' && E.von === '2026-12-11' && EI.einschraenkungen(undefined, P.day0, '2026-12-11') === null
    && EI.dayKind('2026-12-12') === 1 && EI.dayKind('2026-12-13') === 2 && EI.dayKind('2026-12-14') === 0
    && JSON.stringify(E.tage) === JSON.stringify([['2026-12-15', 0.5, ['S1'], 3]]) /* ÖPNV-6b: 15 von 30 üblichen Fahrten fehlen, 3 im Ersatzverkehr */,
    `ÖPNV-Einschränkungen: S1 am Di 15.12. 5 statt 20 Fahrten, Ersatzverkehr genannt, Ende der Daten (alle Linien 0) ohne Vergleich (${JSON.stringify(E.rows)} · ${E.skipped})`);
  // Fahrplanwechsel und Ferien (11.12.2026 abends): vor dem Wechsel am 13.12. fuhr Linie X 10-mal, danach 20-mal; in den Ferien (21.–23.12.) 8-mal
  { const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse('2026-12-10T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10)), kd = (d) => EI.dayKind(d);
    const X = days.map(d => (kd(d) ? 12 : d < '2026-12-13' ? 10 : d >= '2026-12-21' ? 8 : 20)), lines = new Map([['X|bus', X], ['Y|bus', days.map(() => 20)], ['Z|tram', days.map(() => 30)]]), fer = (d) => (kd(d) ? kd(d) : d >= '2026-12-21' ? 'F' : 'W');
    const Ew = EI.einschraenkungen(lines, '2026-12-10', '2026-12-10', new Set(), fer), Eo = EI.einschraenkungen(lines, '2026-12-10', '2026-12-10');
    assert(EI.fwPeriods('2026-12-10', 14).join('') === '11122222222222' && EI.fwPeriods('2026-06-10', 8).join('') === '00001111' && Ew.rows.length === 0 && Eo.rows.every(r => r[2] >= '2026-12-21') && Eo.rows.length === 3,
      `Einschränkungen: Tage vor dem Fahrplanwechsel nur untereinander verglichen, Ferien mit Kalender als eigene Art (ohne Kalender ${Eo.rows.map(r => String(r[2]).slice(8)).join(', ')} gemeldet)`); }
  // bundesweit: Tag, an dem viele Linien in vielen Gemeinden fehlen (Ferien, Fahrplanwechsel, Datenlücke), ohne Vergleich; eine Linie allein nicht
  const allG = new Map(Array.from({ length: 200 }, (_, g) => [`G${g}`, new Map([['B|bus', Array.from({ length: 14 }, (_, d) => ((d === 3 && g < 150) || (d === 5 && g === 0) ? 0 : 10))], ['ICE 1|fern', Array.from({ length: 14 }, (_, d) => (d === 7 ? 0 : 10))]])]));
  const nat = EI.einNational(allG, '2026-12-10'), Eg = EI.einschraenkungen(allG.get('G0'), '2026-12-10', '2026-12-11', nat);
  assert([...nat].join() === '3' && Eg.rows.length === 1 && Eg.rows[0][2] === '2026-12-15' && Eg.skipped.includes('2026-12-13'), `ÖPNV-Einschränkungen bundesweit: Tag mit 75 % fehlenden Linien ohne Vergleich, einzelne Linie gemeldet, Fernverkehr nicht (${[...nat]} · ${JSON.stringify(Eg.rows)})`);
}

// Ausweich-Empfehlung (11.12.2026, ÖPNV-7, lib/pulse-oepnv-ausweich.js): Sharing im Umkreis, Fahrzeit zu den nächsten Halten
{
  const AU = await import('../lib/pulse-oepnv-ausweich.js'), now = Date.parse('2026-12-11T10:00:00Z'), at = now - 60e3;
  const pt = (k, t) => [48 + 0.005 * k, 9, t], w4 = [...pt(0, 360), ...pt(1, 600), ...pt(2, 900), ...pt(3, 1200)];
  const live = { at, names: ['A', 'B', 'C', 'D'], trips: [['42', 'bus', 900, w4, null, 'Z', [0, 1, 2, 3], 'echtzeit'], ['U1', 'ubahn', 60, w4, null, 'Y', [0, 1, 2, 3], 'echtzeit'], ['7', 'bus', 1200, w4, null, 'Q', [0, 1, 2, 3], 'fahrplan']],
    ausfall: { rows: [['S1', 'sbahn', [...pt(0, 600), ...pt(2, 1200)], 'X']] } };
  const fleet = [{ lat: 48.0005, lon: 9, type: 'scooter' }, { lat: 48.0006, lon: 9, type: 'scooter' }, { lat: 47.9995, lon: 9, type: 'scooter' }, { lat: 48.0005, lon: 9, type: 'car' }, { lat: 48.05, lon: 9, type: 'scooter' }];
  const A = AU.alternatives(live, { name: 'A', lat: 48, lon: 9 }, fleet, now), none = AU.alternatives(live, { name: 'A', lat: 48, lon: 9 }, [], now);
  assert(A.near.n === 3 && A.near.best === 'scooter' && A.items.length === 2 && A.items[0].linie === '42' && A.items[0].delayMin === 15 && A.items[0].hops.map(h => `${h.name}:${h.min}`).join() === 'B:5,C:8,D:11'
    && A.items[0].hops[0].busAt === at + 600e3 && A.items[1].cancelled && A.items[1].hops[0].name === 'C' && A.items[1].hops[0].busAt === null && none.items.length === 0,
    `Ausweichen: 3 Scooter (ohne Auto, ohne fernen), Linie 42 +15 Min. mit Fahrzeiten 5/8/11 Min., S1 fällt aus; U1 pünktlich und Fahrplan-Fahrt nicht (${JSON.stringify(A.items.map(x => [x.linie, x.hops.map(h => h.min)]))})`);
}

// Wo entsteht Verspätung (11.12.2026, ÖPNV-4, lib/pulse-oepnv-abschnitt.js): Zuwachs je Abschnitt und Band, Liste je Gemeinde
{
  const SG = await import('../lib/pulse-oepnv-abschnitt.js'), now = Date.parse('2026-12-11T16:30:00Z'), m = 60e3; // 17:30 Ortszeit: Band 15–19 Uhr
  const ix = { routes: {}, ags: ['A'], st: { id: ['s0', 's1', 's2'], name: ['Hbf', 'Rathaus', 'Markt'], lat: [48, 48.01, 48.02], lon: [9, 9, 9], a: [0, 0, 0] } }, lk = new Map([['x0', 0], ['x1', 1], ['x2', 2]]);
  const col = SG.segCollector(lk, ix, { routeOf: () => ['42', 3], from: now - 30 * m, to: now });
  for (let i = 0; i < 20; i++) col.onTrip(`t${i}`, null, false, [{ stop: 'x0', tt: now - 25 * m, delay: 60 }, { stop: 'x1', tt: now - 20 * m, delay: 240 }, { stop: 'x2', tt: now - 15 * m, delay: 250 }, { stop: 'x2', tt: now + 5 * m, delay: 600 }]);
  col.onTrip('old', null, false, [{ stop: 'x0', tt: now - 90 * m, delay: 0 }, { stop: 'x1', tt: now - 85 * m, delay: 900 }]); // vor dem Fenster
  const st = SG.emptySeg(), n = SG.mergeSeg(st, col.result(), now), d = SG.segDoc(st, 'A', { idx: new Map(ix.st.id.map((id, q) => [id, q])), st: ix.st });
  assert(n === 40 && Object.keys(st.k).length === 2 && d.tag.length === 1 && d.tag[0].slice(0, 4).join() === '42,bus,Hbf,Rathaus' && d.tag[0][8] === 20 && d.tag[0][9] === 3 && d.bands[4].length === 1 && d.bands[0].length === 0
    && SG.segDoc(st, 'B', { idx: new Map(), st: ix.st }) === null,
    `Abschnitte: Hbf → Rathaus +3 Min. je Fahrt (20 Fahrten, Band 15–19 Uhr), Rathaus → Markt (+0,2) unter der Schwelle, künftiger Halt und alte Fahrt nicht (${JSON.stringify(d.tag)})`);
  const n2 = SG.mergeSeg(st, new Map(), now + 7 * 86400e3);
  assert(n2 === 0 && st.k['A|42|bus|s0|s1'][8] === 10, `Abschnitte: Halbwertszeit 7 Tage (${st.k['A|42|bus|s0|s1'][8]})`);
}

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
