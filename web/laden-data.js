// @ts-check
// Mobility Pulse — Dateien des Energie-Sammlers (28.12.2026): Ladestationen und Tankstellen liegen je Land im eigenen Branch energie-de bzw. energie-fr
// (scripts/energie.mjs). Ist dessen Stand älter als der im Branch data oder fehlt der Branch, gilt der bisherige Ort.
import { LAND } from './pulse-zone.js';

/** Länder mit Ladestationen */
export const ENERGIE_LANDS = Object.freeze(['DE', 'FR']);
const RAW = /^(https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+)\/data\/(?:laender\/[A-Z]{2}\/)?$/, cache = new Map();
let base = /** @type {Promise<string>|null} */ (null);
const get = (/** @type {any} */ ctx, /** @type {string} */ url) => ctx.getJson(url, { timeout: 30000 }).then((/** @type {any} */ r) => (r?.ok ? r.json : null)).catch(() => null);
const baseOf = (/** @type {any} */ ctx) => (base ||= (async () => {
  const D = ctx.CFG.DATA, m = RAW.exec(D); if (!m || !ENERGIE_LANDS.includes(LAND)) return D;
  const E = `${m[1]}/energie-${LAND.toLowerCase()}/`, s = await get(ctx, `${E}stand.json`);
  return s?.at && (LAND !== 'DE' || Date.now() - s.at < 6 * 3600e3) ? E : D;
})());
/** Datei relativ zum Energie-Stand, 10 Minuten gemerkt; null, wenn sie fehlt @param {any} ctx @param {string} f z. B. laden/lage.json */
export function loadEnergie(ctx, f) {
  if (!cache.has(f)) { cache.set(f, baseOf(ctx).then(b => get(ctx, b + f))); setTimeout(() => { cache.delete(f); base = null; }, 10 * 60e3); }
  return cache.get(f);
}
