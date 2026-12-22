// Dashboard: Kalibrierung: Referenzwerte gegen die eigene Messung (S3.9: aus web/app.js geschnitten, Einstieg bleibt web/app.js).
import * as E from './pulse-econ.js';
import { weatherFor } from './weather.js';
import { t } from './i18n.js';
import { $, $$, CFG, state } from './app-core.js';
import { getJson, getJsonShared } from './app-load.js';
import { muniName } from './app-scope.js';
import { loadCells, scopeState } from './app-usage.js';
import { ZONE } from './pulse-zone.js';
import { mod } from './app-router.js';

// Korrekturfaktoren je Anbieter, lokal im Browser (localStorage, fehlertolerant)
export const CALIB_KEY = 'mp-calib';
export function calibAll() { try { const v = JSON.parse(localStorage.getItem(CALIB_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
export function calibFor(op) { const v = +calibAll()[op]; return Number.isFinite(v) && v > 0 ? v : 1; }
export function setCalib(op, v) { try { const all = calibAll(); if (!Number.isFinite(v) || v <= 0 || Math.abs(v - 1) < 1e-9) delete all[op]; else all[op] = Math.min(5, Math.max(0.1, v)); localStorage.setItem(CALIB_KEY, JSON.stringify(all)); } catch { /* privates Fenster: Faktor gilt nicht */ } }
export function T_empty() { return { start: new Array(24).fill(0), end: new Array(24).fill(0), reloc: new Array(24).fill(0), swap: new Array(24).fill(0), pickup: new Array(24).fill(0), disOn: new Array(24).fill(0), disOff: new Array(24).fill(0), swapWaitSum: 0, swapWaitN: 0, disDurSum: 0, disDurN: 0, tripDurSum: 0, tripDurN: 0, tripDistSum: 0, tripDistN: 0, swapWaitCens: 0, disDurCens: 0 }; }
// swapWaitCens/disDurCens (ab 02.11.2026): davon Mindestwerte (unter 20 % bzw. gesperrt seit erster Sichtung zu Beginn der Verfolgung, Z6) → Anzeige „≥“
export function T_add(a, g, ok = null) { for (const f of ['start', 'end', 'reloc', 'swap', 'pickup', 'disOn', 'disOff']) for (let i = 0; i < 24; i++) if (!ok || ok[i]) a[f][i] += g[f]?.[i] || 0; for (const f of ['swapWaitSum', 'swapWaitN', 'disDurSum', 'disDurN', 'tripDurSum', 'tripDurN', 'tripDistSum', 'tripDistN', 'swapWaitCens', 'disDurCens']) a[f] += g[f] || 0; }
export const atLeast = (cens, text) => cens > 0 ? `≥ ${text}` : text; // Mittel mit zensierten Werten ist ein Mindestwert
// Wetter aus dem Cache des Sammlers (weather/<UTC-Tag>.json, DWD über Bright Sky), derselbe Stand wie in Bericht und Prognose;
// kein Abruf bei Drittanbietern (Open-Meteo erlaubt die kostenlose Nutzung nur nicht-kommerziell). Ganz Deutschland: Mittel aller Wetterzellen.
export async function loadWeather(day) {
  const scope = state.scope === 'DE' ? null : state.scope, key = `${day}|${scope || 'DE'}`;
  if (!(key in state.usage.weather)) {
    const vals = await weatherFor(Array.from({ length: 24 }, (_, h) => [day, h]), scope, getJsonShared, CFG.DATA).catch(() => null);
    state.usage.weather[key] = vals?.some(Boolean) ? { temp: vals.map(v => (v ? v.t : null)), rain: vals.map(v => v?.p ?? null), name: scope ? muniName(scope) : t('app.centreOfGermany') } : null;
  }
  return state.usage.weather[key];
}
// Messlücken (Vertrag 5): Lauf mit Flag 0 oder über 45 Min. nach dem vorigen zählt nicht; seine Stunde (Berliner Zeit) gilt als Lücke
export const GAP_MS = 45 * 60e3;
export const BERLIN_HOUR = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: ZONE });
export const hourOf = (ms) => +BERLIN_HOUR.format(new Date(ms)) % 24;
export const isGapRun = (r) => r[2] === 0 || (r[1] != null && r[1] > GAP_MS);
// ok[h] = Stunde gemessen und ohne Lücken-Lauf; gap[h] = Stunde mit Lücken-Lauf (aus runs und, falls vorhanden, doc.gapHours des Sammlers)
export function hourMask(runs, gapHours = null) {
  const measured = new Array(24).fill(false), gap = new Array(24).fill(false);
  for (const r of runs || []) { const h = hourOf(r[0]); if (isGapRun(r)) gap[h] = true; else if (r[1] != null) measured[h] = true; }
  for (const h of Array.isArray(gapHours) ? gapHours : []) if (h >= 0 && h < 24) gap[h] = true;
  return { ok: measured.map((m, h) => m && !gap[h]), gap, measured };
}
// Feiertage: lokal gerechnet (lib/pulse-econ.js localHolidays, Ostern nach Gauß/Meeus); wo calendar.json (OpenHolidays) den Tag abdeckt,
// gilt je Land der Kalender – Länder mit Feiertag laut Kalender ohne lokalen Namen erscheinen als „Feiertag“
export const HOL_NAME = { newYear: () => t('app.newYearSDay'), epiphany: () => t('app.epiphany'), womensDay: () => t('app.womenSDay'), goodFriday: () => t('app.goodFriday'), easterSunday: () => t('app.easterSunday'),
  easterMonday: () => t('app.easterMonday'), labourDay: () => t('app.labourDay'), ascension: () => t('app.ascensionDay'), whitSunday: () => t('app.whitSunday'), whitMonday: () => t('app.whitMonday'),
  corpusChristi: () => t('app.corpusChristi'), assumption: () => t('app.assumptionDay'), childrensDay: () => t('app.worldChildrenSDay'), unity: () => t('app.germanUnityDay'), reformation: () => t('app.reformationDay'),
  allSaints: () => t('app.allSaintsDay'), repentance: () => t('app.dayOfRepentanceAndPrayer'), christmas: () => t('app.christmasDay'), boxingDay: () => t('app.boxingDay') };
export function holidaysOf(day) {
  const loc = E.localHolidays(day).map(h => [day, HOL_NAME[h.id]?.() || h.id, h.lands]);
  if (!E.calendarCovers(state.calendar, day)) return loc;
  const H = new Set(E.calendarLands(state.calendar, day, 'H'));
  const out = loc.map(([d, n, lands]) => [d, n, lands.filter(l => l.endsWith('*') || H.has(l))]).filter(x => x[2].length);
  const rest = [...H].filter(l => !out.some(x => x[2].includes(l)));
  if (rest.length) out.push([day, t('mb.publicHoliday'), rest]);
  return out;
}
// Schulferien laut Kalender (Tagtyp F, nur Mo–Fr): im Land des Gebiets bzw. Zahl der Länder
export function schoolNote(day) {
  const L = E.calendarLands(state.calendar, day, 'F'); if (!L.length) return null;
  const st = state.scope === 'DE' ? null : scopeState();
  return st ? (L.includes(st) ? t('mb.schoolHolidaysIn', { st }) : null) : t('mb.schoolHolidaysStates', { n: L.length });
}
// Text für den gewählten Tag und das Gebiet: Feiertag im Land der Gemeinde, deutschlandweit mit Zahl der Länder; sonst Sonntag
export function dayNote(day) { const a = dayNoteHol(day), f = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? schoolNote(day) : null; return a && f ? `${a}, ${f}` : a || f; }
export function dayNoteHol(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null;
  const st = state.scope === 'DE' ? null : scopeState();
  const hits = holidaysOf(day).map(([, name, lands]) => ({ name, lands: lands.map(l => l.replace('*', '')), part: lands.some(l => l.endsWith('*') && (!st || l.startsWith(st))) })).filter(h => !st || h.lands.includes(st));
  const sunday = new Date(`${day}T12:00:00Z`).getUTCDay() === 0;
  if (hits.length) return `Feiertag: ${hits.map(h => `${h.name}${st ? ` (${st}${h.part ? t('app.partly') : ''})` : h.lands.length === 16 ? ' (bundesweit)' : ` ${t('app.states', { length: h.lands.length })}`}`).join(', ')}${sunday ? `, ${t('app.sunday')}` : ''}`;
  return sunday ? t('app.sunday') : null;
}
export async function cellsForScope(day) {
  if (state.scope === 'DE') return null;
  const st = scopeState(); if (!st) return null;
  const doc = await loadCells(day, st); return doc?.munis?.[state.scope] || null;
}
// Straße/Stadtteil per Nominatim wie in der Disposition: höchstens 1 Anfrage je Sekunde, Cache (Sitzung), nur gezeigte Zeilen (≤ 20)
export const GEO = new Map();
 export const geoQueue = [];
 export let geoBusy = false;
export const geoKey = (lat, lon) => `${lat.toFixed(4)},${lon.toFixed(4)}`;
try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem('mp-geo') || '{}'))) GEO.set(k, v); } catch { /* ohne Sitzungsspeicher */ }
export function geoText(j) { const a = j?.address || {}; const street = a.road || a.pedestrian || a.footway || a.square || a.path || a.cycleway || a.place || j?.name || null; const area = a.suburb || a.city_district || a.quarter || a.neighbourhood || a.village || a.town || null; return [street, area].filter(Boolean).join(', ') || null; }
export function queueGeo(points) { for (const p of points.slice(0, 20)) if (!GEO.has(p.k) && !geoQueue.some(q => q.k === p.k)) geoQueue.push({ k: p.k, lat: p.lat, lon: p.lon }); pumpGeo(); }
export async function pumpGeo() {
  if (geoBusy) return; geoBusy = true;
  try {
    while (geoQueue.length) {
      const q = geoQueue.shift(); if (GEO.has(q.k)) continue;
      const r = await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${q.lat.toFixed(6)}&lon=${q.lon.toFixed(6)}&accept-language=de`, { timeout: 15000 });
      if (!r.status) { geoQueue.length = 0; break; } // Dienst nicht erreichbar: nicht weiter anfragen (nächster Aufruf versucht es erneut)
      GEO.set(q.k, r.ok ? geoText(r.json) : null);
      try { sessionStorage.setItem('mp-geo', JSON.stringify(Object.fromEntries(GEO))); } catch { /* voll/privat */ }
      $$(`[data-geo="${q.k}"]`).forEach(el => { const tq = GEO.get(q.k); if (tq) el.textContent = tq; });
      if (geoQueue.length) await new Promise(res => setTimeout(res, 1100)); // Nominatim-Nutzungsregel: höchstens 1 Anfrage je Sekunde
    }
  } finally { geoBusy = false; }
}
export const CELL_LAT = 0.0025, CELL_LON = 0.0035;
export function cellCenterOf(cell) { const [a, b] = cell.split(':').map(Number); return [a * CELL_LAT, b * CELL_LON]; }
// V-1 (21.12.2026): Kalibrierung, Archiv, Tagesgang-Diagramm, Matrix, Zellen und Stationsquote liegen in web/calib-view.js (nachgeladen)
export const renderCalibPanel = (...a) => mod('ca').then(m => m.renderCalibPanel(...a));
