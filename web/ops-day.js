// @ts-check
// Disposition: besondere Tage und alter Stand (24.12.2026). Feiertag → Nachfrage aus Samstagen, Sonn- und Feiertagen (keine Pendlerspitze),
// Silvester → Hinweis mit Nachtschicht; Plan auf einem Stand von vor über einer Stunde → Warnung.
import { dayType } from './pulse-econ.js';
import { holidayDay, specialDay } from './pulse-feiertage.js';
import { LAND_OF_AGS } from './pulse-forecast.js';
import { ZONE } from './pulse-zone.js';
import { specialName } from './forecast-next.js';
import { t, dateFmt } from './i18n.js';
import { $, DAY_BERLIN, X } from './ops-data.js';

export const OLD_MIN = 60;
const landOf = (/** @type {string} */ ags) => /** @type {Record<string, string>} */ (LAND_OF_AGS)[String(ags).slice(0, 2)] ?? null;

/** Tage für das Nachfragemodell: an Feiertagen nur freie Tage, wenn die Messbasis welche enthält @param {any[]} cellDocs @param {string} ags */
export function demandDays(cellDocs, ags) {
  const today = DAY_BERLIN.format(new Date()), land = landOf(ags), cal = X.state.calendar || null, holiday = holidayDay(today, land, cal);
  if (!holiday) return { docs: cellDocs, holiday: false, used: 0 };
  const free = cellDocs.filter(d => d?.day && d.munis?.[ags] && ['H', 'S'].includes(dayType(d.day, land, cal) || ''));
  return free.length ? { docs: free, holiday: true, used: free.length } : { docs: cellDocs, holiday: true, used: 0 };
}

/** @param {{ ags: string, holiday?: boolean, holidayDays?: number }} p */
export function dayNoteHtml(p) {
  const today = DAY_BERLIN.format(new Date()), id = specialDay(today, landOf(p.ags), X.state.calendar || null);
  if (id === 'newYearsEve') return `<p class="ops-day small">${X.esc(t('ops.dayNye'))} <button class="chip" type="button" data-night>${t('ops.dayNight')}</button></p>`;
  if (!p.holiday || !id) return '';
  return `<p class="ops-day small">${X.esc(t(p.holidayDays ? 'ops.dayHoliday' : 'ops.dayHolidayNone', { name: specialName(id), n: X.fmt(p.holidayDays || 0) }))}</p>`;
}

/** Warnung, wenn der Plan auf einem Stand von vor über OLD_MIN Minuten beruht @param {number|null|undefined} at */
export function oldNoteHtml(at) {
  const min = at ? Math.floor((Date.now() - at) / 60e3) : 0; if (!(min > OLD_MIN)) return '';
  const stand = dateFmt({ weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(/** @type {number} */ (at)));
  return `<p class="ops-old warn-text">${X.esc(t(min < 120 ? 'ops.oldMin' : 'ops.oldH', { at: stand, n: X.fmt(min < 120 ? min : Math.floor(min / 60)) }))} <button class="chip" type="button" data-reload>${t('ops.oldReload')}</button></p>`;
}

/** Knöpfe in den Hinweisen (einmal binden) */
export function bindNotes() {
  const a = /** @type {HTMLElement|null} */ ($('#ops-answer')); if (!a || a.dataset.notes) return; a.dataset.notes = '1';
  a.addEventListener('click', (e) => {
    const el = /** @type {HTMLElement} */ (e.target);
    if (el.closest('[data-reload]')) { location.reload(); return; }
    if (!el.closest('[data-night]')) return;
    const from = /** @type {HTMLInputElement|null} */ ($('#ops-shift-from')), to = /** @type {HTMLInputElement|null} */ ($('#ops-shift-to')); if (!from || !to) return;
    from.value = '00:00'; to.value = '04:00'; $('#ops-shift-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
