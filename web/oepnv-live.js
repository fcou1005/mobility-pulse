// @ts-check
// Mobility Pulse — Live-Datei des ÖPNV einer Gemeinde (aus web/oepnv.js gelöst, 21.12.2026, Nachtrunde 5): der Reiter ÖPNV
// und die Karte „Meine Verbindungen“ in Meine Stadt holen sie gleich. Häufigerer Abruf (11.12.2026, ÖPNV-5): ein eigener Lauf
// schreibt oepnv/live/ alle 5 Minuten in den Branch oepnv-live (scripts/oepnv-live.mjs). Liegt der Datenstand im Branch data auf
// GitHub, nimmt die Seite je Stadt die neuere Datei; fehlt der Branch, wird er auf dieser Seite nicht mehr gefragt.
import { LAND } from './pulse-zone.js';

const FAST = { off: false };
const fastBase = (/** @type {string} */ D) => (!FAST.off && LAND === 'DE' && /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/data\/$/.test(D) ? D.replace(/\/data\/$/, '/oepnv-live/') : null);
const get = (/** @type {any} */ ctx, /** @type {string} */ url) => ctx.getJson(url, { timeout: 30000 }).then((/** @type {any} */ r) => (r?.ok ? r.json : null)).catch(() => null);
let index = /** @type {Promise<any>|null} */ (null);

/** neuere der beiden Live-Dateien (Branch data, Branch oepnv-live) @param {any} ctx @param {string} D @param {string} ags @param {string} [q] */
export async function loadLive(ctx, D, ags, q = '') {
  const F = fastBase(D), [a, b] = await Promise.all([get(ctx, `${D}oepnv/live/${ags}.json${q}`), F ? get(ctx, `${F}oepnv/live/${ags}.json${q}`) : null]);
  if (F && !b) { index ||= get(ctx, `${F}oepnv/live/index.json`); if (!(await index)) FAST.off = true; }
  return b?.at > (a?.at ?? 0) ? b : a;
}
