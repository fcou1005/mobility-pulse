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
// stundengenau (8.12.2026): cells-orte statt Bändern – Fenster 13–18 Uhr (Beginn 14, Ende 18 Uhr), Grundlinie nur aus Tagen mit Stundenwerten
{ const h = (vals) => { const a = new Array(24).fill(0); for (const [k, v] of Object.entries(vals)) a[k] = v; return a; };
  const hourly = new Map([['2026-11-22', { Q1: h({ 14: 2, 15: 3, 20: 50 }) }], ['2026-11-29', { Q1: h({ 13: 4, 16: 2 }) }], ['2026-11-26', { Q1: h({ 15: 6 }) }], ['2026-12-05', { Q1: h({ 13: 10, 17: 80, 18: 40, 19: 30 }) }]]);
  assert(EP.windowHours({ von: '2026-12-05T14:00', bis: '2026-12-05T18:00' }).join() === '13,14,15,16,17,18' && EP.windowHours({ von: '2026-12-05T20:30', bis: '2026-12-06T00:30' }).join() === '19,20,21,22,23', 'Fensterstunden: Beginn − 1 h bis Ende + 1 h, über Mitternacht bis 23 Uhr');
  const Wh = EP.venueEffects(P.filter(e => e.key === 'Q1'), [], { hourly });
  assert(Wh.Q1?.[3] === 130 && Wh.Q1[4] === 5.5 && Wh.Q1[6] === 1 && Wh.Q1[0] === 1, `stundengenau: 130 statt 5,5 (Abendspitze 20 Uhr am Vergleichstag zählt nicht, Werktag 26.11. nicht in der Grundlinie) (${JSON.stringify(Wh.Q1)})`); }
// Sammler: Fahrtbeginne je Stunde um die Orte (scripts/collect/orte-stunden.mjs) – privat am laufenden Tag, nach Tagesende mit Unterdrückung unter 3
{ const { mkdtempSync, writeFileSync, readFileSync, existsSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const { venueHours } = await import('../scripts/collect/orte-stunden.mjs');
  const DATA = mkdtempSync(path.join(tmpdir(), 'os-d-')), TRACK_DIR = mkdtempSync(path.join(tmpdir(), 'os-t-')), log = () => {};
  writeFileSync(path.join(DATA, 'veranstaltungen.json'), JSON.stringify({ venues: [{ id: 'Q1', name: 'Arena', cap: 60000, lat: 48.79, lon: 9.23 }, { id: 'Q9', name: 'Klein', cap: 900, lat: 48.7, lon: 9.1 }] }));
  const c0 = `${Math.round(48.79 / CELL_LAT)}:${Math.round(9.23 / CELL_LON)}`, c1 = `${Math.round(48.79 / CELL_LAT) + 1}:${Math.round(9.23 / CELL_LON)}`, far = `${Math.round(48.9 / CELL_LAT)}:${Math.round(9.23 / CELL_LON)}`;
  const tr = (day, hour, starts, ends = {}) => ({ day, hour, gap: false, cells: new Map([['08111000', new Map([...new Set([...Object.keys(starts), ...Object.keys(ends)])].map(c => [c, [starts[c] || 0, ends[c] || 0, 0, 0]]))]]) });
  await venueHours({ DATA, TRACK_DIR, log }, { tr: tr('2026-12-05', 17, { [c0]: 20, [c1]: 5, [far]: 99 }, { [c0]: 9, [far]: 50 }) });
  await venueHours({ DATA, TRACK_DIR, log }, { tr: tr('2026-12-05', 20, { [c0]: 2 }) });
  const before = existsSync(path.join(DATA, 'cells-orte', '2026-12-05.json'));
  await venueHours({ DATA, TRACK_DIR, log }, { tr: tr('2026-12-06', 0, {}) });
  const pub = JSON.parse(readFileSync(path.join(DATA, 'cells-orte', '2026-12-05.json'), 'utf8'));
  assert(!before && pub.venues.Q1[17] === 25 && pub.venues.Q1[20] === 0 && pub.hidden === 2 && !pub.venues.Q9 && pub.runs === 2 && pub.ankunft?.Q1?.[17] === 9, `Orte je Stunde: 25 Fahrtbeginne 17 Uhr (Zellen ≤ 500 m), 2 um 20 Uhr unterdrückt, erst nach Tagesende öffentlich (${JSON.stringify(pub.venues.Q1)})`); }
// Treffer der Veranstaltungsziele (8.12.2026): Schätzung vor dem Termin, Abgleich danach, Angebot als Grenze
{ const t0 = Date.parse('2026-12-09T18:00:00Z'), e = { key: 'Q1|x', ags: '08111000', place: 'MHPArena', title: 'VfB – Lille', beginn: t0, need: 70, avail: 23 };
  let L = EP.recordTarget([], e, { now: t0 - 2 * 3600e3, day: '2026-12-09', pk: 'Q1' });
  L = EP.recordTarget(L, { ...e, avail: 31 }, { now: t0 - 1800e3, day: '2026-12-09', pk: 'Q1' }); L = EP.recordTarget(L, { ...e, avail: 5 }, { now: t0 + 600e3, day: '2026-12-09', pk: 'Q1' });
  assert(L.length === 1 && L[0].avail === 23 && L[0].availLast === 31, 'Ziel: einmal je Termin, Bestand bei der ersten Schätzung und zuletzt vor Beginn');
  const M = EP.matchTargets(L, [['Q1', '2026-12-09', 40, 12, 'h']], '2026-12-10');
  assert(M[0].measured?.extra === 28 && M[0].measured.limited && M[0].measured.how === 'h' && EP.matchTargets(L, [['Q1', '2026-12-09', 40, 12, 'h']], '2026-12-09')[0].measured === null,
    `Abgleich am Folgetag: 28 Fahrten mehr bei 31 Fahrzeugen und Bedarf 70 → durch das Angebot begrenzt (${JSON.stringify(M[0].measured)})`); }
// Ziele aus den Treffern lernen (8.12.2026): Median zusätzliche Fahrten / Bedarf ab 2 Terminen, mindestens ×1,3 und früher, wo das Angebot 2-mal nicht reichte
{ const z = (pk, need, extra, limited = false, needBase) => ({ pk, need, ...(needBase ? { needBase } : {}), measured: { extra, limited } });
  const F = EP.targetFactors([z('A', 100, 50), z('A', 100, 70), z('B', 40, 30, true), z('B', 40, 35, true), z('C', 50, 200), z('C', 50, 150), z('D', 60, 60), z('E', 52, 26, false, 40), z('E', 40, 40)]);
  assert(F.A?.f === 0.6 && F.A.n === 2 && F.A.earlierH === 0 && F.B?.f === 1.3 && F.B.lim === 2 && F.B.earlierH === 1.5 && F.C?.f === 1.5 && !F.D && F.E?.f === 0.82,
    `Faktor je Ort: begrenzt auf 0,6…1,5, Angebot zu knapp → mindestens 1,3 und 1,5 Stunden früher, ab 2 Terminen, Bezug ohne frühere Anpassung (${JSON.stringify(F)})`);
  const R = EP.recordTarget([], { key: 'B|1', ags: '1', place: 'X', title: 'Y', beginn: 1e12, need: 52, needBase: 40, avail: 3 }, { now: 1e12 - 3600e3, day: '2026-12-10', pk: 'B' });
  assert(R[0].need === 52 && R[0].needBase === 40, 'Protokoll hält den Bedarf vor der Anpassung fest (kein Lernen auf schon Gelerntem)'); }
// Disposition: Ziele an Veranstaltungsorten (lib/pulse-ops-extern.js eventSpots), Faktor seit forecast 1.22 mitgeführt
{ const { eventSpots } = await import('../lib/pulse-ops-extern.js'), now = Date.parse('2026-12-09T15:00:00Z');
  const S = eventSpots([[48.79, 9.23, 'MHPArena', 'VfB – Lille', now + 3 * 3600e3, 91, 1.3], [48.8, 9.2, 'Alt', 'ohne Faktor', now + 3600e3, 20], [48.8, 9.2, 'Fern', 'zu spät', now + 9 * 3600e3, 99]], { now, share: 0.5 });
  assert(S.length === 2 && S[0].target === 25 && S[0].event.factor === 1.3 && S[1].target === 10 && S[1].event.factor === 1, `Ziele mit Anteil des Anbieters, höchstens 25, Faktor mit Standard 1 (${JSON.stringify(S.map(x => [x.target, x.event.factor]))})`); }
// Uhrzeit aus der Abreisekurve (8.12.2026, Format 1.23): 30 min vor der Spitze, nicht nach dem Ende; im Plan bis zur Spitze
{ const { eventSpots, eventReadyAt } = await import('../lib/pulse-ops-extern.js'), b = Date.parse('2026-12-09T19:30:00Z'), end = b + 110 * 60e3;
  assert(eventReadyAt({ beginn: b, end, peakMin: 25 }) === end - 5 * 60e3 && eventReadyAt({ beginn: b, end, peakMin: -10 }) === end - 40 * 60e3 && eventReadyAt({ beginn: b, end, peakMin: 70 }) === end
    && eventReadyAt({ beginn: b, end }) === end && eventReadyAt({ beginn: b }) === b + 2 * 3600e3, 'bereit 30 min vor der Spitze, spätestens zum Ende, ohne Kurve zum Ende, ohne Ende Beginn + 2 h');
  const row = [48.79, 9.23, 'MHPArena', 'VfB – Lille', b, 60, 1, end, 40, 1.5];
  const S1 = eventSpots([row], { now: end + 30 * 60e3 }), S2 = eventSpots([row], { now: end + 50 * 60e3 }), S3 = eventSpots([row.slice(0, 7)], { now: b + 2.5 * 3600e3 });
  assert(S1.length === 1 && S1[0].event.ready === end && S1[0].event.peakMin === 40 && S1[0].event.durH === 1.5 && !S2.length && !S3.length, 'Ziel bleibt bis zur Spitze der Abreise im Plan (ohne Ende bis Beginn + 2 h)'); }
// Abreisekurve je Ort (8.12.2026): Spitze nach dem Ende aus cells-orte, gegen Tage derselben Art ohne Termin
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08']) hourly.set(d, { V1: base.slice() });
  const ev1 = base.slice(); ev1[19] = 10; ev1[22] = 44; ev1[23] = 26; hourly.set('2026-12-09', { V1: ev1 }); // Spiel 20:30–22:20: Spitze 22–23 Uhr, 23 Uhr noch über der Hälfte
  const ev2 = base.slice(); ev2[21] = 34; ev2[22] = 12; hourly.set('2026-12-10', { V1: ev2 }); // Ende 20:50: Spitze 21–22 Uhr
  const e = (day, von, bis) => ({ key: 'Q1', vid: 'V1', von: `${day}T${von}`, bis: `${day}T${bis}`, place: 'MHPArena' });
  const K = EP.departureCurves([e('2026-12-09', '20:30', '22:20'), e('2026-12-10', '18:30', '20:50'), { ...e('2026-12-11', '19:00', '21:00'), noTime: 3 }], hourly);
  assert(K.Q1?.[0] === 2 && K.Q1[1] === 25 && K.Q1[2] === 1.5 && K.Q1[3].length === 7 && K.Q1[3][3] === 20,
    `Spitze im Median 25 min nach dem Ende (+10 und +40), 1,5 Stunden, Profil ab Endstunde −3 (${JSON.stringify(K)})`);
  assert(Object.keys(EP.departureCurves([e('2026-12-09', '20:30', '22:20')], new Map([['2026-12-09', { V1: ev1 }]]))).length === 0, 'ohne Vergleichstage keine Kurve'); }
