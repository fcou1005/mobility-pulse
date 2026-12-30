// Adresssuche (30.12.2026, lib/pulse-geocode.js): Ein Ausfall des Dienstes ist nicht „keine Adresse“ – nicht merken, nicht weiterfragen.
import assert from 'node:assert/strict';
import { geoQueue, geoText } from '../lib/pulse-geocode.js';

assert.equal(geoText({ address: { road: 'Königstraße', suburb: 'Mitte' } }), 'Königstraße, Mitte');
assert.equal(geoText({ error: 'Unable to geocode' }), null);

const run = async (answers) => {
  const cache = new Map(), asked = [], done = [], failed = [];
  let time = 1000;
  const add = geoQueue({ getJson: async (url) => { asked.push(url); return answers.shift(); }, cache, done: (k, v) => done.push([k, v]), unavailable: (k) => failed.push(k), now: () => time, wait: async () => {} });
  return { cache, asked, done, failed, add, tick: (ms) => { time += ms; } };
};
const pts = [{ k: 'a', lat: 48.1, lon: 9.1 }, { k: 'b', lat: 48.2, lon: 9.2 }, { k: 'c', lat: 48.3, lon: 9.3 }];
const ok = (road) => ({ ok: true, status: 200, json: { address: { road } } });

// Antworten kommen: gemerkt, auch „nichts gefunden“
let q = await run([ok('A-Straße'), { ok: true, status: 200, json: { error: 'Unable to geocode' } }, ok('C-Weg')]);
await q.add(pts);
assert.deepEqual([...q.cache], [['a', 'A-Straße'], ['b', null], ['c', 'C-Weg']]);
assert.deepEqual(q.failed, []);

// abgewiesen (429): nichts merken, keine weiteren Anfragen, alle offenen als „nicht abrufbar“ melden
q = await run([ok('A-Straße'), { ok: false, status: 429, json: null }, ok('B-Weg'), ok('C-Weg')]);
await q.add(pts);
assert.equal(q.asked.length, 2);
assert.deepEqual([...q.cache.keys()], ['a']);
assert.deepEqual(q.failed, ['b', 'c']);

// während der Pause wird nicht gefragt, die Orte werden gleich gemeldet
q.failed.length = 0;
await q.add(pts);
assert.equal(q.asked.length, 2);
assert.deepEqual(q.failed, ['b', 'c']);

// nach der Pause wieder versuchen
q.tick(5 * 60e3);
await q.add(pts);
assert.deepEqual([...q.cache.keys()], ['a', 'b', 'c']);

// gar nicht erreichbar (kein Status)
q = await run([{ ok: false, status: 0, json: null }]);
await q.add(pts);
assert.equal(q.cache.size, 0);
assert.equal(q.asked.length, 1);

console.log('ok: Adresssuche merkt Ausfälle nicht als fehlende Adresse');
