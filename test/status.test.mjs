// Laufzeit-Budget und status.json v2 (lib/pulse-status.js, S3.2)
import * as SS from '../lib/pulse-status.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

assert(SS.levelOf(135e3) === 'ok' && SS.levelOf(361e3) === 'warn' && SS.levelOf(601e3) === 'fail' && SS.levelOf(NaN) === null, 'Stufe: bis 360 s ok, bis 600 s Warnung, darüber Fehler');
// 7 Tage Läufe alle 20 Min. mit ~135 s, dann 6 langsame Läufe (künstlich verlangsamt) → Alarm
const t0 = Date.parse('2026-11-06T00:00:00Z'), runs = [];
for (let i = 0; i < 7 * 72; i++) runs.push([t0 + i * 20 * 60e3, 120e3 + (i % 7) * 5e3]);
const normal = SS.runtimeTrend(runs);
assert(!normal.alarm && normal.ratio > 0.8 && normal.ratio < 1.2 && normal.baseS > 120 && normal.baseS < 160, `normaler Betrieb: kein Alarm (Verhältnis ${normal.ratio}, Basis ${normal.baseS} s)`);
const slow = runs.concat(Array.from({ length: 6 }, (_, k) => [runs.at(-1)[0] + (k + 1) * 20 * 60e3, 260e3]));
const tr = SS.runtimeTrend(slow);
assert(tr.alarm && tr.ratio > 1.5 && tr.recentS === 260, `künstlich verlangsamter Lauf (6 × 260 s): Alarm, ${tr.ratio}× des 7-Tage-Medians`);
const one = runs.concat([[runs.at(-1)[0] + 20 * 60e3, 500e3]]);
assert(!SS.runtimeTrend(one).alarm, 'ein einzelner langsamer Lauf löst keinen Alarm aus (Median der letzten 6)');
assert(!SS.runtimeTrend(slow.slice(-10)).alarm, 'ohne genug Vergleichsläufe (unter 12) kein Alarm');
let t = 1000; const pc = SS.phaseClock(1000, () => t);
t = 1500; pc.phase('abruf'); t = 4500; pc.phase('verfolgung'); t = 4600; pc.phase('abruf'); t = 5000;
const doc = SS.statusDoc({ at: 1000, generatedAt: 'x', runMs: 400e3, phases: pc.list(true), runs: slow });
assert(doc.schemaVersion === '2.0' && doc.level === 'warn' && JSON.stringify(doc.phases) === JSON.stringify([['start', 500], ['abruf', 3400], ['verfolgung', 100]]) && doc.trend.alarm,
  `status.json v2: Phasen zusammengefasst (${JSON.stringify(doc.phases)}), Stufe ${doc.level}, Trend mit Alarm`);
const line = SS.runtimeLine(doc).split('\n');
assert(line[0] === 'alarm' && /6 Läufe 260 s/.test(line[1]) && /abruf 3 s/.test(line[1]), `Zeile für den Workflow: ${line[1]}`);
assert(SS.runtimeLine(SS.statusDoc({ at: 1, runMs: 100e3, phases: [], runs })).startsWith('ok\nLaufzeit 100 s (ok)'), 'Zeile ohne Alarm: ok und Laufzeit');

