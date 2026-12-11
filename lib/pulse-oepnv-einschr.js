// @ts-check
// Mobility Pulse — Angekündigte Einschränkungen (11.12.2026, ÖPNV-6 der Arbeitsliste): „Fährt die S1 nächste Woche wie immer?“
// Aus dem Fahrplan des Zwischenspeichers (lib/pulse-oepnv-plan.js, 14 Tage ab gestern, nur Stationen mit Flotte): Fahrten je Gemeinde, Linie
// und Tag. Ein Tag gilt als eingeschränkt, wenn die Linie höchstens drop × so oft fährt wie üblich (Median der übrigen Tage derselben Art im Fenster:
// Mo–Fr, Sa, So). Tage, an denen in der Gemeinde die meisten Linien weniger fahren (Feiertag, Ende der Fahrplandaten), zählen nicht – dort ist der
// Vergleich nichts wert. Dasselbe bundesweit (einNational, seit dem ersten Live-Lauf 11.12.: heute und an einzelnen Tagen fehlten vielen Linien die
// Fahrten – Ferien, Fahrplanwechsel oder Lücken im Fahrplan): Tage mit mehr als natFactor × so vielen eingeschränkten Linien wie üblich zählen nicht.
// Fernverkehr (ICE/IC, Zugnummern wechseln je Tag) zählt nicht. Linien mit „SEV“ oder „Ersatzverkehr“ im Namen werden mit ihren Tagen genannt.
// Seit dem ersten Lauf mit Feed (11.12.2026 abends): verglichen wird nur innerhalb derselben Fahrplanperiode (Fahrplanwechsel am zweiten Sonntag im
// Dezember und im Juni, fwCuts) – sonst galten am 11.12. in 104 Städten die Tage vor dem Wechsel als eingeschränkt, weil danach mehr fährt. Mit
// Kalender (kindOf, Tagtyp der Sharing-Prognose) zählen Schulferien-Werktage als eigene Art, damit der Ferienfahrplan nicht als Einschränkung gilt.
import { modeClass } from './pulse-oepnv-karte.js';
import { berlinUtc } from './pulse-context.js';

export const EIN = Object.freeze({ minSame: 2, minBase: 8, drop: 0.5, cityDrop: 0.6, cityShare: 0.6, natFactor: 3, natMin: 0.005, maxRows: 40, skipArt: ['fern'], sev: /\b(SEV|Ersatzverkehr|Schienenersatz)/i });
export const EIN_FIELDS = Object.freeze(['linie', 'art', 'tag', 'fahrten', 'ueblich']);
export const SEV_FIELDS = Object.freeze(['linie', 'art', 'von', 'bis', 'fahrten']);
// Tage mit Einschränkung (11.12.2026, ÖPNV-6b): Anteil weniger Fahrten der Gemeinde (Σ fehlende Fahrten eingeschränkter Linien ÷ Σ übliche Fahrten aller
// Linien desselben Tages), die Linien mit den meisten fehlenden Fahrten (höchstens 3) und Fahrten im Ersatzverkehr – für Feed und Sharing-Prognose
// halte (seit 12.12.2026, nur heute und morgen, vom Sammler aus dem Fahrplan ergänzt): [[Name, lat, lon, Abfahrten im Fenster]] der eingeschränkten Linien
export const TAGE_FIELDS = Object.freeze(['tag', 'weniger_anteil', 'linien', 'sev_fahrten', 'halte']);

