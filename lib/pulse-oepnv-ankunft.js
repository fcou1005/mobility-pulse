// @ts-check
// Mobility Pulse — Ankunfts-Prognose entlang der Fahrt (11.12.2026, ÖPNV-2 der Arbeitsliste): „Wann ist dieser Bus an den nächsten Halten?“
// Der Echtzeit-Strom meldet je Fahrt eine Verspätung und schreibt sie meist unverändert auf alle folgenden Halte fort. Gelernt wird, wie sich die
// Verspätung einer Fahrt tatsächlich weiterentwickelt: je Gemeinde und Verkehrsart, nach Verspätung jetzt (d0-Klassen) und Abstand zum Halt
// (dt-Klassen), als Verteilung der Änderung in Minuten (Klassen edges). Gemessen an Halten, die seit dem letzten Lauf passiert wurden, gegen einen
// früher passierten Halt derselben Fahrt (je Abstandsklasse nur der nächstgelegene, damit lange Fahrten nicht vielfach zählen). Halbwertszeit 7 Tage.
// Selbstprüfung: Median der Änderung gegen „Verspätung bleibt gleich“ (Änderung 0, das zeigt der Strom), mittlerer Fehler in Minuten und Anteil im
// Band p10–p90; immer mit dem Stand vor dem Einrechnen der neuen Paare (ohne Vorgriff).
import { modeClass } from './pulse-oepnv-karte.js';

export const ANK = Object.freeze({ version: 1, d0: [0, 2, 5, 10], dt: [10, 20, 40], edges: [-5, -3, -2, -1, 0, 1, 2, 3, 5, 10], lo: -10, hi: 20, maxDtMin: 70, halfLifeDays: 7, minN: 30, minEval: 200, lateMin: 5 });
export const ANK_FIELDS = Object.freeze(['art', 'verspaetung', 'abstand', 'n', 'mittel', 'p10', 'p50', 'p90', 'quelle']);
const NB = ANK.edges.length + 1;
const binOf = (/** @type {number} */ x, /** @type {readonly number[]} */ cuts, open = false) => { let i = 0; while (i < cuts.length && (open ? x > cuts[i] : x >= cuts[i])) i++; return i; };
/** Klasse der Verspätung jetzt (Minuten): < 0, 0–2, 2–5, 5–10, ≥ 10 @param {number} m */
export const d0Bin = (m) => binOf(m, ANK.d0);
/** Klasse des Abstands (Minuten): < 10, 10–20, 20–40, ≥ 40 @param {number} m */
export const dtBin = (m) => binOf(m, ANK.dt);
/** Klasse der Änderung (Minuten): ≤ −5, (−5, −3], …, (5, 10], > 10 @param {number} m */
export const chBin = (m) => binOf(m, ANK.edges, true);
const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10, r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;

/**
 * Sammler (Phase oepnv, onTrip wie abfCollector): Map AGS des früheren Halts → Map 'art|d0|dt' → Änderungen in Minuten.
 * Nur Halte mit gemeldeter Verspätung vor `to`, Zielhalt in [from, to); ausgefallene Fahrten und Halte zählen nicht.
 * @param {Map<string, number>} stLookup @param {any} ix @param {{ routeOf?: ((id: string) => any[]|null)|null, from: number, to: number }} o
 */
export function ankCollector(stLookup, ix, { routeOf = null, from, to }) {
  /** @type {Map<string, Map<string, number[]>>} */ const out = new Map();
  return {
    onTrip(/** @type {string | null} */ id, /** @type {string | null} */ routeId, /** @type {boolean} */ canceled, /** @type {any[]} */ stu) {
      if (canceled) return; const r = (routeId != null ? ix.routes?.[routeId] : null) || (routeOf && id != null ? routeOf(id) : null); if (!r || !r[0]) return;
      const art = modeClass(r[1], r[0]), pts = /** @type {Array<[number, number, string]>} */ ([]);
      for (const s of stu) { if (s.tt == null || s.tt >= to || s.stop == null || s.delay == null || s.sr === 1) continue; const q = stLookup.get(s.stop); if (q != null) pts.push([s.tt, s.delay, ix.ags[ix.st.a[q]]]); }
      pts.sort((a, b) => a[0] - b[0]);
      for (let j = 1; j < pts.length; j++) {
        if (pts[j][0] < from) continue; const seen = new Set();
        for (let i = j - 1; i >= 0; i--) {
          const dt = (pts[j][0] - pts[i][0]) / 60e3; if (dt <= 0) continue; if (dt > ANK.maxDtMin) break;
          const b = dtBin(dt); if (seen.has(b)) continue; seen.add(b);
          const g = pts[i][2], k = `${art}|${d0Bin(pts[i][1] / 60)}|${b}`; let m = out.get(g); if (!m) out.set(g, m = new Map()); let l = m.get(k); if (!l) m.set(k, l = []); l.push((pts[j][1] - pts[i][1]) / 60);
        }
      }
    },
    result: () => out,
  };
}