// Ausfall-Wächter (healthCheck, 16.12.2026): Portal-Ausfall (Manifest weg) zählt nicht gegen den Sammler, fehlende Fahrzeuge weiter schon
{
  const H = { minShare: 0.9, minVehShare: 0.85 }, base = Array.from({ length: 30 }, (_, i) => [i, 1, 0, 270, 5, 0, 0, 120800]);
  const src = (n) => /** @type {any[]} */ (Array.from({ length: n }, (_, i) => ({ id: `mobidrom_x${i}`, parent: 'mobidrom_nextbike-nrw', directories: ['mobidrom_nrw'], status: 'error', errors: ['Manifest ausgefallen'] })));
  const own = /** @type {any[]} */ (Array.from({ length: 30 }, (_, i) => ({ id: `q${i}`, status: 'error', errors: ['Timeout'] })));
  const h1 = SS.healthCheck(base.concat([[99, 1, 0, 242, 4, 0, 0, 120746]]), src(47).concat(own.slice(0, 5)), H);
  assert(!h1.fail && h1.excused === 47 && JSON.stringify(h1.portal) === '[["mobidrom_nrw",47]]' && h1.med === 275 && h1.cur === 246,
    `16.12. 05:10: 246 von 275 Quellen, 47 davon wegen Portal-Ausfall, Fahrzeuge normal → ok (${JSON.stringify(h1)})`);
  const h2 = SS.healthCheck(base.concat([[99, 1, 0, 242, 4, 0, 0, 120746]]), own, H);
  assert(h2.fail && h2.failSrc && !h2.failVeh && h2.excused === 0, 'gleiche Zahl, aber eigene Fehler (Zeitüberschreitung) → fail');
  const h3 = SS.healthCheck(base.concat([[99, 1, 0, 242, 4, 0, 0, 90000]]), src(47), H);
  assert(h3.fail && !h3.failSrc && h3.failVeh, 'Portal-Ausfall mit fehlenden Fahrzeugen ohne frühere Zahl (unter 85 %) → fail über die Fahrzeugzahl');
  // 17.12.2026: 120 NRW-Quellen weg, 85.187 statt ~120.444 Fahrzeuge – die fehlenden hatten diese Quellen vorher (lastVehicles) → kein Alarm
  const nrw = src(120).map((r) => ({ ...r, lastVehicles: 290 }));
  const h4 = SS.healthCheck(base.concat([[99, 1, 0, 150, 4, 0, 0, 85187]]), nrw, H);
  assert(!h4.fail && h4.excused === 120 && h4.vExcused === 34800, `Portal-Ausfall erklärt die fehlenden Fahrzeuge → ok (${JSON.stringify(h4)})`);
  const h5 = SS.healthCheck(base.concat([[99, 1, 0, 150, 4, 0, 0, 60000]]), nrw, H);
  assert(h5.fail && h5.failVeh, 'fehlen mehr Fahrzeuge, als das Portal erklärt → weiter fail');
  // 20.12.2026: Portal halb weg – 59 ohne Verzeichnis, dazu Quellen desselben Servers mit Zeitüberschreitung oder 36 Std. altem Stand
  const url = (k) => `https://www.mobilitaetsdaten.nrw/api/systemadapter-gbfs-provider/feed/v2.3/${k}/gbfs.json`;
  const nrw59 = src(59).map((r, i) => ({ ...r, url: url(`m${i}`), lastVehicles: 300 }));
  const half = Array.from({ length: 35 }, (_, i) => ({ id: `mobidrom_h${i}`, url: url(`h${i}`), directories: ['mobidrom_nrw'], status: i % 2 ? 'stale' : 'error', errors: i % 2 ? [] : ['Timeout'], lastVehicles: 100 }));
  const h6 = SS.healthCheck(base.concat([[99, 1, 0, 180, 4, 0, 0, 98000]]), nrw59.concat(half, own.slice(0, 3)), H);
  assert(!h6.fail && h6.excused === 94 && h6.vExcused === 59 * 300 + 35 * 100, `Portal halb weg: Fehler und alte Stände vom selben Server zählen zum Portal (${JSON.stringify(h6)})`);
  const h7 = SS.healthCheck(base.concat([[99, 1, 0, 180, 4, 0, 0, 120000]]), half, H);
  assert(h7.fail && h7.excused === 0, 'ohne ausgefallenes Verzeichnis gehen Fehler auf dem Portal-Server nicht aufs Portal');
  assert(SS.lastVehiclesOf({ status: 'live', counts: { vehicles: 900 }, keptVehicles: 400 }) === 400 && SS.lastVehiclesOf({ status: 'live', counts: { vehicles: 900 } }) === 900
    && SS.lastVehiclesOf({ status: 'live', duplicateOf: 'x', counts: { vehicles: 900 } }) === 0 && SS.lastVehiclesOf({ status: 'error', lastVehicles: 77 }) === 77 && SS.lastVehiclesOf(undefined) === 0,
    'lastVehiclesOf: Beitrag nach Dubletten, sonst Zählung; Dubletten 0; ausgefallene tragen weiter');
  assert(!SS.healthCheck(base.slice(0, 5).concat([[99, 1, 0, 10, 0, 0, 0, 10]]), [], H).fail, 'unter 12 Vergleichsläufen kein Urteil');
}
