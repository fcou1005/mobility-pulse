// Orte der Veranstaltungen und Wirkung je Ort (lib/pulse-event-places.js, 7.12.2026)
import * as EP from '../lib/pulse-event-places.js';
import * as CX from '../lib/pulse-context.js';
import { CELL_LAT, CELL_LON } from '../lib/pulse-track-rules.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

// Orte: Stadion (größtes der Gemeinde, nur 1./2. Liga), Programmseite, gepflegter Eintrag mit gleichem Ortsnamen; Länder über den Verein
const venues = { venues: [
  { id: 'Q1', name: 'Arena Nord', cap: 60000, lat: 48.79, lon: 9.23, types: 'Fußballstadion', ags: '08111000' },
  { id: 'Q2', name: 'Kleines Stadion', cap: 8000, lat: 48.80, lon: 9.24, types: 'Stadion', ags: '08111000' },
  { id: 'Q3', name: 'Schleyerhalle', cap: 15000, lat: 48.792, lon: 9.226, types: 'Mehrzweckhalle', ags: '08111000' },
  { id: 'Q4', name: 'Altes Stadion', cap: 90000, lat: 48.7, lon: 9.1, types: 'zerstörtes Gebäude oder Bauwerk|Stadion', ags: '08111000' },
], events: [['https://x|1|Q3', 'Konzert', 0, 'Q3', null, null, 'https://x', 0]] };
const list = [
  { id: 'a', src: 'sport', liga: 'bl1', ags: ['08111000'], titel: 'VfB – Bayern', von: '2026-12-05T14:00', bis: '2026-12-05T18:00', noTime: 0 },
  { id: 'b', src: 'sport', liga: 'bl3', ags: ['08111000'], titel: 'Kickers – X', von: '2026-12-05T14:00', bis: '2026-12-05T18:00', noTime: 0 },
  { id: 'https://x|1|Q3', src: 'ort', ags: ['08111000'], titel: 'Konzert', von: '2026-12-03T20:00', bis: '2026-12-03T23:00', noTime: 0 },
  { id: 'c', src: 'liste', ags: ['08111000'], titel: 'Fest', ort: 'Schleyer-Halle', von: '2026-12-04T10:00', bis: '2026-12-04T22:00', noTime: 0 },
  { id: 'd', src: 'liste', ags: ['08111000'], titel: 'Markt', ort: 'Marktplatz', von: '2026-12-04T10:00', bis: '2026-12-04T22:00', noTime: 0 },
];
const P = EP.placeEvents(list, { venues });
assert(P.find(e => e.id === 'a')?.key === 'Q1' && !P.some(e => e.id === 'b') && P.find(e => e.id === 'https://x|1|Q3')?.key === 'Q3' && P.find(e => e.id === 'c')?.key === 'Q3' && !P.some(e => e.id === 'd'),
  `Heimspiel → größtes Fußballstadion (nicht das zerstörte, nicht 3. Liga), Programmseite → Spielort, Liste → gleicher Ortsname (${P.map(e => `${e.id}:${e.key}`).join(' ')})`);
const sport = { source: 'openfootball', clubs: [{ qid: 'Q9', keys: ['west ham united'], toks: [['west', 'ham', 'united']], lat: 51.5386, lon: -0.0166 }], searched: { 'Sparta FC': { qid: 'Q8', lat: 51.92, lon: 4.43 } } };
const lv = { venues: [{ id: 'Q10', name: 'London Stadium', cap: 62500, lat: 51.5387, lon: -0.0166, types: 'Stadion', ags: 'E1' }], events: [] };
const PL = EP.placeEvents([{ id: 'x', src: 'sport', ags: ['E1'], titel: 'West Ham United FC – Fulham FC (en.1, Anstoß 15:00)', von: '2026-12-05T15:00', bis: '2026-12-05T19:00', noTime: 0 },
  { id: 'y', src: 'sport', ags: ['N1'], titel: 'Sparta FC – PSV (nl.1, Anstoß 20:00)', von: '2026-12-05T20:00', bis: '2026-12-05T23:30', noTime: 0 }], { sport, venues: lv });
assert(PL[0]?.key === 'Q10' && PL[0].place === 'London Stadium' && PL[1]?.key === 'club:Q8' && PL[1].place === 'Sparta FC', 'Länder: Verein aus Wikidata, an den Spielort ≤ 1,5 km gehängt, sonst eigener Ort');

