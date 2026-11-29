// Geo-Lauf, Teil „laender“ (29.11.2026, Felix: Europa und Japan „wie Deutschland“): Einwohner im 100-m-Gitter für die Gemeinden der Länder
// mit mindestens 20 Fahrzeugen, damit der Sammler dort die Versorgung rechnet (Umfeld). Quelle GHS-POP R2023A (JRC, CC BY 4.0), über
// scripts/geo/ghspop.py (rasterio, pyproj in einer eigenen Umgebung). Ausgabe wie der Zensus: laender/<Land>/pop/<Region>.json,
// laender/<Land>/pop/index.json (Abgleich mit den Einwohnern der Grenzen) und laender/<Land>/index.json (Stand für den Sammler).
// Unfälle, Fahrplan und Umwegfaktor bleiben deutsch (keine einheitlichen offenen Quellen).
import { writeFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../../lib/pulse-geo-pop.js';
import { bboxOf } from '../../lib/pulse-zones-geo.js';
import { loadBoundaries, fleetByAgs } from './common.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GHS = Object.freeze({
  url: 'https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/GHS_POP_E2025_GLOBE_R2023A_54009_100/V1-0/tiles/GHS_POP_E2025_GLOBE_R2023A_54009_100_V1_0_R{r}_C{c}.zip',
  attribution: 'GHS-POP R2023A, Epoche 2025, 100 m (Schiavina u. a. 2023), © Europäische Union, JRC',
  license: 'CC BY 4.0', minFleet: 20, pip: ['rasterio>=1.4,<2', 'pyproj>=3.6,<4'],
});

/** Python mit rasterio und pyproj: GEO_GHS_PY, sonst python3 mit beidem, sonst venv in TMP */
function pythonWithRaster(TMP) {
  const ok = (py) => spawnSync(py, ['-c', 'import rasterio, pyproj, numpy'], { encoding: 'utf8' }).status === 0;
  if (process.env.GEO_GHS_PY) return process.env.GEO_GHS_PY;
  if (ok('python3')) return 'python3';
  const venv = path.join(TMP, 'ghs-venv'), py = path.join(venv, 'bin', 'python');
  if (!existsSync(py)) { const v = spawnSync('python3', ['-m', 'venv', venv], { encoding: 'utf8' }); if (v.status !== 0) throw new Error(`venv: ${(v.stderr || '').slice(0, 200)}`); }
  const p = spawnSync(py, ['-m', 'pip', 'install', '-q', ...GHS.pip], { encoding: 'utf8', timeout: 15 * 60e3 });
  if (p.status !== 0 || !ok(py)) throw new Error(`pip install ${GHS.pip.join(' ')}: ${(p.stderr || '').slice(-300)}`);
  return py;
}