// Ergebnis nach dem Termin (8.12.2026): nur für Termine mit Alarm, einmal; Bilanz für den Wochenbericht
{ const t0 = Date.parse('2026-12-09T18:00:00Z'), e = { key: 'Q1|x', ags: '08111000', place: 'MHPArena', title: 'VfB – Lille', beginn: t0, need: 70, avail: 23 };
  let L = EP.recordTarget([], e, { now: t0 - 2 * 3600e3, day: '2026-12-09', pk: 'Q1', alarmed: new Set(['Q1|x']) });
  L = EP.recordTarget(L, { ...e, key: 'Q2|y', avail: 90 }, { now: t0 - 2 * 3600e3, day: '2026-12-09', pk: 'Q2', alarmed: new Set() });
  L = EP.matchTargets(L, [['Q1', '2026-12-09', 40, 12, 'h'], ['Q2', '2026-12-09', 80, 10, 'h']], '2026-12-10');
  const R1 = EP.targetResults(L, { now: t0 + 86400e3 }), R2 = EP.targetResults(R1.items, { now: t0 + 90000e3 });
  assert(L[0].alarmAt === t0 - 2 * 3600e3 && !L[1].alarmAt && R1.results.length === 1 && R1.results[0].follow && R1.results[0].kind === 'event' && /28 Fahrten mehr.*40 statt 12.*rund 70.*23 verfügbare.*Angebot war die Grenze/.test(R1.results[0].text) && !R2.results.length,
    `Ergebnis-Meldung nur für den gemeldeten Termin, einmal (${R1.results.map(x => x.text)})`);
  const S = EP.targetSummary(R1.items, '08111000', '2026-12-07', '2026-12-13');
  assert(S.n === 2 && S.limited === 1 && S.hit === 1 && EP.targetVerdict(R1.items[1]) === 'hit', `Bilanz der Woche: 2 Termine, 1 getroffen, 1 vom Angebot begrenzt (${JSON.stringify(S)})`); }
