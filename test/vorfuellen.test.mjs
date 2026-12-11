// Spots vorfüllen (11.12.2026, S-1: lib/pulse-ops-vorfuellen.js) und Leerlauf (pulse-ops-shift.js idleFill, to.prefill)
import * as O from '../lib/pulse-ops.js';
import { cellOf } from '../lib/pulse-track-rules.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

// Band in 3 Std.: 14 Uhr (Mittag) → 17 Uhr (Nachmittag); 16 Uhr → 19 Uhr (Abend); 15:30 → 18:30 bleibt Nachmittag → nichts
assert(O.nextBand(Date.parse('2026-12-11T13:00:00Z')) === 4 && O.nextBand(Date.parse('2026-12-11T15:00:00Z')) === 5 && O.nextBand(Date.parse('2026-12-11T14:30:00Z')) === null, 'Vorfüllen: Band in 3 Std., nur wenn es wechselt');

const spot = { lat: 48.7758, lon: 9.1829 }, src = { lat: 48.7848, lon: 9.1829 }, c1 = cellOf(spot.lat, spot.lon), c2 = cellOf(src.lat, src.lon);
const needs = [{ rank: 1, cell: c1, target: 3, have: 3, need: 0, left: 0, ...spot }];
const modelNext = { cells: new Map([[c1, { startsPerHour: 6, endsPerHour: 0 }], [c2, { startsPerHour: 0, endsPerHour: 0 }]]) };
const veh = (i, o = {}) => ({ id: i, lat: src.lat + i * 4e-4, lon: src.lon, battery: 80, rent4: 0.1 * i, ...o });
const vehicles = [veh(1), veh(2), veh(3), veh(4), veh(5), veh(6, { battery: 10 }), veh(7, { disabled: true }), { id: 'spot', ...spot, battery: 90 }];
const M = O.prefillMoves({ needs, modelNext, vehicles, taken: [{ lat: src.lat + 4e-4, lon: src.lon }] });
assert(M.length === 4 && M.every(m => m.to.prefill && m.to.rank === 1 && m.to.targetNext === 15) && !M.some(m => Math.abs(m.lat - (src.lat + 4e-4)) < 1e-9) && M[0].need === 4,
  `Vorfüllen: Spot braucht später 15 statt 3 → 4 (Deckel); Quellen ohne den schon abgeholten, ohne leeren Akku, gesperrte und am Spot (${M.length})`);
const none = O.prefillMoves({ needs: [{ ...needs[0], have: 20 }], modelNext, vehicles });
assert(none.length === 0 && O.prefillMoves({ needs, modelNext: { cells: new Map() }, vehicles }).length === 0, 'Vorfüllen: genug da oder kein Modell → nichts');

// Leerlauf: Vorfüll-Umsetzung wird wie eine Umsetzung eingeplant und als prefill gezählt
{
  const depot = { lat: 48.78, lon: 9.18 }, sp = { drivers: [{ id: 'F1', stops: [{ type: 'depot', ...depot }, { type: 'swap', lat: 48.781, lon: 9.181, eta: 400, wait: 0 }, { type: 'swap', lat: 48.782, lon: 9.182, eta: 520, wait: 90 }, { type: 'depot', ...depot }] }] };
  const hints = O.shiftWaitHints(sp);
  const fill = O.idleFill(sp, [], { moves: [{ lat: 48.7815, lon: 9.1815, to: { lat: 48.7818, lon: 9.1818, rank: 2, prefill: true } }] });
  assert(!hints.length || (fill.length === 1 && fill[0].moves === 1 && fill[0].prefill === 1 && fill[0].jobs[0].d.prefill === true), `Leerlauf: Vorfüllen eingeplant und gezählt (${JSON.stringify(fill.map(x => [x.moves, x.prefill]))}, Hinweise ${hints.length})`);
}

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
