// Lückenfüller- und Einschränkungs-Ziele der Disposition (12.12.2026, N-1/N-2: lib/pulse-ops-extern.js gapSpots/einSpots, lib/pulse-oepnv-einschr.js einStops)
import * as O from '../lib/pulse-ops.js';
import * as EI from '../lib/pulse-oepnv-einschr.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const spots = [{ lat: 48.78, lon: 9.18 }];
// Lücken: Hbf 20:40–21:40 (1 Std.), Charlottenplatz 21:00–24:00 (3 Std., Fahrzeug daneben), Marienplatz 22:30–23:30 (zu spät), Samstag-Lücke, Rand (> 2 km)
const G = { rows: [['Hbf', 48.784, 9.182, 0, 1240, 1300, 12, 0, null, null], ['Charlottenplatz', 48.7765, 9.183, 0, 1260, 1440, 8, 0, null, null], ['Marienplatz', 48.7644, 9.1679, 0, 1350, 1410, 6, 0, null, null],
  ['Rotebühlplatz', 48.776, 9.17, 1, 1200, 1260, 5, 0, null, null], ['Rand', 48.9, 9.4, 0, 1200, 1300, 5, 0, null, null], ['Hbf', 48.784, 9.182, 0, 300, 360, 12, 0, null, null]] };
const veh = [{ lat: 48.7766, lon: 9.1831 }];
const g = O.gapSpots(G, { kind: 0, minNow: 19 * 60, vehicles: veh, spots, firstRank: 4, label: (n, a, b) => `${n} ${a}-${b}` });
const gNight = O.gapSpots(G, { kind: 0, minNow: 21 * 60 + 10, vehicles: [], spots, label: (n, a, b) => `${n} ${a}-${b}` });
assert(g.length === 1 && g[0].oepnv.name === 'Hbf' && g[0].oepnv.label === 'Hbf 1240-1300' && g[0].rank === 4 && g[0].cell === 'gap:Hbf' && g[0].target === 2 && g[0].oepnv.why === 'gap'
  && gNight.map(x => x.oepnv.name).join() === 'Charlottenplatz,Hbf,Marienplatz',
  `Lückenfüller: Lücke in ≤ 3 Std. oder laufend, längste zuerst, nicht mit Fahrzeug in 300 m, nicht am Rand, nur heutige Tagesart (${g.map(x => x.oepnv.label)} | ${gNight.map(x => x.oepnv.name)})`);

const E = { tage: [['2026-12-12', 0.2, ['S1'], 0, [['Hbf', 48.784, 9.182, 300], ['Stadtmitte', 48.7765, 9.1735, 200], ['Rand', 48.9, 9.4, 100]]], ['2026-12-13', 0.06, ['S1'], 0, [['Hbf', 48.784, 9.182, 300]]]] };
const e1 = O.einSpots(E, { today: '2026-12-12', spots, label: (n, sh) => `${n} ${sh}` }), e2 = O.einSpots(E, { today: '2026-12-13', spots }), e3 = O.einSpots(E, { today: '2026-12-14', spots });
assert(e1.map(x => x.oepnv.name).join() === 'Hbf,Stadtmitte' && e1[0].target === 4 && e1[0].oepnv.label === 'Hbf 0.2' && e2[0].target === 2 && !e3.length,
  `Einschränkungs-Ziele: Halte der betroffenen Linien heute, ab 15 % weniger Fahrten 4 statt 2 Fahrzeuge, Rand nicht (${e1.map(x => `${x.oepnv.name}×${x.target}`)})`);

