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
// je Anbieter (8.12.2026): verlaufOp, der Anbieter-Filter geht vor der Fahrzeugart
{ const days = []; for (let d = 23; d <= 30; d++) days.push(`2026-11-${d}`); for (let d = 1; d <= 6; d++) days.push(`2026-12-0${d}`);
  const sum = { days, fields: ['start', 'end', 'reloc', 'swap', 'vmin'], groups: { '08111000|Voi|scooter': days.map(() => [200, 200, 0, 0, 100 * 1440]), '08111000|Bolt|scooter': days.map(() => [150, 150, 0, 0, 50 * 1440]) } };
  const idx = W.groupsByAgs(sum), v = W.weekHistory(sum, '08111000', [], idx, null, 'Voi'), b = W.weekHistory(sum, '08111000', [], idx, null, 'Bolt');
  assert(W.opsOf(idx, '08111000').join() === 'Bolt,Voi' && v.at(-1)[4] === 2 && b.at(-1)[4] === 3, `je Anbieter: Voi 2, Bolt 3 Fahrten je Fahrzeug und Tag (${JSON.stringify([v.at(-1), b.at(-1)])})`);
  const doc = { verlauf: {}, verlaufArt: { A: { bike: v } }, verlaufOp: { A: { Bolt: b }, B: { Bolt: v } } };
  const R = W.weekRanking(doc, { op: 'Bolt', type: 'bike', minTrips: 350 });
  assert(R.rows.map(r => r.ags).join() === 'A,B' && R.rows[0].perVeh === 3, 'Anbieter-Filter geht vor der Fahrzeugart'); }
// Wochenberichte der Länder als ein Push (8.12.2026): größte Gemeinde je Land, fällig bei 80 % der Länder mit derselben Woche
{ const wk = { key: '2026-W49', kw: 49, von: '2026-11-30', bis: '2026-12-06' }, old = { ...wk, key: '2026-W48', kw: 48 };
  const doc = (w, g) => ({ woche: w, gemeinden: g });
  /** @type {Array<[string, any]>} */ const docs = [['JP', doc(wk, { a: { title: 'Wochenbericht Tokyo, KW 49 (30.11. bis 06.12.)', fahrten: 294232, vorwoche: 280000, tage: 7, tageVorwoche: 7, jeFahrzeug: 2.51 }, b: { title: 'Wochenbericht Osaka, KW 49', fahrten: 44563, tage: 7, jeFahrzeug: 1.9 } })],
    ['AT', doc(wk, { w: { title: 'Wochenbericht Wien, KW 49', fahrten: 11535, vorwoche: 9000, tage: 7, tageVorwoche: 3, jeFahrzeug: null } })], ['XX', doc(wk, {})]];
  const m = W.landsWeekly(docs);
  assert(m?.key === '2026-W49' && m.title === 'Wochenberichte der Länder, KW 49 (30.11. bis 06.12.)' && m.text === 'Japan · Tokyo: 294.232 Fahrten (+5 %), 2,5 je Fahrzeug und Tag\nÖsterreich · Wien: 11.535 Fahrten',
    `je Land die größte Gemeinde, Veränderung nur bei gleich vielen Tagen (${m?.text})`);
  /** @type {Array<[string, any]>} */ const more = [['FR', doc(old, { p: { title: 'Wochenbericht Paris, KW 48', fahrten: 1 } })], ['ES', doc(old, { p: { title: 'x', fahrten: 1 } })]];
  assert(W.landsWeekly([...docs, ...more]) === null && W.landsWeekly([]) === null,
    'erst fällig, wenn mindestens 80 % der Länder die neue Woche haben'); }
{ const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const { landsWeekPush } = await import('../scripts/collect/wochenbericht.mjs'); delete process.env.NTFY_TOPIC;
  const DATA = mkdtempSync(path.join(tmpdir(), 'lw-')); mkdirSync(path.join(DATA, 'welt')); mkdirSync(path.join(DATA, 'laender', 'JP', 'auflagen'), { recursive: true });
  writeFileSync(path.join(DATA, 'laender', 'JP', 'auflagen', 'wochenbericht.json'), JSON.stringify({ woche: { key: '2026-W49', kw: 49, von: '2026-11-30', bis: '2026-12-06' }, gemeinden: { a: { title: 'Wochenbericht Tokyo, KW 49', fahrten: 9, tage: 7 } } }));
  const a = await landsWeekPush({ DATA, log: () => {} }, ['JP', 'AT']), b = await landsWeekPush({ DATA, log: () => {} }, ['JP', 'AT']), f = JSON.parse(readFileSync(path.join(DATA, 'welt', 'wochenpush.json'), 'utf8'));
  assert(a?.key === '2026-W49' && b === null && f.key === '2026-W49' && f.pushed === false, 'Länder-Wochenpush einmal je Woche, gemerkt in welt/wochenpush.json'); }
