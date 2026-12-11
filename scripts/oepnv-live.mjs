#!/usr/bin/env node
// Häufigerer Echtzeit-Abruf für die Live-Karte (11.12.2026, ÖPNV-5 der Arbeitsliste): nur der Echtzeit-Strom von gtfs.de, alle 5 Minuten in einem
// eigenen Workflow (Vorlage scripts/oepnv-live-workflow.yml). Schreibt OUT_DIR/oepnv/live/<AGS>.json (gleiches Format wie die Phase oepnv des Sammlers,
// lib/pulse-oepnv-netz.js liveRows/cancelDoc) und OUT_DIR/oepnv/live/index.json; veröffentlicht wird in den Branch oepnv-live, nicht in data.
// Die Seite nimmt je Stadt die neuere der beiden Dateien (web/oepnv.js loadLive). Lernt nichts und schreibt keinen Zwischenstand: Zählungen,
// Prognosen und Selbstprüfungen bleiben beim Sammler.
// Eingaben: DATA_DIR/oepnv/haltestellen.json.gz (aus dem Branch data), TRACK_DIR/oepnv-fahrten.bin.gz und oepnv-fahrplan.bin.gz (+ .json) aus dem
// Cache des Sammlers (nur lesen). OEPNV_URL überschreibt den Strom (Test).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as OE from '../lib/pulse-oepnv.js';
import * as NZ from '../lib/pulse-oepnv-netz.js';
import * as LN from '../lib/pulse-oepnv-linien.js';
import * as PL from '../lib/pulse-oepnv-plan.js';
import * as SV from '../lib/pulse-schema.js';

const DATA = process.env.DATA_DIR || 'in', TRACK = process.env.TRACK_DIR || 'track-state', OUT = process.env.OUT_DIR || 'out', now = Date.now();
const UA = 'mobility-pulse/1.0 (+https://github.com/fcou1005/mobility-pulse)';
const log = (/** @type {string} */ s) => console.log(`[oepnv-live] ${s}`);

/** Live-Dateien aus einem Puffer des Echtzeit-Stroms; Rückgabe { files, trips, vehicles } @param {Uint8Array} buf @param {any} ix @param {{ routeOf?: any, plan?: any, out: string, at: number }} o */
export async function liveFiles(buf, ix, { routeOf = null, plan = null, out, at }) {
  const stLk = OE.stationLookup(ix), paths = NZ.pathCollector(stLk, ix, at, { routeOf, plan }), timeOf = plan ? PL.scheduleTimes(plan, stLk) : null;
  OE.ptCounts(buf, OE.stopLookup(ix), at, { timeOf, onTrip: (id, rid, canc, stu, date) => paths.onTrip(id, rid, canc, stu, date) });
  paths.planPass(); const pr = paths.result(), dir = path.join(out, 'oepnv', 'live'); await mkdir(dir, { recursive: true });
  const cities = /** @type {Record<string, number>} */ ({}); let vehicles = 0;
  for (const [ags, trips] of pr.by) {
    if (!trips.length) continue;
    await writeFile(path.join(dir, `${ags}.json`), JSON.stringify(SV.withSchema('oepnv', { ags, at, feedAt: null, aheadMin: NZ.NETZ.aheadMin, license: NZ.NETZ_LICENSE, attribution: NZ.NETZ_ATTRIBUTION, fields: NZ.LIVE_FIELDS, ...NZ.liveRows(trips, ix), ausfall: NZ.cancelDoc(pr.cancel.get(ags)), fast: true })));
    cities[ags] = trips.length; vehicles += trips.length;
  }
  await writeFile(path.join(out, 'LIZENZ.md'), `# ÖPNV live (Mobility Pulse)\n\nAlle 5 Minuten aus dem Echtzeit-Strom neu berechnet (scripts/oepnv-live.mjs). ${NZ.NETZ_ATTRIBUTION}\nLizenz der Dateien: ${NZ.NETZ_LICENSE}.\n`);
  await writeFile(path.join(dir, 'index.json'), JSON.stringify(SV.withSchema('oepnv', { at, fast: true, everyMin: 5, cities })));
  return { files: Object.keys(cities).length, trips: pr.by.size, vehicles };
}

async function main() {
  const ixFile = path.join(DATA, 'oepnv', 'haltestellen.json.gz'); if (!existsSync(ixFile)) throw new Error(`${ixFile} fehlt`);
  const ix = JSON.parse(gunzipSync(await readFile(ixFile)).toString('utf8'));
  const tripFile = path.join(TRACK, 'oepnv-fahrten.bin.gz'), planFile = path.join(TRACK, 'oepnv-fahrplan.bin.gz'), metaFile = planFile.replace(/\.bin\.gz$/, '.json');
  let routeOf = null; try { if (existsSync(tripFile)) routeOf = LN.tripLookup(gunzipSync(await readFile(tripFile))).of; } catch (e) { log(`Fahrten-Tabelle: ${/** @type {any} */ (e).message} – ohne Liniennamen`); }
  let plan = null; try { const meta = existsSync(metaFile) ? JSON.parse(await readFile(metaFile, 'utf8')) : null; if (meta?.ixBuilt === ix.builtAt && existsSync(planFile)) plan = PL.planView(PL.unpackPlan(gunzipSync(await readFile(planFile)))); else log('Fahrplan fehlt oder passt nicht zum Haltestellen-Index – Karte nur mit Echtzeit'); } catch (e) { log(`Fahrplan: ${/** @type {any} */ (e).message}`); }
  const t0 = Date.now(), r = await fetch(process.env.OEPNV_URL || OE.OEPNV.rtUrl, { headers: { 'user-agent': UA, 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(120e3) });
  if (!r.ok) throw new Error(`Echtzeit: HTTP ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer()); if (buf.length > OE.OEPNV.maxBytes) throw new Error(`Echtzeit: ${(buf.length / 1e6).toFixed(0)} MB, zu groß`);
  const res = await liveFiles(buf, ix, { routeOf, plan, out: OUT, at: now });
  log(`${(buf.length / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${res.files} Gemeinden, ${res.vehicles} Fahrzeuge${plan ? ' (mit Fahrplan)' : ''}`);
  if (!res.files) { process.exitCode = 1; log('keine Gemeinde mit Fahrzeugen – nichts veröffentlichen'); }
}
if (import.meta.url === `file://${process.argv[1]}`) await main().catch((e) => { log(e.message); process.exitCode = 1; });
