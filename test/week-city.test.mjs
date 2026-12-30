// Trefferquote des Wochenausblicks je Stadt (30.12.2026, lib/pulse-forecast-week.js): festhalten, mit dem gezählten Tag vergleichen.
import assert from 'node:assert/strict';
import * as WA from '../lib/pulse-forecast-week.js';

const day = (k) => `2026-11-${String(20 + k).padStart(2, '0')}`, seven = (v) => new Array(7).fill(v);
const week = (i) => ({ days: Array.from({ length: 7 }, (_, k) => day(i + 1 + k)), DE: seven(1000), ty: {}, ags: { '08111000': seven(120), '09162000': seven(200), '05315000': seven(50) } });
const vhAgs = { '08111000': seven(400), '09162000': seven(500), '05315000': seven(100) };

// gemerkt werden nur die größten Städte, mit den Fahrzeugstunden, mit denen der Ausblick rechnet
let st = WA.weekRecord({}, week(0), day(0), 7, seven(5000), vhAgs, 2);
assert.deepEqual(Object.keys(st[day(0)].ags).sort(), ['08111000', '09162000']);
assert.deepEqual(st[day(0)].va['08111000'], seven(400));
for (let i = 1; i < 3; i++) st = WA.weekRecord(st, week(i), day(i), 7, seven(5000), vhAgs, 2);

// gezählt: Stuttgart 100 statt 120 (20 % zu hoch); München an allen Tagen mit Datenausfall (halbe Fahrzeugstunden) – zählt nicht
const actualOf = () => ({ DE: 900, vh: 5000, 'ags:08111000': 100, 'ags:09162000': 80, va: { '08111000': 400, '09162000': 250 } });
const A = WA.weekAccuracy(st, actualOf, day(4));
assert.deepEqual(A.ags['08111000'], [6, 0.2, 0.2]); // Ausgaben 0..2, je bis gestern: 3 + 2 + 1 Vergleiche
assert.equal(A.ags['09162000'], undefined);

// zu wenige Vergleiche: nichts ausweisen
const early = WA.weekAccuracy(WA.weekRecord({}, week(0), day(0), 7, seven(5000), vhAgs, 2), actualOf, day(2));
assert.deepEqual(early.ags, {});

// Tagessummen: Städte nur auf Wunsch, mit ihren beobachteten Fahrzeugstunden
const h = new Map([['DE', Array(24).fill(1)], ['ags:08111000', Array(24).fill(2)], ['ags:09162000', Array(24).fill(3)]]);
assert.deepEqual(WA.dayTotals(h), { DE: 24 });
assert.deepEqual(WA.dayTotals(h, null, { '08111000': 390 }), { DE: 24, 'ags:08111000': 48, va: { '08111000': 390 } });
console.log('week-city: ok');

// Stadtwerte liegen in einer eigenen Datei (forecast/week-cities.json): log.json lädt auch die Seite
const sp = WA.splitCities(st);
assert.equal(sp.week[day(0)].ags, undefined);
assert.equal(sp.week[day(0)].va, undefined);
assert.deepEqual(sp.cities[day(0)].va['08111000'], seven(400));
assert.deepEqual(WA.joinCities(sp.week, sp.cities), st);
assert.deepEqual(WA.joinCities(sp.week, null), sp.week); // Datei fehlt: Deutschland-Werte bleiben
assert.deepEqual(WA.joinCities(undefined, sp.cities), {});
console.log('week-city split: ok');