// Orte nach Nutzen (8.12.2026): zusätzliche Fahrten je Termin × kommende Termine
{ const V = EP.venueValue({ A: [3, 0.5, 1, 90, 30, 0.4, 0], B: [4, 0.1, 0.2, 40, 38, 0.1, 0], C: [2, -0.2, 0, 20, 25, -0.2, 0] },
    [{ key: 'A', beginn: 1 }, { key: 'A', beginn: 2 }, { key: 'A', beginn: 2 }, { key: 'B', beginn: 3 }, { key: 'B', beginn: 4 }, { key: 'B', beginn: 5 }, { key: 'C', beginn: 6 }, { key: 'D', beginn: 7 }]);
  assert(JSON.stringify(V) === '{"A":[2,60,120],"B":[3,2,6]}', `A: 2 Termine × 60 = 120, B: 3 × 2, C ohne Mehrfahrten und D ohne Wirkung draußen (${JSON.stringify(V)})`); }
// Anreise je Ort (8.12.2026): zusätzliche Fahrtenden 3 h vor Beginn bis vor der Endstunde; Disposition bringt nur den Rest
{ const base = Array.from({ length: 24 }, () => 2), ends = new Map();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) ends.set(d, { V1: base.slice() });
  const a = base.slice(); a[17] = 6; a[18] = 22; a[19] = 32; a[20] = 4; a[22] = 30; ends.set('2026-12-09', { V1: a }); // Beginn 19:30, Ende 22:00: 17–21 Uhr = 4+20+30+2+0 = 56
  const A = EP.arrivalEffects([{ key: 'Q1', vid: 'V1', von: '2026-12-09T19:30', bis: '2026-12-09T22:00', place: 'X' }], ends);
  assert(A.Q1?.[0] === 1 && A.Q1[1] === 56, `Anreise: 56 zusätzliche Fahrtenden von 16 bis 22 Uhr, die Abreise um 22 Uhr zählt nicht (${JSON.stringify(A)})`);
  const { eventSpots } = await import('../lib/pulse-ops-extern.js'), b = Date.parse('2026-12-09T18:30:00Z');
  const S = eventSpots([[48.79, 9.23, 'MHPArena', 'VfB', b, 60, 1, b + 9e6, null, null, 40], [48.8, 9.2, 'Halle', 'Konzert', b, 30, 1, b + 9e6, null, null, 0]], { now: b - 3600e3 });
  assert(S.length === 2 && S[0].event.place === 'Halle' && S[0].target === 25 && S[1].target === 20 && S[1].event.inflow === 40, `Ziel = Mehrbedarf − Anreise, danach geordnet (${JSON.stringify(S.map(x => [x.event.place, x.target]))})`); }
// Fahrtenden erst ab einem vollen Tag veröffentlichen (Arbeitsdatei vom 8.12. ohne e): angebrochener Tag ohne ankunft
{ const { publishVenueHours } = await import('../scripts/collect/orte-stunden.mjs'), { mkdtempSync, readFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const DATA = mkdtempSync(path.join(tmpdir(), 'os-p-')), h = { Q1: Array.from({ length: 24 }, (_, i) => (i === 20 ? 9 : 0)) };
  await publishVenueHours(DATA, { day: '2026-12-08', h, e: h, runs: 3 }); await publishVenueHours(DATA, { day: '2026-12-09', h, e: h, eFull: true, runs: 3 });
  const a = JSON.parse(readFileSync(path.join(DATA, 'cells-orte', '2026-12-08.json'), 'utf8')), b = JSON.parse(readFileSync(path.join(DATA, 'cells-orte', '2026-12-09.json'), 'utf8'));
  assert(!a.ankunft && a.venues.Q1[20] === 9 && b.ankunft?.Q1?.[20] === 9, 'angebrochener Tag ohne Fahrtenden, voller Tag mit'); }
// Spiele ohne Uhrzeit (dateOnly) zählen in der Wirkung, aber nicht in Abreisekurve und Anreise
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { V1: base.slice() });
  const a = base.slice(); a[20] = 40; hourly.set('2026-12-09', { V1: a });
  const e = { key: 'Q1', vid: 'V1', von: '2026-12-09T12:00', bis: '2026-12-09T23:00', place: 'X', dateOnly: true };
  assert(!Object.keys(EP.departureCurves([e], hourly)).length && !Object.keys(EP.arrivalEffects([e], hourly)).length && EP.windowBands(e)?.length, 'dateOnly: Wirkung im Fenster 12–23 Uhr ja, Kurven nein'); }
// Veranstaltungsziel je Anbieter (8.12.2026): (Bedarf − Anreise) × Flottenanteil, kleine Anbieter (< 5 %) draußen, nach Lücke geordnet
{ const T = EP.opTargets({ need: 90, inflow: 30, ops: { Voi: 5, Bolt: 20 } }, { Voi: { total: 400 }, Bolt: { total: 300 }, Lime: { total: 280 }, Flinkster: { total: 20 } });
  assert(JSON.stringify(T) === '[["Voi",5,24],["Lime",0,17],["Bolt",20,18]]' && !EP.opTargets({ need: 20, inflow: 30 }, { Voi: { total: 1 } }).length,
    `Ziel je Anbieter nach Flottenanteil (${JSON.stringify(T)})`); }
// Überhang nach dem Termin und Stundenprofil (8.12.2026): Anreise − zusätzliche Beginne Endstunde bis +3 h, Profil ab Endstunde −6 h
{ const base = Array.from({ length: 24 }, () => 2), ends = new Map(), starts = new Map();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) { ends.set(d, { V1: base.slice() }); starts.set(d, { V1: base.slice() }); }
  const a = base.slice(); a[18] = 22; a[19] = 32; ends.set('2026-12-09', { V1: a }); // Anreise 20 + 30 = 50
  const s = base.slice(); s[22] = 22; s[23] = 12; starts.set('2026-12-09', { V1: s }); // Abreise 20 + 10 = 30 → Überhang 20
  const A = EP.arrivalEffects([{ key: 'Q1', vid: 'V1', von: '2026-12-09T19:30', bis: '2026-12-09T22:00', place: 'X' }], ends, { hourly: starts });
  assert(A.Q1?.[1] === 50 && A.Q1[2] === 20 && A.Q1[3].length === 10 && A.Q1[3][6] === 20 && A.Q1[3][7] === 10 && A.Q1[4][2] === 20 && A.Q1[4][3] === 30,
    `Überhang 50 − 30 = 20, Profile ab 16 Uhr (${JSON.stringify(A.Q1)})`); }