export const emptyAnk = () => ({ v: ANK.version, at: /** @type {number|null} */ (null), cells: /** @type {Record<string, Record<string, number[]>>} */ ({}), ev: /** @type {Record<string, number[]>} */ ({}) });

/** Verteilung: { n, mean, p10, p50, p90 } aus [n, Summe, Zähler je Klasse] (linear in der Klasse; offene Ränder bis lo/hi) @param {number[]} a */
export function histStats(a) {
  const n = a[0]; if (!(n > 0)) return null; const lows = [ANK.lo, ...ANK.edges], highs = [...ANK.edges, ANK.hi], tot = a.slice(2).reduce((s, x) => s + x, 0);
  const q = (/** @type {number} */ p) => { let c = 0; for (let i = 0; i < NB; i++) { const x = a[2 + i]; if (c + x >= p * tot && x > 0) return lows[i] + ((p * tot - c) / x) * (highs[i] - lows[i]); c += x; } return ANK.hi; };
  return { n, mean: a[1] / n, p10: q(0.1), p50: q(0.5), p90: q(0.9) };
}
/** Anteil der Änderungen ≥ x Minuten (für „≥ 5 Min. verspätet“) @param {number[]} a @param {number} x */
export function histAbove(a, x) {
  const lows = [ANK.lo, ...ANK.edges], highs = [...ANK.edges, ANK.hi], tot = a.slice(2).reduce((s, v) => s + v, 0); if (!(tot > 0)) return null;
  let s = 0; for (let i = 0; i < NB; i++) { const lo = lows[i], hi = highs[i]; s += x <= lo ? a[2 + i] : x >= hi ? 0 : a[2 + i] * ((hi - x) / (hi - lo)); }
  return s / tot;
}
/** Summe aller Gemeinden je Schlüssel (Rückfall, wenn eine Gemeinde zu wenige Paare hat) @param {ReturnType<typeof emptyAnk>} st */
export function ankNational(st) {
  /** @type {Map<string, number[]>} */ const m = new Map();
  for (const c of Object.values(st.cells)) for (const [k, a] of Object.entries(c)) { let s = m.get(k); if (!s) m.set(k, s = new Array(2 + NB).fill(0)); for (let i = 0; i < a.length; i++) s[i] += a[i]; }
  return m;
}
const cellOf = (/** @type {any} */ st, /** @type {Map<string, number[]>} */ nat, /** @type {string} */ ags, /** @type {string} */ k) => { const a = st.cells[ags]?.[k]; if (a && a[0] >= ANK.minN) return { a, src: 'stadt' }; const b = nat.get(k); return b && b[0] >= ANK.minN ? { a: b, src: 'land' } : null; };

/**
 * Neue Paare einrechnen: vorher prüfen (Stand ohne die neuen Paare), dann alles mit der Halbwertszeit abklingen lassen und addieren.
 * Rückgabe { pairs, checked } @param {ReturnType<typeof emptyAnk>} st @param {Map<string, Map<string, number[]>>} add @param {number} now
 */
