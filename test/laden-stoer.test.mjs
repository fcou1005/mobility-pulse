// Störungs-Alarm Ladepunkte (30.12.2026, lib/pulse-laden-stoer.js): meldet nur den Anstieg gegenüber dem Üblichen der Gemeinde.
import assert from 'node:assert/strict';
import * as ST from '../lib/pulse-laden-stoer.js';

const H = 3600e3, T0 = Date.UTC(2026, 0, 5);
const T = (broken, n = 100) => ({ '08111000': { ac: [n, 10, broken, 0] } });
const feed = (state, from, hours, broken, n) => { for (let i = 0; i < hours; i++) state = ST.updateFaults(state, T(broken, n), from + i * H); return state; };

// erst nach einem Tag Beobachtung: vorher keine Meldung, auch bei hohem Anteil
let s = feed(null, T0, 3, 40);
assert.deepEqual(ST.faults(s, T(40)), []);

// dauerhaft viel gestört ist „üblich“ und keine Meldung
s = feed(null, T0, 72, 30);
assert.deepEqual(ST.faults(s, T(30)), []);

// sprunghafter Anstieg: eine Meldung mit Üblich-Wert und Beginn
s = feed(null, T0, 48, 5);
s = ST.updateFaults(s, T(30), T0 + 48 * H);
let f = ST.faults(s, T(30));
assert.equal(f.length, 1);
assert.deepEqual([f[0].ags, f[0].broken, f[0].points, f[0].since], ['08111000', 30, 100, T0 + 48 * H]);
assert.ok(Math.abs(f[0].usual - 0.05) < 0.01, `üblich ${f[0].usual}`);

// bleibt die Störung, bleibt der Beginn; der Üblich-Wert zieht nur langsam nach
s = feed(s, T0 + 49 * H, 10, 30);
f = ST.faults(s, T(30));
assert.equal(f[0].since, T0 + 48 * H);
assert.ok(f[0].usual < 0.08, `üblich ${f[0].usual}`);

// kleines Schwanken beendet die Meldung nicht, erst die Rückkehr in die Nähe des Üblichen
s = ST.updateFaults(s, T(14), T0 + 60 * H);
assert.equal(ST.faults(s, T(14)).length, 1);
s = ST.updateFaults(s, T(6), T0 + 61 * H);
assert.deepEqual(ST.faults(s, T(6)), []);

// kleine Gemeinden und kleine Zahlen zählen nicht
s = feed(null, T0, 48, 0, 30);
s = ST.updateFaults(s, T(20, 30), T0 + 48 * H);
assert.deepEqual(ST.faults(s, T(20, 30)), []);
s = feed(null, T0, 48, 0, 50);
s = ST.updateFaults(s, T(9, 50), T0 + 48 * H);
assert.deepEqual(ST.faults(s, T(9, 50)), []);

// mehrere Läufe in derselben Stunde zählen für den Üblich-Wert nur einmal
s = null; for (let i = 0; i < 100; i++) s = ST.updateFaults(s, T(5), T0 + i * 60e3);
assert.equal(s.g['08111000'][1], 2);

// Betreiber mit den meisten Störungen aus den Standorten (Spalten wie SITE)
const byLand = { '08': { op: ['A', 'B'], o: [[0, 0, '', 0, '08111000', 4, 0, 0, 0, 0, 0, 2, 0], [0, 0, '', 1, '08111000', 20, 0, 0, 0, 0, 0, 12, 0], [0, 0, '', 0, '09162000', 9, 0, 0, 0, 0, 0, 9, 0]] } };
assert.deepEqual(ST.topBroken(byLand, '08111000'), ['B', 12]);
assert.deepEqual(ST.topBroken(byLand, '01001000'), null);
// Ende zu Ende: nach zwei ruhigen Tagen steht die Störung mit Ortsname und Betreiber in laden/lage.json
const { mkdtemp, readFile, rm } = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
const { publishLaden } = await import('../scripts/energie/laden-stand.mjs');
const dir = await mkdtemp(path.join(os.tmpdir(), 'stoer-')), ids = Array.from({ length: 100 }, (_, i) => `DEA${i}`);
const st = { evse: Object.fromEntries(ids.map(k => [k, ['08111000', 'ac']])), o: Object.fromEntries(ids.map(k => [k, 's1'])), s: { s1: [48.78, 9.18, 'Hauptstraße 1', 'Netze', 'Stuttgart'] } };
const E = (bad) => ids.map((k, i) => ({ site: 'x', ref: k, status: i < bad ? 'OUTOFORDER' : 'AVAILABLE' }));
const pub = (bad, now) => publishLaden({ dir, st, entries: E(bad), sources: [], done: 0, changed: false, now, tz: 'Europe/Berlin', log: () => {} });
for (let i = 0; i < 48; i++) await pub(2, T0 + i * H);
assert.deepEqual((await pub(2, T0 + 48 * H)).stoer, []); // berechnet, nichts auffällig
// Aufbaulauf (Stamm unvollständig): Feld fehlt, damit der Alarm das Gemeldete gemerkt lässt
assert.equal((await publishLaden({ dir, st, entries: E(2), sources: [], partial: true, done: 0, changed: false, now: T0 + 48 * H, tz: 'Europe/Berlin', log: () => {} })).stoer, undefined);
await pub(35, T0 + 49 * H);
const L = JSON.parse(await readFile(path.join(dir, 'lage.json'), 'utf8'));
assert.deepEqual(L.stoer.map(x => [x.ags, x.name, x.broken, x.points, x.op]), [['08111000', 'Stuttgart', 35, 100, ['Netze', 35]]]);
await rm(dir, { recursive: true, force: true });
console.log('laden-stoer: ok');
