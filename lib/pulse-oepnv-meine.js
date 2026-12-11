// @ts-check
// Mobility Pulse — Meine Verbindungen (11.12.2026, ÖPNV-8 der Arbeitsliste): Pendelstrecken (Gemeinde, Station, Linie, Uhrzeit) im Browser merken;
// je Eintrag Ampel live (nächste passende Abfahrt der Live-Datei) und für morgen zur gemerkten Uhrzeit (Prognose je Fahrt, lib/pulse-oepnv-abfahrt.js).
import * as AB from './pulse-oepnv-abfahrt.js';
import * as AN from './pulse-oepnv-ankunft.js';
import { departures } from './pulse-oepnv-tafel.js';
import { offsetMs, ZONE } from './pulse-zone.js';

// max: gemerkte Verbindungen; windowMin: Abfahrt dieser Linie gilt als „die gemerkte“, wenn sie höchstens so weit von der Uhrzeit liegt;
// Ampel nach der Chance auf ≥ 5 Min. Verspätung: unter ok „ok“ (klappt), unter tight knapp, sonst wackelt; live: Verspätung in Minuten (unter 2 klappt, unter 5 knapp)
export const MEINE = Object.freeze({ max: 10, windowMin: 30, ok: 0.15, tight: 0.3, liveOkMin: 2, liveTightMin: 5 });

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Eintrag prüfen und vereinheitlichen; null, wenn unbrauchbar @param {any} x */
export function normEntry(x) {
  if (!x || typeof x !== 'object' || !/^\d{8}$/.test(String(x.ags)) || typeof x.station !== 'string' || !x.station || !HHMM.test(String(x.hhmm))) return null;
  return { ags: String(x.ags), station: x.station.slice(0, 120), linie: typeof x.linie === 'string' ? x.linie.slice(0, 40) : null, art: typeof x.art === 'string' ? x.art.slice(0, 20) : null, hhmm: String(x.hhmm) };
}
const keyOf = (/** @type {any} */ e) => `${e.ags}|${e.station}|${e.linie}|${e.hhmm}`;
/** Liste bereinigen (ungültige raus, doppelte raus, höchstens max) @param {any} list */
export function normList(list) {
  const seen = new Set(), out = []; for (const x of Array.isArray(list) ? list : []) { const e = normEntry(x); if (e && !seen.has(keyOf(e))) { seen.add(keyOf(e)); out.push(e); } }
  return out.slice(0, MEINE.max);
}
/** Eintrag vorn anfügen (doppelt: nach vorn) @param {any[]} list @param {any} e */
export function addEntry(list, e) { const n = normEntry(e); return n ? normList([n, ...list.filter(x => keyOf(x) !== keyOf(n))]) : normList(list); }
/** Eintrag entfernen @param {any[]} list @param {number} i */
export const removeEntry = (list, i) => normList(list.filter((_, j) => j !== i));

/** Uhrzeit „hh:mm“ einer Abfahrt in der Zeitzone der Daten @param {number} ms */
export function hhmmOf(ms, tz = ZONE) { const l = new Date(ms + offsetMs(ms, tz)); return `${String(l.getUTCHours()).padStart(2, '0')}:${String(l.getUTCMinutes()).padStart(2, '0')}`; }
/** Zeitpunkt von hh:mm am Tag von now plus dayAdd Tagen (Ortszeit tz) @param {string} hhmm @param {number} now */
export function atOf(hhmm, now, dayAdd = 0, tz = ZONE) {
  const [h, m] = hhmm.split(':').map(Number), d0 = Math.floor((now + offsetMs(now, tz)) / 864e5) * 864e5, loc = d0 + dayAdd * 864e5 + (h * 60 + m) * 60e3;
  return loc - offsetMs(loc - offsetMs(now, tz), tz);
}
const amp = (/** @type {number} */ p) => (p < MEINE.ok ? 'ok' : p < MEINE.tight ? 'knapp' : 'wackelt');

/**
 * Ampel je Eintrag: { live: { at, delayMin, amp, p } | null, tomorrow: { at, p, min, amp } | null }.
 * live: Abfahrt der Linie an der Station höchstens windowMin von der gemerkten Uhrzeit (heute oder, kurz nach Mitternacht, morgen) in der Live-Datei;
 * Verspätung gemeldet → nach Minuten, sonst nach der Prognose (Ankunftsband, sonst Prognose je Fahrt). tomorrow: Prognose je Fahrt für morgen hh:mm.
 * @param {any} e Eintrag @param {any} live oepnv-live/<AGS>.json @param {any} city oepnv/<AGS>.json @param {number} now
 */
export function status(e, live, city, now) {
  const M = AB.abfModel(city), win = MEINE.windowMin * 60e3, targets = [atOf(e.hhmm, now), atOf(e.hhmm, now, 1)];
  let best = null;
  for (const d of live ? departures(live, e.station, now, { max: 2000, backSec: 0 }) : []) {
    if (d.endet || (e.linie != null && d.linie !== e.linie)) continue;
    const off = Math.min(...targets.map(x => Math.abs(d.at - x))); if (off > win) continue;
    if (!best || off < best.off) best = { off, d };
  }
  let lv = null;
  if (best) {
    const d = best.d, s = d.plan ? null : d.verspaetung_s;
    if (s != null) { const mn = s / 60, b = city?.ankunft ? AN.arrivalBand(city.ankunft, d.art, mn, (d.at - now) / 60e3) : null; lv = { at: d.at, delayMin: Math.round(mn), p: b?.p ?? null, amp: mn < MEINE.liveOkMin && (b?.p ?? 0) < MEINE.tight ? 'ok' : mn < MEINE.liveTightMin ? 'knapp' : 'wackelt' }; }
    else { const f = AB.departureForecast(M, { line: d.linie, art: d.art, station: e.station, at: d.at }); lv = { at: d.at, delayMin: null, p: f?.p ?? null, amp: f ? amp(f.p) : null }; }
  }
  const at1 = atOf(e.hhmm, now, 1), f1 = AB.departureForecast(M, { line: e.linie, art: e.art, station: e.station, at: at1 });
  return { live: lv, tomorrow: f1 ? { at: at1, p: f1.p, min: f1.min, amp: amp(f1.p) } : null };
}
