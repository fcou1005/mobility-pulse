// @ts-check
// Lernkurve über Monate (28.12.2026): log.evals hält nur 21 Tage, darum war nicht zu sehen, ob die Prognose seit November besser wird. log.verlauf hebt
// je Tag eine Zeile auf: [Modell des Plans, Wertung, Wertung „wie gestern“, Zufallsgrenze, Stunden mit Messloch]. Wertung wie scoreOf (Mittel aus Gruppe je
// Tag und Gruppe je Stunde). Eine Zeile entsteht einmal und bleibt, auch wenn eine neue Fassung den Tag später nachrechnet: sie zeigt, was galt.
import { scoreOf } from './pulse-forecast-model.js';

export const VERLAUF = Object.freeze({ keepDays: 500 });
/** @typedef {[string, number, number|null, number|null, number]} VerlaufRow */
const r4 = (/** @type {number|null|undefined} */ x) => (Number.isFinite(x) ? Math.round(/** @type {number} */ (x) * 1e4) / 1e4 : null);

/** Zeile eines geprüften Tags oder null @param {any} ev Eintrag aus log.evals @param {string|null|undefined} model Modell des Plans @param {number} [holes] @returns {VerlaufRow|null} */
export function verlaufRow(ev, model, holes = 0) {
  const M = ev?.models; if (!M) return null;
  const m = model && scoreOf(M[model]) != null ? model : ['ens', 'chronos', 'hybrid', 'adaptive', 'pooledWx', 'pooled'].find(k => scoreOf(M[k]) != null);
  const a = m ? r4(scoreOf(M[m])) : null; if (!m || a == null) return null;
  const z = M[m].rand; return [m, a, r4(scoreOf(M.naive)), Array.isArray(z) ? r4((z[0] + z[1]) / 2) : null, holes];
}
/** Verlauf fortschreiben: neue Tage aus evals ergänzen, vorhandene nie ändern @param {Record<string, VerlaufRow>|null|undefined} prev @param {Record<string, any>} evals @param {Record<string, any>} [plans] series.plans @param {any[][]} [holes] holeMasks().list */
export function verlaufUpdate(prev, evals, plans = {}, holes = []) {
  const out = { ...(prev || {}) }, n = new Map(); for (const [d, h] of holes) { const s = n.get(d) || new Set(); s.add(h); n.set(d, s); }
  for (const [d, ev] of Object.entries(evals || {})) { if (out[d]) continue; const row = verlaufRow(ev, plans?.[d]?.model, n.get(d)?.size || 0); if (row) out[d] = row; }
  return Object.fromEntries(Object.entries(out).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-VERLAUF.keepDays));
}
/** Verlauf aus dem Trainingsarchiv (train/<Jahr>/<Tag>.json.gz, Feld fc) nachtragen @param {any[]} docs */
export function verlaufFromTrain(docs) {
  const out = /** @type {Record<string, VerlaufRow>} */ ({});
  for (const d of docs || []) { const row = verlaufRow(d?.fc?.eval, d?.fc?.meta?.model); if (row && d.day) out[d.day] = row; }
  return out;
}
/** gleitendes Mittel der letzten n Tage (Kalendertage) je Tag, mindestens min Werte @param {[string, number|null][]} rows @param {number} [n] @param {number} [min] @returns {(number|null)[]} */
export function rolling(rows, n = 7, min = 3) {
  return rows.map(([d]) => { const from = Date.parse(d) - (n - 1) * 864e5, v = rows.filter(([x, y]) => y != null && x <= d && Date.parse(x) >= from).map(r => /** @type {number} */ (r[1])); return v.length >= min ? v.reduce((a, b) => a + b, 0) / v.length : null; });
}
const LF = /** log k! */ (() => { const a = [0, 0]; for (let k = 2; k <= 201; k++) a[k] = a[k - 1] + Math.log(k); return a; })();
/**
 * Mittlerer Zufallsfehler einer Zählung mit Erwartungswert m: E|X − m| für Poisson (de Moivre). Auch eine perfekte Prognose läge so weit daneben.
 * @param {number} m
 */
export function poissonMad(m) {
  if (!(m > 0)) return 0; if (m > 200) return Math.sqrt(2 * m / Math.PI);
  const k = Math.floor(m); return 2 * Math.exp((k + 1) * Math.log(m) - m - LF[k]);
}