const DAY = 86400e3, dayStr = (/** @type {string} */ d0, /** @type {number} */ i) => new Date(Date.parse(`${d0}T12:00:00Z`) + i * DAY).toISOString().slice(0, 10);
/** Art des Tages: 0 Mo–Fr, 1 Sa, 2 So @param {string} d */
export const dayKind = (d) => { const w = new Date(berlinUtc(d, 12, 0)).getUTCDay(); return w === 6 ? 1 : w === 0 ? 2 : 0; };
/** Fahrplanwechsel (zweiter Sonntag im Dezember und im Juni) als Tage im Fenster ab day0; Rückgabe Periode je Tag-Index @param {string} day0 @param {number} n */
export function fwPeriods(day0, n) {
  const days = Array.from({ length: n }, (_, i) => dayStr(day0, i)), y0 = +day0.slice(0, 4), cuts = [];
  for (const y of [y0, y0 + 1]) for (const m of [6, 12]) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), d = 1 + ((7 - first) % 7) + 7; cuts.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`); }
  return days.map(d => cuts.filter(c => c <= d).length);
}
const median = (/** @type {number[]} */ a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : 0; };

/**
 * Fahrten je Gemeinde, Linie und Tag aus der Fahrplan-Tabelle: Map AGS → Map 'Linie|Art' → number[days]; je Fahrt einmal je Gemeinde, die sie bedient.
 * @param {any} P Tabelle (planView(...).P) @param {(q: number) => string | undefined} agsOf
 */
export function planDayCounts(P, agsOf) {
  /** @type {Map<string, Map<string, number[]>>} */ const out = new Map(); const seen = new Set();
  for (let t = 0; t < P.trips; t++) {
    const r = P.routes[P.tRoute[t]]; if (!r || !r[0]) continue; const k = `${r[0]}|${modeClass(r[1], r[0])}`, mask = P.svc[P.tSvc[t]]; if (!mask) continue;
    const p = P.tPat[t]; seen.clear();
    for (let i = P.pOff[p]; i < P.pOff[p + 1]; i++) {
      const g = agsOf(P.pQ[i]); if (!g || seen.has(g)) continue; seen.add(g);
      let m = out.get(g); if (!m) out.set(g, m = new Map()); let a = m.get(k); if (!a) m.set(k, a = new Array(P.days).fill(0));
      for (let d = 0; d < P.days; d++) if ((mask >> d) & 1) a[d]++;
    }
  }
  return out;
}

/**
 * Halte der eingeschränkten Linien (12.12.2026, N-2 Einschränkungs-Ziele der Disposition): je Gemeinde die Stationen mit den meisten Abfahrten der
 * gewünschten Linien im Fenster (gleicher Name = eine Station), höchstens max. want: Map AGS → Set Linienschlüssel (wie planDayCounts).
 * Rückgabe Map AGS → [[Name, lat, lon, Abfahrten]].
 * @param {any} P @param {any} ix @param {Map<string, Set<string>>} want
 */
export function einStops(P, ix, want, max = 5) {
  /** @type {Map<string, Map<string, number[]>>} */ const by = new Map(); if (!want.size) return new Map();
  for (let t = 0; t < P.trips; t++) {
    const r = P.routes[P.tRoute[t]]; if (!r || !r[0]) continue; const k = `${r[0]}|${modeClass(r[1], r[0])}`, mask = P.svc[P.tSvc[t]]; if (!mask) continue;
    let nd = 0; for (let d = 0; d < P.days; d++) nd += (mask >> d) & 1;
    const p = P.tPat[t];
    for (let i = P.pOff[p]; i < P.pOff[p + 1] - 1; i++) {
      const q = P.pQ[i], g = ix.ags[ix.st.a[q]]; if (!g || !want.get(g)?.has(k)) continue;
      const nm = ix.st.name[q]; let G = by.get(g); if (!G) by.set(g, G = new Map()); let x = G.get(nm); if (!x) G.set(nm, x = [ix.st.lat[q], ix.st.lon[q], 0]); x[2] += nd;
    }
  }
  return new Map([...by].map(([g, G]) => [g, [...G].sort((a, b) => b[1][2] - a[1][2]).slice(0, max).map(([nm, x]) => [nm, Math.round(x[0] * 1e5) / 1e5, Math.round(x[1] * 1e5) / 1e5, x[2]])]));
}

/** Tage (Index im Fenster), an denen bundesweit ungewöhnlich viele Linien eingeschränkt wären (Ferien, Fahrplanwechsel, Datenlücke) @param {Map<string, Map<string, number[]>>} all @param {string} day0 */
export function einNational(all, day0) {
  let n = 0, kind = /** @type {number[]} */ ([]), elig = /** @type {number[]} */ ([]), flag = /** @type {number[]} */ ([]);
  for (const lines of all.values()) for (const [k, a] of lines) {
    if (EIN.sev.test(k) || EIN.skipArt.includes(k.split('|')[1])) continue;
    if (!n) { n = a.length; const per = fwPeriods(day0, n); kind = Array.from({ length: n }, (_, i) => dayKind(dayStr(day0, i)) * 10 + per[i]); elig = new Array(n).fill(0); flag = new Array(n).fill(0); }
    for (let d = 0; d < n; d++) { const o = a.filter((_, i) => i !== d && kind[i] === kind[d]); if (!o.length) continue; const base = median(o); if (base < EIN.minBase) continue; elig[d]++; if (a[d] <= EIN.drop * base) flag[d]++; }
  }
  const share = flag.map((f, d) => (elig[d] ? f / elig[d] : 0)), m = median(share);
  return new Set(share.map((x, d) => (x > Math.max(EIN.natMin, EIN.natFactor * m) ? d : -1)).filter(d => d >= 0));
}

/**
 * Feld einschraenkungen für oepnv/<AGS>.json: { von, bis, fields, rows: [Linie, Art, Tag, Fahrten, üblich], sevFields, sev: [Linie, Art, von, bis,
 * Fahrten], skipped: [Tage ohne Vergleich], tageFields, tage: [Tag, Anteil weniger Fahrten, Linien, Fahrten im Ersatzverkehr] (nur Tage mit Einschränkung
 * oder Ersatzverkehr) } oder null ohne Fahrplan. Nur Tage ab heute. natSkip: Tage (Index) ohne Vergleich bundesweit (einNational).
 * @param {Map<string, number[]>|undefined} lines @param {string} day0 @param {string} today @param {Set<number>} [natSkip]
 * @param {(day: string) => string|number} [kindOf] Art des Tages (Vorgabe Mo–Fr/Sa/So; mit Kalender Tagtyp W/F/S/H der Gemeinde)
 */
export function einschraenkungen(lines, day0, today, natSkip = /** @type {Set<number>} */ (new Set()), kindOf = dayKind) {
  if (!lines?.size) return null; const n = [...lines.values()][0].length, days = Array.from({ length: n }, (_, i) => dayStr(day0, i)), per = fwPeriods(day0, n), kind = days.map((d, i) => `${kindOf(d)}|${per[i]}`);
  // Tage, an denen die meisten (häufigen) Linien deutlich weniger fahren: Feiertag oder Ende der Daten
  const big = [...lines.entries()].filter(([k, a]) => !EIN.sev.test(k) && median(a) >= EIN.minBase), skip = new Set(natSkip);
  for (let d = 0; d < n; d++) { if (!big.length) break; const low = big.filter(([, a]) => a[d] <= EIN.cityDrop * median(a.filter((_, i) => i !== d && kind[i] === kind[d]))).length; if (low >= EIN.cityShare * big.length) skip.add(d); }
  const rows = [], sev = [], tot = new Array(n).fill(0), lost = new Array(n).fill(0), sevD = new Array(n).fill(0), worst = /** @type {Array<Array<[string, number]>>} */ (Array.from({ length: n }, () => []));
  for (const [k, a] of lines) {
    const [linie, art] = k.split('|');
    if (EIN.skipArt.includes(art)) continue;
    if (EIN.sev.test(linie)) { const on = a.map((x, d) => (x > 0 && days[d] >= today ? d : -1)).filter(d => d >= 0); for (const d of on) sevD[d] += a[d]; if (on.length) sev.push([linie, art, days[on[0]], days[on.at(-1) ?? on[0]], on.reduce((s, d) => s + a[d], 0)]); continue; }
    for (let d = 0; d < n; d++) {
      if (days[d] < today || skip.has(d)) continue;
      const same = a.filter((_, i) => i !== d && kind[i] === kind[d] && !skip.has(i)); if (same.length < EIN.minSame) continue; const base = median(same); tot[d] += base; // ein einzelner Vergleichstag (11.12. nur gegen 10.12.) meldete Fr gegen Do
      if (base >= EIN.minBase && a[d] <= EIN.drop * base) { rows.push([linie, art, days[d], a[d], Math.round(base)]); lost[d] += base - a[d]; worst[d].push([linie, base - a[d]]); }
    }
  }
  rows.sort((x, y) => String(x[2]).localeCompare(String(y[2])) || (+y[4] - +y[3]) - (+x[4] - +x[3]));
  const tage = []; for (let d = 0; d < n; d++) if (days[d] >= today && !skip.has(d) && (lost[d] > 0 || sevD[d] > 0)) tage.push([days[d], tot[d] > 0 ? Math.round((lost[d] / tot[d]) * 1000) / 1000 : 0, worst[d].sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]), sevD[d]]);
  return { von: days.find(d => d >= today) ?? null, bis: days.at(-1), fields: EIN_FIELDS, rows: rows.slice(0, EIN.maxRows), more: Math.max(0, rows.length - EIN.maxRows), sevFields: SEV_FIELDS, sev, skipped: [...skip].map(d => days[d]).filter(d => d >= today), tageFields: TAGE_FIELDS, tage };
}
