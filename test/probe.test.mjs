// Tests für lib/pulse-probe.js (01.01.2027): neue Betreiber-Feeds deutscher Städte portionsweise suchen
import * as P from '../lib/pulse-probe.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

assert(P.probeSlugs('Tübingen, Universitätsstadt').join() === 'tubingen,tuebingen', 'Umlaut: beide Schreibweisen, ohne Zusatz nach dem Komma');
assert(P.probeSlugs('Ludwigshafen am Rhein, Stadt').join() === 'ludwigshafen', 'Flusszusatz fällt weg');
assert(P.probeSlugs('Villingen-Schwenningen').join() === 'villingen-schwenningen', 'Bindestrich bleibt');
assert(P.probeSlugs('Halle (Saale)').join() === 'halle', 'Klammerzusatz fällt weg');

const feature = (ags, name, pop) => ({ properties: { ags, name, pop } });
const direct = { dott: { operator: 'Dott', url: 'https://d.example/{city}' }, lime: { operator: 'Lime', url: 'https://l.example/{city}' } };
const list = P.probeList([feature('1', 'Kleinort', 900), feature('2', 'Beta', 30000), feature('3', 'Alpha', 500000)], direct);
assert(list.map((x) => `${x.k}:${x.c}`).join() === 'dott:alpha,lime:alpha,dott:beta,lime:beta', 'ab 20.000 Einwohnern, größte zuerst, je Anbieter');

// Portion: Bekanntes und schon Abgedecktes überspringen, Zeiger läuft um
const opts = { covered: (op, ags) => op === 'Lime' && ags === '3', known: (u) => u === 'https://d.example/beta', hits: [], n: 2 };
let r = P.nextProbes(list, { ...opts, cursor: 0 });
assert(r.todo.map((x) => x.url).join() === 'https://d.example/alpha,https://l.example/beta' && r.cursor === 0, 'übersprungen: abgedeckt und bekannt; am Ende wieder von vorn');
r = P.nextProbes(list, { ...opts, n: 1, cursor: 0 });
assert(r.todo.length === 1 && r.cursor === 1, 'Zeiger merkt sich die Stelle');
r = P.nextProbes(list, { ...opts, known: () => true, hits: [{ k: 'dott', c: 'beta', url: 'https://d.example/beta' }], n: 9, cursor: 0 });
assert(r.todo.length === 1 && r.todo[0].url === 'https://d.example/beta', 'frühere Treffer werden nachgeprüft');

// Treffer behalten: nur „gibt es nicht“ (404/410) entfernt, eine kurze Störung nicht
const hits = [{ k: 'dott', c: 'a', url: 'u1' }, { k: 'dott', c: 'b', url: 'u2' }];
const out = P.mergeHits(hits, [{ k: 'dott', c: 'a', url: 'u1', status: 'gone' }, { k: 'dott', c: 'b', url: 'u2', status: 'error' }, { k: 'lime', c: 'c', url: 'u3', status: 'ok' }, { k: 'lime', c: 'd', url: 'u4', status: 'error' }]);
assert(out.map((h) => h.url).join() === 'u2,u3', 'neuer Treffer dazu, verschwundener raus, Störung ändert nichts');
assert(P.statusOf(new Error('HTTP 404')) === 'gone' && P.statusOf(new Error('Timeout')) === 'error', '404 heißt weg, Timeout nicht');

// ein Treffer braucht Fahrzeuge oder Stationen (Bird führt Städte mit leerer Liste)
const doc = (o) => JSON.stringify({ data: o });
const feeds = (names) => doc({ de: { feeds: names.map((n) => ({ name: n, url: `https://x.example/${n}` })) } });
const net = (map) => async (url) => { if (url in map) return map[url]; throw new Error('HTTP 404'); };
assert(await P.probeOne('https://x.example/gbfs', net({ 'https://x.example/gbfs': feeds(['free_bike_status']), 'https://x.example/free_bike_status': doc({ bikes: [{ bike_id: 1 }] }) })) === 'ok', 'Feed mit Fahrzeugen zählt');
assert(await P.probeOne('https://x.example/gbfs', net({ 'https://x.example/gbfs': feeds(['vehicle_status']), 'https://x.example/vehicle_status': doc({ vehicles: [] }) })) === 'error', 'leere Fahrzeugliste zählt nicht');
assert(await P.probeOne('https://x.example/gbfs', net({ 'https://x.example/gbfs': feeds(['station_information']), 'https://x.example/station_information': doc({ stations: [{}] }) })) === 'ok', 'Stationen genügen');
assert(await P.probeOne('https://x.example/nix', net({})) === 'gone', 'Adresse gibt es nicht');
assert(await P.probeOne('https://x.example/gbfs', async () => 'kein JSON') === 'error', 'kaputte Antwort ist eine Störung');
