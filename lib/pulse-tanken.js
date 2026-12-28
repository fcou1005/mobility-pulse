// @ts-check
// Mobility Pulse — Tankstellen in Frankreich (28.12.2026): Preise aller Tankstellen aus dem offenen Echtzeit-Strom des Wirtschaftsministeriums
// (data.economie.gouv.fr, Licence Ouverte 2.0) und eine Preisprognose für 14 Tage. Preise laufen träge: Ein Teil der Tankstellen zieht erst Tage später nach, die
// Bewegung der letzten Tage setzt sich darum gedämpft fort. Rückblick März–Dezember 2026, mittlerer Fehler in Cent gegen „Preis bleibt“: Diesel +3 Tage 1,9
// gegen 2,4, +7 Tage 3,9 gegen 4,9; SP95-E10 +3 Tage 0,95 gegen 1,31, +7 Tage 2,1 gegen 2,8. In Deutschland erlaubt die freie Schnittstelle
// (Tankerkönig) keine Sammelabfragen; deshalb nur Frankreich. Reine Funktionen; Sammler scripts/energie/tanken-fr.mjs, Ansicht web/tanken.js.
export const FUELS = Object.freeze(['gazole', 'e10', 'sp98', 'sp95', 'e85', 'gplc']);
export const TANKEN = Object.freeze({ /** Glättung der Tagesveränderung (Gewicht heute) */ alpha: 1 / 3, /** Dämpfung je Tag */ phi: 0.85, days: 14, /** älter: Preis zählt nicht */ maxAgeMs: 14 * 86400e3, checks: Object.freeze([1, 3, 7, 14]), /** ab dieser Änderung in 3 Tagen ein Rat (€) */ advise: 0.015 });
const r4 = (/** @type {number} */ x) => Math.round(x * 1e4) / 1e4, r3 = (/** @type {number} */ x) => Math.round(x * 1e3) / 1e3;

/** Zeilen des Stroms → Stationen { id, la, lo, name, ort, cp, dep, auto, p: { [Sorte]: [Preis, Zeit] }, aus: [Sorten ohne Kraftstoff] } @param {any[]} rows @param {number} now */
export function stations(rows, now) {
  const out = [];
  for (const r of rows || []) {
    const la = +r.latitude / 1e5, lo = +r.longitude / 1e5; if (!(la > 41 && la < 52 && lo > -6 && lo < 10)) continue;
    const p = /** @type {Record<string, [number, number]>} */ ({}), aus = [];
    for (const f of FUELS) { const v = +r[`${f}_prix`], at = Date.parse(r[`${f}_maj`] || ''); if (r[`${f}_rupture_type`] === 'temporaire') aus.push(f); else if (v > 0.3 && v < 4 && now - at < TANKEN.maxAgeMs) p[f] = [v, at]; }
    if (Object.keys(p).length || aus.length) out.push({ id: String(r.id), la: Math.round(la * 1e5) / 1e5, lo: Math.round(lo * 1e5) / 1e5, name: String(r.adresse || '').trim(), ort: String(r.ville || '').trim(), cp: String(r.cp || ''), dep: String(r.code_departement || ''), dn: String(r.departement || ''), auto: r.pop === 'A', p, aus });
  }
  return out;
}
/** @typedef {{ tag: string, basis: Record<string, Record<string, number>>, jetzt: Record<string, Record<string, number>>, tage: string[], d: Record<string, number[]> }} Verlauf */
/**
 * Verlauf fortschreiben: d[Sorte][Tag] = mittlere Veränderung gegenüber dem Vortag, nur Stationen mit beiden Preisen. Der laufende Tag wird bei jedem Lauf neu gerechnet.
 * @param {Verlauf|null} prev @param {ReturnType<typeof stations>} S @param {string} day 'JJJJ-MM-TT'
 * @returns {Verlauf}
 */
