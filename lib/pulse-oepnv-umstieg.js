// @ts-check
// Mobility Pulse — Anschluss-Hotspots (12.12.2026, N-5 der Arbeitsliste): An welchen Stationen platzen Umstiege am häufigsten?
// Aus den Halten mit gemeldeter Verspätung seit dem letzten Lauf (abfCollector, lib/pulse-oepnv-linien.js: Linie, Art, Station, geplante Zeit,
// Verspätung): je Station jedes Paar aus einem Halt der Linie A und einem späteren Halt einer anderen Linie B mit geplanter Umstiegszeit
// minPlan–maxPlan Minuten. Geplatzt, wenn nach den gemeldeten Verspätungen weniger als minLeft Minuten bleiben. Je Station abklingend gezählt
// (halfLifeDays) im Zwischenspeicher; veröffentlicht die Stationen mit dem höchsten Anteil geplatzter Paare ab minPairs Paaren.
// Grenze: Ein Halt zählt als Ankunft und als Abfahrt; Fahrtrichtung und Bahnsteig kennt der Strom hier nicht, gemeint ist „an dieser Station
// kommt man oft nicht von A nach B“.
export const UMS = Object.freeze({ version: 1, minPlan: 2, maxPlan: 10, minLeft: 1, halfLifeDays: 7, minPairs: 30, top: 10, maxKeys: 60000 });
export const UMS_FIELDS = Object.freeze(['station', 'lat', 'lon', 'paare', 'geplatzt', 'anteil', 'linien']);

/**
 * Paare je Station aus den Halten einer Gemeinde: Map Station → [Paare, geplatzt, Map 'A>B' → geplatzt].
 * @param {any[][]} ev [Linie, Art, Station, geplante Zeit ms, Verspätung s]
 */
export function pairsOf(ev) {
  /** @type {Map<string, any[][]>} */ const by = new Map();
  for (const e of ev || []) { if (!e[2] || e[0] == null || !Number.isFinite(e[3]) || !Number.isFinite(e[4])) continue; let l = by.get(e[2]); if (!l) by.set(e[2], l = []); l.push(e); }
  /** @type {Map<string, [number, number, Map<string, number>]>} */ const out = new Map();
  for (const [st, l] of by) {
    l.sort((a, b) => a[3] - b[3]); let p = 0, x = 0; const ln = new Map();
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const plan = (l[j][3] - l[i][3]) / 60e3; if (plan > UMS.maxPlan) break; if (plan < UMS.minPlan || l[j][0] === l[i][0]) continue;
      p++; const left = plan + (l[j][4] - l[i][4]) / 60; if (left < UMS.minLeft) { x++; const k = `${l[i][0]}>${l[j][0]}`; ln.set(k, (ln.get(k) || 0) + 1); }
    }
    if (p) out.set(st, [p, x, ln]);
  }
  return out;
}

/** leerer Zustand */
export const emptyUms = () => ({ v: UMS.version, at: /** @type {number|null} */ (null), k: /** @type {Record<string, any[]>} */ ({}) });
/**
 * Paare eines Laufs einrechnen (vorher abklingen lassen). add: Map AGS → pairsOf(...). Zustand k['AGS|Station'] = [Paare, geplatzt, { 'A>B': geplatzt }].
 * @param {ReturnType<typeof emptyUms>} st @param {Map<string, Map<string, [number, number, Map<string, number>]>>} add @param {number} now
 */
export function mergeUms(st, add, now) {
  const f = st.at ? Math.pow(0.5, Math.max(0, now - st.at) / (UMS.halfLifeDays * 864e5)) : 1;
  if (f < 1) for (const [k, v] of Object.entries(st.k)) { v[0] *= f; v[1] *= f; for (const l of Object.keys(v[2])) { v[2][l] *= f; if (v[2][l] < 0.05) delete v[2][l]; } if (v[0] < 0.5) delete st.k[k]; }
  let n = 0;
  for (const [ags, m] of add) for (const [stn, [p, x, ln]] of m) { const k = `${ags}|${stn}`, v = (st.k[k] ??= [0, 0, {}]); v[0] += p; v[1] += x; n += p; for (const [l, c] of ln) v[2][l] = (v[2][l] || 0) + c; }
  const keys = Object.keys(st.k); if (keys.length > UMS.maxKeys) keys.sort((a, b) => st.k[a][0] - st.k[b][0]).slice(0, keys.length - UMS.maxKeys).forEach(k => delete st.k[k]);
  BY.delete(st.k); st.at = now; return n;
}

// Schlüssel je Gemeinde einmal je Zustand (sonst liefe jede Gemeinde über alle Stationen, wie bei den Abschnitten bis 12.12.2026)
const BY = new WeakMap();
/** @param {Record<string, any[]>} k */
function byAgs(k) { let m = BY.get(k); if (!m) { m = new Map(); for (const [key, v] of Object.entries(k)) { const i = key.indexOf('|'), g = key.slice(0, i); let l = m.get(g); if (!l) m.set(g, l = []); l.push([key.slice(i + 1), v]); } BY.set(k, m); } return m; }

/**
 * Feld anschluss für oepnv/<AGS>.json: { minPairs, minPlan, maxPlan, minLeft, fields, rows, gesamt: [Paare, geplatzt] } oder null.
 * coords: Station → [lat, lon]. linien: die drei Umstiege A>B, die an der Station am häufigsten platzen.
 * @param {ReturnType<typeof emptyUms>} st @param {string} ags @param {Map<string, number[]>} coords
 */
export function umsDoc(st, ags, coords) {
  const rows = []; let P = 0, X = 0;
  for (const [name, v] of byAgs(st.k).get(ags) || []) {
    P += v[0]; X += v[1]; if (v[0] < UMS.minPairs) continue;
    const c = coords.get(name); if (!c) continue;
    rows.push([name, c[0], c[1], Math.round(v[0]), Math.round(v[1] * 10) / 10, Math.round((v[1] / v[0]) * 1000) / 1000, Object.entries(v[2]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l)]);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => b[5] - a[5] || b[3] - a[3]);
  return { minPairs: UMS.minPairs, minPlan: UMS.minPlan, maxPlan: UMS.maxPlan, minLeft: UMS.minLeft, fields: UMS_FIELDS, rows: rows.slice(0, UMS.top), gesamt: [Math.round(P), Math.round(X)] };
}
