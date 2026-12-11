// Gestaffelt rechnen und Kosten in der 7-Tage-Vorschau (11.12.2026, S-3 und S-4: lib/pulse-ops-shift.js applyStagger, weekCost)
import * as O from '../lib/pulse-ops.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

// F1: Abfahrt 6:00, Halt 6:20, Warten 40 Min. bis 7:00 (früheste Uhrzeit), danach 7:30, Ende 8:00; um 60 Min. später: Warten schluckt 40, Rest 20
const sp = { startMin: 360, endMin: 840, drivers: [
  { id: 'F1', startMin: 360, endMin: 480, waitMin: 40, jobs: 2, stops: [{ type: 'depot', eta: 360 }, { type: 'swap', eta: 380 }, { type: 'pickup', eta: 420, notBefore: 420, wait: 40 }, { type: 'drop', eta: 450 }, { type: 'depot', eta: 480 }].map((x, i) => ({ ...x, lat: 48.7 + i * 1e-3, lon: 9.1, seq: i, trip: 1, load: 0 })) },
  { id: 'F2', startMin: 360, endMin: 700, waitMin: 0, jobs: 5, stops: [{ type: 'depot', eta: 360 }, { type: 'depot', eta: 700 }].map((x, i) => ({ ...x, lat: 48.7, lon: 9.1, seq: i, trip: 1, load: 0 })) }] };
const st = O.applyStagger(sp, [{ driver: 'F1', later: 60 }]), d = st.drivers[0];
assert(d.startMin === 420 && d.stops.map(x => x.eta).join() === '420,440,440,470,500' && d.stops[2].wait === 0 && d.endMin === 500 && d.waitMin === 0 && d.later === 60 && st.drivers[1] === sp.drivers[1] && st.staggered === 1 && st.overMin === 0,
  `Gestaffelt: F1 beginnt 7:00 (Abfahrt Depot mit), Halt 6:20 → 7:20, Warten bis 7:00 entfällt, Ende 8:20; F2 unverändert (${d.stops.map(x => x.eta)})`);
assert(O.applyStagger(sp, []) === sp && O.applyStagger(null, [{ driver: 'F1', later: 30 }]) === null, 'Gestaffelt: ohne Hinweise unverändert');
// Kalender und CSV lesen startMin und eta
const csv = O.shiftCsv(st, { lang: 'de' });
assert(/07:20/.test(csv) && !/06:20/.test(csv), 'Gestaffelt: CSV mit den verschobenen Zeiten');

const W = O.weekShift({ days: ['2026-12-12', '2026-12-13'], trips: [200, 100], todayTrips: 100, jobs: 30, perDriver: 15, shiftMin: 480 });
const C = O.weekCost(W, { perHour: 20, perKm: 0.5, kmPerJob: 2 }), C2 = O.weekCost(W, { perHour: 20 });
assert(C.rows[0].drivers === 4 && C.rows[0].hours === 32 && C.rows[0].km === 120 && C.rows[0].cost === 700 && C.rows[1].cost === 350 && C.total === 1050 && C2.rows[0].cost === 640 && C2.rows[0].km === null
  && O.weekCost(W, {}) === null && O.weekCost(O.weekShift({ days: ['2026-12-12'], trips: [1], todayTrips: 1, jobs: 3 }), { perHour: 20 }) === null,
  `Kosten in der 7-Tage-Vorschau: Sa 4 Fahrer × 8 Std. × 20 € + 120 km × 0,50 € = 700 €, Woche 1.050 €; ohne Sätze oder Fahrerzahl keine (${JSON.stringify(C.rows.map(r => r.cost))})`);

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
