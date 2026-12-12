// @ts-check
// Mobility Pulse — Anschluss-Hotspots (12.12.2026, N-5 der Arbeitsliste): An welchen Stationen platzen Umstiege am häufigsten?
// Aus den Halten mit gemeldeter Verspätung seit dem letzten Lauf (abfCollector, lib/pulse-oepnv-linien.js: Linie, Art, Station, geplante Zeit,
// Verspätung): je Station jedes Paar aus einem Halt der Linie A und einem späteren Halt einer anderen Linie B mit geplanter Umstiegszeit
// minPlan–maxPlan Minuten. Geplatzt, wenn nach den gemeldeten Verspätungen weniger als minLeft Minuten bleiben. Je Station abklingend gezählt
// (halfLifeDays) im Zwischenspeicher; veröffentlicht die Stationen mit dem höchsten Anteil geplatzter Paare ab minPairs Paaren.
// Grenze: Ein Halt zählt als Ankunft und als Abfahrt; Fahrtrichtung und Bahnsteig kennt der Strom hier nicht, gemeint ist „an dieser Station
// kommt man oft nicht von A nach B“.
// Tageszeit (12.12.2026, Q-3): geplatzte Umstiege je Drei-Stunden-Band der geplanten Abfahrt von B (Ortszeit des Datenstands), Feld spitze = Stunden
// [von, bis) eines Bands (ab 35 % der geplatzten) oder zweier benachbarter (ab 50 %), [] wenn über den Tag verteilt, null unter 5 geplatzten mit Band.
import { hourOf } from './pulse-track-rules.js';
export const UMS = Object.freeze({ version: 1, minPlan: 2, maxPlan: 10, minLeft: 1, halfLifeDays: 7, minPairs: 30, top: 10, maxKeys: 60000, band: 3, minBurst: 5, oneBand: 0.35, twoBands: 0.5 });
export const UMS_FIELDS = Object.freeze(['station', 'lat', 'lon', 'paare', 'geplatzt', 'anteil', 'linien', 'spitze']);

/**
 * Paare je Station aus den Halten einer Gemeinde: Map Station → [Paare, geplatzt, Map 'A>B' → geplatzt, geplatzt je Band].
 * @param {any[][]} ev [Linie, Art, Station, geplante Zeit ms, Verspätung s] @param {(ms: number) => number} [hour] Ortsstunde
 */
export function pairsOf(ev, hour = hourOf) {
  /** @type {Map<string, any[][]>} */ const by = new Map();
  for (const e of ev || []) { if (!e[2] || e[0] == null || !Number.isFinite(e[3]) || !Number.isFinite(e[4])) continue; let l = by.get(e[2]); if (!l) by.set(e[2], l = []); l.push(e); }
  /** @type {Map<string, [number, number, Map<string, number>, number[]]>} */ const out = new Map(); const nb = 24 / UMS.band;
  for (const [st, l] of by) {
    l.sort((a, b) => a[3] - b[3]); let p = 0, x = 0; const ln = new Map(), bd = new Array(nb).fill(0);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const plan = (l[j][3] - l[i][3]) / 60e3; if (plan > UMS.maxPlan) break; if (plan < UMS.minPlan || l[j][0] === l[i][0]) continue;
      p++; const left = plan + (l[j][4] - l[i][4]) / 60; if (left < UMS.minLeft) { x++; const k = `${l[i][0]}>${l[j][0]}`; ln.set(k, (ln.get(k) || 0) + 1); bd[Math.floor(hour(l[j][3]) / UMS.band) % nb]++; }
    }
    if (p) out.set(st, [p, x, ln, bd]);
  }
  return out;
}

/** leerer Zustand */
export const emptyUms = () => ({ v: UMS.version, at: /** @type {number|null} */ (null), k: /** @type {Record<string, any[]>} */ ({}) });
/**
 * Paare eines Laufs einrechnen (vorher abklingen lassen). add: Map AGS → pairsOf(...). Zustand k['AGS|Station'] = [Paare, geplatzt, { 'A>B': geplatzt },
 * geplatzt je Band (seit Q-3, fehlt in älteren Einträgen bis zum ersten geplatzten Umstieg)].
 * @param {ReturnType<typeof emptyUms>} st @param {Map<string, Map<string, [number, number, Map<string, number>, number[]?]>>} add @param {number} now
 */