// Halte je Gemeinde aus dem Fahrplan: Linie 42 (5 Fahrten an 2 Tagen) über A und B, Linie 7 nur über C
const P = { trips: 3, days: 2, routes: [['42', 3], ['7', 0]], tRoute: [0, 0, 1], svc: [0b11, 0b01], tSvc: [0, 1, 0], tPat: [0, 0, 1], pOff: [0, 3, 5], pQ: [0, 1, 3, 2, 3] };
const ix = { ags: ['08111000'], st: { a: [0, 0, 0, 0], name: ['A', 'B', 'C', 'Z'], lat: [48.1, 48.2, 48.3, 48.4], lon: [9.1, 9.2, 9.3, 9.4] } };
const hs = EI.einStops(P, ix, new Map([['08111000', new Set(['42|bus'])]])).get('08111000');
assert(JSON.stringify(hs) === JSON.stringify([['A', 48.1, 9.1, 3], ['B', 48.2, 9.2, 3]]), `Halte der eingeschränkten Linie: A und B je 3 Abfahrten im Fenster, Endhalt Z nicht (${JSON.stringify(hs)})`);

// Wettbewerb an den Zielen (12.12.2026, N-7): Spot-Zelle mit stark wachsendem anderem Anbieter; eigener Anbieter, kleines Wachstum, Zelle ohne Spot zählen nicht
{ const { cellOf } = await import('../lib/pulse-track-rules.js'), c1 = cellOf(48.78, 9.18), c2 = cellOf(48.79, 9.19), c3 = cellOf(48.80, 9.20);
  const W = { runs: [400, 400], rows: [[c1, 'Tier', 6, 2, null, null], [c1, 'Bolt', 4, 1, null, null], [c1, 'Lime', 9, 1, null, null], [c2, 'Tier', 3, 2, null, null], [c3, 'Bolt', 8, 0, null, null]] };
  const h = O.wbHints(W, [{ rank: 1, lat: 48.78, lon: 9.18 }, { rank: 2, lat: 48.79, lon: 9.19 }], 'Lime');
  assert(JSON.stringify(h) === '[{"rank":1,"op":"Tier","now":6,"prev":2}]' && !O.wbHints({ ...W, runs: [400, 0] }, [{ rank: 1, lat: 48.78, lon: 9.18 }], 'Lime').length && !O.wbHints(W, [{ rank: 1, lat: 48.78, lon: 9.18 }], null).length,
    `Wettbewerb-Hinweis: stärkstes Wachstum eines anderen Anbieters an Spot 1 (${JSON.stringify(h)})`); }

// Fahrplanwechsel- und Anschluss-Ziele (12.12.2026, P-2/P-3): 14 Tage ab dem Wechsel; Anschluss ab 15 % und 50 Umstiegen; Fahrzeug in 300 m schließt aus
{ const F = { tag: '2026-12-13', halte: [['Hbf', 48.78, 9.18, 300], ['Uni', 48.781, 9.19, 200], ['Rand', 48.9, 9.4, 100]] }, sp = [{ lat: 48.78, lon: 9.17 }];
  const f0 = O.fpwSpots(F, { today: '2026-12-12', spots: sp }), f1 = O.fpwSpots(F, { today: '2026-12-14', spots: sp, vehicles: [{ lat: 48.781, lon: 9.19 }], firstRank: 5, label: (n) => `${n}!` }), f2 = O.fpwSpots(F, { today: '2026-12-27', spots: sp });
  const U = { rows: [['A', 48.78, 9.181, 80, 20, 0.25, ['1>2']], ['B', 48.779, 9.175, 40, 20, 0.5, []], ['C', 48.782, 9.183, 200, 20, 0.1, []]] }, u = O.umsSpots(U, { spots: sp, label: (n, x) => `${n} ${x}` });
  assert(!f0.length && f1.length === 1 && f1[0].cell === 'fpw:Hbf' && f1[0].rank === 5 && f1[0].oepnv.label === 'Hbf!' && f1[0].target === 2 && !f2.length
    && u.length === 1 && u[0].cell === 'ums:A' && u[0].oepnv.label === 'A 0.25' && u[0].oepnv.share === 0.25,
    `Fahrplanwechsel-Ziele ab dem Wechsel 14 Tage, Anschluss-Ziele ab 15 % und 50 Umstiegen (${JSON.stringify([f1, u].map(x => x.map(s => s.cell)))})`); }

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
