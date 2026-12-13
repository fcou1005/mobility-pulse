// Fahrplanwechsel-Vergleich (12.12.2026, N-3: lib/pulse-oepnv-fpw.js)
import * as FW from '../lib/pulse-oepnv-fpw.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse('2026-12-10T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10)), aft = (d) => d >= '2026-12-13';
const L = (f) => days.map(f);
const lines = new Map([['A|bus', L(d => (aft(d) ? 20 : 10))], ['B|bus', L(() => 10)], ['C|tram', L(d => (aft(d) ? 12 : 0))], ['D|bus', L(d => (aft(d) ? 0 : 8))], ['ICE 5|fern', L(() => 30)], ['E|bus', L(d => (aft(d) ? 11 : 10))]]);
const d = FW.fpwDoc(lines, '2026-12-10', new Set([13])), none = FW.fpwDoc(lines, '2026-12-13');
assert(d.tag === '2026-12-13' && d.vorher.join() === '2026-12-10,2026-12-11' && d.nachher.length === 7 && !d.nachher.includes('2026-12-23') && d.neu === 1 && d.weg === 1
  && JSON.stringify(d.gesamt) === JSON.stringify([38, 53]) && d.rows.map(r => r[0]).join() === 'C,A,D' && none === null,
  `Fahrplanwechsel: A 10 → 20, C neu, D entfällt, B und E (+10 %) nicht genannt, Fernverkehr nicht; Werktage vor und nach dem 13.12. (${JSON.stringify(d.rows)}, gesamt ${d.gesamt})`);

