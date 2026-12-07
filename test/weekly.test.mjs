// Wochenbericht am Montag (lib/pulse-weekly.js, 7.12.2026)
import * as W from '../lib/pulse-weekly.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

assert(W.isoWeek('2026-12-07').key === '2026-W50' && W.isoWeek('2026-12-06').key === '2026-W49' && W.isoWeek('2026-12-31').key === '2026-W53' && W.isoWeek('2021-01-03').key === '2020-W53' && W.isoWeek('2027-01-04').key === '2027-W01',
  'ISO-Kalenderwoche (auch KW 53 und Jahreswechsel)');
const wk = W.weeklyDue(null, '2026-12-07', 7);
assert(wk?.key === '2026-W49' && wk.von === '2026-11-30' && wk.bis === '2026-12-06' && wk.prevVon === '2026-11-23' && wk.prevBis === '2026-11-29', 'Montag ab 6 Uhr: abgelaufene Woche Mo–So und die Woche davor');
assert(W.weeklyDue(null, '2026-12-07', 5) === null && W.weeklyDue('2026-W49', '2026-12-08', 9) === null && W.weeklyDue(null, '2026-12-08', 9)?.key === '2026-W49' && W.weeklyDue(null, '2026-12-09', 9) === null,
  'nicht vor 6 Uhr, einmal je Woche, Nachholen am Dienstag, danach nicht mehr');

const days = []; for (let d = 23; d <= 30; d++) days.push(`2026-11-${d}`); for (let d = 1; d <= 6; d++) days.push(`2026-12-0${d}`);
const row = (s, v) => [s, s, 0, 0, v];
const sum = { days, fields: ['start', 'end', 'reloc', 'swap', 'vmin'], groups: {
  '08111000|Voi|scooter': days.map(d => row(d >= '2026-11-30' ? 110 : 100, 100 * 1440)),
  '08111000|Bolt|scooter': days.map(d => row(d >= '2026-11-30' ? 40 : 50, 50 * 1440)),
  '08115045|Voi|scooter': days.map(() => row(999, 1440)),
} };
const fig = W.weekFigures(sum, '08111000', wk);
assert(fig.trips === 1050 && fig.prevTrips === 1050 && fig.days === 7 && fig.prevDays === 7 && Math.abs(fig.perVeh - 1) < 1e-9 && fig.ops[0][0] === 'Voi' && fig.ops[0][1] === 770 && fig.ops[1][2] === 350,
  `Kennzahlen nur der Gemeinde, Woche gegen Vorwoche, Fahrten je Fahrzeug und Tag aus den Fahrzeugminuten (${JSON.stringify(fig)})`);
const tx = W.weeklyText({ name: 'Stuttgart', week: wk, fig, alarms: { source: 2, cap: 1 }, events: [{ titel: 'VfB – Lille', ort: 'MHPArena', tag: 'Mi., 21:00', wirkung: '×7' }], nextCount: 4 });
assert(tx.title === 'Wochenbericht Stuttgart, KW 49 (30.11. bis 06.12.)' && /^Fahrten: 1\.050 \(±0 %\); je verfügbares Fahrzeug und Tag 1,0 \(Vorwoche 1,0\)\.$/m.test(tx.text) && /Voi 770 \(\+10 %\), Bolt 280 \(−20 %\)/.test(tx.text)
  && /Alarme: 3 \(Quelle 2, Obergrenze 1\)/.test(tx.text) && /4 Termine.*VfB – Lille \(MHPArena, Mi\., 21:00\) – dort zuletzt ×7/.test(tx.text), `Text:\n${tx.text}`);
assert([...tx.title].every(c => c.charCodeAt(0) < 256), 'Titel nur Latin-1 (HTTP-Kopfzeile für ntfy)');
assert(W.weeklyText({ name: 'X', week: wk, fig: { ...fig, trips: 50 } }) === null, 'unter 100 Fahrten kein Bericht');