// Überhang in der Disposition (8.12.2026, dispo venuesAfter): Termin vor ein paar Stunden zu Ende, Ort mit Überhang ≥ 10
{ const { venuesAfter } = await import('../scripts/collect/event-supply.mjs'), { mkdtempSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const DATA = mkdtempSync(path.join(tmpdir(), 'va-')), now = Date.parse('2026-12-09T23:30:00Z'), b = Date.parse('2026-12-09T18:30:00Z');
  writeFileSync(path.join(DATA, 'veranstaltungen.json'), JSON.stringify({ venues: [{ id: 'Q1', name: 'Lanxess Arena', cap: 18000, lat: 50.938, lon: 6.983, ags: '05315000', types: 'Arena' }, { id: 'Q2', name: 'Halle', cap: 9000, lat: 50.9, lon: 6.9, ags: '05315000', types: 'Halle' }],
    events: [['a', 'Kölner Haie – Krefeld', b, 'Q1', null, null, null, 0], ['b', 'Konzert', b, 'Q2', null, null, null, 0]], wirkung: { orte: {}, anreise: { Q1: [3, 50, 22, null, []], Q2: [2, 10, 4, null, []] } } }));
  const V = await venuesAfter({ DATA, now, log: () => {} }), V2 = await venuesAfter({ DATA, now: now + 13 * 3600e3, log: () => {} });
  assert(V['05315000']?.length === 1 && V['05315000'][0][2] === 'Lanxess Arena' && V['05315000'][0][5] === 22 && !Object.keys(V2).length, `Überhang nach dem Termin nur bis 12 h danach und ab 10 Fahrzeugen (${JSON.stringify(V)})`);
  // gelernt (11.12.2026): Faktor 0,5 aus zwei Nachmessungen → 11; dreimal unnötig → nicht mehr vorgemerkt
  const { mkdirSync } = await import('node:fs'), zt = (/** @type {number[]} */ ex) => ({ items: ex.map((x, i) => ({ pk: 'Q1', ags: '05315000', beginn: i, ov: 22, after: { extra: x, v: x >= 15 ? 'yes' : x >= 7 ? 'part' : 'no', noted: 22 } })) });
  mkdirSync(path.join(DATA, 'auflagen'), { recursive: true }); writeFileSync(path.join(DATA, 'auflagen', 'veranstaltungsziele.json'), JSON.stringify(zt([11, 11])));
  const Vf = await venuesAfter({ DATA, now, log: () => {} }); writeFileSync(path.join(DATA, 'auflagen', 'veranstaltungsziele.json'), JSON.stringify(zt([1, 0, 2])));
  const Vs = await venuesAfter({ DATA, now, log: () => {} });
  assert(Vf['05315000']?.[0]?.[5] === 11 && !Object.keys(Vs).length, `Überhang nach dem Termin × gelernter Faktor (${JSON.stringify(Vf)} · ${JSON.stringify(Vs)})`); }
// Anstoß für Spiele ohne Uhrzeit schätzen (9.12.2026): Spitze der Abreise 17–18 Uhr → Anstoß 15:30, Fenster wie mit Uhrzeit
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { V1: base.slice() });
  const a = base.slice(); a[17] = 40; a[18] = 12; hourly.set('2026-12-09', { V1: a }); const b12 = Date.UTC(2026, 11, 9, 11);
  const e = { key: 'club:Q1', vid: 'V1', von: '2026-12-09T12:00', bis: '2026-12-09T23:00', beginn: b12, endMs: b12 + 11 * 3600e3, place: 'Mestalla', dateOnly: true };
  const R = EP.estimateKickoffs([e, { ...e, vid: 'V2' }], hourly, { beforeMin: 60, afterMin: 180 });
  assert(R.n === 1 && R.list[0].estKick === '15:30' && R.list[0].von === '2026-12-09T14:00' && R.list[0].bis === '2026-12-09T18:30' && R.list[0].beginn === b12 + 210 * 60e3 && R.list[0].dateOnly && R.list[1] === R.list[1],
    `Anstoß 15:30 geschätzt, Fenster 14:00–18:30 (${JSON.stringify(R.list[0])})`);
  const flat = EP.estimateKickoffs([{ ...e, von: '2026-12-02T12:00' }], hourly); assert(flat.n === 0, 'ohne erkennbare Spitze keine Schätzung'); }
// Lernverlauf je Ort (9.12.2026, targetHistory): Woche 48 zwei Termine (1 getroffen, 1 zu knapp), Woche 49 noch einmal zu knapp → Faktor 0,78 → 1,30
{ const mk = (pk, day, need, extra, lim) => ({ pk, place: pk, ags: 'A', day, beginn: Date.parse(`${day}T18:00:00Z`), need, needBase: need, measured: { extra, limited: !!lim } });
  const H = EP.targetHistory([mk('X', '2026-11-24', 40, 42), mk('X', '2026-11-28', 40, 20, 1), mk('X', '2026-12-02', 40, 30, 1), mk('Y', '2026-12-03', 20, 25), { pk: 'Z', need: 5 }]), x = H.rows[0];
  assert(H.weeks.join() === '2026-W48,2026-W49' && x.pk === 'X' && x.n === 3 && x.cells['2026-W48'].hit === 1 && x.cells['2026-W48'].lim === 1 && x.cells['2026-W48'].f === 0.78 && x.cells['2026-W49'].f === 1.3 && H.rows[1].cells['2026-W49'].f === null && H.rows.length === 2
    && EP.targetHistory([mk('X', '2026-12-02', 40, 40)], { weeks: 1 }).weeks.length === 1, `Lernverlauf: KW 48 1 von 2, Faktor ×0,78, KW 49 zweimal zu knapp → ×1,30; ungemessene zählen nicht`); }
// Eichung der Anstoß-Schätzung (9.12.2026, kickCalib): Spiele mit Uhrzeit, Spitze 105–150 min nach Anstoß → Median 120; Konzert und Spitze vor dem Anstoß zählen nicht
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { V1: base.slice() });
  const games = [['2026-11-17', '18:30', 20], ['2026-11-18', '20:45', 22], ['2026-11-19', '18:30', 20], ['2026-11-24', '19:00', 21], ['2026-11-25', '18:00', 20], ['2026-11-26', '20:00', 14]];
  const mk = ([d, k, ph], src = 'sport') => { const a = base.slice(); a[ph] = 30; hourly.set(d, { V1: a }); const [hh, mm] = k.split(':').map(Number), b = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hh - 1, mm), e = b + 180 * 60e3, km = hh * 60 + mm + 180;
    return { key: 'V1', vid: 'V1', src, von: `${d}T${String(hh - 1).padStart(2, '0')}:00`, bis: `${d}T${String(Math.floor(km / 60) % 24).padStart(2, '0')}:${String(km % 60).padStart(2, '0')}`, beginn: b, endMs: e, place: 'Stadion' }; };
  const placed = games.map(g => mk(/** @type {any} */ (g))), cal = EP.kickCalib([...placed, mk(/** @type {any} */ (['2026-11-27', '20:00', 22]), 'venue')], hourly);
  const dOnly = { key: 'V1', vid: 'V1', von: '2026-12-09T12:00', bis: '2026-12-09T23:00', beginn: Date.UTC(2026, 11, 9, 11), endMs: Date.UTC(2026, 11, 9, 22), place: 'Stadion', dateOnly: true }; const a9 = base.slice(); a9[17] = 30; hourly.set('2026-12-09', { V1: a9 });
  const est = EP.estimateKickoffs([dOnly], hourly, { kickToPeakMin: cal[1] });
  assert(cal[0] === 5 && cal[1] === 120 && cal[2] === 120 && cal[3] === 150 && est.list[0].estKick === '15:30' && EP.estimateKickoffs([dOnly], hourly, { kickToPeakMin: 150 }).list[0].estKick === '15:00' && EP.kickCalib([], hourly) === null,
    `Anstoß-Eichung: 5 Spiele, Spitze im Median ${cal[1]} min nach Anstoß (${cal[2]}–${cal[3]}); mit 150 min schätzt der Ort 15:00 statt 15:30`); }
