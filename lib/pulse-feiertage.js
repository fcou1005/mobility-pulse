// @ts-check
// Besondere Tage (24.12.2026): Heiligabend, Silvester und gesetzliche Feiertage mit Namen, Schulferien, Wintermonate. Grundlage der Hinweise in
// Prognose und Disposition. Feiertage rechnet lib/pulse-econ.js lokal, Schulferien kommen aus calendar.json.
import { dayType, localHolidays } from './pulse-econ.js';

const addDays = (/** @type {string} */ d, /** @type {number} */ n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const weekday = (/** @type {string} */ d) => new Date(`${d}T12:00:00Z`).getUTCDay();

/** Kennung eines besonderen Tags ('christmasEve', 'newYearsEve', Feiertags-Kennung) oder null; land null: nur Feiertage aller Länder
 * @param {string} day @param {string|null} land @param {any} calendar @returns {string|null} */
export function specialDay(day, land, calendar) {
  if (day.endsWith('-12-24')) return 'christmasEve';
  if (day.endsWith('-12-31')) return 'newYearsEve';
  const all = localHolidays(day), hit = all.find((/** @type {any} */ h) => (land ? h.lands.includes(land) : h.lands.length === 16));
  if (hit) return /** @type {string} */ (hit.id);
  return dayType(day, land, calendar) === 'H' && weekday(day) !== 0 ? 'holiday' : null;
}

/** besondere Tage ab heute für days Tage @param {string} today @param {{ land: string|null, calendar: any, days?: number }} o */
export function upcomingSpecial(today, { land, calendar, days = 3 }) {
  const out = [];
  for (let i = 0; i < days; i++) { const day = addDays(today, i), id = specialDay(day, land, calendar); if (id) out.push({ day, id }); }
  return out;
}

/** Feiertagsbetrieb (keine Pendlerspitze): Feiertag oder Heiligabend an einem Tag, der sonst Werktag oder Samstag wäre
 * @param {string} day @param {string|null} land @param {any} calendar */
export function holidayDay(day, land, calendar) {
  const id = specialDay(day, land, calendar);
  return id !== null && id !== 'newYearsEve' && weekday(day) !== 0;
}

/** @param {string} day @param {string|null} land @param {any} calendar */
export const schoolHoliday = (day, land, calendar) => dayType(day, land, calendar) === 'F';

/** November bis März: Verleiher holen ihre Fahrzeuge oft planmäßig ein (Winterpause) @param {string} day */
export const winterMonth = (day) => { const m = +day.slice(5, 7); return m >= 11 || m <= 3; };
