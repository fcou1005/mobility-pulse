// Lernkurve über Monate (lib/pulse-forecast-verlauf.js) und Zufallsgrenze der Wertung, 28.12.2026
import * as FC from '../lib/pulse-forecast.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

// Zufallsgrenze: bekannte Werte der Poisson-Verteilung
const brute = (m) => { let p = Math.exp(-m), s = p * m; for (let k = 1; k < 2000; k++) { p *= m / k; s += p * Math.abs(k - m); } return s; };
for (const m of [0.05, 0.5, 1, 3.7, 20, 150]) assert(near(FC.poissonMad(m), brute(m), 1e-6 * Math.max(1, m)), `poissonMad(${m}) = ${FC.poissonMad(m).toFixed(4)}`);
assert(FC.poissonMad(0) === 0 && near(FC.poissonMad(400), 15.96, 0.05), 'leer 0, große Zahlen Wurzelnäherung');
{ const R = { y: [10, 10, 40, 40], g: [0, 0, 1, 1], keys: ['a|X|bike', 'b|X|bike'] }, s = FC.scoreDay(R, [0, 1, 2, 3], [10, 10, 40, 40], 1);
  assert(near(s.rand[0], (2 * brute(10) + 2 * brute(40)) / 100, 1e-3) && near(s.rand[1], (brute(20) + brute(80)) / 100, 1e-3) && s.wapeGH === 0, `scoreDay: Zufallsgrenze je Stunde und Tag (${s.rand})`); }

const M = (a, b = a) => ({ wapeGH: a, wapeGD: b }), ev = (o) => ({ models: o });
const row = FC.verlaufRow(ev({ ens: { ...M(0.2, 0.1), rand: [0.12, 0.02] }, naive: M(0.4, 0.2) }), 'ens', 2);
assert(JSON.stringify(row) === JSON.stringify(['ens', 0.15, 0.3, 0.07, 2]), `Zeile: ${JSON.stringify(row)}`);
assert(FC.verlaufRow(ev({ hybrid: M(0.2), naive: M(0.4) }), 'chronos')[0] === 'hybrid' && FC.verlaufRow(ev({}), 'ens') === null && FC.verlaufRow(null, 'ens') === null, 'Modell ohne Wertung: nächstbestes; ohne Werte keine Zeile');
const v1 = FC.verlaufUpdate({ '2026-12-01': ['ens', 0.15, 0.3, null, 0] }, { '2026-12-01': ev({ ens: M(0.05) }), '2026-12-02': ev({ ens: M(0.2) }) }, { '2026-12-02': { model: 'ens' } }, [['2026-12-02', 13, 'Voi'], ['2026-12-02', 13, 'Bolt'], ['2026-12-02', 14, 'Voi']]);
assert(v1['2026-12-01'][1] === 0.15 && v1['2026-12-02'][1] === 0.2 && v1['2026-12-02'][4] === 2, 'vorhandene Tage bleiben, neue kommen dazu, Lochstunden einmal gezählt');
assert(Object.keys(FC.verlaufFromTrain([{ day: '2026-11-05', fc: { meta: { model: 'adaptive' }, eval: ev({ adaptive: M(0.14) }) } }, { day: '2026-11-01', fc: null }])).join() === '2026-11-05', 'Nachtrag aus dem Archiv');
const ro = FC.rolling([['2026-12-01', 0.1], ['2026-12-02', 0.2], ['2026-12-03', 0.3], ['2026-12-20', 0.5]]);
assert(ro[0] === null && ro[1] === null && near(ro[2], 0.2, 1e-9) && ro[3] === null, 'gleitendes Mittel: ab 3 Werten in 7 Kalendertagen');
console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
