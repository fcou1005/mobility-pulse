// Portal-Störung: was fehlt wirklich (portalGaps, lib/pulse-portal.js, 30.12.2026). Anlass: die Startseite meldete „84 Quellen fehlen“,
// davon liefen 55 über einen gleichnamigen Feed; eingefrorenes Bolt und cambio NRW gingen in der Zahl unter.
import { portalGaps } from '../lib/pulse-portal.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

const DAY = 86400e3, at = Date.parse('2026-12-30T16:00:00Z');
const url = (k) => `https://www.mobilitaetsdaten.nrw/api/systemadapter-gbfs-provider/feed/v2.3/${k}/gbfs.json`;
const src = (id, operator, name, status, more = {}) => ({ id, operator, name, status, url: url(id), errors: [], directories: ['mobidrom_nrw'], municipalities: ['05315000'], ...more });
const gone = { errors: ['Manifest ausgefallen'] };

const voiLive = src('mobidrom_voi-koeln:source-voi-koeln', 'Voi', 'Voi Köln · source-voi-koeln', 'live');
const voiBundle = src('mobidrom_voi-nrw:source-voi-koeln', 'Voi', 'Gebündelte Daten Voi NRW · source-voi-koeln', 'error', gone);
const voiParent = src('mobidrom_voi-nrw', 'Voi', 'Gebündelte Daten Voi NRW', 'error', { errors: ['Timeout'], municipalities: [] });
const bolt = (z, name, ageDays, more = {}) => src(`mobidrom_bolt-${z}:source-bolt-${z}`, 'Bolt', `${name} · source-bolt-${z}`, 'stale', { vehicleFeedAgeMs: ageDays * DAY, counts: { vehicles: 1000 }, ...more });
const boltKoeln = bolt('koeln-bonn', 'Bolt Köln-Bonn', 8);
const boltKoelnBundle = src('mobidrom_bolt-nrw:source-bolt-koeln-bonn', 'Bolt', 'Gebündelte Daten Bolt NRW · source-bolt-koeln-bonn', 'stale', { vehicleFeedAgeMs: 8 * DAY, counts: { vehicles: 1000 } });
const boltDo = bolt('dortmund-bochum', 'Bolt Dortmund-Bochum', 8);
const cambio = (z, name, ageDays) => src(`mobidrom_cambio-${z}:source-cambio-${z}`, 'cambio', `${name} · source-cambio-${z}`, 'stale', { stationFeedAgeMs: ageDays * DAY, vehicleFeedAgeMs: null, counts: { vehicles: 0, stations: 90 } });
const ruhr = src('mobidrom_nextbike-nrw:source-nextbike-metropolrad-ruhr', 'nextbike', 'Gebündelte Daten nextbike NRW · source-nextbike-metropolrad-ruhr', 'error', { ...gone, lastVehicles: 14 });

const all = [boltKoelnBundle, voiLive, voiBundle, voiParent, boltKoeln, boltDo, cambio('aachen', 'cambio Aachen', 10), cambio('regio', 'cambio Regio', 3), ruhr];
const g = portalGaps(all, at);

assert(g.covered.has(voiBundle.id), 'gleichnamiger Feed läuft → Doppeleintrag, kein Ausfall');
assert(g.covered.has(voiParent.id), 'Sammeleintrag ohne eigene Gemeinde → kein Ausfall');
assert(g.covered.has(boltKoelnBundle.id) && !g.covered.has(boltKoeln.id), 'derselbe eingefrorene Feed zweimal → einmal gezählt, der Eintrag der Region bleibt');
assert(g.missing.length === 5, `fünf Feeds fehlen wirklich (${g.missing.map((m) => m.id).join(' ')})`);
const byOp = Object.fromEntries(g.operators.map((o) => [o.operator, o]));
assert(g.operators.map((o) => o.operator).join(',') === 'Bolt,cambio,nextbike', `Anbieter nach Gewicht (Fahrzeuge und Stationen im letzten Stand) (${g.operators.map((o) => o.operator)})`);
assert(JSON.stringify(byOp.Bolt.regions) === '["Dortmund-Bochum","Köln-Bonn"]', `Regionen aus dem Quellennamen (${JSON.stringify(byOp.Bolt.regions)})`);
assert(byOp.Bolt.since === at - 8 * DAY && !byOp.Bolt.partly, 'alle Regionen seit demselben Tag');
assert(byOp.cambio.since === at - 10 * DAY && byOp.cambio.partly, 'verschiedene Tage → ältester, als „teils“ gekennzeichnet');
assert(JSON.stringify(byOp.nextbike.regions) === '["Metropolrad Ruhr"]' && byOp.nextbike.since === null, `nur im Bündel: Region aus der Feed-Kennung, ohne Alter kein Datum (${JSON.stringify(byOp.nextbike)})`);

// Auswahl auf ein Gebiet: nur, was dort fehlt
const area = portalGaps(all, at, (s) => s.id === boltDo.id);
assert(area.operators.length === 1 && area.operators[0].regions.join() === 'Dortmund-Bochum' && area.covered.has(voiBundle.id), 'Gebiet: Anbieter nur aus dem Gebiet, Doppeleinträge bleiben erkannt');

// Ohne ausgefallenes Verzeichnis: nichts verändern (eingefrorene Quellen zählen wie bisher)
const quiet = portalGaps([boltKoeln, voiLive], at);
assert(quiet.missing.length === 0 && quiet.covered.size === 0, 'kein Portal-Ausfall → keine Sonderbehandlung');
