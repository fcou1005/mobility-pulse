// Wochenblick je Gemeinde (24.12.2026, lib/pulse-week.js): 7-Tage-Reihe des Bestands, Standzeiten je Tag, Vergleich mit gestern zur gleichen Uhrzeit
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as W from '../lib/pulse-week.js';
import { SCHEMA, familyOf } from '../lib/pulse-schema.js';
import { run as woche } from '../scripts/collect/34-woche.mjs';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Tagesmittel wie history/daily.json: [available, total, disabled, lowBattery, stations, stationsEmptyDock, runs]
const row = (total) => [total, total, 0, 0, 0, 0, 40];
const days = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9'];
const series = (vals) => Object.fromEntries(days.map((d, i) => [d, vals[i] == null ? undefined : row(vals[i])]).filter(([, v]) => v));
const daily = {
  days, fields: ['available', 'total', 'disabled', 'lowBattery', 'stations', 'stationsEmptyDock', 'runs'],
  series: {
    '08111000|Voi|scooter': series([1, 100, 101, 102, 103, 104, 105, 106, 107]),
    '08111000|Bolt|scooter': series([1, 50, 50, 50, null, 50, 50, 50, 50]),
    '08111000|Neu|scooter': series([null, null, null, null, null, null, null, 9, 9]), // erst seit zwei Tagen: zählt nicht mit
    'DE||scooter': series([500, 500, 500, 500, 500, 500, 500, 500, 500]), // Deutschland gesamt: keine Gemeinde
    '08111000|Voi|bike': series([9, 9, 9, 9, 9, 9, 9, 9, 9]),
    '08115003|Voi|scooter': series([10, 10, 10, 10, 10, 10, 10, 10, 10]),
  },
  breaks: { '08115003|Voi|scooter': 'd4' },
};
const F = W.fleetDays(daily);
assert(eq(F.days, days.slice(-8)), 'Fenster: die letzten acht Verlaufstage');
assert(eq(F.ags['08111000'], [150, 151, 152, null, 154, 155, 156, 157]), 'Summe E-Scooter der durchgehend liefernden Anbieter; Tag mit ausgefallenem Anbieter bleibt leer; Räder und Neulinge zählen nicht');
assert(eq(F.ags['08115003'], [null, null, 10, 10, 10, 10, 10, 10]), 'Tage vor einer Bruchmarke sind nicht vergleichbar');

// Gleiche Uhrzeit gestern
const H = 3600e3, now = Date.UTC(2026, 11, 24, 12);
const today = { day: 'd9', t: [now - H, now], series: { '08111000|Voi|scooter': { total: [1, 110] }, '08111000|Bolt|scooter': { total: [1, 60] }, '08111000|Lime|scooter': { total: [1, 70] }, '08111000|Voi|bike': { total: [1, 5] } } };
const yest = { day: 'd8', t: [now - 30 * H, now - 24 * H + 5 * 60e3, now - 20 * H], series: { '08111000|Voi|scooter': { total: [1, 100, 2] }, '08111000|Bolt|scooter': { total: [1, 65, 2] }, '08111000|Lime|scooter': { total: [1, null, 2] } } };
const S = W.sameTime(today, yest, now);
assert(eq(S['08111000'], [170, 165]), 'jetzt gegen gestern zur gleichen Uhrzeit, nur Anbieter mit Wert an beiden Zeitpunkten');
assert(eq(W.sameTime(today, { day: 'd8', t: [now - 30 * H], series: yest.series }, now), {}), 'kein Lauf in der Stunde um „vor 24 Stunden“: kein Vergleich');
assert(eq(W.sameTime(today, null, now), {}), 'ohne gestrigen Verlauf: kein Vergleich');
assert(eq(W.sameTime(today, yest, now, { '08111000|Bolt|scooter': 'd9' })['08111000'], [110, 100]), 'Reihe mit Bruchmarke heute zählt nicht');

// Standzeiten je Gemeinde aus idle.json: Klasse „> 72 h“ ist Spalte 5, letzte Spalte die Summe
const idle = { groups: { '08111000|Voi|scooter': [1, 1, 1, 1, 1, 4, 20], '08111000|Bolt|scooter': [0, 0, 0, 0, 0, 2, 10], '08115003|Voi|scooter': [5, 0, 0, 0, 0, 0, 5] } };
assert(eq(W.idleCounts(idle), { '08111000': [6, 30], '08115003': [0, 5] }), 'über 72 Stunden und alle je Gemeinde');