export function mergeAnk(st, add, now) {
  const nat = ankNational(st), f = st.at != null ? 0.5 ** (Math.max(0, now - st.at) / (ANK.halfLifeDays * 86400e3)) : 1; let pairs = 0, checked = 0;
  /** @type {Record<string, number[]>} */ const evAdd = {};
  for (const [g, m] of add) for (const [k, l] of m) {
    const c = cellOf(st, nat, g, k), s = c ? histStats(c.a) : null; if (!s) continue; const e = (evAdd[g] ??= [0, 0, 0, 0]);
    for (const x of l) { e[0]++; e[1] += Math.abs(x - s.p50); e[2] += Math.abs(x); if (x >= s.p10 && x <= s.p90) e[3]++; checked++; }
  }
  const decay = (/** @type {number[]} */ a) => { for (let i = 0; i < a.length; i++) a[i] = r3(a[i] * f); };
  for (const g of Object.keys(st.cells)) { const c = st.cells[g]; for (const k of Object.keys(c)) { decay(c[k]); if (c[k][0] < 0.5) delete c[k]; } if (!Object.keys(c).length) delete st.cells[g]; }
  for (const g of Object.keys(st.ev)) { decay(st.ev[g]); if (st.ev[g][0] < 0.5) delete st.ev[g]; }
  for (const [g, m] of add) { const c = (st.cells[g] ??= {}); for (const [k, l] of m) { const a = (c[k] ??= new Array(2 + NB).fill(0)); for (const x of l) { a[0]++; a[1] = r3(a[1] + x); a[2 + chBin(x)]++; pairs++; } } }
  for (const [g, e] of Object.entries(evAdd)) { const a = (st.ev[g] ??= [0, 0, 0, 0]); for (let i = 0; i < 4; i++) a[i] = r3(a[i] + e[i]); }
  st.at = now; return { pairs, checked };
}

/**
 * Feld ankunft für oepnv/<AGS>.json: { fields, d0, dt, edges, rows: [art, d0-Klasse, dt-Klasse, n, mittel, p10, p50, p90, quelle], hist, eval } oder null.
 * hist je Zeile die Klassen-Anteile (für „≥ 5 Min.“ im Browser). arts = Verkehrsarten der Gemeinde (Linienliste).
 * @param {ReturnType<typeof emptyAnk>} st @param {Map<string, number[]>} nat @param {string} ags @param {Iterable<string>} arts
 */
export function ankDoc(st, nat, ags, arts) {
  const rows = [], hist = [];
  for (const art of new Set(arts)) for (let d = 0; d <= ANK.d0.length; d++) for (let b = 0; b <= ANK.dt.length; b++) {
    const c = cellOf(st, nat, ags, `${art}|${d}|${b}`), s = c ? histStats(c.a) : null; if (!c || !s) continue;
    rows.push([art, d, b, Math.round(s.n), r1(s.mean), r1(s.p10), r1(s.p50), r1(s.p90), c.src]); const tot = c.a.slice(2).reduce((x, y) => x + y, 0); hist.push(c.a.slice(2).map(x => r3(x / tot)));
  }
  if (!rows.length) return null;
  const e = st.ev[ags], ev = e && e[0] >= ANK.minEval ? { n: Math.round(e[0]), maeMin: r1(e[1] / e[0]), maeConstMin: r1(e[2] / e[0]), band: r3(e[3] / e[0]), better: e[1] <= 0.98 * e[2] } : null;
  return { fields: ANK_FIELDS, d0: ANK.d0, dt: ANK.dt, edges: ANK.edges, rows, hist, eval: ev };
}

/**
 * Browser: erwartete Verspätung an einem Halt dt Minuten voraus für eine Fahrt mit Verspätung d0 Minuten jetzt.
 * { mid, lo, hi (Verspätung in Minuten am Halt, Median und Band p10–p90), change (Median der Änderung), p (Anteil ≥ 5 Min.), src } oder null.
 * @param {any} doc Feld ankunft @param {string} art @param {number} d0 @param {number} dt
 */
export function arrivalBand(doc, art, d0, dt) {
  if (!doc?.rows || !(dt >= 0)) return null; const d = d0Bin(d0), b = dtBin(dt), i = doc.rows.findIndex((/** @type {any[]} */ r) => r[0] === art && r[1] === d && r[2] === b); if (i < 0) return null;
  const r = doc.rows[i], h = doc.hist?.[i], p = h ? histAbove([1, 0, ...h], ANK.lateMin - d0) : null;
  return { mid: d0 + r[6], lo: d0 + r[5], hi: d0 + r[7], change: r[6], p, src: r[8] };
}
