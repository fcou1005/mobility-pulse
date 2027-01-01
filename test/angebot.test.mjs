// Tests für lib/pulse-angebot.js (01.01.2027): neue Anbieter, neue Städte, abgezogene Flotten – ohne Fehlalarm bei Feed-Störungen
import * as A from '../lib/pulse-angebot.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

const day = (i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
const cur = (n, o = {}) => ({ n, types: { scooter: n }, src: ['s1'], shown: true, ...o });
const live = () => true, down = () => false;
const names = { a: 'Alphastadt', b: 'Betadorf', c: 'Gammaburg' };
/** ein Lauf; opts.healthy: Feeds laufen */
const step = (state, i, current, o = {}) => A.update(state, { day: day(i), now: Date.UTC(2027, 0, 1 + i, 12), current, history: o.history || {}, healthy: o.healthy || live, name: (a) => names[a] || a });
const kinds = (r) => r.events.map((e) => `${e.t}:${e.ags}:${e.op}`).join(',');

// erster Lauf: alles Vorhandene ist der Ausgangsstand
let r = step(null, 0, { 'a|Voi': cur(300) });
assert(r.events.length === 0 && r.state.since === day(0), 'erster Lauf meldet nichts');

// neuer Anbieter: erst am zweiten Tag, mehrere Läufe am selben Tag zählen einmal
r = step(r.state, 1, { 'a|Voi': cur(300), 'a|Lime': cur(40) });
assert(r.events.length === 0, 'neuer Anbieter: erster Tag noch nicht gemeldet');
r = step(r.state, 1, { 'a|Voi': cur(300), 'a|Lime': cur(40) });
assert(r.events.length === 0, 'zweiter Lauf desselben Tages zählt nicht doppelt');
r = step(r.state, 2, { 'a|Voi': cur(300), 'a|Lime': cur(40) });
assert(kinds(r) === 'neu:a:Lime' && r.events[0].n === 40 && r.events[0].name === 'Alphastadt', 'neuer Anbieter am zweiten Tag gemeldet');
r = step(r.state, 3, { 'a|Voi': cur(300), 'a|Lime': cur(40) });
assert(r.events.length === 0 && r.state.items.length === 1, 'nur einmal gemeldet, Eintrag bleibt in der Liste');

// neue Stadt: dort gab es vorher nichts
r = step(r.state, 4, { 'b|Bolt': cur(25) }); r = step(r.state, 5, { 'b|Bolt': cur(25) });
assert(kinds(r) === 'stadt:b:Bolt', 'neue Stadt als solche gemeldet');

// Kleinstmengen und vereinzelte Fahrzeuge melden nichts
let q = step(step(null, 0, { 'a|Voi': cur(300) }).state, 1, { 'a|Voi': cur(300), 'c|Voi': cur(4), 'b|Voi': cur(30, { shown: false }) });
q = step(q.state, 2, { 'a|Voi': cur(300), 'c|Voi': cur(4), 'b|Voi': cur(30, { shown: false }) });
assert(q.events.length === 0, 'unter 10 Fahrzeugen oder „vereinzelt“: keine Meldung');

// abgezogen: Feed läuft, drei volle Tage fast leer
let w = step(null, 0, { 'a|Dott': cur(1500) });
for (const i of [1, 2, 3]) { w = step(w.state, i, { 'a|Dott': cur(4) }); assert(w.events.length === 0, `Tag ${i} leer: noch nicht abgezogen`); }
w = step(w.state, 4, { 'a|Dott': cur(4) });
assert(kinds(w) === 'weg:a:Dott' && w.events[0].r === 1500 && w.events[0].since === day(0), 'nach drei vollen Tagen „abgezogen“ mit früherer Flotte');
w = step(w.state, 5, { 'a|Dott': cur(4) });
assert(w.events.length === 0, 'abgezogen nur einmal');
w = step(w.state, 20, { 'a|Dott': cur(900) }); w = step(w.state, 21, { 'a|Dott': cur(900) });
assert(kinds(w) === 'zurueck:a:Dott', 'wieder da nach zwei Tagen');

// ein voller Lauf am selben Tag hebt den leeren auf (nächtliches Einsammeln)
let n = step(null, 0, { 'a|Voi': cur(100) });
for (const i of [1, 2, 3, 4, 5]) { n = step(n.state, i, { 'a|Voi': cur(0) }); n = step(n.state, i, { 'a|Voi': cur(100) }); }
assert(n.state.pairs['a|Voi'].s === 'da' && n.events.length === 0, 'nachts leer, tags voll: nicht abgezogen');

// Feed gestört: nicht „abgezogen“, erst nach 21 Tagen „keine Daten mehr“
let s = step(null, 0, { 'a|Bolt': cur(800) });
for (let i = 1; i <= 20; i++) s = step(s.state, i, {}, { healthy: down });
assert(s.state.pairs['a|Bolt'].s === 'da' && !s.state.items.length, '20 Tage Störung: keine Meldung');
s = step(s.state, 21, {}, { healthy: down });
assert(kinds(s) === 'still:a:Bolt', 'nach 21 Tagen „keine Daten mehr“');

// Ausgangsstand aus der Tageshistorie: was dort lief, ist nicht „neu“, und ein Abzug davor wird erkannt
/** @type {[string, number[]][]} */ const rows = [['a|Dott|scooter', [1400, 1500, 1500, 1600]], ['b|Lime|ebike', [50, 60, 60]], ['c|Zeus|scooter', [80]]];
const daily = { series: Object.fromEntries(rows.map(([k, xs]) => [k, Object.fromEntries(xs.map((x, i) => [day(i - xs.length), [x - 5, x]]))])) };
const hist = A.seedFromDaily(daily);
assert(hist['a|Dott'].n === 1500 && hist['a|Dott'].last === day(-1) && hist['b|Lime'].n === 60 && !hist['c|Zeus'], 'Historie: Median je Paar, Eintagsfliegen zählen nicht');
let h = step(null, 0, { 'a|Dott': cur(4) }, { history: hist });
h = step(h.state, 1, { 'a|Dott': cur(4), 'b|Lime': cur(60) }); h = step(h.state, 2, { 'a|Dott': cur(4), 'b|Lime': cur(60) });
assert(h.events.length === 0, 'aus der Historie bekanntes Paar ist nicht neu');
h = step(h.state, 3, { 'a|Dott': cur(4) }); h = step(h.state, 4, { 'a|Dott': cur(4) });
assert(kinds(h) === 'weg:a:Dott', 'Abzug vor dem ersten Lauf wird erkannt');

// Paare und Quellen aus latest.json
const latest = {
  groups: { 'a|Voi|scooter': { total: 100 }, 'a|Voi|ebike': { total: 20 }, 'b|Lime|scooter': { total: 12 } },
  municipalities: { a: { presence: { ops: { Voi: 'aktiv' } } }, b: { presence: { ops: { Lime: 'vereinzelt' } } } },
  sources: [{ id: 'v1', operator: 'Voi', status: 'live', municipalities: ['a'] }, { id: 'v2', operator: 'Voi', status: 'retired', municipalities: ['a'] }, { id: 'l1', operator: 'Lime', status: 'stale', municipalities: ['b'] }],
};
const c = A.currentPairs(latest);
assert(c['a|Voi'].n === 120 && c['a|Voi'].types.ebike === 20 && c['a|Voi'].src.join() === 'v1' && c['a|Voi'].shown && !c['b|Lime'].shown, 'Paare: Summe je Anbieter, Quellen, „vereinzelt“ ausgeblendet');
const ok = A.healthyOf(latest);
assert(ok(['v1']) && !ok(['l1']) && !ok([]) && !ok(['weg']), 'gesund nur, wenn eine Quelle des Paars läuft');

// Alarm-Einträge: je Gemeinde einer, ab drei Gemeinden gebündelt
const ev = ['a', 'b', 'c'].map((ags) => ({ t: 'neu', ags, op: 'Lime', name: names[ags], n: 30, types: { ebike: 30 }, day: day(2) }));
const al = A.alarmItems(ev, 123);
assert(al.length === 3 && al[0].kind === 'angebot' && al[0].title === 'Lime: neu in Alphastadt' && /30 E-Bikes/.test(al[0].text) && al[0].bundle?.title === 'Lime: neu in 3 Gemeinden' && al[0].level === 'info', 'Alarm-Einträge mit Sammeltitel');
assert(A.alarmItems([{ t: 'weg', ags: 'a', op: 'Dott', name: 'Alphastadt', n: 4, r: 1500, since: '2027-01-01', day: day(4) }], 1)[0].level === 'warn', 'Abzug als Warnung');

// Sammelmeldung für Push und Protokoll, eigene Alarmart nur im Gesamt-Feed
const AL = await import('../lib/pulse-alarme.js');
const b = AL.bundleItems(A.alarmItems(ev, 5), (a) => names[a]);
assert(b.length === 1 && b[0].title === 'Lime: neu in 3 Gemeinden' && b[0].text === 'Betroffen: Alphastadt, Betadorf, Gammaburg.' && b[0].kind === 'angebot', 'eine Sammelnachricht mit den Gemeinden');
assert(AL.KINDS.includes('angebot') && !AL.FEED_KINDS.includes('angebot') && !!AL.KIND_DE.angebot, 'Alarmart „angebot“ nur im Gesamt-Feed der Gemeinde');

// Liste auf der Seite: je Tag, Art und Anbieter eine Zeile, Filter Gebiet und Anbieter, nur die letzten 30 Tage
const it = (t, ags, op, day) => ({ t, ags, op, name: `Ort ${ags}`, day, at: 0, n: 20, types: { scooter: 20 } });
const items = [it('weg', '2', 'Dott', '2027-01-05'), it('weg', '1', 'Dott', '2027-01-05'), it('neu', '1', 'Lime', '2027-01-05'), it('stadt', '3', 'Bolt', '2027-01-02'), it('neu', '1', 'Voi', '2026-11-01')];
const g = A.groupItems(items, { day: '2027-01-06' });
const show = (x) => x.map((r) => `${r.day} ${r.t} ${r.op} ${r.places.map((p) => p.ags).join('+')}`).join('; ');
if (show(g) !== '2027-01-05 weg Dott 1+2; 2027-01-05 neu Lime 1; 2027-01-02 stadt Bolt 3') throw new Error(`Gruppen: ${show(g)}`);
console.log('ok: Liste fasst je Tag, Art und Anbieter zusammen, Neues zuerst, Älteres als 30 Tage fehlt');
if (show(A.groupItems(items, { day: '2027-01-06', scope: '1' })) !== '2027-01-05 weg Dott 1; 2027-01-05 neu Lime 1') throw new Error('Filter Gebiet');
if (show(A.groupItems(items, { day: '2027-01-06', op: 'Lime' })) !== '2027-01-05 neu Lime 1') throw new Error('Filter Anbieter');
console.log('ok: Gebiet und Anbieter filtern die Liste');

// Gefunden beim ersten echten Lauf (1.01.2027): Bundessummen der Historie sind keine Gemeinde, und eine Quelle zählt auch ohne Fahrzeuge
const seeded = A.seedFromDaily({ series: { 'DE||scooter': { '2026-12-01': [1, 500], '2026-12-02': [1, 500], '2026-12-03': [1, 500] } } });
if (Object.keys(seeded).length) throw new Error(`Bundessumme als Gemeinde: ${Object.keys(seeded)}`);
const cleaned = A.update({ since: '2027-01-01', pairs: { 'DE|': { s: 'da', r: 9, ok: '2027-01-01', l: 0, src: [] } }, items: [] }, { day: '2027-01-02', now: 0, current: {}, healthy: () => false });
if ('DE|' in cleaned.state.pairs) throw new Error('alter Summeneintrag bleibt im Stand');
const quiet = A.currentPairs({ groups: {}, sources: [{ id: 'dott_s', operator: 'Dott', status: 'stale', municipalities: ['08111000'] }], municipalities: {} });
if (quiet['08111000|Dott']?.n !== 0 || quiet['08111000|Dott'].src.join() !== 'dott_s') throw new Error(`Quelle ohne Fahrzeuge: ${JSON.stringify(quiet)}`);
const base = A.update(null, { day: '2027-01-01', now: 0, current: quiet, history: { '08111000|Dott': { n: 764, last: '2026-12-26' } }, healthy: () => false });
if (base.state.pairs['08111000|Dott'].src.join() !== 'dott_s') throw new Error('Ausgangsstand ohne Quelle');
const only = A.update(base.state, { day: '2027-01-02', now: 0, current: { '1|Neu': { n: 0, types: {}, src: ['x'], shown: false } }, healthy: () => false });
if ('1|Neu' in only.state.pairs) throw new Error('leerer Eintrag ohne Vorgeschichte bleibt');
console.log('ok: Bundessummen zählen nicht; Quellen ohne Fahrzeuge werden gemerkt');
