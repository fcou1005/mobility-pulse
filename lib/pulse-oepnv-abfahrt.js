// @ts-check
// Mobility Pulse — Abfahrts-Prognose je Fahrt (11.12.2026, ÖPNV-1 der Arbeitsliste): „Kommt dieser Bus zu spät?“ für jede Abfahrt einer Station
// und jede Stunde einer Linie. Grundlage ist, was oepnv/<AGS>.json schon trägt – kein neuer Abruf: die Stadtprognose je Ortsstunde (prognose.next, laufende Stunde aus prognose.eval.series,
// Anteil der Halte ≥ 5 Min. verspätet, mit Kalender, Lage und Tageskorrektur), die Zuverlässigkeit der Linie (lines.rows) und der Haltestelle (rows),
// beide mit Halbwertszeit 7 Tage gezählt.
// Modell (relatives Risiko): p = Stadt(Stunde) × Linie ÷ Stadt × (Haltestelle ÷ Stadt)^stationExp. Linie und Haltestelle werden zum Stadtmittel
// gezogen (k Halte, wie Empirical Bayes); die Haltestelle zählt nur mit dem Exponenten stationExp, weil sie oft fast nur von derselben Linie
// bedient wird und sonst doppelt zählte. Mittlere Verspätung in Minuten: die der Linie (ebenso zum Stadtmittel gezogen) × √(Stadt(Stunde) ÷ Stadt)
// × √(Haltestelle ÷ Stadt).
// Selbstprüfung (abfEval im Sammler): jeder Halt mit gemeldeter Verspätung seit dem letzten Lauf gegen die Prognose aus der Datei des vorigen
// Laufs (also ohne Vorgriff); Brier-Wert (mittleres Quadrat von Prognose − eingetreten) gegen „nur der Stadtwert der Stunde“.
// Kalibrierung je Stadt (11.12.2026, nach dem ersten Tag Selbstprüfung: Prognose fast überall auf falschem Niveau, Bonn 11 % vorhergesagt / 4,5 %
// eingetreten, Stuttgart 4,5 / 3,0, Berlin 5,0 / 6,3): p wird mit cal = (eingetreten + calK) ÷ (Σ unkalibrierte Prognose + calK) aus der
// Selbstprüfung der letzten evalDays Tage multipliziert (calK Halte-Äquivalente ziehen kleine Städte zu 1, Grenzen calMin–calMax). Die
// Selbstprüfung schreibt dafür die unkalibrierte Prognose mit (Spalte pRaw), sonst regelte der Faktor sich selbst weg.
// Nachts und tagsüber getrennt (12.12.2026, N-9): dieselbe Kalibrierung je Teil (nachts = Ortsstunde ab nightFrom bis vor nightTo), sobald ein
// Teil mindestens calMinPart Halte hat; sonst gilt der Faktor der ganzen Stadt. Liegen beide Niveaus gleich, sind beide Faktoren ≈ cal.
import { dayOf, hourOf } from './pulse-track-rules.js';

export const ABF = Object.freeze({ k: 50, stationExp: 0.5, cap: 0.95, lateSec: 300, keepDays: 14, evalDays: 7, minEval: 200, calK: 30, calMin: 0.4, calMax: 2.5, nightFrom: 22, nightTo: 6, calMinPart: 3000 });
/** Ortsstunde nachts? @param {number} at */
export const isNight = (at) => { const h = hourOf(at); return h >= ABF.nightFrom || h < ABF.nightTo; };

/**
 * Modell aus oepnv/<AGS>.json: { c, cMin, next: Map('Tag|Stunde' → Anteil), lines: Map('Linie|Art' und 'Linie' → [Halte, verspätet, min]),
 * stations: Map(Name → [Halte, verspätet, min]), cal (Kalibrierung der Stadt, 1 ohne Selbstprüfung) } oder null ohne Prognose oder Linien.
 * @param {any} city
 */
