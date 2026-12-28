// @ts-check
// Mobility Pulse — Ladestationen in Frankreich (28.12.2026, LD-5): Base nationale consolidée IRVE von transport.data.gouv.fr (Licence Ouverte 2.0), statisch
// (184.000 Ladepunkte) und dynamisch (Stand je Ladepunkt), in dieselben Formen wie die OCPDB übersetzt (lib/pulse-laden.js, lib/pulse-laden-orte.js).
import { hashStr } from './pulse-core-base.js';
import { LADEN } from './pulse-laden.js';

/** Alter, ab dem eine Meldung nicht mehr zählt: „belegt“ nach 2 Tagen, „frei“ nach 30 (manche Betreiber melden nur Änderungen) */
export const IRVE = Object.freeze({ busyMaxMs: 48 * 3600e3, freeMaxMs: 30 * 86400e3 });
const norm = (/** @type {unknown} */ s) => String(s ?? '').replace(/\*/g, '').trim().toUpperCase(), clean = (/** @type {unknown} */ s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** CSV zeilenweise als Objekte lesen (Anführungszeichen, Zeilenumbrüche in Feldern) @param {string} text @param {string} [sep] @returns {Generator<Record<string, string>>} */
export function* csvRows(text, sep = ',') {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, head = /** @type {string[]|null} */ (null);
  while (i < text.length) {
    const row = /** @type {string[]} */ ([]); let end = false;
    while (!end) {
      let v = '';
      if (text[i] === '"') { i++; for (;;) { const q = text.indexOf('"', i); if (q < 0) { v += text.slice(i); i = text.length; break; } v += text.slice(i, q); if (text[q + 1] === '"') { v += '"'; i = q + 2; } else { i = q + 1; break; } } }
      let j = i; while (j < text.length && text[j] !== sep && text[j] !== '\n') j++;
      v += text.slice(i, j).replace(/\r$/, ''); row.push(v); end = j >= text.length || text[j] === '\n'; i = j + 1;
    }
    if (!head) { head = row; continue; }
    if (row.length === 1 && !row[0]) continue;
    const h = head; yield Object.fromEntries(h.map((k, n) => [k, row[n] ?? '']));
  }
}
/** Gemeinde: Arrondissements von Paris, Lyon und Marseille zählen zur Stadt @param {string} insee */
export const communeOf = (insee) => { const s = clean(insee).toUpperCase().padStart(5, '0'); if (s === '00000' || !/^(\d{5}|2[AB]\d{3})$/.test(s)) return null; return /^751\d\d$/.test(s) ? '75056' : /^6938\d$/.test(s) ? '69123' : /^132\d\d$/.test(s) ? '13055' : s; };
/** Klasse aus der statischen Zeile: Combo oder CHAdeMO = DC @param {any} r */
export function classOfIrve(r) { const kw = powerOf(r), dc = r.prise_type_combo_ccs === 'true' || r.prise_type_chademo === 'true'; return dc && kw >= LADEN.hpcKw ? 'hpc' : dc && kw > 22 ? 'dc' : 'ac'; }
/** Leistung in kW; manche Dateien melden Watt @param {any} r */
export const powerOf = (r) => { const v = +String(r.puissance_nominale || 0).replace(',', '.') || 0; return v > 1000 ? v / 1000 : v; };

const plain = (/** @type {string} */ s) => ` ${String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ').replace(/\b(SAINTE?|STE?)\b/g, 'ST').trim()} `;
/**
 * Gemeinde ohne INSEE-Code (28.12.2026: 49.000 von 184.000 Ladepunkten): unter den Gemeinden im Umkreis die mit dem längsten Namen, der am Ende der Adresse
 * steht, sonst die nächste (größere zählen als näher). @param {Record<string, any[]>} gem [Name, Einwohner, 0, Breite, Länge]
 */
export function communeByPlace(gem) {
  const G = new Map(), N = new Map(); for (const [a, g] of Object.entries(gem)) { const k = `${Math.floor(g[3] * 5)}|${Math.floor(g[4] * 5)}`; if (!G.has(k)) G.set(k, []); G.get(k).push(a); N.set(a, plain(g[0])); }
  return (/** @type {string} */ adr, /** @type {number} */ la, /** @type {number} */ lo) => {
    const t = plain(adr), c = Math.cos(la * Math.PI / 180); let hit = null, len = 0, near = null, nd = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const a of G.get(`${Math.floor(la * 5) + i}|${Math.floor(lo * 5) + j}`) || []) {
      const g = gem[a], d = Math.hypot(g[3] - la, (g[4] - lo) * c) * 111.2, n = N.get(a); if (d > 20) continue;
      if (n.length > len && n.length > 4 && t.endsWith(n)) { hit = a; len = n.length; }
      const w = d / (1 + Math.sqrt(g[1]) / 100); if (w < nd) { nd = w; near = a; }
    }
    return hit || near;
  };
}