// Dokument: fortgeschrieben, heutiger Stand im letzten Feld
const prev = { days: days.slice(-9, -1), ags: { '08111000': { w: [null, null, null, null, null, null, 7, 9], a: [null, null, null, null, null, null, 30, 31] } } };
const D = W.weekDoc({ prev, daily, idle, today, yesterday: yest, now });
assert(D.at === now && eq(D.days, days.slice(-8)), 'Stand und Tage');
assert(eq(D.ags['08111000'].n, [150, 151, 152, null, 154, 155, 156, 157]), 'Bestandsreihe');
assert(D.ags['08111000'].w.at(-1) === 6 && D.ags['08111000'].a.at(-1) === 30, 'heutige Standzeiten im letzten Feld');
assert(D.ags['08111000'].w.at(-2) === 9 && D.ags['08111000'].w.at(-3) === 7, 'frühere Tage aus dem vorigen Stand, am Datum ausgerichtet');
assert(eq(D.ags['08111000'].s, [170, 165]), 'Vergleich mit gestern');
assert(!('s' in D.ags['08115003']) && D.ags['08115003'].w.length === 8, 'ohne Vergleich kein Feld; Reihen immer acht Werte');

// „Seit gestern“ für die Seite
const alarms = { items: [{ ags: '08111000', at: now - 2 * H }, { ags: '08111000', at: now - 30 * H }, { ags: '08115003', at: now - H }] };
const P = W.sinceParts({ week: D, alarms, ags: '08111000', now });
assert(P.fleet === 5 && P.idle === -3 && P.alarms === 1, 'Unterschiede: 5 mehr E-Scooter, 3 weniger über 72 h, 1 neuer Alarm');
const quiet = W.sinceParts({ week: { at: now, days: D.days, ags: { x: { s: [1003, 1000], w: [2, 3], a: [9, 9], n: [] } } }, alarms: null, ags: 'x', now });
assert(quiet.fleet === 0 && quiet.idle === 0 && quiet.alarms === 0, 'kleine Schwankungen gelten als unverändert (Bestand: unter 1 % oder 5; Standzeiten: unter 3)');
assert(W.sinceParts({ week: { ...D, at: now - 4 * H }, alarms, ags: '08111000', now }) === null, 'Stand älter als drei Stunden: keine Zeile');
assert(W.sinceParts({ week: null, alarms, ags: '08111000', now }) === null && W.sinceParts({ week: D, alarms, ags: '99999999', now }) === null, 'ohne Daten: keine Zeile');

// Sammler-Phase „woche“: liest daily.json, die beiden letzten Verlaufstage und idle.json, schreibt history/week.json und führt ihn fort
const dir = await mkdtemp(path.join(tmpdir(), 'mp-week-'));
await mkdir(path.join(dir, 'history'), { recursive: true });
const put = (f, o) => writeFile(path.join(dir, f), JSON.stringify(o));
await put('history/daily.json', daily); await put('history/d9.json', today); await put('history/d8.json', yest); await put('idle.json', idle);
await woche({ DATA: dir, now, log: () => {} });
const one = JSON.parse(await readFile(path.join(dir, 'history', 'week.json'), 'utf8'));
assert(one.schemaVersion === SCHEMA.history && one.at === now && eq(one.ags['08111000'].s, [170, 165]), 'Phase schreibt history/week.json mit Formatversion');
await put('history/week.json', { ...one, ags: { '08111000': { ...one.ags['08111000'], w: one.ags['08111000'].w.map((v, i) => (i === 6 ? 9 : v)) } } });
await woche({ DATA: dir, now: now + 60e3, log: () => {} });
const two = JSON.parse(await readFile(path.join(dir, 'history', 'week.json'), 'utf8'));
assert(two.ags['08111000'].w[6] === 9 && two.ags['08111000'].w[7] === 6, 'nächster Lauf behält die früheren Tage');
await woche({ DATA: await mkdtemp(path.join(tmpdir(), 'mp-week-leer-')), now, log: () => {} });
assert(true, 'ohne Verlauf kein Fehler');
assert(familyOf('history/week.json')?.family === 'history' && familyOf('history/week.json')?.def === 'week', 'Datenvertrag kennt die Datei');

assert(Object.keys(one.ags).every(a => /^\d{8}$/.test(a)), 'nur Gemeinden mit 8-stelligem Schlüssel, keine Gesamtreihe');

console.log(`\n${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