// Überhang im Ziel der Disposition (9.12.2026, dispo venues 12. Wert, Format 1.26): vor dem Termin schon bekannt, damit die Abholung vorgemerkt wird
{ const { venueTargets } = await import('../scripts/collect/event-supply.mjs'), { mkdtempSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const DATA = mkdtempSync(path.join(tmpdir(), 'vt-')), now = Date.parse('2026-12-09T16:30:00Z'), b = Date.parse('2026-12-09T18:30:00Z');
  writeFileSync(path.join(DATA, 'veranstaltungen.json'), JSON.stringify({ venues: [{ id: 'Q1', name: 'Lanxess Arena', cap: 18000, lat: 50.938, lon: 6.983, ags: '05315000', types: 'Arena' }, { id: 'Q2', name: 'Halle', cap: 9000, lat: 50.9, lon: 6.9, ags: '05315000', types: 'Halle' }],
    events: [['a', 'Kölner Haie – Krefeld', b, 'Q1', null, null, null, 0], ['b', 'Konzert', b, 'Q2', null, null, null, 0]],
    wirkung: { orte: { Q1: [3, 1, 2, 80, 20, '2026-12-05', 3], Q2: [3, 1, 2, 40, 20, '2026-12-05', 3] }, anreise: { Q1: [3, 50, 22, null, []], Q2: [2, 10, 4, null, []] } } }));
  const T = (await venueTargets({ DATA, now, log: () => {} }))['05315000'] || [], q1 = T.find(r => r[2] === 'Lanxess Arena'), q2 = T.find(r => r[2] === 'Halle');
  assert(q1?.length === 13 && q1[11] === 22 && q1[10] === 50 && q2?.[11] === null && q1[12] === null, `Disposition: Ziel mit Überhang 22 als 12. Wert, unter 10 null, ungelernt ohne Anteil je Anbieter (13. Wert, 1.27) (${JSON.stringify(T.map(r => r.slice(2, 3).concat(r.slice(10))))})`); }
// Dauerhaft zu knapp (9.12.2026, targetStreaks): drei gemessene Termine in Folge vom Angebot begrenzt → ein Alarm an die Anbieter mit der größten Lücke, einmal
{ const mk = (d, lim, extra = 40, opsLast = null) => ({ key: `Q1|${d}`, pk: 'Q1', ags: '05315000', place: 'Lanxess Arena', title: `Spiel ${d.slice(8)}`, day: d, beginn: Date.parse(`${d}T18:30:00Z`), need: 60, avail: 30, availLast: 30, ...(opsLast ? { opsLast } : {}), measured: { ist: 100, base: 60, extra, limited: lim } });
  const ops = [['Voi', 5, 24], ['Lime', 0, 17], ['Bolt', 9, 8], ['Dott', 2, 6]], L = [mk('2026-11-20', false), mk('2026-11-25', true), mk('2026-11-28', true, 35), mk('2026-12-02', true, 42, ops), { pk: 'Q2', measured: null }];
  const S = EP.targetStreaks(L, { now: 1 }), r = S.results[0], again = EP.targetStreaks(S.items, { now: 2 }), more = EP.targetStreaks([...S.items, mk('2026-12-05', true), mk('2026-12-06', true), mk('2026-12-08', true)], { now: 3 });
  const two = EP.targetStreaks([mk('2026-11-25', false), mk('2026-11-28', true), mk('2026-12-02', true)], { now: 1 });
  assert(S.results.length === 1 && r.kind === 'event' && r.ops.join() === 'Voi,Lime,Dott' && r.text.includes('Voi 5 von 24, Lime 0 von 17') && r.text.includes('im Mittel 40 Fahrten') && S.items[3].streakAt === 1 && !again.results.length && more.results.length === 1 && !two.results.length,
    `Dauerhaft zu knapp: „${r.title}“ an ${r.ops.join(', ')}; nicht zweimal, wieder nach drei weiteren; zwei reichen nicht`); }
// Nachtrag an die Anbieter mit Lücke (9.12.2026, targetResults ops aus opsLast): erscheint in deren Feeds, Text nennt die Lücke
{ const z = { key: 'Q1|x', pk: 'Q1', ags: '05315000', place: 'Lanxess Arena', title: 'Haie – Krefeld', beginn: 5, need: 60, avail: 30, availLast: 30, alarmAt: 1, opsLast: [['Voi', 5, 24], ['Bolt', 9, 8]], measured: { ist: 100, base: 60, extra: 40, limited: true } };
  const r = EP.targetResults([z, { ...z, pk: 'Q2', opsLast: undefined }], { now: 9 }).results, al = await import('../lib/pulse-alarme.js');
  assert(r[0].ops?.join() === 'Voi' && r[0].text.includes('Lücke je Anbieter vor Beginn: Voi 5 von 24.') && !r[1].ops && al.forOp(r[0], 'Voi') && !al.forOp(r[0], 'Bolt'), 'Nachtrag nach dem Termin: an Voi (5 von 24), nicht an Bolt (9 von 8), ohne gespeicherte Lücke an niemanden'); }
// Anstoß-Eichung nach Tageszeit (9.12.2026, kickCalib band, estimateKickoffs eveningMin): Abendspiele 150 min, Nachmittag 105 min getrennt
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { V1: base.slice() });
  const mk = (/** @type {string} */ d, /** @type {string} */ k, /** @type {number} */ ph) => { const a = base.slice(); a[ph] = 30; hourly.set(d, { V1: a }); const [hh, mm] = k.split(':').map(Number), b = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hh - 1, mm), km = hh * 60 + mm + 180;
    return { key: 'V1', vid: 'V1', src: 'sport', von: `${d}T${String(hh - 1).padStart(2, '0')}:00`, bis: `${d}T${String(Math.floor(km / 60) % 24).padStart(2, '0')}:${String(km % 60).padStart(2, '0')}`, beginn: b, endMs: b + 180 * 60e3, place: 'Stadion' }; };
  const placed = [mk('2026-11-17', '20:30', 22), mk('2026-11-18', '20:30', 22), mk('2026-11-19', '15:00', 16), mk('2026-11-24', '15:00', 16), mk('2026-11-25', '14:00', 15)];
  const t = EP.kickCalib(placed, hourly, { band: 'tag' }), a = EP.kickCalib(placed, hourly, { band: 'abend' }), all = EP.kickCalib(placed, hourly);
  const dOnly = (/** @type {number} */ ph) => { const d = '2026-12-09', x = base.slice(); x[ph] = 30; hourly.set(d, { V1: x }); return EP.estimateKickoffs([{ key: 'V1', vid: 'V1', von: `${d}T12:00`, bis: `${d}T23:00`, beginn: Date.UTC(2026, 11, 9, 11), endMs: Date.UTC(2026, 11, 9, 22), place: 'Stadion', dateOnly: true }], hourly, { kickToPeakMin: 90, eveningMin: 120 }).list[0].estKick; };
  assert(t[0] === 3 && t[1] === 90 && a[0] === 2 && a[1] === 120 && all[0] === 5 && dOnly(22) === '20:30' && dOnly(17) === '16:00',
    `Anstoß nach Tageszeit: nachmittags ${t[1]} min (${t[0]} Spiele), abends ${a[1]} min (${a[0]}); Spitze 22 Uhr → Anstoß 20:30, Spitze 17 Uhr → 16:00`); }
