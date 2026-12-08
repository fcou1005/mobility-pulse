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
assert(fig.ops[0][5] === 100 && fig.ops[0][6] === 100 && !/Auffällig/.test(tx.text) && fig.ops[0][3] === 1.1 && fig.ops[0][4] === 1 && fig.ops[1][3] === 0.8 && fig.ops[1][4] === 1 && /Fahrten je Fahrzeug und Tag: Voi 1,1 \(Vorwoche 1,0\), Bolt 0,8 \(Vorwoche 1,0\)\./.test(tx.text),
  'Auslastung je Anbieter: Fahrten je Fahrzeug und Tag, mit Vorwoche, im Text');
const noV = W.weekFigures({ ...sum, groups: { ...sum.groups, '08111000|Nextbike|bike': days.map(d => [30, 30, 0, 0, 0]) } }, '08111000', wk);
assert(noV.ops.find(o => o[0] === 'Nextbike')?.[3] === null && !/Nextbike \d/.test(W.weeklyText({ name: 'S', week: wk, fig: noV }).text.split('\n').find(l => l.startsWith('Fahrten je')) || ''),
  'ohne gemessenen Bestand keine Auslastung für den Anbieter');
assert(/^Veranstaltungsziele: 3 Termine gemessen – 1 getroffen, 2 vom Angebot begrenzt\.$/m.test(W.weeklyText({ name: 'S', week: wk, fig, targets: { n: 3, hit: 1, limited: 2, less: 0, more: 0 } }).text)
  && !/Veranstaltungsziele/.test(tx.text), 'Bilanz der Veranstaltungsziele im Wochenbericht, ohne gemessene Termine keine Zeile');
assert([...tx.title].every(c => c.charCodeAt(0) < 256), 'Titel nur Latin-1 (HTTP-Kopfzeile für ntfy)');
assert(W.weeklyText({ name: 'X', week: wk, fig: { ...fig, trips: 50 } }) === null, 'unter 100 Fahrten kein Bericht');
// Städtevergleich der Woche (8.12.2026): Rang nach Fahrten je Fahrzeug und Tag, Vorwoche mit Rang und Veränderung, kleine Gemeinden draußen
{ const doc = { verlauf: {
    A: [['2026-W48', 48, '2026-11-23', 9000, 3.6], ['2026-W49', 49, '2026-11-30', 9100, 3.8]],
    B: [['2026-W48', 48, '2026-11-23', 2000, 2.0], ['2026-W49', 49, '2026-11-30', 2600, 3.0]],
    C: [['2026-W49', 49, '2026-11-30', 5000, 2.5]],
    D: [['2026-W48', 48, '2026-11-23', 3000, 4.0], ['2026-W49', 49, '2026-11-30', 300, 5.0]],
    E: [['2026-W47', 47, '2026-11-16', 3000, 1.0]] } };
  const R = W.weekRanking(doc);
  assert(R.key === '2026-W49' && R.kw === 49 && R.rows.map(r => r.ags).join() === 'A,B,C' && R.rows[0].prevRank === 2 && R.rows[1].prevRank === 3 && R.rows[1].chg === 0.5 && R.rows[2].prev === null && R.rows[2].prevRank === null,
    `Rangliste KW 49: A vor B vor C, D unter 700 Fahrten draußen (Vorwoche aber gewertet: A war 2.), C ohne Vorwoche (${JSON.stringify(R.rows)})`);
  assert(W.weekRanking({}) === null, 'ohne Verlauf keine Rangliste'); }
// Verlauf und Städtevergleich je Fahrzeugart (8.12.2026): E-Scooter und Stationsräder nicht gemischt
{ const days = []; for (let d = 23; d <= 30; d++) days.push(`2026-11-${d}`); for (let d = 1; d <= 6; d++) days.push(`2026-12-0${d}`);
  const sum = { days, fields: ['start', 'end', 'reloc', 'swap', 'vmin'], groups: { '08111000|Voi|scooter': days.map(() => [200, 200, 0, 0, 100 * 1440]), '08111000|RegioRad|bike': days.map(() => [100, 100, 0, 0, 10 * 1440]) } };
  const idx = W.groupsByAgs(sum), all = W.weekHistory(sum, '08111000', [], idx), sc = W.weekHistory(sum, '08111000', [], idx, 'scooter'), bk = W.weekHistory(sum, '08111000', [], idx, 'bike');
  assert(W.typesOf(idx, '08111000').join() === 'bike,scooter' && all.at(-1)[4] === 2.73 && sc.at(-1)[4] === 2 && bk.at(-1)[4] === 10 && bk.at(-1)[3] === 700,
    `je Art: E-Scooter 2,0, Räder 10,0, zusammen 2,73 Fahrten je Fahrzeug und Tag (${JSON.stringify([all.at(-1), sc.at(-1), bk.at(-1)])})`);
  const doc = { verlauf: { A: all }, verlaufArt: { A: { scooter: sc, bike: bk }, B: { scooter: sc.map(r => [...r.slice(0, 4), 3]) } } };
  const Rs = W.weekRanking(doc, { type: 'scooter' }), Rb = W.weekRanking(doc, { type: 'bike', minTrips: 350 });
  assert(Rs.rows.map(r => r.ags).join() === 'B,A' && Rb.rows.length === 1 && Rb.rows[0].perVeh === 10 && W.weekRanking(doc, { type: 'all' }).rows[0].perVeh === 2.73, 'Rangliste je Fahrzeugart aus verlaufArt, „all“ aus verlauf'); }
// Auslastung fällt (8.12.2026): −40 % bei gleicher Flotte → Hinweis; mit halbierter Flotte keiner
{ const days = []; for (let d = 23; d <= 30; d++) days.push(`2026-11-${d}`); for (let d = 1; d <= 6; d++) days.push(`2026-12-0${d}`);
  const wk = W.weeklyDue(null, '2026-12-07', 7), mk = (vNow) => ({ days, fields: ['start', 'end', 'reloc', 'swap', 'vmin'], groups: { '08111000|Voi|scooter': days.map(() => [200, 200, 0, 0, 100 * 1440]), '08111000|Bolt|scooter': days.map(d => (d >= '2026-11-30' ? [60, 60, 0, 0, vNow * 1440] : [100, 100, 0, 0, 100 * 1440])) } });
  const a = W.weeklyText({ name: 'S', week: wk, fig: W.weekFigures(mk(105), '08111000', wk) }).text, b = W.weeklyText({ name: 'S', week: wk, fig: W.weekFigures(mk(50), '08111000', wk) }).text;
  assert(/^Auffällig: Bolt 0,6 statt 1,0 Fahrten je Fahrzeug und Tag \(−43 %\) bei gleicher Flotte \(≈ 105 Fahrzeuge\)/m.test(a) && !/Auffällig/.test(b), `Hinweis bei fallender Auslastung und gleicher Flotte, nicht bei kleinerer Flotte:\n${a}`); }