export function mergeUms(st, add, now) {
  const f = st.at ? Math.pow(0.5, Math.max(0, now - st.at) / (UMS.halfLifeDays * 864e5)) : 1;
  if (f < 1) for (const [k, v] of Object.entries(st.k)) { v[0] *= f; v[1] *= f; for (const l of Object.keys(v[2])) { v[2][l] *= f; if (v[2][l] < 0.05) delete v[2][l]; } if (v[3]) { for (let b = 0; b < v[3].length; b++) v[3][b] = Math.round(v[3][b] * f * 1000) / 1000; if (!v[3].some((/** @type {number} */ y) => y >= 0.05)) v.length = 3; } if (v[0] < 0.5) delete st.k[k]; }
  let n = 0;
  for (const [ags, m] of add) for (const [stn, [p, x, ln, bd]] of m) { const k = `${ags}|${stn}`, v = (st.k[k] ??= [0, 0, {}]); v[0] += p; v[1] += x; n += p; for (const [l, c] of ln) v[2][l] = (v[2][l] || 0) + c; if (bd?.some(y => y > 0)) { const w = (v[3] ??= new Array(bd.length).fill(0)); bd.forEach((y, b) => { w[b] += y; }); } }
  const keys = Object.keys(st.k); if (keys.length > UMS.maxKeys) keys.sort((a, b) => st.k[a][0] - st.k[b][0]).slice(0, keys.length - UMS.maxKeys).forEach(k => delete st.k[k]);
  BY.delete(st.k); st.at = now; return n;
}

// Schlüssel je Gemeinde einmal je Zustand (sonst liefe jede Gemeinde über alle Stationen, wie bei den Abschnitten bis 12.12.2026)
const BY = new WeakMap();
/** @param {Record<string, any[]>} k */
function byAgs(k) { let m = BY.get(k); if (!m) { m = new Map(); for (const [key, v] of Object.entries(k)) { const i = key.indexOf('|'), g = key.slice(0, i); let l = m.get(g); if (!l) m.set(g, l = []); l.push([key.slice(i + 1), v]); } BY.set(k, m); } return m; }

/**
 * Spitzenzeit aus den geplatzten je Band: [von, bis) in Stunden, [] ohne Spitze, null unter minBurst.
 * @param {number[]|undefined} bd
 */
export function umsPeak(bd) {
  const tot = (bd || []).reduce((a, b) => a + b, 0); if (!bd || tot < UMS.minBurst) return null;
  let b1 = 0; for (let b = 1; b < bd.length; b++) if (bd[b] > bd[b1]) b1 = b;
  if (bd[b1] / tot >= UMS.oneBand) return [b1 * UMS.band, (b1 + 1) * UMS.band];
  let b2 = 0; for (let b = 1; b < bd.length - 1; b++) if (bd[b] + bd[b + 1] > bd[b2] + bd[b2 + 1]) b2 = b;
  return (bd[b2] + bd[b2 + 1]) / tot >= UMS.twoBands ? [b2 * UMS.band, (b2 + 2) * UMS.band] : [];
}

/**
 * Feld anschluss für oepnv/<AGS>.json: { minPairs, minPlan, maxPlan, minLeft, fields, rows, gesamt: [Paare, geplatzt] } oder null.
 * coords: Station → [lat, lon]. linien: die drei Umstiege A>B, die an der Station am häufigsten platzen. spitze: umsPeak (Q-3).
 * @param {ReturnType<typeof emptyUms>} st @param {string} ags @param {Map<string, number[]>} coords
 */
export function umsDoc(st, ags, coords) {
  const rows = []; let P = 0, X = 0;
  for (const [name, v] of byAgs(st.k).get(ags) || []) {
    P += v[0]; X += v[1]; if (v[0] < UMS.minPairs) continue;
    const c = coords.get(name); if (!c) continue;
    rows.push([name, c[0], c[1], Math.round(v[0]), Math.round(v[1] * 10) / 10, Math.round((v[1] / v[0]) * 1000) / 1000, Object.entries(v[2]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l), umsPeak(v[3])]);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => b[5] - a[5] || b[3] - a[3]);
  return { minPairs: UMS.minPairs, minPlan: UMS.minPlan, maxPlan: UMS.maxPlan, minLeft: UMS.minLeft, fields: UMS_FIELDS, rows: rows.slice(0, UMS.top), gesamt: [Math.round(P), Math.round(X)] };
}
