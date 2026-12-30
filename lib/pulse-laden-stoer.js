// @ts-check
// Mobility Pulse — viele gestörte Ladepunkte (30.12.2026, LD-4). Viele Gemeinden haben dauerhaft einen hohen Anteil gestörter Ladepunkte (30.12.2026:
// Median 4 %, 31 von 668 Gemeinden ab 40 Ladepunkten bei mindestens 15 %). Gemeldet wird darum nur ein Anstieg gegenüber dem Üblichen der Gemeinde
// (gleitendes Mittel je Stunde). Reine Funktionen; Zustand laden/stoer.json.gz im Energie-Sammler, Anzeige web/laden.js, Alarm lib/pulse-alarme.js.
import { SITE } from './pulse-laden-orte.js';

/** minPoints/minBroken/minShare/rise: ab wann eine Störung beginnt; end: sie endet unter Üblich + end; warm: Stunden Beobachtung vor der ersten Meldung;
 *  alpha: Gewicht einer Stunde im Üblich-Wert (rund drei Tage), während einer Störung ein Viertel davon, damit sie nicht sofort „üblich“ wird */
export const STOER = Object.freeze({ minPoints: 40, minBroken: 10, minShare: 0.15, rise: 0.1, end: 0.05, warm: 24, alpha: 1 / 72 });
const r4 = (/** @type {number} */ x) => Math.round(x * 10000) / 10000;
/** [Ladepunkte, gestört] über alle Klassen @param {Record<string, number[]>} g */
const sums = (g) => Object.values(g || {}).reduce((a, r) => [a[0] + r[0], a[1] + (r[2] || 0)], [0, 0]);

/**
 * Zustand fortschreiben: g[AGS] = [üblicher Anteil, Stunden beobachtet, Beginn der Störung (ms) oder 0].
 * @param {{ h?: number, g?: Record<string, number[]> }|null} prev @param {Record<string, Record<string, number[]>>} T Lage je Gemeinde @param {number} now
 */
export function updateFaults(prev, T, now) {
  const h = Math.floor(now / 3600e3), fresh = prev?.h !== h, g = /** @type {Record<string, number[]>} */ ({});
  for (const [ags, by] of Object.entries(T)) {
    const [n, broken] = sums(by), old = prev?.g?.[ags]; if (n < STOER.minPoints) { if (old) g[ags] = old; continue; }
    const share = broken / n; let [usual, seen, since] = old || [share, 0, 0];
    if (since) { if (broken < STOER.minBroken || share < usual + STOER.end) since = 0; }
    else if (seen >= STOER.warm && broken >= STOER.minBroken && share >= STOER.minShare && share - usual >= STOER.rise) since = now;
    if (fresh || !old) { const w = seen < STOER.warm ? 1 / (seen + 1) : since ? STOER.alpha / 4 : STOER.alpha; usual = r4(usual + w * (share - usual)); seen++; }
    g[ags] = [usual, seen, since];
  }
  return { h, g };
}
/** laufende Störungen, die mit den meisten zusätzlich gestörten Ladepunkten zuerst @param {ReturnType<typeof updateFaults>} state @param {Record<string, Record<string, number[]>>} T */
export function faults(state, T) {
  return Object.entries(state?.g || {}).filter(([a, v]) => v[2] && T[a]).map(([ags, [usual, , since]]) => { const [points, broken] = sums(T[ags]); return { ags, points, broken, usual, since }; })
    .sort((a, b) => (b.broken - b.usual * b.points) - (a.broken - a.usual * a.points));
}
/** Betreiber mit den meisten gestörten Ladepunkten der Gemeinde: [Name, Zahl] oder null @param {Record<string, { op: string[], o: any[][] }>} byLand @param {string} ags @returns {[string, number]|null} */
export function topBroken(byLand, ags) {
  const x = byLand[String(ags).slice(0, 2)], m = new Map(); if (!x) return null;
  for (const r of x.o) if (r[SITE.ags] === ags && r[SITE.broken]) m.set(x.op[r[SITE.op]], (m.get(x.op[r[SITE.op]]) || 0) + r[SITE.broken]);
  return /** @type {[string, number]|null} */ ([...m].sort((a, b) => b[1] - a[1])[0] || null);
}
