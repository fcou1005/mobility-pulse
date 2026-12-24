// @ts-check
// Mobility Pulse — Wochenblick in „Meine Stadt“ (24.12.2026, C5/C7): kleine Verlaufskurve neben jeder Kennzahl und die Zeile „Seit gestern“.
// Rechnung in lib/pulse-week.js; Bestand und Standzeiten aus history/week.json, Verfügbarkeit aus dem Jahresbuch der Auflagen.
import { t } from './i18n.js';
import { sinceParts } from './pulse-week.js';

const W = 72, H = 20;

/**
 * Kurve ohne Achsen: Lücken unterbrechen die Linie, der letzte Wert trägt einen Punkt. Unter zwei Werten nichts.
 * @param {(number|null)[]} xs @param {(v: number) => string} fmt @param {(s: string) => string} esc @returns {string}
 */
export function spark(xs, fmt, esc) {
  const have = xs.map((v, i) => [i, v]).filter((p) => p[1] != null && Number.isFinite(p[1]));
  if (have.length < 2) return '';
  const vs = have.map((p) => /** @type {number} */ (p[1])), lo = Math.min(...vs), hi = Math.max(...vs), n = xs.length - 1;
  const x = (/** @type {number} */ i) => 3 + (W - 6) * i / n, y = (/** @type {number} */ v) => (hi === lo ? H / 2 : H - 3 - (H - 6) * (v - lo) / (hi - lo));
  let d = '', pen = false;
  xs.forEach((v, i) => { if (v == null || !Number.isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  const [li, lv] = /** @type {[number, number]} */ (have[have.length - 1]);
  const label = esc(t('sd.spark', { n: String(xs.length), a: fmt(vs[0]), b: fmt(lv) }));
  return `<svg class="sd-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}"><title>${label}</title><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(li).toFixed(1)}" cy="${y(lv).toFixed(1)}" r="2.5" fill="var(--accent)"/></svg>`;
}

/** Verfügbarkeit je Tag (Anteil erreichbarer Läufe) über die Quellen eines Anbieters aus dem Jahresbuch */
export function availDays(/** @type {any} */ ledger, /** @type {string[]} */ ids, /** @type {string[]} */ days) {
  return days.map((d) => { let runs = 0, ok = 0; for (const id of ids) { const c = ledger?.sources?.[id]?.d?.[d]; if (c) { runs += c[0]; ok += c[1]; } } return runs ? ok / runs : null; });
}

/**
 * Die Zeile „Seit gestern: …“ (schon als HTML), leer ohne Vergleich.
 * @param {{ week: any, alarms: any, ags: string, now: number }} o @param {(n: number) => string} fmt @returns {string}
 */
export function sinceHtml(o, fmt) {
  const p = sinceParts(o);
  if (!p || (p.fleet == null && p.idle == null && !p.alarms)) return '';
  const n = (/** @type {number} */ v) => ({ n: fmt(Math.abs(v)) });
  const parts = [p.fleet ? t(p.fleet > 0 ? 'sd.sinceMore' : 'sd.sinceLess', n(p.fleet)) : p.fleet === 0 && (p.idle || p.alarms) ? t('sd.sinceSame') : '',
    p.idle ? t(p.idle > 0 ? 'sd.sinceIdleMore' : 'sd.sinceIdleLess', n(p.idle)) : '', p.alarms ? t(p.alarms === 1 ? 'sd.sinceAlarm1' : 'sd.sinceAlarms', n(p.alarms)) : ''].filter(Boolean);
  return `<p class="sd-since"><b>${t('sd.since')}</b> ${parts.length ? parts.join(', ') : t('sd.sinceNone')}.</p>`;
}
