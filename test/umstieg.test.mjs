// Anschluss-Hotspots (12.12.2026, N-5: lib/pulse-oepnv-umstieg.js)
import * as UM from '../lib/pulse-oepnv-umstieg.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const T0 = Date.parse('2026-12-11T07:00:00Z'), m = (x) => T0 + x * 60e3;
// Hbf: S1 kommt 8:00 (+6 min), Bus 42 fährt 8:04 (+0) → 4 min geplant, −2 übrig: geplatzt; U6 8:05 (+5) → 5 min, +4 übrig: klappt; S1 8:15 → zu weit
// Gleiche Linie zählt nicht; 1 Minute geplant zählt nicht
const ev = [['S1', 'sbahn', 'Hbf', m(0), 360], ['42', 'bus', 'Hbf', m(4), 0], ['U6', 'ubahn', 'Hbf', m(5), 300], ['S1', 'sbahn', 'Hbf', m(15), 0], ['S1', 'sbahn', 'Hbf', m(3), 0], ['7', 'tram', 'Uni', m(0), 0], ['8', 'tram', 'Uni', m(1), 0]];
const P = UM.pairsOf(ev), h = P.get('Hbf');
assert(h && h[0] === 4 && h[1] === 1 && [...h[2].keys()].join() === 'S1>42' && !P.has('Uni'),
  `Paare je Station: 2–10 Min. geplant, andere Linie; geplatzt bei < 1 Min. übrig (${h?.[0]} Paare, ${h?.[1]} geplatzt, ${[...(h?.[2].keys() || [])]})`);
const st = UM.emptyUms(); for (let i = 0; i < 8; i++) UM.mergeUms(st, new Map([['A', P]]), T0 + i * 3600e3);
const D = UM.umsDoc(st, 'A', new Map([['Hbf', [48.78, 9.18]]]));
assert(D && D.rows.length === 1 && D.rows[0][0] === 'Hbf' && D.rows[0][3] >= 30 && Math.abs(D.rows[0][5] - 0.25) < 0.01 && D.rows[0][6][0] === 'S1>42' && UM.umsDoc(st, 'B', new Map()) === null,
  `Hotspots: abklingend gezählt, ab 30 Paaren, Anteil geplatzt ${D?.rows[0]?.[5]} (${JSON.stringify(D?.rows[0])})`);
UM.mergeUms(st, new Map([['A', new Map([['Uni', [40, 30, new Map([['7>8', 30]])]]])]]), T0 + 9 * 3600e3);
const D2 = UM.umsDoc(st, 'A', new Map([['Hbf', [48.78, 9.18]], ['Uni', [48.7, 9.1]]]));
assert(D2.rows[0][0] === 'Uni' && D2.rows.length === 2, 'Zustand nach neuem Lauf neu je Gemeinde gelesen (Uni mit 75 % vorn)');

// Tageszeit (12.12.2026, Q-3): Band der geplanten Abfahrt von B, Spitze aus einem oder zwei Bändern, [] wenn verteilt, null unter 5
assert(JSON.stringify(D.rows[0][7]) === '[6,9]' && UM.umsPeak([0, 0, 2, 2, 0, 0, 0, 0]) === null && JSON.stringify(UM.umsPeak([0, 0, 2, 0, 0, 3, 3, 2])) === '[15,21]'
  && JSON.stringify(UM.umsPeak([1, 1, 1, 1, 1, 1, 1, 1])) === '[]' && JSON.stringify(UM.umsPeak([0, 0, 9, 1, 0, 0, 0, 0])) === '[6,9]',
  `Spitzenzeit je Station: ${JSON.stringify(D.rows[0][7])}`);
{ const O = await import('../lib/pulse-ops-extern.js'), U = { rows: [['Hbf', 48.78, 9.18, 80, 24, 0.3, [], [6, 9]], ['Uni', 48.7, 9.1, 80, 24, 0.3, [], []]] };
  const at = (h) => O.umsSpots(U, { hour: h, vehicles: [], spots: [] }).map((/** @type {any} */ s) => s.oepnv?.label || s.label).join();
  assert(at(5) === 'Hbf,Uni' && at(9) === 'Uni' && at(null) === 'Hbf,Uni', `Disposition: Anschluss-Ziel ab einer Stunde vor der Spitze bis zu ihrem Ende (5 Uhr: ${at(5)}, 9 Uhr: ${at(9)})`); }

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
