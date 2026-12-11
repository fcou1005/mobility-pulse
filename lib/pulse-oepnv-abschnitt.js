// @ts-check
// Mobility Pulse — Wo entsteht Verspätung (11.12.2026, ÖPNV-4 der Arbeitsliste): Abschnitte zwischen zwei aufeinanderfolgenden Halten einer
// Linie, auf denen die gemeldete Verspätung wächst – Kandidaten für Busspuren und Vorrangschaltungen. Gezählt aus dem Echtzeit-Strom wie die
// Ankunfts-Prognose (Halte vor jetzt mit Verspätung, Zielhalt seit dem letzten Lauf), je Gemeinde des ersten Halts, Linie und Tageszeit-Band
// (BANDS), Halbwertszeit 7 Tage. Schlüssel über die Kennung der Station (bleibt beim Neubau des Index gleich).
// Grenze: Wo der Strom die Verspätung nur selten neu meldet, landet ein Zuwachs gesammelt auf dem Abschnitt der nächsten Meldung.
import { modeClass } from './pulse-oepnv-karte.js';
import { BANDS, hourOf } from './pulse-track-rules.js';

export const ABS = Object.freeze({ version: 1, halfLifeDays: 7, maxGapMin: 20, minN: 15, minMean: 0.3, top: 10, maxKeys: 120000 });
export const ABS_FIELDS = Object.freeze(['linie', 'art', 'von', 'nach', 'latVon', 'lonVon', 'latNach', 'lonNach', 'fahrten', 'zuwachs_min', 'summe_min']);
const NB = BANDS.length, bandOf = (/** @type {number} */ ms) => { const h = hourOf(ms); return BANDS.findIndex(b => h >= b.from && h < b.to); };
const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10, r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;

/**
 * Sammler (Phase oepnv, onTrip): Map 'AGS|Linie|Art|Station von|Station nach' → number[2 × Bänder] (je Band Anzahl, Summe der Änderung in Minuten).
 * @param {Map<string, number>} stLookup @param {any} ix @param {{ routeOf?: ((id: string) => any[]|null)|null, from: number, to: number }} o
 */
export function segCollector(stLookup, ix, { routeOf = null, from, to }) {
  /** @type {Map<string, number[]>} */ const out = new Map();
  return {
    onTrip(/** @type {string | null} */ id, /** @type {string | null} */ routeId, /** @type {boolean} */ canceled, /** @type {any[]} */ stu) {
      if (canceled) return; const r = (routeId != null ? ix.routes?.[routeId] : null) || (routeOf && id != null ? routeOf(id) : null); if (!r || !r[0]) return;
      const art = modeClass(r[1], r[0]), pts = /** @type {Array<[number, number, number]>} */ ([]);
      for (const s of stu) { if (s.tt == null || s.tt >= to || s.stop == null || s.delay == null || s.sr === 1) continue; const q = stLookup.get(s.stop); if (q != null) pts.push([s.tt, s.delay, q]); }
      pts.sort((a, b) => a[0] - b[0]);
      for (let j = 1; j < pts.length; j++) {
        const [tj, dj, qj] = pts[j], [ti, di, qi] = pts[j - 1]; if (tj < from || qi === qj || tj - ti > ABS.maxGapMin * 60e3) continue;
        const k = `${ix.ags[ix.st.a[qi]]}|${r[0]}|${art}|${ix.st.id[qi]}|${ix.st.id[qj]}`, b = bandOf(tj); let a = out.get(k); if (!a) out.set(k, a = new Array(2 * NB).fill(0));
        a[2 * b]++; a[2 * b + 1] += (dj - di) / 60;
      }
    },
    result: () => out,
  };
}

export const emptySeg = () => ({ v: ABS.version, at: /** @type {number|null} */ (null), k: /** @type {Record<string, number[]>} */ ({}) });

