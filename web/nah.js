// @ts-check
// Mobility Pulse — Ortsangabe statt Koordinaten (29.12.2026): nahSpan(lat, lon, ags) schreibt zuerst die Koordinaten und ersetzt sie, sobald namen/<AGS>.json da ist,
// durch die nächste Haltestelle („nahe Charlottenplatz“, ab 250 m mit Entfernung). Die Koordinaten bleiben im Tooltip, ebenso in jeder CSV. Kein fremder Dienst.
import { t } from './i18n.js';
import { CFG } from './app-core.js';
import { getJsonShared } from './app-load.js';

const DOCS = new Map(), MAX_M = 900, NEAR_M = 250; let due = false;
/** nächste Haltestelle [Name, Meter] oder null @param {any[][]|null|undefined} rows @param {number} lat @param {number} lon @returns {[string, number]|null} */
export function nearest(rows, lat, lon) {
  let b = /** @type {any} */ (null), bd = MAX_M / 111200; bd *= bd; const c = Math.cos(lat * Math.PI / 180);
  for (const r of rows || []) { const d = (r[0] - lat) ** 2 + ((r[1] - lon) * c) ** 2; if (d < bd) { bd = d; b = r; } } return b ? [b[2], Math.sqrt(bd) * 111200] : null;
}
const load = (/** @type {string} */ ags) => { if (!DOCS.has(ags)) DOCS.set(ags, getJsonShared(`${CFG.DATA}namen/${ags}.json`, { timeout: 20000 }).then((/** @type {any} */ r) => (r?.ok ? r.json.rows : null)).catch(() => null)); return DOCS.get(ags); };
async function fill() {
  due = false; const els = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-nah]')]);
  for (const ags of new Set(els.map(e => e.dataset.nahAgs || ''))) {
    const rows = await load(ags); if (!rows) continue;
    for (const e of els) { if (e.dataset.nahAgs !== ags || !e.dataset.nah) continue; const [la, lo] = e.dataset.nah.split(',').map(Number), n = nearest(rows, la, lo); if (!n) { e.removeAttribute('data-nah'); continue; }
      e.title = e.textContent || ''; e.textContent = n[1] < NEAR_M ? t('nah.near', { name: n[0] }) : t('nah.dist', { name: n[0], m: Math.round(n[1] / 50) * 50 }); e.removeAttribute('data-nah'); }
  }
}
/** Text der Lage; label = was bis dahin (und ohne Haltestelle in 900 m) dort steht @param {number} lat @param {number} lon @param {string|null|undefined} ags @param {string} [label] */
export function nahSpan(lat, lon, ags, label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`) {
  if (!/^\d{8}$/.test(ags || '')) return `<span>${label}</span>`;
  if (!due) { due = true; setTimeout(fill, 30); } return `<span data-nah="${lat.toFixed(5)},${lon.toFixed(5)}" data-nah-ags="${ags}">${label}</span>`;
}