export async function runLaender({ OUT, TMP, DATA, log, now }) {
  const t0 = Date.now(), root = path.join(DATA, 'laender');
  const ccs = existsSync(root) ? (await readdir(root)).filter(x => /^[A-Z]{2}$/.test(x) && existsSync(path.join(root, x, 'boundaries', 'index.json'))).sort() : [];
  /** @type {Record<string, { bounds: any, keep: Set<string> }>} */ const land = {}; const items = [];
  for (const cc of ccs) {
    try {
      const bounds = await loadBoundaries(path.join(root, cc)), fleet = await fleetByAgs(path.join(root, cc)).catch(() => []);
      const keep = new Set(fleet.filter(([, n]) => n >= GHS.minFleet).map(([a]) => a)); if (!keep.size) continue;
      land[cc] = { bounds: { ...bounds, features: bounds.features.filter((/** @type {any} */ f) => keep.has(f.properties?.ags)) }, keep };
      for (const f of land[cc].bounds.features) { const b = bboxOf(f.geometry); if (b) items.push({ cc, bb: b }); }
    } catch (e) { log(`Länder-Einwohner ${cc}: ${/** @type {any} */ (e).message} – übersprungen`); }
  }
  if (!items.length) { log('Länder-Einwohner: keine Gemeinden mit Flotte'); return { laender: {} }; }
  const job = path.join(TMP, 'ghs-auftrag.json'), dir = path.join(TMP, 'ghs-aus');
  await writeFile(job, JSON.stringify({ url: process.env.GEO_GHS_URL || GHS.url, items }));
  const py = pythonWithRaster(TMP), r = spawnSync(py, [path.join(HERE, 'ghspop.py'), job, dir], { encoding: 'utf8', timeout: 120 * 60e3, maxBuffer: 64e6 });
  if (r.status !== 0) throw new Error(`ghspop.py: ${(r.stderr || r.stdout || '').slice(-400)}`);
  log((r.stdout || '').trim()); if (r.stderr?.trim()) log(r.stderr.trim().split('\n').slice(-5).join(' · '));
  const done = {};
  for (const [cc, { bounds }] of Object.entries(land)) {
    const csv = path.join(dir, `${cc}.csv`); if (!existsSync(csv)) { log(`Länder-Einwohner ${cc}: keine Zellen`); continue; }
    const acc = P.popAccumulator(P.muniLocator(bounds.features));
    for await (const line of createInterface({ input: createReadStream(csv), crlfDelay: Infinity })) { const [la, lo, ew] = line.split(',').map(Number); if (ew > 0 && Number.isFinite(la) && Number.isFinite(lo)) acc.add({ lat: la, lon: lo, ew }); }
    const res = acc.result(), base = path.join(OUT, 'laender', cc); await mkdir(path.join(base, 'pop'), { recursive: true });
    const byState = {}; for (const f of bounds.features) { const st = bounds.stateOf.get(f.properties.ags); if (st) (byState[st] ??= []).push(f.properties.ags); }
    for (const [st, list] of Object.entries(byState)) {
      const ags = {}; for (const a of list) { const v = res.by.get(a); if (v) ags[a] = P.packAgs(v); }
      await writeFile(path.join(base, 'pop', `${st}.json`), JSON.stringify({ schemaVersion: '1.0', state: st, at: now, attribution: GHS.attribution, license: GHS.license, fields: ['dLat·1e5', 'dLon·1e5', 'Einwohner'], cellFields: ['zelle', 'einwohner'], ags }));
    }
    const sum = P.popSummary(res.by, bounds.features, { maxDev: /** @type {any} */ (0.1) }) // modelliert gegen LAU/Wikidata: ±10 %;
    await writeFile(path.join(base, 'pop', 'index.json'), JSON.stringify({ schemaVersion: '1.1', at: now, source: GHS.url, attribution: GHS.attribution, license: GHS.license, land: cc,
      rows: res.rows, ewInActive: res.ewIn, maxDev: sum.maxDev, n: sum.n, within: sum.within, share: sum.share, worst: sum.worst,
      ags: Object.fromEntries(sum.rows.map(x => [x.ags, [Math.round(x.zensus), x.vg250, Math.round(x.dev * 10000) / 10000, Math.round(x.adj * 10000) / 10000]])), agsFields: ['ghs', 'grenzen', 'abweichung', 'abweichungLandBereinigt'] }));
    const ixf = path.join(base, 'index.json'), old = existsSync(ixf) ? JSON.parse(await readFile(ixf, 'utf8')) : {};
    await writeFile(ixf, JSON.stringify({ schemaVersion: '1.0', ...old, land: cc, at: now, parts: { ...(old.parts || {}), pop: { at: now, ok: true, gemeinden: res.by.size } } }, null, 1));
    done[cc] = res.by.size;
    log(`Länder-Einwohner ${cc}: ${res.by.size} Gemeinden, ${Math.round(res.ewIn)} Einwohner (GHS-POP), ${sum.within} von ${sum.n} innerhalb ±${sum.maxDev * 100} % zu den Grenzen`);
  }
  log(`Länder-Einwohner: ${Object.keys(done).length} Länder (${Math.round((Date.now() - t0) / 1000)} s)`);
  return { laender: done };
}