/** Abklingen, addieren, kleine und überzählige Schlüssel streichen; Rückgabe Zahl der neuen Abschnitts-Fahrten @param {ReturnType<typeof emptySeg>} st @param {Map<string, number[]>} add @param {number} now */
export function mergeSeg(st, add, now) {
  const f = st.at != null ? 0.5 ** (Math.max(0, now - st.at) / (ABS.halfLifeDays * 86400e3)) : 1; let n = 0;
  for (const [k, a] of Object.entries(st.k)) { let tot = 0; for (let i = 0; i < a.length; i++) { a[i] = r3(a[i] * f); if (i % 2 === 0) tot += a[i]; } if (tot < 0.5) delete st.k[k]; }
  for (const [k, a] of add) { const s = (st.k[k] ??= new Array(2 * NB).fill(0)); for (let i = 0; i < a.length; i++) { s[i] = r3(s[i] + a[i]); if (i % 2 === 0) n += a[i]; } }
  const keys = Object.keys(st.k); if (keys.length > ABS.maxKeys) { const tot = (/** @type {number[]} */ a) => a.reduce((s, x, i) => s + (i % 2 ? 0 : x), 0); keys.sort((x, y) => tot(st.k[x]) - tot(st.k[y])); for (const k of keys.slice(0, keys.length - ABS.maxKeys)) delete st.k[k]; }
  BY.delete(st.k); st.at = now; return n;
}

// Schlüssel je Gemeinde einmal je Zustand (12.12.2026, N-11): vorher lief jede der rund 1.300 Gemeinden über alle 120.000 Abschnitte
const BY = new WeakMap();
/** @param {Record<string, number[]>} k */
function byAgs(k) { let m = BY.get(k); if (!m) { m = new Map(); for (const [key, v] of Object.entries(k)) { const g = key.slice(0, key.indexOf('|')); let l = m.get(g); if (!l) m.set(g, l = []); l.push([key, v]); } BY.set(k, m); } return m; }
/**
 * Feld abschnitte für oepnv/<AGS>.json: { fields, bands: [[Zeilen je Band]], tag: [Zeilen über den Tag] } oder null. Zeile: ABS_FIELDS, nach der
 * Summe des Zuwachses (Minuten, abklingend) – wo am meisten Verspätung zusammenkommt; nur Abschnitte ab minN Fahrten und minMean Minuten je Fahrt.
 * @param {ReturnType<typeof emptySeg>} st @param {string} ags @param {{ idx: Map<string, number>, st: any }} S Station: Kennung → Index, ix.st
 */
export function segDoc(st, ags, S) {
  const all = [], bands = Array.from({ length: NB }, () => /** @type {any[]} */ ([]));
  const row = (/** @type {string[]} */ p, /** @type {number} */ n, /** @type {number} */ s) => { const a = S.idx.get(p[3]), b = S.idx.get(p[4]); if (a == null || b == null) return null; return [p[1], p[2], S.st.name[a], S.st.name[b], S.st.lat[a], S.st.lon[a], S.st.lat[b], S.st.lon[b], Math.round(n), r1(s / n), r1(s)]; };
  for (const [k, v] of byAgs(st.k).get(ags) || []) {
    const p = k.split('|'); let n = 0, s = 0;
    for (let b = 0; b < NB; b++) { n += v[2 * b]; s += v[2 * b + 1]; if (v[2 * b] >= ABS.minN && v[2 * b + 1] / v[2 * b] >= ABS.minMean) { const r = row(p, v[2 * b], v[2 * b + 1]); if (r) bands[b].push(r); } }
    if (n >= ABS.minN && s / n >= ABS.minMean) { const r = row(p, n, s); if (r) all.push(r); }
  }
  const top = (/** @type {any[][]} */ l) => l.sort((x, y) => y[10] - x[10]).slice(0, ABS.top);
  return all.length ? { fields: ABS_FIELDS, minN: ABS.minN, tag: top(all), bands: bands.map(top) } : null;
}