// Zellen und Bänder
const near = EP.cellsNear(48.79, 9.23);
assert(near.includes(`${Math.round(48.79 / CELL_LAT)}:${Math.round(9.23 / CELL_LON)}`) && near.length >= 9 && near.length <= 16, `Zellen ≤ 500 m um den Ort (${near.length})`);
assert(EP.windowBands({ von: '2026-12-05T14:00', bis: '2026-12-05T18:00' }).join() === '3,4' && EP.windowBands({ von: '2026-12-05T20:00', bis: '2026-12-06T00:30' }).join() === '5'
  && EP.windowBands({ von: '2026-12-05T10:00', bis: '2026-12-05T22:00', noTime: 2 }) === null, 'Bänder um das Fenster (Beginn − 1 h bis Ende + 1 h), ohne Uhrzeit keine');

// Wirkung: Samstag mit Heimspiel gegen andere Samstage/Sonntage ohne Termin; Werktage zählen nicht als Grundlinie
const c0 = `${Math.round(48.79 / CELL_LAT)}:${Math.round(9.23 / CELL_LON)}`, cell = (b3, b4) => { const a = new Array(28).fill(0); a[4 + 3] = b3; a[4 + 4] = b4; return a; };
const days = [
  { day: '2026-11-22', munis: { '08111000': { [c0]: cell(4, 6) } } }, { day: '2026-11-23', munis: { '08111000': { [c0]: cell(5, 5) } } },
  { day: '2026-11-25', munis: { '08111000': { [c0]: cell(40, 40) } } }, { day: '2026-11-29', munis: { '08111000': { [c0]: cell(6, 4) } } },
  { day: '2026-12-05', munis: { '08111000': { [c0]: cell(30, 90) } } },
];
const W = EP.venueEffects(P.filter(e => e.key === 'Q1'), days);
assert(W.Q1?.[0] === 1 && W.Q1[3] === 120 && W.Q1[4] === 10 && W.Q1[1] === 11 && W.Q1[5] === '2026-12-05', `Wirkung: 120 statt 10 Fahrten = ×12, Grundlinie nur aus Wochenenden (${JSON.stringify(W.Q1)})`);
assert(Object.keys(EP.venueEffects(P.filter(e => e.key === 'Q1'), days.slice(-2))).length === 0, 'zu wenige Tage ohne Termin → keine Wirkung');
assert(EP.effectText(11) === '×12' && EP.effectText(0.25) === '+25 %' && EP.effectText(-0.1) === '−10 %', 'Wirkung als Text: ab dreifach ×N, sonst Prozent');

// Fahrzeuge im Umkreis gegen den Schnitt der Gemeinde
const veh = [{ lat: 48.7905, lon: 9.2305, operator: 'A' }, { lat: 48.789, lon: 9.231, operator: 'B' }, { lat: 48.79, lon: 9.23, operator: 'A', disabled: true }, { lat: 48.80, lon: 9.25, operator: 'A' }];
const s = EP.supplyNear({ lat: 48.79, lon: 9.23 }, veh, { areaKm2: 10, inScope: 100 });
assert(s.n === 2 && s.ops.A === 1 && s.ops.B === 1 && s.ref === 7.9 && s.low, `Umkreis 500 m: 2 verfügbar (gesperrte nicht), Schnitt ≈ 7,9 → wenig (${JSON.stringify(s)})`);
// eventList → placeEvents mit echtem Aufbau (Spielort-Zeile)
const el = CX.eventList({ venues: { venues: venues.venues, events: [['https://x|1796500000000|Q3', 'Show', 1796500000000, 'Q3', null, null, 'https://x', 0]] }, now: 1796500000000 - 3600e3, pastDays: 1, aheadDays: 2 });
assert(EP.placeEvents(el, { venues: { venues: venues.venues, events: [['https://x|1796500000000|Q3', 'Show', 1796500000000, 'Q3', null, null, 'https://x', 0]] } })[0]?.key === 'Q3', 'Termin aus eventList findet seinen Spielort');
// Merkmal je Termin aus der gemessenen Wirkung (8.12.2026)
assert(EP.effectClass(null) === 'event' && EP.effectClass([3, 0.1, 0.3, 50, 48, 'd']) === 'none' && EP.effectClass([2, 0.1, 0.2, 50, 48, 'd']) === 'event'
  && EP.effectClass([2, 2.5, 4, 120, 30, 'd']) === 'big' && EP.effectClass([1, 30, 30, 190, 5, 'd']) === 'event',
  'ohne Wirkung ab 3 Terminen kein Merkmal, ab ×3 bei 2 Terminen wie ein Heimspiel, ein einzelner Termin entscheidet nichts');