export function abfModel(city) {
  const P = city?.prognose, L = city?.lines?.rows; if (!P?.next?.length || !L?.length) return null;
  let n = 0, late = 0, mn = 0, mw = 0; const lines = new Map(), stations = new Map();
  for (const r of L) { if (!(r[2] > 0)) continue; n += r[2]; late += r[4] || 0; if (r[5] != null) { mn += r[5] * r[2]; mw += r[2]; } const v = [r[2], r[4] || 0, r[5]]; lines.set(`${r[0]}|${r[1]}`, v); if (!lines.has(r[0])) lines.set(r[0], v); }
  if (!(n > 0) || !(late > 0)) return null;
  for (const r of city.rows || []) if (r[4] > 0 && !stations.has(r[1])) stations.set(r[1], [r[4], r[6] || 0, r[7]]);
  // next beginnt erst mit der nächsten vollen Stunde; die laufende Stunde (Prognose aus den Vortagen) steht in eval.series [Tag, Stunde, Prognose, …]
  const next = new Map(); for (const x of [...(P.eval?.series || []), ...P.next]) if (x?.[2] != null) next.set(`${x[0]}|${x[1]}`, x[2]);
  const E = city.abfahrt?.eval, cal = Number(E?.cal), cN = Number(E?.calNacht), cD = Number(E?.calTag);
  return { c: late / n, cMin: mw > 0 ? mn / mw : 0, next, mean: P.mean?.late ?? null, lines, stations, cal: cal > 0 ? cal : 1, calN: cN > 0 ? cN : null, calD: cD > 0 ? cD : null };
}

/** zum Stadtmittel gezogener Anteil (k Halte) @param {number[]|undefined} v @param {number} c */
const shrunk = (v, c, k = ABF.k) => (v ? (v[1] + k * c) / (v[0] + k) : c);

/**
 * Prognose einer Abfahrt: { p (Anteil ≥ 5 Min., kalibriert), pRaw (unkalibriert), min (mittlere Verspätung), pCity (Stadt in dieser Stunde), n (Halte der Linie) } oder null.
 * @param {any} m abfModel @param {{ line?: string|null, art?: string|null, station?: string|null, at: number }} q
 */
export function departureForecast(m, { line = null, art = null, station = null, at }) {
  if (!m) return null;
  const pc = m.next.get(`${dayOf(at)}|${hourOf(at)}`) ?? m.mean ?? m.c, hr = m.c > 0 ? pc / m.c : 1;
  const lv = line != null ? m.lines.get(`${line}|${art}`) || m.lines.get(line) : undefined, sv = station != null ? m.stations.get(station) : undefined;
  const rL = shrunk(lv, m.c) / m.c, rS = shrunk(sv, m.c) / m.c;
  const raw = Math.min(ABF.cap, pc * rL * Math.pow(rS, ABF.stationExp)), p = Math.min(ABF.cap, raw * ((isNight(at) ? m.calN : m.calD) ?? m.cal ?? 1));
  const mL = lv && lv[2] != null ? (lv[2] * lv[0] + ABF.k * m.cMin) / (lv[0] + ABF.k) : m.cMin;
  return { p: Math.round(p * 1000) / 1000, pRaw: raw, min: Math.round(mL * Math.sqrt(Math.max(0, hr)) * Math.pow(rS, ABF.stationExp) * 10) / 10, pCity: pc, n: lv ? Math.round(lv[0]) : 0 };
}

/**
 * Stunden einer Linie aus der Stadtprognose (die nächsten hours Stunden ab der Stunde von now): [{ day, hour, p, min }].
 * @param {any} m @param {string} line @param {string|null} art @param {number} now @param {number} [hours]
 */
export function lineHours(m, line, art, now, hours = 12) {
  if (!m) return [];
  const out = [], h0 = Math.floor(now / 3600e3) * 3600e3;
  for (let i = 0; i < hours; i++) { const at = h0 + i * 3600e3; if (!m.next.has(`${dayOf(at)}|${hourOf(at)}`)) continue; const f = departureForecast(m, { line, art, at }); if (f) out.push({ day: dayOf(at), hour: hourOf(at), p: f.p, min: f.min }); }
  return out;
}

/**
 * Selbstprüfung eines Laufs: events [[Linie, Art, Station, Zeit ms, Verspätung s]] (Halte mit Angabe seit dem letzten Lauf) gegen das Modell des
 * vorigen Laufs. Rückgabe je Ortstag [Tag, n, eingetreten, Σ p, Σ Brier, Σ Brier nur Stadt, Σ |min − Ist| min, Σ p unkalibriert, nachts n, nachts eingetreten,
 * nachts Σ p unkalibriert, tags n, tags eingetreten, tags Σ p unkalibriert] (eingetreten = ≥ lateSec).
 * @param {any} m @param {any[][]} events
 */
