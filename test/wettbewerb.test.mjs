// Wettbewerb je Zelle (11.12.2026, S-9: scripts/collect/wettbewerb.mjs, lib/pulse-track-run.js cellOps)
import { addRun, weekDocs, WB } from '../scripts/collect/wettbewerb.mjs';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const st = { v: WB.version, d: {} }, day = (i) => new Date(Date.parse('2026-12-01T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10);
// Woche davor (1.–7.12.): Voi 4 Fahrzeuge, Lime 1 in Zelle Z; diese Woche (8.–14.12.): Voi 2, Lime 3; Starts Lime 5, Voi 2 (unter 3 → null)
for (let i = 0; i < 14; i++) for (let r = 0; r < 2; r++) addRun(st, new Map([['A|Z|Voi', [i < 7 ? 4 : 2, i === 10 && r === 0 ? 2 : 0]], ['A|Z|Lime', [i < 7 ? 1 : 3, i >= 7 && r === 0 && i < 12 ? 1 : 0]], ['A|Q|Voi', [0, 0]]]), day(i));
addRun(st, new Map(), '2026-11-20'); // alt: fällt raus (14 Tage)
const D = weekDocs(st, day(13)).get('A'), row = (op) => D.rows.find(r => r[0] === 'Z' && r[1] === op);
assert(Object.keys(st.d).length === 14 && !st.d['2026-11-20'] && D.days[0].join() === '2026-12-08,2026-12-14' && D.days[1].join() === '2026-12-01,2026-12-07' && D.runs.join() === '14,14'
  && row('Voi').slice(2).join() === '2,4,,' && row('Lime').slice(2).join() === '3,1,5,' && !D.rows.some(r => r[0] === 'Q'),
  `Wettbewerb: Voi 4 → 2, Lime 1 → 3 Fahrzeuge im Mittel, Lime 5 Fahrtbeginne, unter 3 null, Zellen ohne Fahrzeuge nicht (${JSON.stringify(D.rows)})`);

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