// Prüfung der Anstoß-Schätzung (9.12.2026, kickBacktest): je Spiel mit Uhrzeit so getan, als fehle sie – Fehler gegen den echten Anstoß
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { V1: base.slice() });
  const mk = (/** @type {string} */ d, /** @type {string} */ k, /** @type {number} */ ph) => { const a = base.slice(); a[ph] = 30; hourly.set(d, { V1: a }); const [hh, mm] = k.split(':').map(Number), b = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hh - 1, mm), km = hh * 60 + mm + 180;
    return { key: 'V1', vid: 'V1', src: 'sport', von: `${d}T${String(hh - 1).padStart(2, '0')}:00`, bis: `${d}T${String(Math.floor(km / 60) % 24).padStart(2, '0')}:${String(km % 60).padStart(2, '0')}`, beginn: b, endMs: b + 180 * 60e3, place: 'Stadion' }; };
  const placed = [mk('2026-11-17', '20:30', 22), mk('2026-11-18', '20:30', 22), mk('2026-11-19', '20:45', 22), mk('2026-11-24', '18:30', 21), mk('2026-11-25', '20:30', 22)];
  const B = EP.kickBacktest(placed, hourly);
  assert(B?.[0] === 5 && B[1] === 0 && B[2] === 60 && B[3] === 0.8 && EP.kickBacktest(placed.slice(0, 2), hourly) === null, `Anstoß-Prüfung: ${B?.[0]} Spiele, Median ${B?.[1]} min daneben, 90 % ≤ ${B?.[2]} min, ${Math.round((B?.[3] ?? 0) * 100)} % ≤ 30 min; unter 3 Spielen keine`); }
// Hürde der Anstoß-Schätzung (10.12.2026, kickGate): eigene Prüfung zuerst, deutsche nur, wenn deren Eichung gilt; ohne Prüfung ungeprüft weiter
{ const own = { tag: [120, 'eigen'], abend: [135, 'eigen'] }, de = { tag: [120, 'DE'], abend: [135, 'eigen'] };
  const a = EP.kickGate({ check: [8, 15, 60, 0.75], band: own }), b = EP.kickGate({ check: [8, 45, 90, 0.5], band: own }), c = EP.kickGate({ check: null, de: { pruefung: [20, 50, 120, 0.4] }, band: de }), d = EP.kickGate({ check: null, de: { pruefung: [20, 50, 120, 0.4] }, band: own }), e = EP.kickGate({ check: null, band: own });
  assert(a.pass && !b.pass && b.gate?.[1] === 'eigen' && !c.pass && c.gate?.[1] === 'DE' && d.pass && d.gate === null && e.pass, 'Anstoß-Hürde: 75 % geschätzt, 50 % nicht, deutsche Prüfung nur mit deutscher Eichung, ohne Prüfung weiter'); }
// Hürde je Ort (10.12.2026, kickBacktestVenues + estimateKickoffs skip): Ort A trifft, Ort B nicht – B wird nicht geschätzt
{ const base = Array.from({ length: 24 }, () => 4), hourly = new Map(); for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) hourly.set(d, { A: base.slice(), B: base.slice() });
  const mk = (/** @type {string} */ v, /** @type {string} */ d, /** @type {string} */ k, /** @type {number} */ ph) => { const a = base.slice(); a[ph] = 30; hourly.set(d, { ...(hourly.get(d) || {}), [v]: a }); const [hh, mm] = k.split(':').map(Number), b = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hh - 1, mm), km = hh * 60 + mm + 180;
    return { key: v, vid: v, src: 'sport', von: `${d}T${String(hh - 1).padStart(2, '0')}:00`, bis: `${d}T${String(Math.floor(km / 60) % 24).padStart(2, '0')}:${String(km % 60).padStart(2, '0')}`, beginn: b, endMs: b + 180 * 60e3, place: v }; };
  const placed = [mk('A', '2026-11-17', '20:30', 22), mk('A', '2026-11-18', '20:30', 22), mk('A', '2026-11-19', '20:30', 22), mk('A', '2026-11-24', '20:30', 22), mk('B', '2026-11-17', '18:00', 21), mk('B', '2026-11-18', '17:00', 21), mk('B', '2026-11-24', '18:00', 22)];
  const V = EP.kickBacktestVenues(placed, hourly), skip = new Set(Object.entries(V).filter(([, c]) => c[3] < EP.KICK.minHitShare).map(([k]) => k));
  const d9 = (/** @type {string} */ v) => { const x = base.slice(); x[22] = 30; hourly.set('2026-12-09', { A: x, B: x }); return { key: v, vid: v, von: '2026-12-09T12:00', bis: '2026-12-09T23:00', beginn: Date.UTC(2026, 11, 9, 11), endMs: Date.UTC(2026, 11, 9, 22), place: v, dateOnly: true }; };
  const est = EP.estimateKickoffs([...placed, d9('A'), d9('B')], hourly, { kickToPeakMin: 120, eveningMin: 120, skip }), [eA, eB] = est.list.slice(-2); // Spieltage als busy, sonst trägt die Grundlinie die Spitzen
  assert(V.A?.[3] === 1 && V.B?.[3] < 0.7 && skip.has('B') && !skip.has('A') && est.n === 1 && eA.estKick === '20:30' && !eB.estKick, `Hürde je Ort: A ${Math.round((V.A?.[3] ?? 0) * 100)} % geschätzt, B ${Math.round((V.B?.[3] ?? 0) * 100)} % nicht`); }
