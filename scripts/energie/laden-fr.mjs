// Ladestationen in Frankreich (28.12.2026, LD-5): Base nationale consolidée IRVE von transport.data.gouv.fr (Licence Ouverte 2.0). Stand je Ladepunkt alle
// 30 Minuten (rund 10 MB), die Standorte (rund 130 MB) alle 3 Tage. Danach derselbe Weg wie in Deutschland (laden-stand.mjs).
import path from 'node:path';
import { communeByPlace, csvRows, irveEntries, irveStamm } from '../../lib/pulse-irve.js';
import { publishLaden, readGz, writeGz } from './laden-stand.mjs';
import { getJson, getText } from './quellen.mjs';

const STATIC = 'https://proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique', DYN = 'https://proxy.transport.data.gouv.fr/resource/consolidation-nationale-irve-dynamique', GEO = 'https://geo.api.gouv.fr/communes?fields=nom,code,population,centre&format=json';
const SOURCE = { uid: 'irve_fr', name: 'Base nationale consolidée IRVE', license: 'lov2', by: 'transport.data.gouv.fr' };

/** Gemeinden Frankreichs [Name, Einwohner, 0, Breite, Länge], alle 60 Tage neu */
async function communes(/** @type {string} */ dir, /** @type {number} */ now, /** @type {string} */ ua) {
  const f = path.join(dir, 'communes.json.gz'), old = await readGz(f); if (old && now - old.at < 60 * 86400e3) return old.g;
  try { const g = Object.fromEntries((await getJson(process.env.IRVE_GEO || GEO, { ua })).filter((/** @type {any} */ c) => c.centre?.coordinates).map((/** @type {any} */ c) => [c.code, [c.nom, c.population || 0, 0, c.centre.coordinates[1], c.centre.coordinates[0]]])); await writeGz(f, { at: now, g }); return g; } catch (e) { if (old) return old.g; throw e; }
}
/** @param {{ dir: string, now: number, ua: string, tz: string, log: (s: string) => void, routen: any[] }} o */
export async function ladenFr({ dir, now, ua, tz, log, routen }) {
  const gem = await communes(dir, now, ua), stFile = path.join(dir, 'stamm.json.gz'); let st = await readGz(stFile), changed = false;
  const dyn = [...csvRows(await getText(process.env.IRVE_DYN || DYN, { ua }))], entries = irveEntries(dyn, now); if (entries.length < 1000 && !process.env.IRVE_DYN) throw new Error(`nur ${entries.length} Meldungen`);
  if (!st || now - st.at > 3 * 86400e3) {
    try {
      const { register, ...s } = irveStamm(csvRows(await getText(process.env.IRVE_STATIC || STATIC, { ua, ms: 400000 })), new Set(entries.map(e => e.ref)), communeByPlace(gem));
      st = { at: now, ...s }; changed = true; await writeGz(stFile, st); await writeGz(path.join(dir, 'register.json.gz'), { v: 1, stand: new Date(now).toISOString().slice(0, 10), quelle: 'Base nationale consolidée IRVE, transport.data.gouv.fr, Licence Ouverte 2.0', sites: register });
    } catch (e) { log(`Standorte: ${/** @type {Error} */ (e).message}`); if (!st) throw e; }
  }
  const has = new Set(Object.values(st.evse).map((/** @type {any} */ v) => v[0])), namen = Object.fromEntries(Object.entries(gem).filter(([a, g]) => has.has(a) || g[1] >= 2000).map(([a, g]) => [a, [g[0], g[3], g[4]]]));
  return publishLaden({ dir, st, entries, sources: [SOURCE], done: 1, changed, now, tz, log, gem, routen, namen });
}
