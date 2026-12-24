// @ts-check
// Prognose oben (24.12.2026): „Nächste 3 Stunden“ (H2) und Hinweise zu besonderen Tagen und Schulferien (H4)
import { upcomingSpecial, schoolHoliday } from './pulse-feiertage.js';
import { HOL_NAME } from './hol-names.js';
import { t, dateFmt } from './i18n.js';

const hh = (/** @type {number} */ h) => String(h % 24).padStart(2, '0');

/** @param {Array<{ h: number, v: number }>} items Stunde (0–23) und erwartete Fahrtbeginne @param {(n: number) => string} num */
export function nextHoursHtml(items, num) {
  if (items.length < 3) return '';
  return `<div class="fv-next"><b>${t('fv.next3')}</b><ul>${items.map(i => `<li><span>${t('fv.next3Span', { a: hh(i.h), b: hh(i.h + 1) })}</span><strong>${num(i.v)}</strong></li>`).join('')}</ul></div>`;
}

/** Name eines besonderen Tags @param {string} id */
export const specialName = (id) => (id === 'christmasEve' || id === 'newYearsEve' ? t(`fv.day.${id}`) : /** @type {Record<string, () => string>} */ (HOL_NAME)[id]?.() ?? t('fv.day.holiday'));

/** @param {string} today @param {{ land: string|null, calendar: any, esc: (s: any) => string }} o */
export function specialHtml(today, { land, calendar, esc }) {
  const days = upcomingSpecial(today, { land, calendar });
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const when = (/** @type {string} */ d) => (d === today ? t('fv.today') : d === tomorrow ? t('fv.tomorrow') : dateFmt({ weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)));
  const why = (/** @type {string} */ id) => t(id === 'christmasEve' ? 'fv.day.eveWhy' : id === 'newYearsEve' ? 'fv.day.nyeWhy' : 'fv.day.holidayWhy');
  const list = days.length ? `<ul class="fv-special">${days.map(d => `<li><b>${esc(when(d.day))}, ${esc(specialName(d.id))}:</b> ${esc(why(d.id))}</li>`).join('')}</ul>` : '';
  return list + (schoolHoliday(today, land, calendar) ? `<p class="fv-ferien small">${esc(t('fv.day.schoolWhy', { land }))}</p>` : '');
}