/**
 * Statische Basis → Stamm (nur Ladepunkte mit Echtzeit, live) und Register (alle, zu Standorten zusammengefasst).
 * @param {Iterable<any>} rows @param {Set<string>|null} live normierte Kennungen mit Echtzeit @param {(adr: string, la: number, lo: number) => string|null} [find] Gemeinde ohne INSEE-Code
 * @returns {{ evse: Record<string, import('./pulse-laden.js').Entry>, s: Record<string, any[]>, o: Record<string, string>, register: any[][] }}
 */
export function irveStamm(rows, live, find) {
  const evse = /** @type {any} */ ({}), s = /** @type {any} */ ({}), o = /** @type {any} */ ({}), R = new Map(), seen = new Set();
  for (const r of rows) {
    const k = norm(r.id_pdc_itinerance), lon = +r.consolidated_longitude, lat = +r.consolidated_latitude; if (!k || seen.has(k) || !lon || !lat) continue;
    const ags = communeOf(r.code_insee_commune) || (find ? find(r.adresse_station || '', lat, lon) : null); if (!ags) continue; seen.add(k);
    const cls = classOfIrve(r), la = Math.round(lat * 1e5) / 1e5, lo = Math.round(lon * 1e5) / 1e5, op = clean(r.nom_enseigne) || clean(r.nom_operateur), id = hashStr(clean(r.id_station_itinerance) || `${la}|${lo}|${op}`), name = clean(r.nom_station) || clean(r.adresse_station);
    let q = R.get(id); if (!q) R.set(id, q = [la, lo, name, op, ags, 0, 0, 0, 0]); q[cls === 'ac' ? 5 : cls === 'dc' ? 6 : 7]++; q[8] = Math.max(q[8], Math.round(powerOf(r)));
    if (live && !live.has(k)) continue;
    evse[k] = [ags, cls]; o[k] = id; s[id] ||= [la, lo, name, op, ''];
  }
  return { evse, s, o, register: [...R.values()] };
}
/** Dynamische Basis → Einträge wie statusEntries(); veraltete Meldungen gelten als unbekannt @param {Iterable<any>} rows @param {number} now */
export function irveEntries(rows, now) {
  const out = [];
  for (const r of rows) {
    const ref = norm(r.id_pdc_itinerance); if (!ref) continue; const age = now - Date.parse(String(r.horodatage || '').replace(' ', 'T')), occ = r.occupation_pdc;
    let status = r.etat_pdc === 'hors_service' ? 'OUTOFORDER' : r.etat_pdc !== 'en_service' ? 'UNKNOWN' : occ === 'occupe' ? 'CHARGING' : occ === 'reserve' ? 'RESERVED' : occ === 'libre' ? 'AVAILABLE' : 'UNKNOWN';
    if (!(age < (status === 'CHARGING' || status === 'RESERVED' ? IRVE.busyMaxMs : IRVE.freeMaxMs))) status = 'UNKNOWN';
    out.push({ site: '', ref, status });
  }
  return out;
}
