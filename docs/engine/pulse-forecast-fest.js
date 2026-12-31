// @ts-check
// Weihnachten bis Neujahr (28.12.2026). Am 24. und 25.12.2026 lag die Prognose um 45–55 % daneben: Sie rechnete Heiligabend und die Feiertage wie
// Sonntage und die Tage zwischen den Jahren wie Werktage. Der Faktor sagt, wie viel vom üblichen Tag desselben Tagtyps übrig bleibt, je Tageszeit.
// Quellen: Raddauerzählstellen München (offene Daten der Landeshauptstadt München, dl-de/by-2-0; 15-Minuten- und Tageswerte, 16 Winter 2008–2025 ohne
// 2020/21, bereinigt um Zählstelle × Winter, Tagtyp, Temperatur und Regen aus dem 15.11.–19.12. und 8.–31.1.) und die eigenen Fahrten 23.–27.12.2026.
// Beide passen zusammen (Leihrad gegen Zählstelle, ganzer Tag): 24.12. 0,51 / 0,50, 25.12. 0,40 / 0,39, 26.12. 0,46 / 0,57. Wo es beides gibt, gilt das
// geometrische Mittel, sonst die Zählstelle. Roller fallen im Berufsverkehr fast so stark, abends kaum (Hochzahl je Tageszeit, aus 23.–28.12.2026; der 28. war beim Ableiten der Rad-Faktoren nicht dabei: 6–9 Uhr 0,30, erwartet 0,34).
// Wirkung: Der Faktor multipliziert die Fahrzeugstunden einer Zeile (R.e, F.e; Faktor selbst in R.f, F.f). Damit rechnen alle Modelle ihn mit, und die
// ruhigen Tage verziehen im Januar weder Niveau noch Tagesgang. Nur Deutschland: für andere Länder gibt es noch keinen Beleg.
import { LAND } from './pulse-zone.js';

/** Tageszeiten der Faktoren: 0–6, 6–12, 12–15, 15–18, 18–24 Uhr */
export const FEST_BANDS = Object.freeze([6, 12, 15, 18, 24]);
/** Faktor für Räder je Tag (MM-TT) und Tagtyp des Modells (W auch für Ferienwerktage, S Samstag, H Sonn-/Feiertag) */
const between = { W: [0.82, 0.34, 0.77, 0.53, 0.35], S: [0.45, 0.58, 0.75, 0.72, 0.58], H: [0.43, 0.58, 0.73, 0.67, 0.64] };
const after = { W: [0.57, 0.42, 0.61, 0.52, 0.41], S: [0.57, 0.69, 0.62, 0.63, 0.66], H: [0.45, 0.57, 0.53, 0.72, 0.87] };
const all = (/** @type {number[]} */ a) => ({ W: a, S: a, H: a });
// F: gilt nur für Ferienwerktage (7./8.1.: in BW, BY, HE, NI, RP, HB noch Ferien; wer wieder Schule hat, zählt voll). Ab dem 6.1. ohne eigene Messung:
// übernommen vom 5.1., weil sich Ferien und Wetter kaum ändern (31.12.2026, der Ausblick sprang sonst um die Hälfte nach oben)
/** @type {Readonly<Record<string, { W?: number[], F?: number[], S?: number[], H?: number[] }>>} */
export const FEST = Object.freeze({
  '12-23': { W: [1.08, 0.51, 0.86, 0.56, 0.44] }, '12-24': all([0.48, 0.82, 0.61, 0.35, 0.32]), '12-25': all([0.38, 0.36, 0.45, 0.38, 0.38]), '12-26': all([0.29, 0.53, 0.58, 0.49, 0.5]),
  '12-27': between, '12-28': between, '12-29': between, '12-30': between, '12-31': all([0.4, 0.78, 0.84, 0.58, 0.51]),
  '01-01': all([1.14, 0.34, 0.55, 0.61, 0.44]), '01-02': after, '01-03': after, '01-04': after, '01-05': after,
  '01-06': { W: after.W, S: after.S, H: [0.41, 0.77, 0.95, 0.79, 0.67] }, '01-07': { F: after.W }, '01-08': { F: after.W },
});
/** Roller an Heiligabend: Mittel aus eigener Messung (bis zum Nachmittag über einem Sonntag) und Hochzahl */
const SCOOTER_EVE = [0.7, 1.03, 0.97, 0.71, 0.84];
/** Hochzahl auf den Rad-Faktor je Tageszeit: Roller an Werktagen, Roller an Wochenenden und Feiertagen, übrige Arten für den ganzen Tag */
export const FEST_POW = Object.freeze({ scooterW: [0.5, 0.75, 0.3, 0.35, 0.1], scooterH: [0.53, 0.62, 0.5, 0.4, 0.1], ebike: 0.55, cargo: 0.8, bike: 1 });

/**
 * Anteil der üblichen Fahrten am Ortstag day (JJJJ-MM-TT), Ortsstunde h, Tagtyp cl (CLS: 0 W, 1 F, 2 S, 3 H) und Fahrzeugart ty; sonst 1.
 * @param {string} day @param {number} h @param {number} cl @param {string} ty @param {string} [land]
 */
export function festFactor(day, h, cl, ty, land = LAND) {
  if (land !== 'DE') return 1;
  const md = day.slice(5), t = FEST[md]; if (!t) return 1;
  const c = cl === 3 ? 'H' : cl === 2 ? 'S' : 'W', a = (cl === 1 && t.F) || t[c]; if (!a) return 1;
  const b = FEST_BANDS.findIndex(x => h < x), f = a[b];
  if (ty === 'scooter') return md === '12-24' ? SCOOTER_EVE[b] : f ** (c === 'W' ? FEST_POW.scooterW : FEST_POW.scooterH)[b];
  const p = ty === 'bike' ? FEST_POW.bike : ty === 'ebike' ? FEST_POW.ebike : ty === 'cargo' ? FEST_POW.cargo : 0;
  return p ? f ** p : 1;
}
/** gilt für diesen Ortstag ein Faktor? @param {string} day @param {string} [land] */
export const isFest = (day, land = LAND) => land === 'DE' && Object.hasOwn(FEST, String(day).slice(5));
