#!/usr/bin/env node
// Eigener Sammler für Ladestationen und Tankstellen (28.12.2026), ein Lauf je Land: MP_LAND=DE|FR DATA_DIR=out node scripts/energie.mjs
// Läuft in .github/workflows/energie.yml (Vorlage scripts/energie-workflow.yml) alle 30 Minuten und veröffentlicht je Land in einen eigenen Branch
// (energie-de, energie-fr); der große Sammler lässt seine Phase „laden“ aus, solange stand.json dort frisch ist. DATA_DIR enthält den letzten Stand.
// Deutschland: OCPDB von MobiData BW (scripts/collect/32-laden.mjs) und das Ladesäulenregister. Tankstellen fehlen hier: Die freie Schnittstelle (Tankerkönig,
// Daten der MTS-K) verbietet Sammelabfragen. Frankreich: IRVE-Basis und Kraftstoffpreise, beide offen.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.ENERGIE ||= '1';
const { LAND, ZONE } = await import('../lib/pulse-zone.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DATA = path.resolve(process.env.DATA_DIR || 'out'), now = +(process.env.ENERGIE_NOW || Date.now());
const UA = 'mobility-pulse/1.0 (+https://github.com/fcou1005/mobility-pulse)', log = (/** @type {any[]} */ ...a) => console.log(`[energie ${LAND}]`, ...a), rd = async (/** @type {string} */ f) => JSON.parse(await readFile(path.join(ROOT, 'data', f), 'utf8'));
const LIC = { DE: 'Belegung: OCPDB von MobiData BW (Betreiber laut laden/lage.json, CC0 und CC BY 4.0). Bestand: Ladesäulenregister der Bundesnetzagentur, CC BY 4.0. Einwohner: © GeoBasis-DE / BKG, dl-de/by-2-0.', FR: 'Ladestationen: Base nationale consolidée IRVE, transport.data.gouv.fr, Licence Ouverte 2.0. Kraftstoffpreise: Prix des carburants en France, data.economie.gouv.fr, Licence Ouverte 2.0. Gemeinden: geo.api.gouv.fr, Licence Ouverte 2.0.' };
let bad = 0;
const step = async (/** @type {string} */ name, /** @type {() => Promise<any>} */ fn) => { const t = Date.now(); try { await fn(); return true; } catch (e) { bad++; log(`${name}: Fehler ${/** @type {Error} */ (e).message}`); return false; } finally { log(`${name}: ${((Date.now() - t) / 1000).toFixed(0)} s`); } };

if (!Object.hasOwn(LIC, LAND)) { log('Land ohne Energie-Daten'); process.exit(2); }
const dir = path.join(DATA, 'laden'); await mkdir(dir, { recursive: true });
if (LAND === 'DE') {
  const gem = (await rd('gemeinden-ew.json')).g, routen = (await rd('laderouten.json')).routen, { registerDe } = await import('./energie/register-de.mjs'), { run } = await import('./collect/32-laden.mjs');
  await step('Register', () => registerDe({ dir, now, ua: UA, gem, log }));
  await step('Laden', () => run({ DATA, now, log, UA }, { gem, routen }));
} else {
  const { ladenFr } = await import('./energie/laden-fr.mjs'), { tankenFr } = await import('./energie/tanken-fr.mjs');
  await step('Laden', async () => ladenFr({ dir, now, ua: UA, tz: ZONE, log, routen: (await rd('laderouten-FR.json')).routen }));
  await step('Tanken', () => tankenFr({ dir: path.join(DATA, 'tanken'), now, ua: UA, tz: ZONE, seed: path.join(ROOT, 'data', 'tanken-FR-verlauf.json'), log }));
}
let at = 0; try { at = JSON.parse(await readFile(path.join(dir, 'lage.json'), 'utf8')).at; } catch { at = 0; }
await writeFile(path.join(DATA, 'stand.json'), JSON.stringify({ at, lauf: now, land: LAND }));
await writeFile(path.join(DATA, 'LIZENZ.md'), `# Ladestationen und Tankstellen, ${LAND} (Mobility Pulse)\n\nAlle 30 Minuten neu berechnet (scripts/energie.mjs).\n\n${/** @type {any} */ (LIC)[LAND]}\n`);
if (bad && !at) process.exit(1);