// Überhang nachmessen (10.12.2026, recordTarget ov + overhangChecks): 2–6 h nach dem Ende Fahrzeuge im Umkreis gegen vor Beginn, einmal je Termin
{ const b0 = Date.UTC(2026, 11, 6, 17, 30), end = b0 + 2 * 3600e3, p = { lat: 48.79, lon: 9.23 };
  const sup = { key: 'S|1', pk: 'S', ags: '08111000', place: 'Stadion', title: 'VfB – Gast', beginn: b0, endMs: end, lat: p.lat, lon: p.lon, avail: 6, ops: { Voi: 4, Lime: 2 }, need: 20, ov: 30 };
  let L = EP.recordTarget([], sup, { now: b0 - 3600e3, day: '2026-12-06', pk: 'S' }); L = EP.recordTarget(L, { ...sup, avail: 8, ops: { Voi: 5, Lime: 3 } }, { now: b0 - 600e3, day: '2026-12-06', pk: 'S' });
  const veh = (/** @type {string} */ op, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ operator: op, lat: p.lat + i * 1e-5, lon: p.lon }));
  const early = EP.overhangChecks(L, { now: end + 60 * 60e3, vehicles: veh('Voi', 40) }), R = EP.overhangChecks(L, { now: end + 150 * 60e3, vehicles: [...veh('Voi', 30), ...veh('Lime', 6)] }), again = EP.overhangChecks(R.items, { now: end + 170 * 60e3, vehicles: veh('Voi', 40) });
  const no = EP.overhangChecks(L, { now: end + 150 * 60e3, vehicles: veh('Voi', 10) }), noOv = EP.overhangChecks(EP.recordTarget([], { ...sup, ov: undefined }, { now: b0 - 600e3, day: '2026-12-06', pk: 'S' }), { now: end + 150 * 60e3, vehicles: veh('Voi', 40) });
  const r = R.results[0], z = R.items[0];
  assert(L[0].ov === 30 && L[0].availLast === 8 && L[0].opsAvailLast.Voi === 5 && !early.results.length && R.results.length === 1 && z.after.extra === 28 && z.after.v === 'yes' && r.follow && r.kind === 'event' && r.ops.join() === 'Voi,Lime' && /Voi \+25, Lime \+3/.test(r.text) && /vor Beginn 8 \(\+28/.test(r.text)
    && !again.results.length && no.items[0].after.v === 'no' && /unnötig/.test(no.results[0].text) && !noOv.results.length && !noOv.items[0].ov, `Überhang nachmessen: ${r?.text}`); }
// Überhang lernen (11.12.2026, overhangFactors/overhangNoted): Median extra/ov der letzten 5 ab 2 Nachmessungen; dreimal „unnötig“ → skip;
// vorgemerkt = ov × f; skip still gemessen (kein Nachtrag), ein Treffer hebt skip auf; Bilanz je Gemeinde (overhangSummary)
{ const z = (/** @type {string} */ pk, /** @type {number} */ b, /** @type {number} */ extra, /** @type {string} */ v, noted = 20) => ({ pk, ags: '08111000', day: '2026-12-0' + b, beginn: b, ov: 20, after: { extra, v, noted } });
  const F = EP.overhangFactors([z('A', 1, 10, 'part'), z('A', 2, 14, 'yes'), z('A', 3, 8, 'part'), z('B', 1, 1, 'no'), z('B', 2, 0, 'no'), z('B', 3, -2, 'no'), z('C', 1, 40, 'yes'), z('D', 1, 60, 'yes'), z('D', 2, 80, 'yes')]);
  const back = EP.overhangFactors([z('B', 1, 1, 'no'), z('B', 2, 0, 'no'), z('B', 3, -2, 'no'), z('B', 4, 18, 'yes', 0)]);
  const sum = EP.overhangSummary([z('A', 1, 10, 'part'), z('A', 2, 14, 'yes'), z('B', 3, -2, 'no'), z('B', 4, 18, 'yes', 0), { ...z('A', 5, 9, 'yes'), ags: '05315000' }], '08111000', '2026-12-01', '2026-12-07');
  assert(F.A.f === 0.5 && F.A.n === 3 && !F.A.skip && F.B.skip && F.B.f === 0 && !F.C && F.D.f === 1.5 && !back.B.skip
    && EP.overhangNoted(30, F.A) === 15 && EP.overhangNoted(30, F.B) === null && EP.overhangNoted(8, F.A) === null && EP.overhangNoted(30, undefined) === 30 && EP.overhangNoted(30, { f: 0 }) === null
    && sum.n === 3 && sum.yes === 1 && sum.part === 1 && sum.no === 1, `Überhang lernen: ${JSON.stringify(F)} · ${JSON.stringify(sum)}`);
  const b0 = Date.UTC(2026, 11, 6, 17, 30), end = b0 + 2 * 3600e3, p = { lat: 48.79, lon: 9.23 }, veh = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ operator: 'Voi', lat: p.lat + i * 1e-5, lon: p.lon }));
  const sup = { key: 'S|1', pk: 'S', ags: '08111000', place: 'Stadion', title: 'VfB – Gast', beginn: b0, endMs: end, lat: p.lat, lon: p.lon, avail: 6, ops: { Voi: 6 }, need: 20, ov: 30 };
  const Lf = EP.recordTarget([], { ...sup, ovF: 0.5 }, { now: b0 - 600e3, day: '2026-12-06', pk: 'S' }), Rf = EP.overhangChecks(Lf, { now: end + 150 * 60e3, vehicles: veh(18) });
  const Ls = EP.recordTarget([], { ...sup, ovF: 0, ovSkip: true }, { now: b0 - 600e3, day: '2026-12-06', pk: 'S' }), Rs = EP.overhangChecks(Ls, { now: end + 150 * 60e3, vehicles: veh(30) });
  assert(Lf[0].ovF === 0.5 && Rf.results.length === 1 && Rf.items[0].after.noted === 15 && Rf.items[0].after.v === 'yes' && /rund 15 Fahrzeuge zum Einsammeln \(gelernt: 50 % des üblichen Überhangs von 30\)/.test(Rf.results[0].text)
    && Ls[0].ovSkip && !Rs.results.length && Rs.items[0].after.noted === 0 && Rs.items[0].after.v === 'yes', `Überhang gelernt angewandt: ${Rf.results[0]?.text}`); }