export function advance(prev, S, day) {
  const jetzt = /** @type {Record<string, Record<string, number>>} */ ({}); for (const f of FUELS) jetzt[f] = {}; for (const s of S) for (const [f, x] of Object.entries(s.p)) jetzt[f][s.id] = x[0];
  const v = prev ? { ...prev, tage: [...prev.tage], d: Object.fromEntries(FUELS.map(f => [f, [...(prev.d[f] || [])]])) } : { tag: day, basis: {}, tage: [], d: Object.fromEntries(FUELS.map(f => [f, []])), jetzt };
  if (v.tage.at(-1) !== day) { v.basis = prev?.jetzt || {}; v.tage.push(day); for (const f of FUELS) v.d[f].push(0); }
  for (const f of FUELS) { let s = 0, n = 0; for (const [id, x] of Object.entries(jetzt[f])) { const b = v.basis[f]?.[id]; if (b) { s += x - b; n++; } } v.d[f][v.d[f].length - 1] = n >= 50 ? r4(s / n) : 0; }
  const cut = Math.max(0, v.tage.length - 400); return { tag: day, basis: v.basis, jetzt, tage: v.tage.slice(cut), d: Object.fromEntries(FUELS.map(f => [f, v.d[f].slice(cut)])) };
}
/** erwartete Änderung des Mittelpreises (€) nach 1 … days Tagen aus den Tagesveränderungen bis heute @param {number[]} d @param {number} [end] @param {number} [days] */
export function outlookPrice(d, end = d.length, days = TANKEN.days) {
  let s = 0, w = 0; for (let k = 0; k < 10 && end - 1 - k >= 0; k++) { const g = (1 - TANKEN.alpha) ** k; s += g * d[end - 1 - k]; w += g; }
  const m = w ? s / w : 0, out = []; let c = 0; for (let h = 1; h <= days; h++) { c += m * TANKEN.phi ** h; out.push(r4(c)); } return out;
}
/** Rückblick auf die letzten n Tage: je Horizont Fehler der Prognose, von „Preis bleibt“ und die Spanne, in der 80 % lagen (€) @param {number[]} d @param {number} [n] */
export function hindcast(d, n = 180) {
  const out = /** @type {Record<string, { n: number, mae: number, naiv: number, p80: number }>} */ ({});
  for (const h of TANKEN.checks) { const e = [], a = []; for (let i = Math.max(14, d.length - n); i + h < d.length; i++) { const y = d.slice(i, i + h).reduce((s, x) => s + x, 0); e.push(Math.abs(y - outlookPrice(d, i, h)[h - 1])); a.push(Math.abs(y)); }
    if (e.length < 20) continue; const s = [...e].sort((x, y) => x - y); out[h] = { n: e.length, mae: r4(e.reduce((x, y) => x + y, 0) / e.length), naiv: r4(a.reduce((x, y) => x + y, 0) / a.length), p80: r4(s[Math.floor(0.8 * s.length)]) }; }
  return out;
}
/** Rat für Autofahrer: 'jetzt' (Preis steigt), 'warten' (fällt) oder 'egal' @param {number[]} up */
export const advice = (up) => ((up[2] ?? 0) >= TANKEN.advise ? 'jetzt' : (up[2] ?? 0) <= -TANKEN.advise ? 'warten' : 'egal');
/** Überblick je Sorte: Stationen, Mittel, günstigste und teuerste 10 % @param {ReturnType<typeof stations>} S */
export function priceSummary(S) {
  return Object.fromEntries(FUELS.map(f => { const v = S.map(s => s.p[f]?.[0]).filter(x => x != null).sort((a, b) => a - b), n = v.length; return [f, n ? { n, mittel: r3(v.reduce((a, b) => a + b, 0) / n), p10: v[Math.floor(n * 0.1)], p90: v[Math.floor(n * 0.9)], leer: S.filter(s => s.aus.includes(f)).length } : null]; }).filter(([, x]) => x));
}
/** Spalten in tanken/orte/<Département>.json; Preise in der Reihenfolge FUELS, 0 = führt er nicht, −1 = leer */
export const PUMP = Object.freeze({ lat: 0, lon: 1, name: 2, ort: 3, auto: 4, p: 5, at: 6 });
/** @param {ReturnType<typeof stations>} S */
export function byDep(S) { const O = /** @type {Record<string, any[][]>} */ ({}); for (const s of S) (O[s.dep || s.cp.slice(0, 2)] ||= []).push([s.la, s.lo, s.name, s.ort, s.auto ? 1 : 0, FUELS.map(f => (s.aus.includes(f) ? -1 : s.p[f]?.[0] ?? 0)), Math.round(Math.max(0, ...Object.values(s.p).map(x => x[1])) / 60e3)]); return O; }
