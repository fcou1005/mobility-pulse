// Messlöcher in der Prognose (28.12.2026 abends): eine Lochstunde darf den Bestand derselben Stunde am nächsten Tag nicht senken, bundesweite Löcher gelten für
// alle Anbieter, Chronos bekommt sie als fehlende Werte, und das Niveau eines Sonntags wandert nicht in den Montag.
import * as FC from '../lib/pulse-forecast.js';
import * as EN from '../lib/pulse-forecast-ens.js';
import { chronosInput } from '../lib/pulse-chronos.js';

let ok = 0, bad = 0; const assert = (/** @type {any} */ c, /** @type {string} */ m) => { if (c) { ok++; console.log('ok:', m); } else { bad++; console.log('FEHLER:', m); } };
const K = '08111000|Voi|scooter', full = (/** @type {number} */ x) => new Array(24).fill(x);
{ // Bestand: Stunde 13 am Vortag halb gemessen
  const v = full(6000); v[13] = 900; const day = (/** @type {string} */ d, /** @type {number[]} */ vmin, /** @type {any} */ out = undefined) => ({ day: d, cls: () => 0, hourMin: full(60), groups: { [K]: { start: full(10), vmin } }, complete: true, ...(out ? { out } : {}) });
  const D = [day('2026-12-14', full(6000)), day('2026-12-15', v)], M = [D[0], { ...D[1], out: { [K]: 1 << 13 } }];
  assert(FC.lastExposure(D).get(K)[13] === 15 && FC.lastExposure(M).get(K)[13] === 100 && FC.lastExposure(M).get(K)[12] === 100, 'Lochstunde: Bestand der Stunde kommt vom Tag davor (100 statt 15 Fahrzeugstunden)');
}
{ // bundesweites Loch: großer Anbieter halb, kleiner unter der Schwelle
  const shape = Array.from({ length: 24 }, (_, h) => (h < 6 ? 20 : 100)), docs = Array.from({ length: 12 }, (_, i) => { const d = `2026-11-${String(16 + i).padStart(2, '0')}`; return { day: d, groups: { [K]: { start: shape.map(x => x * 10) }, '05315000|Klein|scooter': { start: shape.map(x => x / 10) } } }; });
  docs[9].groups[K].start = docs[9].groups[K].start.map((/** @type {number} */ x, /** @type {number} */ h) => (h === 11 ? x * 0.6 : x)); docs[9].groups['05315000|Klein|scooter'].start[11] = 0;
  const H = FC.holeMasks(docs), m = H.masks[docs[9].day] || {};
  assert(H.list.some(x => x[2] === '*' && x[1] === 11) && (m[K] >> 11) & 1 && (m['05315000|Klein|scooter'] >> 11) & 1 && Object.keys(H.masks).length === 1, 'bundesweites Loch (60 %): gilt für alle Anbieter, andere Tage unberührt');
  const ny = docs.map((d, i) => ({ ...d, day: i === 9 ? '2026-12-31' : d.day })); assert(!FC.holeMasks(ny).list.some(x => x[2] === '*'), 'Silvester: kein bundesweites Loch angenommen');
  const now = Date.parse('2026-11-28T00:00:00+01:00'), doc = docs.map(d => ({ ...d, runs: Array.from({ length: 72 }, (_, i) => [Date.parse(`${d.day}T00:20:00+01:00`) + i * 1200e3 - 1000, 1200e3, 1]), groups: { [K]: { start: d.groups[K].start, vmin: full(6000) } } }));
  const a = chronosInput({ docs: doc, now }), b = chronosInput({ docs: doc, now, masks: H.masks }), at = 9 * 24 + 11;
  assert(a?.groups[0].y[at] != null && b?.groups[0].y[at] === null && b?.groups[0].e[at] === null && b?.groups[0].y[at + 1] != null, 'Chronos: Lochstunde fehlt, statt als Einbruch zu gelten');
}
{ // Niveau: Sonntag → Montag nicht, Montag → Dienstag schon
  const L = (/** @type {string} */ d) => EN.klassikLevel({ scooter: [0, 0, 2000, 1000] }, EN.KLASSIK, d), f = (/** @type {string} */ from, /** @type {string} */ to) => EN.applyLevel([10], () => 'a|b|scooter', L(from), () => to)[0];
  assert(f('2026-12-20', '2026-12-21') === 10 && f('2026-12-21', '2026-12-22') > 13 && f('2026-12-19', '2026-12-20') > 13 && f('2026-12-18', '2026-12-19') === 10, 'Niveau des Vortags nur zwischen gleichartigen Tagen');
}
assert(Object.keys(FC.keepEvals({ evalVersion: 9, evals: { a: 1 } })).length === 1, 'neue Fassung behält die Wertungen von Fassung 9');
console.log(`\n${ok} ok, ${bad} Fehler`); if (bad) process.exit(1);