// Überhang je Anbieter (11.12.2026, after.ops/overhangOpShares, Disposition op): Zuwachs je Anbieter aus den Nachmessungen statt Flottengröße
{ const z = (/** @type {number} */ b, /** @type {Record<string, number>} */ ops) => ({ pk: 'A', ags: '08111000', beginn: b, ov: 20, after: { extra: 10, v: 'part', noted: 20, ops } });
  // z(3) zusammen nur 5 Zuwachs (< minRise 10) zählt nicht; B nur eine Nachmessung
  const S = EP.overhangOpShares([z(1, { Voi: 16, Lime: 4, Bolt: 0 }), z(2, { Voi: 12, Lime: 8, Bolt: 0 }), z(3, { Voi: 3, Lime: 2 }), { ...z(4, { Voi: 30 }), pk: 'B' }]);
  const b0 = Date.UTC(2026, 11, 6, 17, 30), end = b0 + 2 * 3600e3, p = { lat: 48.79, lon: 9.23 }, veh = (/** @type {string} */ op, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ operator: op, lat: p.lat + i * 1e-5, lon: p.lon }));
  const L = EP.recordTarget([], { key: 'S|1', pk: 'S', ags: '08111000', place: 'Stadion', title: 'X', beginn: b0, endMs: end, lat: p.lat, lon: p.lon, avail: 6, ops: { Voi: 4, Lime: 2 }, need: 20, ov: 30 }, { now: b0 - 600e3, day: '2026-12-06', pk: 'S' });
  const R = EP.overhangChecks(L, { now: end + 150 * 60e3, vehicles: [...veh('Voi', 20), ...veh('Bolt', 3)] });
  const { afterSoon, afterPickups } = await import('../lib/pulse-ops-extern.js'), now = Date.UTC(2026, 11, 6, 12), endMs = now + 3600e3;
  const A1 = afterSoon([], [[48.79, 9.23, 'Stadion', 'X', endMs, 20, { Voi: 0.7, Lime: 0.3 }]], { now, share: 0.5, op: 'Lime' }), A2 = afterSoon([], [[48.79, 9.23, 'Stadion', 'X', endMs, 20, { Voi: 0.7, Lime: 0.3 }]], { now, share: 0.5, op: 'Bolt' }), A3 = afterSoon([], [[48.79, 9.23, 'Stadion', 'X', endMs, 20]], { now, share: 0.5, op: 'Voi' });
  const P = afterPickups([[p.lat, p.lon, 'Stadion', 'X', now - 3 * 3600e3, 20, { Voi: 0.2 }]], { now, share: 1, op: 'Voi', vehicles: veh('Voi', 10) });
  assert(S.A?.Voi === 0.7 && S.A.Lime === 0.3 && S.A.Bolt === 0 && !S.B && JSON.stringify(R.items[0].after.ops) === '{"Voi":16,"Bolt":3,"Lime":0}'
    && A1[0]?.n === 6 && A2[0]?.n === 10 && A3[0]?.n === 10 && P[0]?.n === 4, `Überhang je Anbieter: ${JSON.stringify(S)} · ${JSON.stringify(R.items[0].after.ops)} · ${A1[0]?.n}/${A2[0]?.n}/${A3[0]?.n}/${P[0]?.n}`); }
// Anstoß live nachkontrollieren (11.12.2026, kickLive): Schätzung je Spiel merken; kommt dasselbe Spiel mit Uhrzeit, Abweichung festhalten
{ const T0 = Date.UTC(2026, 11, 5, 19, 30), est = (/** @type {string} */ id, /** @type {string} */ kick, /** @type {number} */ ms) => ({ id, von: '2026-12-05T18:00', estKick: kick, beginn: ms, dateOnly: true });
  const d1 = EP.kickLive(null, [est('openfootball:es.1:2026-12-05:Real', '20:30', T0), est('openfootball:es.1:2026-12-05:Betis', '18:00', T0 - 150 * 60e3), { id: 'x', von: '2026-12-05T12:00', dateOnly: true }], { today: '2026-12-06' });
  const real = (/** @type {string} */ id, /** @type {number} */ ms) => ({ id, von: '2026-12-05T19:00', beginn: ms, dateOnly: false });
  const d2 = EP.kickLive(d1, [real('openfootball:es.1:2026-12-05:Real', T0 + 30 * 60e3), real('openfootball:es.1:2026-12-05:Betis', T0 - 150 * 60e3 - 15 * 60e3)], { today: '2026-12-07' });
  const d3 = EP.kickLive(d2, [real('openfootball:es.1:2026-12-05:Real', T0 + 30 * 60e3)], { today: '2026-12-08' }), old = EP.kickLive(d1, [], { today: '2027-02-01' });
  assert(d1.offen.length === 2 && d1.n === 0 && d1.mae === null && d2.offen.length === 0 && d2.n === 2 && JSON.stringify(d2.fertig[0]) === '["openfootball:es.1:2026-12-05:Real","2026-12-05","20:30","21:00",30]'
    && d2.fertig[1][3] === '17:45' && d2.mae === 23 && d2.share === 1 && d3.n === 2 && !old.offen.length, `Anstoß live: ${JSON.stringify(d2)}`); }
// Überhang-Vorschau (11.12.2026, overhangPreviews): einmal je Termin vor dem Ende, Zahl je Anbieter gelernt oder nach den Fahrzeugen am Ort
{ const b0 = Date.UTC(2026, 11, 12, 17, 30), end = b0 + 2 * 3600e3, base = { key: 'S|1', pk: 'S', ags: '08111000', place: 'Stadion', title: 'VfB – Gast', beginn: b0, endMs: end, lat: 48.79, lon: 9.23, avail: 6, need: 20, ov: 30 };
  const L = EP.recordTarget([], { ...base, ops: { Voi: 6, Lime: 3, Bolt: 1 } }, { now: b0 - 3600e3, day: '2026-12-12', pk: 'S' });
  const P1 = EP.overhangPreviews(L, { now: b0 - 3600e3 }), P2 = EP.overhangPreviews(P1.items, { now: b0 - 1800e3 }), late = EP.overhangPreviews(L, { now: end + 60e3 });
  const learn = [...[1, 2].map(i => ({ pk: 'S', ags: '08111000', beginn: i, ov: 30, after: { extra: 15, v: 'part', noted: 30, ops: { Voi: 4, Lime: 16 } } })), ...EP.recordTarget([], { ...base, ops: { Voi: 6, Lime: 3 }, ovF: 0.5 }, { now: b0 - 3600e3, day: '2026-12-12', pk: 'S' })];
  const PL = EP.overhangPreviews(learn, { now: b0 - 3600e3 }), skip = EP.overhangPreviews(EP.recordTarget([], { ...base, ops: { Voi: 6 }, ovF: 0, ovSkip: true }, { now: b0 - 3600e3, day: '2026-12-12', pk: 'S' }), { now: b0 - 3600e3 });
  const r = P1.results[0], q = PL.results[0];
  assert(P1.results.length === 1 && r.id === `event-ov:08111000:S:${b0}` && r.follow && r.ops.join() === 'Voi,Lime,Bolt' && /gegen 20:30\) bleiben dort meist rund 30 Fahrzeuge/.test(r.text) && /Voi rund 18, Lime rund 9, Bolt rund 3 \(nach den Fahrzeugen am Ort vor Beginn\)/.test(r.text) && /ab 22:30 vor/.test(r.text)
    && !P2.results.length && P1.items[0].previewed && !late.results.length && q && /rund 15 Fahrzeuge mehr stehen als abfahren \(aus den Nachmessungen gelernt\)/.test(q.text) && /Lime rund 12, Voi rund 3 \(nach dem Zuwachs bei früheren Terminen\)/.test(q.text) && q.ops.join() === 'Lime,Voi' && !skip.results.length,
    `Überhang-Vorschau: ${r?.text} · ${q?.text}`); }