// Aufsteiger im Länder-Push (8.12.2026): größtes Plus je Fahrzeug gegen die Vorwoche, ab +10 %, nicht die größte Stadt selbst
{ const wk = { key: '2026-W49', kw: 49, von: '2026-11-30', bis: '2026-12-06' };
  const g = (t, f) => ({ title: `Wochenbericht ${t}, KW 49`, fahrten: f, tage: 7, jeFahrzeug: 2 });
  const v = (p0, p1, n = 5000) => [['2026-W48', 48, '2026-11-23', n, p0], ['2026-W49', 49, '2026-11-30', n, p1]];
  /** @type {Array<[string, any]>} */ const docs = [['FR', { woche: wk, gemeinden: { p: g('Paris', 90000), l: g('Lyon', 9000), m: g('Marseille', 8000) }, verlauf: { p: v(2, 3), l: v(2, 2.6), m: v(2, 2.1) } }]];
  const m = W.landsWeekly(docs);
  assert(/^Frankreich · Paris: 90\.000 Fahrten, 2,0 je Fahrzeug und Tag; Aufsteiger Lyon \+30 % \(2,6\)$/.test(m?.text || ''), `Aufsteiger je Land (${m?.text})`); }
// Wochen-Einträge je Anbieter (9.12.2026, opWeekItems): Fahrten, Anteil und Rang, Fahrten je Fahrzeug mit Rang, Veränderung nur bei gleich vielen Tagen
{ const b = { fahrten: 50085, tage: 7, tageVorwoche: 7, anbieter: [['Voi', 18856, 18030, 2.1, 1.9, 1250, 1200], ['Bolt', 13217, 11712, 1.6, 1.5, 1100, 1000], ['Lime', 11967, 11109], ['Dott', 5825, 6073, 2.3, 2.4, 360, 360]] };
  const it = W.opWeekItems({ ags: 'A', name: 'Stuttgart', week: { key: '2026-W49', kw: 49, von: '2026-11-30', bis: '2026-12-06' }, b, at: 5 }), v = it[0], d = it[3];
  const short = W.opWeekItems({ ags: 'A', name: 'Stuttgart', week: { key: '2026-W49', kw: 49, von: '2026-11-30', bis: '2026-12-06' }, b: { ...b, tageVorwoche: 6 }, at: 5 });
  assert(it.length === 4 && v.op === 'Voi' && v.kind === 'woche' && v.title === 'Voi in Stuttgart, KW 49 (30.11. bis 06.12.)' && v.text.startsWith('Fahrten: 18.856 (+5 %), Anteil 38 % aller Fahrten in Stuttgart (Rang 1 von 4).')
    && v.text.includes('Je verfügbares Fahrzeug und Tag 2,1 (Vorwoche 1,9), Rang 2 von 3; Flotte im Mittel ≈ 1.250 Fahrzeuge') && d.text.includes('Rang 1 von 3') && !it[2].text.includes('je verfügbares') && !short[0].text.includes('(+5 %)'),
    `Wochen-Eintrag je Anbieter: ${v.text.replace('\n', ' / ')}`); }
