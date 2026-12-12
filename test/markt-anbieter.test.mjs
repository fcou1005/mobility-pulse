// U-1 (13.12.2026): Weiße Flecken je Anbieter – Kandidaten, Arten, Schwellen, Cluster, Nachfrage der letzten 7 vollen Tage, Sammler-Phase
import { mkdtemp, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as K from '../lib/pulse-markt.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };
// A1–A3 eigene Städte von A (A1/A2 15 km auseinander, A3 weit weg); K1 20 km von A1 (Kandidat im Cluster), K2 weit weg (Kandidat ohne Cluster),
// K3 nur 40 Fahrzeuge (unter der Schwelle), K4 nur Autos, K5 nur Räder (A fährt keine), K6 A mit 10 Fahrzeugen (gilt als weißer Fleck)
const M = (name, lat, lon, pop) => ({ name, c: [lat, lon], pop });
const munis = { A1: M('Aheim', 48.0, 9.0, 300000), A2: M('Bdorf', 48.135, 9.0, 50000), A3: M('Cstadt', 52.5, 13.4, 900000), K1: M('Kplatz', 48.0, 9.27, 120000),
  K2: M('Kfern', 51.0, 7.0, 400000), K3: M('Kklein', 48.05, 9.1, 20000), K4: M('Kauto', 48.1, 9.1, 30000), K5: M('Krad', 48.2, 9.2, 40000), K6: M('Kwenig', 48.3, 9.3, 60000) };
const groups = { 'A1|A|scooter': { total: 500 }, 'A2|A|scooter': { total: 100 }, 'A3|A|scooter': { total: 300 }, 'A1|B|scooter': { total: 200 },
  'K1|B|scooter': { total: 80 }, 'K1|C|scooter': { total: 40 }, 'K2|B|scooter': { total: 300 }, 'K3|B|scooter': { total: 40 }, 'K4|B|car': { total: 200 },
  'K5|B|bike': { total: 150 }, 'K6|A|scooter': { total: 10 }, 'K6|C|scooter': { total: 70 }, 'A3|B|scooter': { total: 30 } };
const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
const rows = (v, today = 9999) => days.map((d, i) => [i === 8 ? today : i === 0 ? 7777 : v, 0, 0, 0, 1440]); // erster Tag fällt aus dem 7-Tage-Fenster, letzter ist heute
const daily = { days, fields: ['start', 'end', 'reloc', 'swap', 'vmin'], groups: { 'K1|B|scooter': rows(70), 'K1|C|scooter': rows(30), 'K2|B|scooter': rows(500), 'K6|C|scooter': rows(50), 'A1|A|scooter': rows(400) } };
{
  const r = K.opGaps(munis, groups, daily, { today: '2026-12-12' }), a = r.ops.A, I = Object.fromEntries(r.fields.map((f, i) => [f, i]));
  assert(r.days[0] === '2026-12-05' && r.days[1] === '2026-12-11', `U-1: Nachfrage über die 7 vollen Tage vor heute (${r.days})`);
  assert(a && r.ops.B && !r.ops.C && r.ops.B.types.join() === 'bike,scooter', 'U-1: nur Anbieter mit mindestens 3 eigenen Städten (C mit 2 fehlt; B mit Rädern und E-Scootern)');
  assert(a.cities === 3 && a.fleet === 900 && a.types.join() === 'scooter' && a.tripsDay === 400, `U-1: eigene Städte, Bestand, Arten, Fahrten (${a.cities}, ${a.fleet}, ${a.types}, ${a.tripsDay})`);
  assert(a.clusters.length === 2 && a.clusters[0][0] === 'Aheim' && a.clusters[0][1] === 2 && a.clusters[0][2] === 600, `U-1: Cluster Aheim+Bdorf, Cstadt allein (${JSON.stringify(a.clusters)})`);
  const ags = a.rows.map(x => x[I.ags]);
  assert(ags.join() === 'K2,K1,K6', `U-1: Kandidaten nach Nachfrage, ohne Schwelle/Autos/fremde Arten (${ags})`);
  const k1 = a.rows.find(x => x[I.ags] === 'K1');
  assert(k1[I.fleetOthers] === 120 && k1[I.tripsDayOthers] === 100 && k1[I.tvdOthers] === 0.83 && k1[I.nearest] === 'Aheim' && Math.abs(k1[I.nearestKm] - 20.1) < 0.3 && k1[I.cluster] === 'Aheim' && k1[I.competitors] === 'B 80, C 40',
    `U-1: Kplatz – Wettbewerber, Nachfrage, nächste Stadt und Cluster (${JSON.stringify(k1)})`);
  const k2 = a.rows.find(x => x[I.ags] === 'K2'), k6 = a.rows.find(x => x[I.ags] === 'K6');
  assert(k2[I.cluster] === null && k2[I.nearestKm] > 200, 'U-1: Kfern liegt außerhalb jedes Clusters');
  assert(k6[I.competitors] === 'C 70' && k6[I.fleetOthers] === 70, 'U-1: unter 20 eigenen Fahrzeugen zählt als weißer Fleck, ohne den Anbieter selbst als Wettbewerber');
  assert(a.candidates === 3 && r.clusterKm === 40, 'U-1: Anzahl Kandidaten und Cluster-Abstand');
  const none = K.opGaps(munis, groups, null, { today: '2026-12-12' });
  assert(none.days.length === 0 && none.ops.A.rows.every(x => x[I.tripsDayOthers] === 0), 'U-1: ohne Tageszahlen Nachfrage 0, Liste trotzdem nach Bestand');
}
// ---------- Sammler-Phase: einmal je ~20 Stunden ----------
{
  const DATA = await mkdtemp(path.join(tmpdir(), 'mp-opg-')); await mkdir(path.join(DATA, 'events'), { recursive: true });
  await writeFile(path.join(DATA, 'events', 'daily-summary.json'), JSON.stringify(daily));
  const { run } = await import('../scripts/collect/27-markt.mjs'), logs = [], at = Date.parse('2026-12-12T20:10:00Z'), f = path.join(DATA, 'markt', 'anbieter.json');
  await run({ DATA, latest: { municipalities: munis, groups, sources: [] }, now: at, log: (m) => logs.push(m) });
  const doc = JSON.parse(await readFile(f, 'utf8')), m0 = (await stat(f)).mtimeMs;
  assert(doc.schemaVersion === '1.3' && doc.at === at && doc.ops.A.rows.length === 3 && logs.some(l => /Weiße Flecken für 2 Anbieter/.test(l)), `U-1: markt/anbieter.json mit Schema 1.3 (${logs.at(-1)})`);
  await run({ DATA, latest: { municipalities: munis, groups, sources: [] }, now: at + 3600e3, log: (m) => logs.push(m) });
  assert((await stat(f)).mtimeMs === m0, 'U-1: eine Stunde später nicht neu gerechnet');
}
