// @ts-check
// Mobility Pulse — Ladesäulenregister der Bundesnetzagentur (28.12.2026): alle gemeldeten öffentlichen Ladepunkte in Deutschland (CC BY 4.0, monatlich), die
// Grundlage für Strecken und Ausbau. Gemeinde aus dem Ortsnamen und der Lage (Prüfung an 6.052 Einrichtungen mit Echtzeit: 97 % gleich).
import { LADEN } from './pulse-laden.js';
import { kmBetween } from './pulse-laden-plan.js';

const nm = (/** @type {string} */ s) => String(s).split(/[,(/]| OT |-OT/)[0].toLowerCase().replace(/[^a-zäöüß]/g, ''), num = (/** @type {unknown} */ s) => +String(s ?? '').replace(',', '.') || 0;
/** Gemeinde-Suche: gleicher Name in der Nähe, sonst Namensanfang, sonst die nächste nach Lage und Fläche @param {Record<string, any[]>} gem [Name, Einwohner, km², Breite, Länge] */
export function communeFinder(gem) {
  const N = new Map(), G = new Map(), cell = (/** @type {number} */ a, /** @type {number} */ b) => `${Math.floor(a * 4)}|${Math.floor(b * 4)}`;
  for (const [a, g] of Object.entries(gem)) { const k = nm(g[0]), c = cell(g[3], g[4]); if (!N.has(k)) N.set(k, []); N.get(k).push(a); if (!G.has(c)) G.set(c, []); G.get(c).push(a); }
  const D = (/** @type {string} */ a, /** @type {number} */ la, /** @type {number} */ lo) => kmBetween(gem[a][3], gem[a][4], la, lo);
  const near = (/** @type {string[]} */ list, /** @type {number} */ la, /** @type {number} */ lo, /** @type {number} */ max, area = false) => { let b = null, bd = Infinity; for (const a of list) { const d = D(a, la, lo), w = area ? d / Math.sqrt(gem[a][2] + 1) : d; if (d < max && w < bd) { bd = w; b = a; } } return b; };
  return (/** @type {string} */ ort, /** @type {number} */ la, /** @type {number} */ lo) => {
    const k = nm(ort), hit = near(N.get(k) || [], la, lo, 45); if (hit) return hit;
    const p = Math.floor(la * 4), q = Math.floor(lo * 4), around = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) around.push(...(G.get(`${p + i}|${q + j}`) || []));
    const like = k.length > 4 ? around.filter(a => { const x = nm(gem[a][0]); return x.length > 4 && (x.startsWith(k) || k.startsWith(x)); }) : [];
    return near(like, la, lo, 15) || near(around, la, lo, 60, true);
  };
}
/**
 * Register lesen: Standorte [Breite, Länge, Adresse, Betreiber, AGS, ac, dc, hpc, kW] und Zubau je Monat { 'JJJJ-MM': [ac, dc, hpc] }.
 * @param {Iterable<Record<string, string>>} rows csvRows() ab der Kopfzeile @param {(ort: string, la: number, lo: number) => string|null} find
 */
export function registerSites(rows, find) {
  const R = new Map(), zubau = /** @type {Record<string, number[]>} */ ({});
  for (const r of rows) {
    const la = num(r['Breitengrad']), lo = num(r['Längengrad']); if (!(la > 47 && la < 56 && lo > 5 && lo < 16)) continue;
    const op = String(r['Anzeigename (Karte)'] || r['Betreiber'] || '').trim(), k = `${la.toFixed(4)}|${lo.toFixed(4)}|${op.toLowerCase()}`;
    let s = R.get(k); if (!s) R.set(k, s = [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5, `${r['Straße'] || ''} ${r['Hausnummer'] || ''}`.trim(), op, find(r['Ort'] || '', la, lo), 0, 0, 0, 0]);
    const m = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(r['Inbetriebnahmedatum'] || ''), z = m ? (zubau[`${m[3]}-${m[2]}`] ||= [0, 0, 0]) : null;
    for (let i = 1; i <= 6; i++) { const t = r[`Steckertypen${i}`]; if (!t) continue; const kw = Math.max(0, ...String(r[`Nennleistung Stecker${i}`] || '').split(/[;/]/).map(num)), c = /DC|CHAdeMO/i.test(t) ? (kw >= LADEN.hpcKw ? 2 : 1) : 0; s[5 + c]++; s[8] = Math.max(s[8], Math.round(kw)); if (z) z[c]++; }
  }
  return { sites: [...R.values()].filter(s => s[4] && s[5] + s[6] + s[7] > 0), zubau };
}
/** Bestand je Gemeinde [ac, dc, hpc] @param {any[][]} sites */
export function stockOf(sites) { const S = /** @type {Record<string, number[]>} */ ({}); for (const s of sites) { const g = (S[s[4]] ||= [0, 0, 0]); g[0] += s[5]; g[1] += s[6]; g[2] += s[7]; } return S; }
/**
 * Zubau und Ausblick: Monate bis upto (der laufende und der Monat davor fehlen, weil Betreiber später melden), Bestand heute und in 12 Monaten beim Tempo der letzten 12 Monate.
 * @param {Record<string, number[]>} zubau @param {string} stand 'JJJJ-MM' @param {number[]} bestand
 */
export function growth(zubau, stand, bestand) {
  const [y, m] = stand.split('-').map(Number), key = (/** @type {number} */ i) => { const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); };
  const monate = Array.from({ length: 24 }, (_, i) => key(25 - i)), v = monate.map(k => zubau[k] || [0, 0, 0]), sum = (/** @type {number} */ a, /** @type {number} */ b) => [0, 1, 2].map(c => v.slice(a, b).reduce((s, x) => s + x[c], 0));
  const letzte = sum(12, 24), davor = sum(0, 12); return { monate, v, letzte, davor, bestand, in12: bestand.map((b, c) => b + letzte[c]) };
}