// Wirkung auf Sharing: Stadt S +20 %, Deutschland gesamt +5 % → (1,2 ÷ 1,05) − 1
const sd = Array.from({ length: 21 }, (_, i) => new Date(Date.parse('2026-12-06T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10)), i0 = sd.indexOf('2026-12-13');
const g = (b, a) => sd.map((_, i) => [i < i0 ? b : a, 0, 0, 0, 0]);
const daily = { days: sd, groups: { 'S|Voi|scooter': g(100, 120), 'T|Lime|scooter': g(1000, 1030) } }, sh = FW.fpwSharing(daily, '2026-12-13'), early = FW.fpwSharing({ ...daily, days: sd.slice(0, 12) }, '2026-12-13');
const de = (120 * 7 + 1030 * 7) / (100 * 7 + 1000 * 7);
// T-3 (13.12.2026): vorher 7 Tage → nichts; jetzt ab 2 vollen Tagen vorläufig je Tag gegen denselben Wochentag der Vorwoche, der heutige Tag zählt nicht
const one = FW.fpwSharing({ ...daily, days: sd.slice(0, 9) }, '2026-12-13', { today: '2026-12-14' }), sixToday = FW.fpwSharing(daily, '2026-12-13', { today: '2026-12-19' });
assert(Math.abs(sh.get('S').wirkung - Math.round((1.2 / de - 1) * 1000) / 1000) < 1e-9 && sh.get('S').vorher === 700 && !sh.get('S').vorlaeufig && sh.get('S').tage === 7
  && early.get('S')?.vorlaeufig && early.get('S').tage === 5 && early.get('S').vorher === 500 && Math.abs(early.get('S').wirkung - sh.get('S').wirkung) < 1e-9 && one.size === 0
  && sixToday.get('S')?.vorlaeufig && sixToday.get('S').tage === 6,
  `Wirkung auf Sharing: Stadt +20 % bei Deutschland +${Math.round((de - 1) * 1000) / 10} % → ${sh.get('S').wirkung}; nach 5 Tagen vorläufig (${early.get('S')?.wirkung}), nach 1 Tag nichts, am 7. Tag ohne den laufenden Tag 6 Tage`);

// Sammler: Fahrplan rückt vor (day0 11.12. statt 10.12.) → Vergleich mit 2 Werktagen vorher bleibt, nicht durch 1 Werktag ersetzt; ohne Werktag vorher eingefroren
{ const { fpwRun } = await import('../scripts/collect/fpw.mjs'), os = await import('node:os'), fs = await import('node:fs/promises'), path = await import('node:path');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fpw-')), logs = [], ctx = { TRACK_DIR: dir, DATA: dir, log: (m) => logs.push(m) };
  const shift = (k) => new Map([...lines].map(([key, a]) => [key, [...a.slice(k), ...new Array(k).fill(a.at(-1))]]));
  const r1 = await fpwRun(ctx, { einC: new Map([['S', lines]]), day0: '2026-12-10', skip: new Set(), today: '2026-12-11', sfx: '' });
  const r2 = await fpwRun(ctx, { einC: new Map([['S', shift(1)]]), day0: '2026-12-11', skip: new Set(), today: '2026-12-12', sfx: '' });
  const r3 = await fpwRun(ctx, { einC: new Map([['S', shift(3)]]), day0: '2026-12-13', skip: new Set(), today: '2026-12-14', sfx: '' });
  assert(r1('S')?.vorher.length === 2 && r2('S')?.vorher.join() === '2026-12-10,2026-12-11' && r3('S')?.vorher.length === 2 && r3('X') === null && /ÖPNV-Fahrplanwechsel 2026-12-13: 1 Gemeinden/.test(logs[0]),
    `Fahrplanwechsel-Sammler: Vergleich mit mehr Werktagen vorher bleibt (${r2('S')?.vorher})`); }

// Feed-Eintrag (12.12.2026, P-1): Tag davor bis 3 Tage danach, einmal je Gemeinde, ab 50 Fahrzeugen, nur Linien mit mindestens 8 Fahrten Änderung
{ const big = new Map([...lines, ['F|bus', L(dd => (aft(dd) ? 20 : 40))], ['G|tram', L(() => 50)]]), D = FW.fpwDoc(big, '2026-12-10');
  const a0 = FW.fpwAlarms({ S: D, T: D }, { now: 1, today: '2026-12-12', name: (x) => `Stadt ${x}`, veh: { S: 80, T: 10 } }), early = FW.fpwAlarms({ S: D }, { now: 1, today: '2026-12-11', veh: { S: 80 } });
  const again = FW.fpwAlarms({ S: D }, { now: 2, today: '2026-12-13', veh: { S: 80 }, seen: new Set(a0.map(x => x.id)) }), late = FW.fpwAlarms({ S: D }, { now: 3, today: '2026-12-17', veh: { S: 80 } });
  const x = a0[0], keys = [...FW.fpwCutKeys(D, big.keys())].sort().join();
  assert(a0.length === 1 && x.id === 'fpw:S:2026-12-13' && x.kind === 'fahrplan' && x.title === 'Fahrplanwechsel in Stadt S: Linien 1 neu, 1 entfallen, 1 seltener, 1 häufiger' && [...x.title].every(c => c.charCodeAt(0) < 256)
    && /^Ab Sonntag, 13\.12\. gilt der neue Fahrplan\. Werktags \(Mo–Fr\) fahren laut Fahrplan \d/.test(x.text) && /Neu: C\. Entfallen: D\. Seltener: F \(40 → 20\)\. Häufiger: A \(10 → 20\)\./.test(x.text) && /Disposition nennt/.test(x.text)
    && !early.length && !again.length && !late.length && keys === 'D|bus,F|bus',
    `Fahrplanwechsel im Feed: ${x?.title} · ${x?.text} · Ziele aus ${keys}`); }
// Halte der gekürzten Linien (P-2): stops-Rückruf bekommt nur die gekürzten Linien, Ergebnis als Feld halte
{ const { fpwRun } = await import('../scripts/collect/fpw.mjs'), os = await import('node:os'), fs = await import('node:fs/promises'), path = await import('node:path');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fpw2-')), asked = [];
  const r = await fpwRun({ TRACK_DIR: dir, DATA: dir, log: () => {} }, { einC: new Map([['S', lines]]), day0: '2026-12-10', skip: new Set(), today: '2026-12-11', sfx: '', stops: (want) => { asked.push([...want.get('S')].join()); return new Map([['S', [['Hbf', 48.7, 9.1, 30]]]]); } });
  assert(asked.join() === 'D|bus' && JSON.stringify(r('S').halte) === '[["Hbf",48.7,9.1,30]]' && /** @type {any} */ (r).all.S.halte.length === 1, `Fahrplanwechsel-Halte: gefragt ${asked}, Feld halte ${JSON.stringify(r('S')?.halte)}`); }

// Verkehrsart wechselt mit dem Fahrplan (12.12.2026, live Berlin „Entfallen: M8, M17, M17 … Seltener: M8“): je Linienname zusammen
{ const m = new Map([['M8|tram', L(d => (aft(d) ? 0 : 60))], ['M8|bus', L(d => (aft(d) ? 58 : 0))], ['M17|tram', L(d => (aft(d) ? 0 : 30))], ['M17|bus', L(d => (aft(d) ? 0 : 10))], ['B|bus', L(() => 10)]]);
  const D = FW.fpwDoc(m, '2026-12-10'), keys = [...FW.fpwCutKeys(D, m.keys())].sort().join();
  assert(D.rows.length === 1 && D.rows[0][0] === 'M17' && D.rows[0][2] === 40 && D.weg === 1 && D.neu === 0 && keys === 'M17|bus,M17|tram',
    `Fahrplanwechsel je Linienname: M8 Tram → Bus nicht entfallen, M17 einmal (${JSON.stringify(D.rows)}, Ziele ${keys})`); }

// Nachher neu und Echtzeit-Abgleich (12.12.2026, Q-1): Verbund meldet den neuen Fahrplan spät (U1 ohne Fahrten nach dem Wechsel), Echtzeit zeigt U1
{ const { fpwRun } = await import('../scripts/collect/fpw.mjs'), os = await import('node:os'), fs = await import('node:fs/promises'), path = await import('node:path');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fpw3-')), ctx = { TRACK_DIR: dir, DATA: dir, log: () => {} };
  const m1 = new Map([['U1|ubahn', L(d => (aft(d) ? 0 : 100))], ['U3|ubahn', L(d => (aft(d) ? 0 : 80))], ['B|bus', L(() => 10)]]);
  const r1 = await fpwRun(ctx, { einC: new Map([['S', m1]]), day0: '2026-12-10', skip: new Set(), today: '2026-12-12', sfx: '' });
  // 14.12.: neuer Fahrplan (ab 13.12.) nennt U3 wieder, U1 weiter ohne Fahrten, aber U1 hat Echtzeit-Halte
  const d2 = Array.from({ length: 14 }, (_, i) => new Date(Date.parse('2026-12-13T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10));
  const m2 = new Map([['U1|ubahn', d2.map(() => 0)], ['U3|ubahn', d2.map(() => 78)], ['B|bus', d2.map(() => 10)]]);
  const r2 = await fpwRun(ctx, { einC: new Map([['S', m2]]), day0: '2026-12-13', skip: new Set(), today: '2026-12-14', sfx: '', seen: new Map([['S', new Set(['U1', 'X'])]]) });
  const a = FW.fpwAlarms(/** @type {any} */ (r2).all, { now: 1, today: '2026-12-14', veh: { S: 99 }, name: () => 'S' }), k = a.find(x => x.id === 'fpw-korr:S:2026-12-13');
  assert(r1('S').weg === 2 && !('vor' in r1('S')) && r2('S').weg === 0 && JSON.stringify(r2('S').korrigiert) === '[["U1","echtzeit"],["U3","fahrplan"]]' && r2('S').gesamt[1] === 188
    && k && k.title === 'Fahrplanwechsel in S: 2 Linien fahren doch' && /fahren U1, U3 auch nach dem Wechsel \(U1 laut Echtzeit; U3 laut nachgemeldetem Fahrplan\)/.test(k.text),
    `Fahrplanwechsel nachgerechnet: ${JSON.stringify(r2('S')?.korrigiert)} · ${k?.text}`); }

// V-1 (13.12.2026): Zustand im alten Format (vor Q-1 geschrieben) wird übernommen, Q-1 rechnet nach; Fahrplanlücke ohne Ziele und mit Feed-Eintrag
{ const { fpwRun } = await import('../scripts/collect/fpw.mjs'), os = await import('node:os'), fs = await import('node:fs/promises'), path = await import('node:path'), zlib = await import('node:zlib');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fpw4-')), logs = [], ctx = { TRACK_DIR: dir, DATA: dir, log: (m) => logs.push(m) };
  // v1 wie am 12.12. um 01:07 UTC: Hamburg (H) mit U1, U3 entfallen (Verbund fehlt), Bus 5 unverändert und darum nicht in den Zeilen; Stadt T mit U1 entfallen
  const v1 = { v: 1, tag: '2026-12-13', at: 1, nb: 2, by: {
    H: { tag: '2026-12-13', vorher: ['2026-12-10', '2026-12-11'], nachher: ['2026-12-14'], gesamt: [300, 20], neu: 0, weg: 2, fields: FW.FPW_FIELDS, rows: [['U1', 'ubahn', 160, 0], ['U3', 'ubahn', 120, 0]], more: 0, halte: [['Hbf', 53.5, 10, 99]] },
    T: { tag: '2026-12-13', vorher: ['2026-12-10', '2026-12-11'], nachher: ['2026-12-14'], gesamt: [150, 50], neu: 0, weg: 1, fields: FW.FPW_FIELDS, rows: [['U1', 'ubahn', 100, 0]], more: 0, halte: [['Mitte', 48, 9, 50]] } } };
  await fs.writeFile(path.join(dir, 'oepnv-fpw.json.gz'), zlib.gzipSync(JSON.stringify(v1)));
  const d3 = Array.from({ length: 14 }, (_, i) => new Date(Date.parse('2026-12-13T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10));
  const einC = new Map([['H', new Map([['5|bus', d3.map(() => 20)]])], ['T', new Map([['U1|ubahn', d3.map(() => 95)], ['B|bus', d3.map(() => 50)]])]]);
  const r = await fpwRun(ctx, { einC, day0: '2026-12-13', skip: new Set(), today: '2026-12-13', sfx: '', gaps: new Map([['H', { art: 'fahrplan', anteil: 0.02 }]]), stops: (want) => new Map([...want].map(([g]) => [g, [['Neu', 1, 1, 1]]])) });
  const H = r('H'), T = r('T'), st = JSON.parse(zlib.gunzipSync(await fs.readFile(path.join(dir, 'oepnv-fpw.json.gz'))).toString());
  assert(st.v === 2 && st.weg0.H.join() === 'U1,U3' && st.teil.H === 300 && logs.some(l => /aus dem alten Format übernommen \(2 Gemeinden/.test(l)), `V-1: alter Zustand übernommen (${logs[0]})`);
  assert(T.weg === 0 && JSON.stringify(T.korrigiert) === '[["U1","fahrplan"]]' && T.gesamt[0] === 150 && T.gesamt[1] === 145 && T.teilweise && T.halte.length === 0,
    `V-1: nachgelieferter Fahrplan korrigiert, Vorher-Summe bleibt, Bus B (nicht in den Zeilen) gilt als unverändert (${JSON.stringify(T.gesamt)}, ${JSON.stringify(T.korrigiert)})`);
  assert(H.luecke === 0.02 && H.lueckeArt === 'fahrplan' && H.halte.length === 0 && H.weg === 2 && H.gesamt[0] === 300 && H.gesamt[1] === 20, `V-1: Fahrplanlücke – keine Ziele (${JSON.stringify(H.halte)}), Zahlen bleiben`);
  const al = FW.fpwAlarms(/** @type {any} */ (r).all, { now: 1, today: '2026-12-13', veh: { H: 500, T: 500 }, name: (a) => (a === 'H' ? 'Hamburg' : 'Tstadt') }), lu = al.find(x => x.id === 'fpw-luecke:H:2026-12-13');
  assert(lu && lu.title === 'Fahrplan für Hamburg unvollständig gemeldet' && /nur 20 statt 300 Fahrten, und nur 2 % der Echtzeit-Fahrten stehen darin/.test(lu.text) && /Die 2 als entfallen gezählten Linien sind unsicher/.test(lu.text)
    && !al.some(x => x.id === 'fpw:H:2026-12-13') && al.some(x => x.id === 'fpw-korr:T:2026-12-13'), `V-1: Feed „unvollständig gemeldet“ statt „entfallen“ (${al.map(x => x.id)})`);
  // nachgeliefert: Lücke weg → Halte wieder aus den Linien bestimmt, kein zweiter Hinweis
  const einC2 = new Map([...einC, ['H', new Map([['5|bus', d3.map(() => 20)], ['U1|ubahn', d3.map(() => 100)], ['U3|ubahn', d3.map(() => 120)]])]]);
  const r2 = await fpwRun(ctx, { einC: einC2, day0: '2026-12-13', skip: new Set(), today: '2026-12-14', sfx: '', gaps: new Map(), stops: (want) => new Map([...want].map(([g]) => [g, [['Hbf', 53.5, 10, 99]]])) });
  assert(r2('H').luecke === undefined && r2('H').halte.length === 1 && JSON.stringify(r2('H').korrigiert) === '[["U1","fahrplan"],["U3","fahrplan"]]' && FW.fpwAlarms(/** @type {any} */ (r2).all, { now: 2, today: '2026-12-14', veh: { H: 500 }, seen: new Set(['fpw-luecke:H:2026-12-13']) }).every(x => !x.id.startsWith('fpw-luecke')),
    `V-1: Lücke geschlossen – Ziele wieder da (${JSON.stringify(r2('H').halte)})`);
  // V-2b: Lücke aus dem Rückgang gegen die Vorwoche – eigener Text; ohne starken Rückgang des Fahrplans (Tstadt 150 → 145) keine Lücke
  const r3 = await fpwRun(ctx, { einC, day0: '2026-12-13', skip: new Set(), today: '2026-12-15', sfx: '', gaps: new Map([['H', { art: 'vorwoche', anteil: 0.03 }], ['T', { art: 'vorwoche', anteil: 0.1 }]]) });
  const a3 = FW.fpwAlarms(/** @type {any} */ (r3).all, { now: 3, today: '2026-12-15', veh: { H: 500 }, name: () => 'Hamburg' }).find(x => x.id === 'fpw-luecke:H:2026-12-13');
  assert(r3('H').lueckeArt === 'vorwoche' && r3('T').luecke === undefined && /Echtzeit-Daten der Stadt liegen heute bei 3 % desselben Wochentags der Vorwoche: Der Verbund fehlt in Fahrplan und Echtzeit/.test(a3?.text || ''),
    `V-2b: Lücke aus dem Rückgang (${a3?.text?.slice(0, 160)})`); }

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
