// ÖPNV mit mehreren Netzen je Land (1.12.2026, Frankreich): Phase oepnv mit OEPNV_FEEDS, ein Netz per Teilabruf, eines ohne HEAD und Teilabruf (am Stück)
import { mkdtemp, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { startExtra } from './fixtures/extra-server.mjs';
import * as C from '../lib/pulse-core.js';
import * as CX from '../lib/pulse-context.js';

let ok = 0, bad = 0;
const assert = (c, m) => { if (c) { ok++; console.log('ok:', m); } else { bad++; console.error('FEHLER:', m); } };
const ex = await startExtra(), tmp = await mkdtemp(path.join(os.tmpdir(), 'oepnv-multi-')), DATA = path.join(tmp, 'data'), TRACK = path.join(tmp, 'track');
await mkdir(DATA, { recursive: true });
process.env.OEPNV = ''; process.env.OEPNV_PLAN = '0';
process.env.OEPNV_FEEDS = JSON.stringify([
  { id: 'a', rt: `${ex.base}/oepnv/rt.pb`, static: `${ex.base}/oepnv/feed.zip`, source: 'Netz A (Test)', license: 'Lizenz A' },
  { id: 'b', rt: `${ex.base}/oepnv/rt.pb`, static: `${ex.base}/oepnv/feed-whole.zip`, source: 'Netz B (Test)', license: 'Lizenz B' }]);
const { run } = await import('../scripts/collect/13-oepnv.mjs');
const incidentDir = path.join(DATA, 'incidents'), logs = [], now = Date.now();
const ctx = {
  DATA, UA: 'test', now, TRACK_DIR: TRACK, snapshots: [], log: (m) => logs.push(m),
  index: C.buildMunicipalityIndex(JSON.parse(await readFile('test/boundaries.json', 'utf8'))),
  incidentDocs: async (days) => { const m = new Map(); for (const d of new Set(days)) { const f = path.join(incidentDir, `${d}.json`); m.set(d, existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : CX.emptyIncidentDoc(d)); } return m; },
  writeIncidents: async (docs) => { await mkdir(incidentDir, { recursive: true }); for (const [d, doc] of docs) await writeFile(path.join(incidentDir, `${d}.json`), JSON.stringify(doc)); },
};
await run(ctx);
const rd = async (f) => JSON.parse(await readFile(f, 'utf8').catch(() => 'null'));
const ixA = JSON.parse(gunzipSync(await readFile(path.join(DATA, 'oepnv', 'haltestellen-a.json.gz'))).toString()), ixB = JSON.parse(gunzipSync(await readFile(path.join(DATA, 'oepnv', 'haltestellen-b.json.gz'))).toString());
const oi = await rd(path.join(DATA, 'oepnv', 'index.json'));
assert(ixA.mapped === 2 && ixB.mapped === 2 && ixA.etag === '"t1"' && ixB.etag == null && (ex.st.gtfsWhole || 0) >= 1 && !existsSync(path.join(DATA, 'oepnv', 'haltestellen.json.gz')),
  `zwei Netze, eigene Haltestellen-Dateien; Netz B am Stück geladen (${ex.st.gtfsWhole || 0}×), Netz A per Teilabruf (${logs.filter(l => /ÖPNV/.test(l)).length} Protokollzeilen)`);
assert(oi?.feeds?.join() === 'a,b' && /Netz A/.test(oi.attribution) && /Netz B/.test(oi.attribution) && oi.license === 'Lizenz A; Lizenz B' && oi.cities?.['08111000'] && existsSync(path.join(TRACK, 'oepnv-netz-a.json.gz')) && existsSync(path.join(TRACK, 'oepnv-netz-b.json.gz')),
  `index.json sammelt die Städte beider Netze, Quellen und Lizenzen (${JSON.stringify(oi?.feeds)}, ${Object.keys(oi?.cities || {}).join(',')})`);
assert(ctx.ptNow && typeof ctx.ptNow === 'object' && !logs.some(l => /übersprungen/.test(l)), `kein Netz übersprungen (${logs.filter(l => /übersprungen/.test(l)).join(' | ') || 'ok'})`);
ex.close(); await rm(tmp, { recursive: true, force: true });
console.log(`${bad ? '✗' : '✓'} oepnv-multi: ${ok} ok, ${bad} fehlgeschlagen`);
if (bad) process.exitCode = 1;
