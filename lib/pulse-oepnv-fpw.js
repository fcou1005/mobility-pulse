// @ts-check
// Mobility Pulse — Fahrplanwechsel-Vergleich (12.12.2026, N-3 der Arbeitsliste): Was ändert sich je Stadt am Fahrplanwechsel (zweiter Sonntag im
// Dezember und im Juni, fwPeriods in lib/pulse-oepnv-einschr.js)? Je Linie die üblichen Fahrten eines Werktags (Mo–Fr, Median über die Werktage)
// vorher und nachher, aus den Fahrten je Linie und Tag des Fahrplan-Zwischenspeichers (planDayCounts). Der Vergleich ist nur möglich, solange das
// Fahrplanfenster (ab gestern) Werktage auf beiden Seiten hat; der Sammler merkt sich das letzte Ergebnis und veröffentlicht es keepDays Tage lang.
// Wirkung auf Sharing: Fahrtbeginne der Gemeinde in den 7 Tagen ab dem Wechsel gegen die 7 Tage davor, geteilt durch dasselbe Verhältnis für ganz
// Deutschland (Differenz der Differenzen, ohne Bereinigung von Wetter und Ferien), sobald 7 Tage danach gemessen sind.
import { dayKind, fwPeriods, EIN } from './pulse-oepnv-einschr.js';

export const FPW = Object.freeze({ minTrips: 4, minChange: 0.2, top: 30, keepDays: 35, days: 7 });
export const FPW_FIELDS = Object.freeze(['linie', 'art', 'vorher', 'nachher']);
const DAY = 86400e3, dayStr = (/** @type {string} */ d0, /** @type {number} */ i) => new Date(Date.parse(`${d0}T12:00:00Z`) + i * DAY).toISOString().slice(0, 10);
const median = (/** @type {number[]} */ a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Vergleich für eine Gemeinde: { tag (erster Tag nach dem Wechsel), vorher: [Werktage], nachher: [Werktage], gesamt: [vorher, nachher], neu, weg, fields,
 * rows: [Linie, Art, vorher, nachher] (neue, entfallene und um mindestens minChange geänderte Linien ab minTrips Fahrten) } oder null, wenn das Fenster
 * keinen Wechsel mit Werktagen auf beiden Seiten enthält.
 * @param {Map<string, number[]>|undefined} lines Linie|Art → Fahrten je Tag @param {string} day0 @param {Set<number>} [skip] Tage ohne Vergleich (einNational: Ferien, Datenende)
 */
export function fpwDoc(lines, day0, skip = new Set()) {
  if (!lines?.size) return null; const n = [...lines.values()][0].length, per = fwPeriods(day0, n), days = Array.from({ length: n }, (_, i) => dayStr(day0, i));
  const cut = per.findIndex((p, i) => i > 0 && p !== per[i - 1]); if (cut < 0) return null;
  const before = [], after = []; for (let i = 0; i < n; i++) if (dayKind(days[i]) === 0 && !skip.has(i)) (i < cut ? before : after).push(i);
  if (!before.length || after.length < 2) return null;
  const rows = []; let tb = 0, ta = 0, neu = 0, weg = 0;
  for (const [k, a] of lines) {
    const [linie, art] = k.split('|'); if (EIN.skipArt.includes(art)) continue;
    const b = median(before.map(i => a[i])), c = median(after.map(i => a[i]));
    tb += b; ta += c; if (Math.max(b, c) < FPW.minTrips) continue;
    if (!b) neu++; else if (!c) weg++;
    if (!b || !c || Math.abs(c - b) / b >= FPW.minChange) rows.push([linie, art, Math.round(b), Math.round(c)]);
  }
  if (!tb && !ta) return null;
  rows.sort((/** @type {any[]} */ x, /** @type {any[]} */ y) => Math.abs(y[3] - y[2]) - Math.abs(x[3] - x[2]) || (x[0] < y[0] ? -1 : 1));
  return { tag: days[cut], vorher: before.map(i => days[i]), nachher: after.map(i => days[i]), gesamt: [Math.round(tb), Math.round(ta)], neu, weg, fields: FPW_FIELDS, rows: rows.slice(0, FPW.top), more: Math.max(0, rows.length - FPW.top) };
}

/**
 * Wirkung auf Sharing aus events/daily-summary.json (days, groups 'AGS|Anbieter|Art' → [[start, …] je Tag]): { vorher, nachher, de, wirkung } oder null,
 * solange nicht je FPW.days Tage vor und ab dem Wechsel gemessen sind. wirkung = (nachher ÷ vorher) ÷ (Deutschland nachher ÷ vorher) − 1.
 * @param {any} daily @param {string} tag @returns {Map<string, { vorher: number, nachher: number, de: number, wirkung: number }>}
 */
export function fpwSharing(daily, tag) {
  const out = new Map(), days = daily?.days || [], i0 = days.indexOf(tag); if (i0 < FPW.days || i0 + FPW.days > days.length) return out;
  const by = new Map(); let B = 0, A = 0;
  for (const [g, rows] of Object.entries(daily.groups || {})) {
    const ags = g.slice(0, g.indexOf('|')); let b = 0, a = 0;
    for (let i = i0 - FPW.days; i < i0; i++) b += rows[i]?.[0] || 0; for (let i = i0; i < i0 + FPW.days; i++) a += rows[i]?.[0] || 0;
    const x = by.get(ags) || [0, 0]; x[0] += b; x[1] += a; by.set(ags, x); B += b; A += a;
  }
  if (!B || !A) return out; const de = A / B;
  for (const [ags, [b, a]] of by) if (b >= 100) out.set(ags, { vorher: b, nachher: a, de: Math.round(de * 1000) / 1000, wirkung: Math.round(((a / b) / de - 1) * 1000) / 1000 });
  return out;
}