export function abfEvalRun(m, events) {
  /** @type {Map<string, number[]>} */ const by = new Map(); if (!m) return [];
  for (const [line, art, station, at, delay] of events || []) {
    const f = departureForecast(m, { line, art, station, at }); if (!f) continue; const y = delay >= ABF.lateSec ? 1 : 0, d = dayOf(at);
    let a = by.get(d); if (!a) by.set(d, a = new Array(13).fill(0));
    a[0]++; a[1] += y; a[2] += f.p; a[3] += (f.p - y) ** 2; a[4] += (f.pCity - y) ** 2; a[5] += Math.abs(f.min - Math.max(0, delay) / 60); a[6] += f.pRaw;
    const j = isNight(at) ? 7 : 10; a[j]++; a[j + 1] += y; a[j + 2] += f.pRaw;
  }
  return [...by].map(([d, a]) => [d, ...a]);
}

/** Zeile auf 13 Summen bringen: ältere Zeilen (vor der Kalibrierung) ohne pRaw – dort war p unkalibriert; vor dem 12.12.2026 ohne Teile (0) @param {any[]} r */
const full = (r) => { const a = r.slice(1); if (a.length < 7) a[6] = a[2]; for (let i = 7; i < 13; i++) a[i] ??= 0; return a; };
/** Tageszeilen zusammenführen (gleicher Tag addiert), höchstens keepDays Tage @param {any[][]|null|undefined} prev @param {any[][]} add */
export function mergeAbfEval(prev, add) {
  /** @type {Map<string, number[]>} */ const by = new Map((prev || []).map(r => [r[0], full(r)]));
  for (const r of add || []) { const a = by.get(r[0]), b = full(r); if (!a) by.set(r[0], b); else for (let i = 0; i < a.length; i++) a[i] += b[i]; }
  return [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-ABF.keepDays).map(([d, a]) => [d, ...a.map(x => Math.round(x * 1000) / 1000)]);
}

/**
 * Zusammenfassung der letzten evalDays Tage für oepnv/<AGS>.json abfahrt.eval: { days, n, late, p, pRaw, cal, calNacht, calTag, teile, brier, brierCity, better, maeMin } oder null
 * unter minEval Halten. better: Brier mindestens 2 % kleiner als „nur Stadtwert der Stunde“. cal: Kalibrierung für die nächsten Läufe.
 * @param {any[][]|null|undefined} rows
 */
export function abfSummary(rows) {
  const r = (rows || []).slice(-ABF.evalDays), s = new Array(13).fill(0); for (const x of r) { const a = full(x); for (let i = 0; i < 13; i++) s[i] += a[i]; }
  if (s[0] < ABF.minEval) return null;
  const q = (/** @type {number} */ x) => Math.round(x / s[0] * 10000) / 10000;
  const calOf = (/** @type {number} */ late, /** @type {number} */ raw) => Math.round(Math.min(ABF.calMax, Math.max(ABF.calMin, (late + ABF.calK) / (raw + ABF.calK))) * 1000) / 1000;
  const cal = calOf(s[1], s[6]), part = (/** @type {number} */ j) => (s[j] >= ABF.calMinPart ? calOf(s[j + 1], s[j + 2]) : null);
  const sh = (/** @type {number} */ j) => [Math.round(s[j]), ...[s[j + 1], s[j + 2]].map(x => (s[j] > 0 ? Math.round(x / s[j] * 10000) / 10000 : null))], teile = s[7] + s[10] > 0 ? { nacht: sh(7), tag: sh(10) } : null; // [Halte, eingetreten, p unkalibriert]
  return { days: r.length, n: Math.round(s[0]), late: q(s[1]), p: q(s[2]), pRaw: q(s[6]), cal, calNacht: part(7), calTag: part(10), teile, brier: q(s[3]), brierCity: q(s[4]), better: s[3] <= 0.98 * s[4], maeMin: Math.round(s[5] / s[0] * 10) / 10 };
}
