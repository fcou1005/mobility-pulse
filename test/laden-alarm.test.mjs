// Alarm „Ladestationen gestört“ (30.12.2026): einmal je Störung, Text mit Üblich-Wert und Betreiber, Ausfall des Abrufs meldet nichts doppelt.
import assert from 'node:assert/strict';
import * as AL from '../lib/pulse-alarme.js';

const latest = { sources: [], groups: {} }, now = Date.parse('2026-12-30T10:00:00Z');
const x = { ags: '06436011', name: 'Schwalbach am Taunus', points: 50, broken: 34, usual: 0.06, since: now - 3600e3, op: ['Stadtwerke', 30] };
const snap = (laden) => AL.snapshot({ latest, laden });
const s0 = snap([]), s1 = snap([x]);
const a1 = AL.detect(s0, s1, { now });
assert.equal(a1.length, 1);
assert.deepEqual([a1[0].kind, a1[0].ags, a1[0].level, a1[0].op], ['laden', '06436011', 'warn', null]);
assert.equal(a1[0].title, 'Ladestationen in Schwalbach am Taunus: viele gestört');
assert.equal(a1[0].text, '34 von 50 Ladepunkten sind gestört (68 %), üblich sind dort 6 %. Die meisten bei Stadtwerke (30). Laut Meldungen der Betreiber (MobiData BW).');

// dieselbe Störung im nächsten Lauf: nichts; neue Störung später: wieder
const s2 = snap([{ ...x, broken: 36 }]);
assert.deepEqual(AL.detect(s1, s2, { now: now + 3600e3 }), []);
assert.equal(AL.detect(s2, snap([{ ...x, since: now + 7200e3 }]), { now: now + 9000e3 }).length, 1);

// Abruf ausgefallen (laden: null): Gemeldetes bleibt gemerkt
const s3 = snap(null);
assert.deepEqual(AL.detect(s1, s3, { now: now + 3600e3 }), []);
assert.deepEqual(AL.detect(s3, s2, { now: now + 7200e3 }), []);

// erster Lauf ohne Stand davor meldet nichts; Thema ist eingetragen, ohne eigenen Feed je Gemeinde
assert.deepEqual(AL.detect(null, s1, { now }), []);
assert.ok(AL.KINDS.includes('laden') && !AL.FEED_KINDS.includes('laden') && AL.KIND_DE.laden === 'Ladestationen gestört');
console.log('laden-alarm: ok');