// Zuverlässigkeit der Feeds (10.12.2026, feedReliability): Anteil verfügbarer Läufe je Anbieter über seine Quellen, auch ohne aktuelle Gemeinden (coverage)
{ const week = { von: '2026-11-30', bis: '2026-12-06' }, d = (/** @type {number[][]} */ rows) => ({ d: Object.fromEntries(rows.map((r, i) => [`2026-12-0${i + 1}`, r])) });
  const ledgers = [{ sources: { voi: d(Array(6).fill([72, 72, 0])), lime: d([[72, 72, 0], [72, 48, 15], [72, 72, 0], [72, 72, 0], [72, 72, 0], [72, 72, 0]]), stella: d(Array(6).fill([72, 0, 0])), dup: d(Array(6).fill([72, 0, 72])) } }];
  const F = W.feedReliability({ ledgers, srcAgs: { voi: ['A'], lime: ['A'], stella: ['A'], dup: ['A'], other: ['B'] }, ops: { voi: 'Voi', lime: 'Lime', stella: 'stella' }, ags: 'A', week });
  const fig = { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 3000, 3000], ['Lime', 2000, 2000]], perVeh: null }, tx = W.weeklyText({ name: 'X', week: { ...week, kw: 49 }, fig, feeds: F })?.text || '';
  // Ursache (11.12.2026, 4. Wert, downText): Lime 15 von 24 ausgefallenen Läufen mit Fehler → 5 von 8 Stunden nicht erreichbar, stella nur veraltet
  assert(JSON.stringify(F) === '[["stella",0,144,0],["Lime",0.944,8,5],["Voi",1,0,0]]' && tx.includes('Feeds: stella lieferte in 0 % der Läufe (rund 144 Stunden aus, veraltet oder eingefroren), Lime lieferte in 94 % der Läufe (rund 8 Stunden aus: 5 nicht erreichbar, 3 veraltet oder eingefroren); der übrige durchgehend.')
    && W.downText(['X', 0.9, 6, 6]) === 'rund 6 Stunden aus, nicht erreichbar' && W.downText(['X', 0.9, 6]) === 'rund 6 Stunden aus'
    && W.weeklyText({ name: 'X', week: { ...week, kw: 49 }, fig, feeds: [['Voi', 1, 0]] })?.text.includes('Feed Voi: durchgehend.') && W.weeklyText({ name: 'X', week: { ...week, kw: 49 }, fig, feeds: [['Voi', 1, 0], ['Lime', 0.995, 1]] })?.text.includes('Feeds: alle 2 Anbieter durchgehend.'),
    `Feed-Zuverlässigkeit: ${JSON.stringify(F)}`); }
// Überhang nach Terminen (11.12.2026, overhangSummary): Bilanz der vorgemerkten und nachgemessenen Termine; ohne Nachmessung keine Zeile
{ const fig = { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, week = { kw: 50, von: '2026-12-07', bis: '2026-12-13' };
  const a = W.weeklyText({ name: 'S', week, fig, overhang: { n: 3, yes: 2, part: 0, no: 1 } })?.text || '', b = W.weeklyText({ name: 'S', week, fig, overhang: { n: 1, yes: 0, part: 1, no: 0 } })?.text || '', c = W.weeklyText({ name: 'S', week, fig, overhang: { n: 0, yes: 0, part: 0, no: 0 } })?.text || '';
  assert(/^Überhang nach Terminen: 3 Termine nachgemessen – 2 stand wirklich da, 1 kaum Überhang\.$/m.test(a) && /^Überhang nach Terminen: 1 Termin nachgemessen – 1 teilweise\.$/m.test(b) && !/Überhang/.test(c), `Wochenbericht Überhang-Bilanz: ${a.split('\n').find(l => /Überhang/.test(l))}`); }
// Ausfall-Trend (11.12.2026, feedHistory/weakFeeds/feedTrendAlarms): zwei aufeinanderfolgende Wochen unter 95 % → Zeile im Bericht und ein Alarm
// je Gemeinde und Anbieter, einmal je Woche; Lücke zwischen den Wochen oder einmal darüber → nichts
{ const w49 = { key: '2026-W49', kw: 49, von: '2026-11-30' }, w50 = { key: '2026-W50', kw: 50, von: '2026-12-07' }, w52 = { key: '2026-W52', kw: 52, von: '2026-12-21' };
  let h = W.feedHistory(null, w49, [['Lime', 0.93, 12], ['Voi', 0.99, 2], ['Bolt', 0.9, 17]]); h = W.feedHistory(h, w50, [['Lime', 0.912, 15], ['Voi', 0.94, 10], ['Bolt', 0.97, 5]]);
  const again = W.feedHistory(h, w50, [['Lime', 0.912, 15]]), weak = W.weakFeeds(h), gap = W.weakFeeds(W.feedHistory(W.feedHistory(null, w49, [['Lime', 0.9, 20]]), w52, [['Lime', 0.9, 20]]));
  const doc = { woche: { key: '2026-W50', kw: 50 }, verlaufFeeds: { '08111000': h, '05315000': W.feedHistory(null, w50, [['Lime', 0.5, 80]]) } };
  const A = W.feedTrendAlarms(doc, { now: 7, name: () => 'Stuttgart' }), B = W.feedTrendAlarms(doc, { now: 8, seen: new Set(A.map(x => x.id)) }), stale = W.feedTrendAlarms({ ...doc, woche: { key: '2026-W51' } }, { now: 9 });
  const fig = { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, tx = W.weeklyText({ name: 'S', week: { kw: 50, von: '2026-12-07', bis: '2026-12-13' }, fig, weak })?.text || '';
  assert(h.length === 2 && again.length === 2 && again[1][3].length === 1 && JSON.stringify(weak) === '[["Lime",[[49,0.93,12],[50,0.912,15]]]]' && !gap.length
    && A.length === 1 && A[0].id === 'feed-trend:08111000:Lime:2026-W50' && A[0].kind === 'source' && A[0].op === 'Lime' && A[0].level === 'warn' && A[0].title === 'Lime: Feed 2 Wochen in Folge unter 95 %'
    && /Lime lieferte in Stuttgart in KW 49 93 % und in KW 50 91 % der Läufe \(rund 12 bzw\. 15 Stunden aus\)/.test(A[0].text) && [...A[0].title].every(c => c.charCodeAt(0) < 256)
    && !B.length && !stale.length && /^2 Wochen in Folge unter 95 %: Lime \(KW 49: 93 %, KW 50: 91 %\)\.$/m.test(tx), `Ausfall-Trend: ${A[0]?.text} · ${tx.split('\n').find(l => /in Folge/.test(l))}`); }
// Ausfall-Ursachen im Alarm (11.12.2026, Runde M): mit 4. Wert je Woche „KW 49: rund 12 Stunden aus: 5 nicht erreichbar, 7 veraltet …“
{ const w49 = { key: '2026-W49', kw: 49, von: '2026-11-30' }, w50 = { key: '2026-W50', kw: 50, von: '2026-12-07' };
  const h = W.feedHistory(W.feedHistory(null, w49, [['Lime', 0.93, 12, 5]]), w50, [['Lime', 0.91, 15, 15]]), A = W.feedTrendAlarms({ woche: { key: '2026-W50' }, verlaufFeeds: { '08111000': h } }, { now: 1, name: () => 'Stuttgart' });
  assert(A.length === 1 && A[0].text.includes('der Läufe (KW 49: rund 12 Stunden aus: 5 nicht erreichbar, 7 veraltet oder eingefroren; KW 50: rund 15 Stunden aus, nicht erreichbar).') && JSON.stringify(W.weakFeeds(h)[0][1][0]) === '[49,0.93,12,5]', `Ausfall-Ursachen im Alarm: ${A[0]?.text}`); }
// ÖPNV der Woche (12.12.2026, N-4): pünktlich und ausgefallen über die Tage der Berichtswoche, unpünktlichste Linien, Abschnitte, Einschränkungen
{ const H = { days: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'], n: [], late: [], skip: [] };
  for (let i = 0; i < 8; i++) { H.n.push(new Array(24).fill(i ? 100 : 1e6)); H.late.push(new Array(24).fill(i ? 10 : 0)); H.skip.push(new Array(24).fill(i ? 1 : 0)); }
  const doc = { hours: H, lines: { rows: [['U6', 'ubahn', 5000, 0, 250], ['42', 'bus', 2000, 0, 400], ['7', 'tram', 100, 0, 90]] }, abschnitte: { tag: [['42', 'bus', 'Hbf', 'Uni', 0, 0, 0, 0, 30, 2.5, 75]] },
    einschraenkungen: { tage: [['2026-12-08', 0.12, ['S1'], 0], ['2026-12-20', 0.3, [], 0], ['2026-12-09', 0.01, [], 25]] } };
  const p = W.ptWeek(doc, wk, '2026-12-07'), tp = W.weeklyText({ name: 'Stuttgart', week: wk, fig, pt: p });
  assert(p && Math.abs(p.punkt - 0.89) < 1e-9 && Math.abs(p.ausfall - 0.01) < 1e-9 && p.lines.map(l => l[0]).join() === '42,U6' && W.ptWeek({ hours: { ...H, n: H.n.map(() => new Array(24).fill(1)) } }, wk, '2026-12-07') === null
    && /^ÖPNV: 89,0 % der Halte pünktlich \(unter 5 Minuten Verspätung\), 1,0 % ausgefallen; am unpünktlichsten 42 \(20,0 %\), U6 \(5,0 %\); Verspätung entsteht vor allem zwischen Hbf und Uni \(42, \+2,5 min je Fahrt\)\. Angekündigt: Di 08\.12\. rund 12 % weniger Fahrten, Mi 09\.12\. Ersatzverkehr\.$/m.test(tp.text),
    `Wochenbericht mit ÖPNV: nur Tage der Berichtswoche, Linien ab 500 Halten, Einschränkungen der nächsten 7 Tage (${tp.text.split('\n').find(l => l.startsWith('ÖPNV'))})`); }
// Wettbewerb der Woche (12.12.2026, N-6): Führung je Zelle mit klarem Abstand, Wechsel gegenüber der Vorwoche; ohne Vorwoche keine Zeile
{ const rows = [];
  for (let i = 0; i < 30; i++) { const c = `c${i}`; if (i < 10) rows.push([c, 'Lime', 5, 1, null, null], [c, 'Tier', 1, 5, null, null]); else if (i < 25) rows.push([c, 'Lime', 4, 4, null, null], [c, 'Tier', 1, 1, null, null]); else rows.push([c, 'Lime', 2, 2, null, null], [c, 'Tier', 1.9, 1.9, null, null]); }
  const doc = { days: [['2026-12-14', '2026-12-20'], ['2026-12-07', '2026-12-13']], runs: [400, 400], rows }, w = W.wbWeek(doc), none = W.wbWeek({ ...doc, runs: [400, 0] });
  const fig = { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, tx = W.weeklyText({ name: 'S', week: { kw: 51, von: '2026-12-14', bis: '2026-12-20' }, fig, wb: w })?.text || '';
  assert(w && w.both === 25 && w.changed === 10 && JSON.stringify(w.ops) === '[["Lime",25,15],["Tier",0,10]]' && JSON.stringify(w.moves) === '[["Tier","Lime",10]]' && none === null
    && /^Wettbewerb \(Zellen à 250 m, .*\): Lime 25 \(Vorwoche 15\), Tier 0 \(Vorwoche 10\); Führung gewechselt in 10 von 25 Zellen, vor allem von Tier zu Lime \(10\)\.$/m.test(tx),
    `Wochenbericht Wettbewerb: knappe Zellen offen, Wechsel gezählt (${tx.split('\n').find(l => l.startsWith('Wettbewerb'))})`); }
// ÖPNV-Städtevergleich (12.12.2026, P-4): Verlauf je Woche, Rangliste nach Anteil pünktlich, Vorwoche in Prozentpunkten
{ const w50 = { key: '2026-W50', kw: 50, von: '2026-12-07' }, w51 = { key: '2026-W51', kw: 51, von: '2026-12-14' };
  const hA = W.ptHistory(W.ptHistory(null, w50, { n: 9000, punkt: 0.9, ausfall: 0.01 }), w51, { n: 9000, punkt: 0.95, ausfall: 0.01 }), hB = W.ptHistory(W.ptHistory(null, w50, { n: 9000, punkt: 0.97, ausfall: 0 }), w51, { n: 9000, punkt: 0.93, ausfall: 0.02 });
  const hC = W.ptHistory(null, w51, { n: 100, punkt: 1, ausfall: 0 }), again = W.ptHistory(hA, w51, { n: 1, punkt: 0.5, ausfall: 0 }), R = W.ptRanking({ verlaufPt: { A: hA, B: hB, C: hC } });
  assert(hA.length === 2 && again.length === 2 && again[1][4] === 0.5 && R.key === '2026-W51' && R.rows.map(r => r.ags).join() === 'A,B' && R.rows[0].prevRank === 2 && R.rows[1].prevRank === 1 && Math.abs(R.rows[0].chg - 0.05) < 1e-9 && W.ptRanking({}) === null,
    `ÖPNV-Städtevergleich: A 95 % vor B 93 %, Vorwoche getauscht, C unter 5.000 Halten (${JSON.stringify(R.rows)})`); }
// Wochenbericht mit Anschlüssen und Fahrplanwechsel (12.12.2026, P-3): Änderungen in der Woche des Wechsels, Wirkung in der Woche danach
{ const H = { days: ['2026-12-07'], n: [new Array(24).fill(100)], late: [new Array(24).fill(5)], skip: [new Array(24).fill(0)] };
  const F = { tag: '2026-12-13', gesamt: [1000, 950], rows: [['X1', 'bus', 0, 40], ['N8', 'bus', 12, 0], ['42', 'bus', 80, 100]], sharing: { wirkung: 0.034 } };
  const doc = { hours: H, anschluss: { gesamt: [500, 60], rows: [['Hbf', 48, 9, 120, 24, 0.2, []], ['Uni', 48, 9, 40, 20, 0.5, []]] }, fahrplanwechsel: F };
  const fig = { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null };
  const a = W.weeklyText({ name: 'S', week: { kw: 50, von: '2026-12-07', bis: '2026-12-13' }, fig, pt: W.ptWeek(doc, { von: '2026-12-07', bis: '2026-12-13' }, '2026-12-14') })?.text || '';
  const b = W.weeklyText({ name: 'S', week: { kw: 51, von: '2026-12-14', bis: '2026-12-20' }, fig, pt: W.ptWeek({ ...doc, hours: { ...H, days: ['2026-12-14'] } }, { von: '2026-12-14', bis: '2026-12-20' }, '2026-12-21') })?.text || '';
  assert(/^Anschlüsse: 12,0 % von 500 gezählten Umstiegen geplatzt; am häufigsten an Hbf \(20,0 %\)\.$/m.test(a) && /^Fahrplanwechsel am 13\.12\.: werktags 950 statt 1\.000 Fahrten; neu: X1; entfallen: N8\.$/m.test(a)
    && /^Fahrplanwechsel am 13\.12\.: Sharing-Fahrten in der Woche danach \+3,4 % gegenüber der Woche davor, bereinigt um die Entwicklung in ganz Deutschland\.$/m.test(b) && !/werktags 950/.test(b),
    `Wochenbericht Anschlüsse und Fahrplanwechsel: ${a.split('\n').filter(l => /^(Anschl|Fahrpl)/.test(l)).join(' | ')} || ${b.split('\n').find(l => l.startsWith('Fahrpl'))}`); }
// Echtzeit-Abdeckung (12.12.2026, Q-2): Zustand je Tag, Feld echtzeit, Woche gewichtet, Hinweis im Bericht unter 50 %, Spalte im Städtevergleich
{ const RTC = await import('../lib/pulse-oepnv-rt.js'), S = /** @type {Record<string, any[][]>} */ ({});
  for (let i = 0; i < 9; i++) RTC.rtAdd(S, 'X', `2026-12-${String(5 + i).padStart(2, '0')}`, 30, 70);
  RTC.rtAdd(S, 'X', '2026-12-13', 30, 70); RTC.rtAdd(S, 'Y', '2026-12-13', 0, 0);
  const d = RTC.rtDoc(S.X), H = { days: ['2026-12-07'], n: [new Array(24).fill(100)], late: [new Array(24).fill(0)], skip: [new Array(24).fill(0)] };
  const pt = W.ptWeek({ hours: H, echtzeit: d }, { von: '2026-12-07', bis: '2026-12-13' }, '2026-12-14');
  const tx = W.weeklyText({ name: 'S', week: { kw: 50, von: '2026-12-07', bis: '2026-12-13' }, fig: { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, pt })?.text || '';
  const h = W.ptHistory(null, { key: '2026-W50', kw: 50, von: '2026-12-07' }, { n: 9000, punkt: 0.9, ausfall: 0, rt: pt.rt }), R = W.ptRanking({ verlaufPt: { X: h } });
  assert(S.X.length === 8 && S.X[0][0] === '2026-12-06' && S.X.at(-1)[1] === 60 && !('Y' in S) && d.anteil === 0.3 && d.duenn && d.tage.length === 8 && Math.abs(pt.rt - 0.3) < 1e-9 && R.rows[0].rt === 0.3
    && / Echtzeit gab es nur für 30,0 % der laufenden Fahrten; die Werte gelten für diesen Teil\./.test(tx) && RTC.rtShare(S.X, '2026-12-01', '2026-12-01') === null,
    `Echtzeit-Abdeckung: ${JSON.stringify(d)} · Woche ${pt.rt}`); }
// Fahrplan-Abdeckung (13.12.2026, V-2): Hinweis im Bericht unter 50 %, Fahrplanwechsel mit Lücke ohne Liste entfallener Linien
{ const H = { days: ['2026-12-13'], n: [new Array(24).fill(100)], late: [new Array(24).fill(0)], skip: [new Array(24).fill(0)] };
  const doc = { hours: H, fahrplan: { anteil: 0.03, luecke: true, schwach: true, tage: [['2026-12-12', 0.9, 900], ['2026-12-13', 0.03, 5000]] },
    fahrplanwechsel: { tag: '2026-12-13', gesamt: [31141, 2319], rows: [['U1', 'ubahn', 477, 0]], luecke: 0.03 } };
  const pt = W.ptWeek(doc, { von: '2026-12-07', bis: '2026-12-13' }, '2026-12-14');
  const tx = W.weeklyText({ name: 'Hamburg', week: { kw: 50, von: '2026-12-07', bis: '2026-12-13' }, fig: { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, pt })?.text || '';
  assert(Math.abs(pt.pl - (0.9 * 900 + 0.03 * 5000) / 5900) < 1e-9 && / Der veröffentlichte Fahrplan kannte nur 16,3 % der Echtzeit-Fahrten/.test(tx)
    && /^Fahrplanwechsel am 13\.12\.: Fahrplan unvollständig gemeldet \(nur 3,0 % der Echtzeit-Fahrten/m.test(tx) && !/entfallen: U1/.test(tx), `Wochenbericht Fahrplanlücke: ${tx.split('\n').filter(l => /Fahrplan/.test(l)).join(' | ')}`);
  const tv = W.weeklyText({ name: 'Hamburg', week: { kw: 50, von: '2026-12-07', bis: '2026-12-13' }, fig: { trips: 5000, prevTrips: 5000, days: 7, prevDays: 7, ops: [['Voi', 5000, 5000]], perVeh: null }, pt: W.ptWeek({ ...doc, fahrplanwechsel: { ...doc.fahrplanwechsel, lueckeArt: 'vorwoche' } }, { von: '2026-12-07', bis: '2026-12-13' }, '2026-12-14') })?.text || '';
  assert(/^Fahrplanwechsel am 13\.12\.: Fahrplan unvollständig gemeldet \(Echtzeit-Daten bei 3,0 % der Vorwoche\)/m.test(tv), 'Wochenbericht Fahrplanlücke aus dem Rückgang'); }
// Runde AJ: Wochenbericht englisch für die Oberfläche (textEn), alle Teile – ohne deutsche Wörter, Zahlen englisch
{ const week = { kw: 50, von: '2026-12-07', bis: '2026-12-13' };
  const figE = { trips: 42871, prevTrips: 49850, days: 7, prevDays: 7, perVeh: 1.3, prevPerVeh: 1.4, ops: [['Voi', 16792, 18868, 1.8, 2.0, 1300, 1310], ['Bolt', 11225, 13206, 0.6, 1.0, 1000, 1010]] };
  const pt = { n: 190000, punkt: 0.937, ausfall: 0.005, lines: [['MEX13', 'x', 0.448]], segs: [['U6', 'Hauptbahnhof', 'Stadtmitte', 1.2]], ein: [['2026-12-16', 0.12], ['2026-12-17', 0, 0, 40]], rt: 0.3, pl: 0.4,
    ums: { share: 0.045, n: 192380, top: [['Sommerrain', 0.298]] }, fpw: { tag: '2026-12-13', gesamt: [11302, 11178], rows: [['U16', 'u', 10, 0], ['N9', 'b', 0, 5]], mode: 'change' } };
  const wb = { ops: [['Voi', 120, 110]], changed: 14, both: 300, moves: [['Bolt', 'Voi', 6]] };
  const o = { name: 'Stuttgart', week, fig: figE, alarms: { event: 2, fahrplan: 1, storm: 1, zone: 1 }, events: [{ titel: 'PUR', ort: 'Hanns-Martin-Schleyer-Halle', tag: 'Fr., 20:00', ms: Date.parse('2026-12-18T19:00:00Z'), wirkung: '×7' }], nextCount: 6,
    targets: { n: 2, hit: 0, limited: 1, less: 0, more: 1 }, overhang: { n: 1, yes: 1, part: 0, no: 0 }, feeds: [['RegioRad Stuttgart', 0.26, 123, 68], ['Voi', 1, 0, 0]], weak: [['RegioRad Stuttgart', [[49, 0.5], [50, 0.26]]]], pt, wb };
  const e = W.weeklyText(o, 'en'), d = W.weeklyText(o);
  const de = /\b(und|oder|der|die|das|mit|für|nicht|statt|gegen|Fahrten|Fahrzeug|Anbieter|Woche|Termine?|Halte|pünktlich|ausgefallen|geplatzt|Fahrplan|Wettbewerb|Uhr)\b|[äöüß]/;
  const bad = (e?.text || '').split('\n').filter(l => de.test(l.replace(/Hanns-Martin-Schleyer-Halle|Hauptbahnhof|Stadtmitte|Sommerrain/g, '')));
  assert(e && e.title === 'Weekly report Stuttgart, week 50 (7 Dec to 13 Dec)' && !bad.length && /^Trips: 42,871 \(−14 %\); per available vehicle and day 1\.3 \(previous week 1\.4\)\.$/m.test(e.text)
    && /^Alerts: 5 \(event 2, timetable 1, severe weather 1, zones 1\)\.$/m.test(e.text) && /^Feeds: RegioRad Stuttgart delivered in 26 % of runs \(about 123 hours down: 68 unreachable, 55 stale or frozen\); the other one throughout\.$/m.test(e.text)
    && /^This week: 6 events, the largest: PUR \(Hanns-Martin-Schleyer-Halle, Fri 20:00\) – last time ×7 trip starts nearby\.$/m.test(e.text) && /Announced: Wed 16 Dec about 12 % fewer trips, Thu 17 Dec replacement service\./.test(e.text)
    && /^Timetable change on 13 Dec: 11,178 instead of 11,302 trips on weekdays; new: N9; dropped: U16\.$/m.test(e.text),
  `Wochenbericht englisch:\n${e?.text}\nmit deutschen Resten: ${JSON.stringify(bad)}`);
  // Deutsch unverändert bis auf die Alarm-Arten (zone, storm, fahrplan standen als Kennung da)
  assert(d && d.text.split('\n').length === e.text.split('\n').length && /^Alarme: 5 \(Veranstaltung 2, Fahrplan 1, Unwetter 1, Zonen 1\)\.$/m.test(d.text) && /Fr\., 20:00/.test(d.text), `Deutsch: gleiche Zeilen, Alarm-Arten benannt\n${d?.text}`); }
