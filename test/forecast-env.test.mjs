// Einflüsse für Modelle ohne eigene Umgebung (Chronos, 27.11.2026): Faktor gegenüber den letzten Tagen derselben Gruppe und Stunde
import * as FC from '../lib/pulse-forecast.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };

const K = FC.CTX_KEYS, iW = K.indexOf('warn'), iB = K.indexOf('works'), NW = FC.NW;
// Training: Gruppe 0, 9 Uhr, Tage 0–9; Baustelle in allen Tagen der letzten Woche, Warnung nie
const n = 10, R = { g: new Int32Array(n), hr: new Int8Array(n).fill(9), day: Int32Array.from({ length: n }, (_, i) => i), c: K.map(() => new Int8Array(n)), w: Array.from({ length: NW }, () => new Float64Array(n)), hasW: new Int8Array(n) };
for (let i = 3; i < n; i++) R.c[iB][i] = 1;
const beta = new Float64Array(FC.P); beta[FC.I_CTX + iW] = Math.log(0.6); beta[FC.I_CTX + iB] = Math.log(0.8);
const m = { beta, ctx: [iW, iB], weather: false };
// Zukunft: Gruppe 0 mit Warnung und Baustelle, Gruppe 0 ohne beides, Gruppe 1 (ohne Vorgeschichte) mit Warnung
const F = { g: Int32Array.from([0, 0, 1]), hr: Int8Array.from([9, 9, 9]), c: K.map(() => new Int8Array(3)), w: Array.from({ length: NW }, () => new Float64Array(3)), hasW: new Int8Array(3) };
F.c[iW][0] = 1; F.c[iB][0] = 1; F.c[iW][2] = 1;
const all = Array.from({ length: n }, (_, i) => i), f = FC.envRelFactor(m, R, all, n, F, [0, 1, 2]);
assert(f && Math.abs(f[0] - 0.6) < 1e-9 && Math.abs(f[1] - 1.25) < 1e-9 && Math.abs(f[2] - 0.6) < 1e-9,
  `Warnung wirkt ×0,6; die Baustelle stand schon die ganze Woche (zählt nicht doppelt), ihr Ende hebt ×1,25; ohne Vorgeschichte voller Faktor (${f && [...f].map(x => x.toFixed(3))})`);
const big = FC.envRelFactor({ beta: Float64Array.from(beta, (x, k) => (k === FC.I_CTX + iW ? 3 : x)), ctx: [iW], weather: false }, R, all, n, F, [0]);
assert(big?.[0] === FC.ENV_REL.max && FC.envRelFactor({ beta, ctx: [], weather: false }, R, all, n, F, [0]) === null, `Faktor begrenzt auf ${FC.ENV_REL.min}–${FC.ENV_REL.max}; ohne eingeschaltete Einflüsse keiner`);

// Fortschritt bis „greift“ (27.11.2026): knapperer Teil der Schwelle, Datum aus dem Tempo seit Erfassungsbeginn
{ const P = FC.ctxProgress({ rows: 87, days: 1, memRows: 0, memDays: 0 }, 'ptOut', '2026-11-27'), done = FC.ctxProgress({ rows: 4652, days: 17, memRows: 0, memDays: 0 }, 'works', '2026-11-27');
  const none = FC.ctxProgress({ rows: 0, days: 0, memRows: 0, memDays: 0 }, 'strike', '2026-11-27'), later = FC.ctxProgress(null, 'ptRisk', '2026-11-27');
  const slow = FC.ctxProgress({ rows: 30, days: 3, memRows: 0, memDays: 0 }, 'warn', '2026-11-27', { windowDays: 21 });
  assert(Math.abs(P.share - 0.5) < 1e-9 && P.eta === '2026-11-28' && done.share === 1 && done.eta === '2026-11-27' && none.eta === null && later.from === '2026-11-30' && later.eta === '2026-12-01' && slow.eta === '2027-01-15',
    `ptOut 87/100 Stunden, 1/2 Tagen → 50 %, morgen; Baustellen fertig; Streik ohne Fall ohne Datum; ÖPNV-Prognose ab 30.11. (frühestens 1.12.); 30 Stunden in 21 Tagen → ${slow.eta}`); }
{ const W = FC.wxProgress({ ok: false, tempRangeK: 2.5, rainDays: 3, dryDays: 5, missingShare: 0.1 });
  assert(Math.abs(W.share - 0.5) < 1e-9 && FC.wxProgress({ ok: true }).share === 1 && FC.wxProgress(null) === null, 'Wetter: knappster Teil (Temperaturspanne 2,5 von 5 K) = 50 %'); }

// Fahrt-Spitzen (1.12.2026): Anbieter allein hoch = Feedfehler; alle hoch = Ereignis; Pendelspitze jeden Werktag = üblich
{ const mk = (day, lime3, dott3, ov8) => ({ day, groups: {
    'A|Lime|scooter': { start: Array.from({ length: 24 }, (_, h) => (h === 3 ? lime3 : 20)), vmin: Array(24).fill(3000 * 60) },
    'A|Dott|scooter': { start: Array.from({ length: 24 }, (_, h) => (h === 3 ? dott3 : 30)), vmin: Array(24).fill(1000 * 60) },
    'B|OV|bike': { start: Array.from({ length: 24 }, (_, h) => (h === 8 ? ov8 : 5)), vmin: Array(24).fill(800 * 60) } } });
  const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10'];
  const base = days.slice(0, 6).map(d => mk(d, 20, 30, 400));
  const a = FC.spikeMasks([...base, mk('2026-11-10', 900, 35, 410)]), b = FC.spikeMasks([...base, mk('2026-11-10', 900, 200, 410)]);
  assert(a.list.length === 1 && a.list[0][2] === 'A|Lime|scooter' && a.list[0][1] === 3 && a.masks['2026-11-10']['A|Lime|scooter'] === 1 << 3 && b.list.length === 0,
    `Fahrt-Spitzen: Lime allein ×45 markiert, mit Dott zusammen nicht, Pendelspitze nicht (${JSON.stringify(a.list)} / ${b.list.length})`); }
// Gruppen ohne Fahrzeug seit mehr als 2 Tagen nicht mehr planen (1.12.2026, Lime Essen)
{ const mkD = (alt) => ({ hourMin: Array(24).fill(60), cls: () => 0, groups: { 'A|Voi|scooter': { vmin: Array(24).fill(600) }, ...(alt ? { 'A|Lime|scooter': { vmin: Array(24).fill(900) } } : {}) } });
  const days = [mkD(true), mkD(true), mkD(false), mkD(false), mkD(false)];
  const e3 = FC.lastExposure(days, 3), e5 = FC.lastExposure(days, 5);
  assert(e3.has('A|Lime|scooter') && e3.get('A|Lime|scooter')[5] === 15 && !e5.has('A|Lime|scooter') && e5.has('A|Voi|scooter'), 'Prognose: Gruppe ohne Fahrzeug seit 3 Tagen ohne Plan, bis 2 Tage mit dem zuletzt beobachteten Wert'); }
// Kalender-Export (1.12.2026)
{ const { icsCalendar } = await import('../lib/pulse-ics.js');
  const s = icsCalendar([{ id: 'x', beginn: Date.parse('2026-12-05T14:30:00Z'), endMs: Date.parse('2026-12-05T17:00:00Z'), von: '2026-12-05T15:30', bis: '2026-12-05T18:00', titel: 'A – B, Pokal; Halbfinale', ort: 'Arena' }, { id: 'y', von: '2026-12-07', bis: '2026-12-08', titel: 'Streik' }], { name: 'Test', now: 0 });
  const L = s.split('\r\n');
  assert(L[0] === 'BEGIN:VCALENDAR' && L.includes('DTSTART:20261205T143000Z') && L.includes('SUMMARY:A – B\\, Pokal\\; Halbfinale') && L.includes('DTSTART;VALUE=DATE:20261207') && L.includes('DTEND;VALUE=DATE:20261209') && s.endsWith('END:VCALENDAR\r\n') && L.every(l => new TextEncoder().encode(l).length <= 75),
    'Kalender-Export: UTC-Zeiten, ganztägig als DATE (Ende exklusiv), Text maskiert, Zeilen ≤ 75 Oktette'); }
// Angekündigt nach Gebiet (30.11.2026)
{ const CXu = await import('../lib/pulse-context.js'), ev = [{ gebiet: { ags: ['91742303'] } }, { gebiet: { laender: ['BW'] } }, { gebiet: { ags: ['08111000'] } }, {}];
  const f = (sc) => ev.map(e => (CXu.upcomingInScope(e, sc) ? 1 : 0)).join('');
  assert(f('91742303') === '1101' && /* Länder-Gemeinden (9…): laender gilt landesweit */  f('08111000') === '0111' && f('11000000') === '0001' && f('BW') === '0111' && f('DE') === '1111' && f(undefined) === '1111', `Angekündigt: Gemeinde, Bundesland, ohne Gebiet (${f('91742303')} ${f('08111000')} ${f('11000000')} ${f('BW')})`); }
// Wetter-Tor (30.11.2026): Zeilen von Gemeinden, die es seit 2 Tagen nicht mehr gibt (Grenzen neu), zählen nicht als fehlendes Wetter
{ const rows = []; for (let d = 0; d < 4; d++) for (let h = 0; h < 24; h++) { rows.push([1, d, h, 1]); if (d < 2) rows.push([0, d, h, 0], [0, d, h, 0]); }
  const R = { keys: ['alt|op|bike', 'neu|op|bike'], g: Int32Array.from(rows.map(r => r[0])), day: Int32Array.from(rows.map(r => r[1])), hr: Int8Array.from(rows.map(r => r[2])), hasW: Int8Array.from(rows.map(r => r[3])), w: [0, 1, 2].map(() => new Float64Array(rows.length)) };
  const g = FC.weatherGate(R, rows.map((_, i) => i)), R2 = { ...R, day: Int32Array.from(rows.map(r => (r[0] === 0 ? 3 : r[1]))) }, g2 = FC.weatherGate(R2, rows.map((_, i) => i));
  assert(g.missingShare === 0 && g2.missingShare === 0.5, `Wetter-Tor: verschwundene Gemeinde zählt nicht (${g.missingShare}), noch vorhandene ohne Wetter schon (${g2.missingShare})`); }
// Chronos mit oder ohne Einflüsse (27.11.2026 nachts): ab CHRONOS_ENV.minDays Prüftagen nach dem Schatten chronosEnv, davor mit
{ const mk = (n, a, b) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-11-${String(10 + i).padStart(2, '0')}`, { trainDays: 10, models: { chronos: { wapeGD: a, wapeGH: a }, chronosEnv: { wapeGD: b, wapeGH: b }, hybrid: { wapeGD: 0.4, wapeGH: 0.4 } } }]));
  const few = FC.chronosEnvChoice(mk(3, 0.3, 0.35)), worse = FC.chronosEnvChoice(mk(9, 0.3, 0.32)), better = FC.chronosEnvChoice(mk(9, 0.3, 0.28)), view = FC.evalsForChoice(mk(2, 0.3, 0.28), better), noise = FC.chronosEnvChoice(mk(9, 0.3, 0.303));
  assert(few.on && !few.decided && !worse.on && worse.decided && better.on && noise.on && noise.decided && Object.values(view)[0].models.chronos.wapeGD === 0.28 && FC.evalsForChoice(mk(2, 0.3, 0.28), worse)['2026-11-10'].models.chronos.wapeGD === 0.3,
    `Chronos-Einflüsse: 3 Tage → mit (noch offen); ${worse.days} Tage 6,7 % schlechter → ohne; 1 % schlechter (Rauschen) → mit; besser → mit, Modellwahl wertet dann chronosEnv`); }
// Profil mit oder ohne Einflüsse (2.12.2026): dieselbe Regel mit Basis profile; Modellwahl wertet profileEnv als profile, Chronos davon unberührt
{ const mk = (n, a, b) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-11-${String(10 + i).padStart(2, '0')}`, { trainDays: 10, models: { profile: { wapeGD: a, wapeGH: a }, profileEnv: { wapeGD: b, wapeGH: b }, chronos: { wapeGD: 0.5, wapeGH: 0.5 }, chronosEnv: { wapeGD: 0.1, wapeGH: 0.1 } } }]));
  const few = FC.profileEnvChoice(mk(3, 0.3, 0.35)), worse = FC.profileEnvChoice(mk(9, 0.3, 0.32)), better = FC.profileEnvChoice(mk(9, 0.3, 0.28)), off = { on: false };
  const v1 = FC.evalsForChoice(mk(2, 0.3, 0.28), off, better)['2026-11-10'].models, v2 = FC.evalsForChoice(mk(2, 0.3, 0.28), off, worse)['2026-11-10'].models;
  assert(few.on && !few.decided && !worse.on && worse.decided && better.on && better.with === 0.28 && v1.profile.wapeGD === 0.28 && v1.chronos.wapeGD === 0.5 && v2.profile.wapeGD === 0.3,
    `Profil-Einflüsse: 3 Tage → mit (noch offen); 9 Tage 6,7 % schlechter → ohne; besser → mit, Modellwahl wertet dann profileEnv (Chronos bleibt ohne Faktor, solange dessen Wahl aus ist)`); }
// Treffsicherheit des Wochenausblicks (2.12.2026): Morgenstand je Tag, Fehler je Vorlauf gegen vollständige Tage
{ const WA = await import('../lib/pulse-forecast-week.js'), wk = (d0, v) => ({ days: Array.from({ length: 7 }, (_, k) => new Date(Date.parse(`${d0}T12:00:00Z`) + (k + 1) * 864e5).toISOString().slice(0, 10)), DE: v, ty: { scooter: v.map(x => x / 2) } });
  let st = WA.weekRecord({}, wk('2026-11-20', [100, 100, 100, 100, 100, 100, 100]), '2026-11-20', 7);
  st = WA.weekRecord(st, wk('2026-11-20', [999, 0, 0, 0, 0, 0, 0]), '2026-11-20', 15); // nach 10 Uhr: Morgenstand bleibt
  st = WA.weekRecord(st, wk('2026-11-21', [90, 90, 90, 90, 90, 90, 90]), '2026-11-21', 6);
  const ist = { '2026-11-21': 80, '2026-11-22': 100, '2026-11-23': 125 }, actualOf = (d) => (ist[d] ? { DE: ist[d], 'ty:scooter': ist[d] / 2 } : null);
  const A = WA.weekAccuracy(st, actualOf, '2026-11-24'), h = new Map([['DE', [...Array(20).fill(5), null, null, null, null]], ['ty:bike', Array(24).fill(1)], ['op:x', Array(24).fill(3)]]);
  assert(st['2026-11-20'].DE[0] === 100 && A.since === '2026-11-20' && A.DE[0][0] === 2 && Math.abs(A.DE[0][1] - (0.25 + 0.1) / 2) < 1e-4 && Math.abs(A.DE[0][2] - (0.25 - 0.1) / 2) < 1e-4 && A.DE[2][0] === 1 && A.DE[2][1] === 0.2 && A.DE[3][0] === 0 && A.ty.scooter[1][0] === 2 && A.n === 5
    && WA.weekAccuracy({}, actualOf, '2026-11-24') === null && JSON.stringify(WA.dayTotals(h)) === '{"ty:bike":24}',
    `Wochenausblick-Treffsicherheit: Morgenstand bleibt nach 10 Uhr, +1 Tag ±${(A.DE[0][1] * 100).toFixed(1)} % (2 Vergleiche), +3 ±20 %, Tage mit < 22 beobachteten Stunden zählen nicht`); }
// Treffsicherheit v 2 (6.12.2026): Ausgaben ohne v 2 (alte Zählweise) zählen nicht; Tage mit Datenausfall (Fahrzeugstunden −30 %) ausgelassen
{ const WA = await import('../lib/pulse-forecast-week.js'), days7 = Array.from({ length: 7 }, (_, k) => `2026-11-${21 + k}`);
  let st = { '2026-11-19': { days: days7, DE: [999, 999, 999, 999, 999, 999, 999], ty: {} } }; // alte Ausgabe ohne v
  st = WA.weekRecord(st, { days: days7, DE: [100, 100, 100, 100, 100, 100, 100], ty: {} }, '2026-11-20', 8, [1000, 1000, 1000, 1000, 1000, 1000, 1000]);
  const A = WA.weekAccuracy(st, (d) => ({ '2026-11-21': { DE: 110, vh: 950 }, '2026-11-22': { DE: 40, vh: 300 }, '2026-11-23': { DE: 90, vh: 1300 } }[d] ?? null), '2026-11-24');
  assert(A.n === 1 && A.DE[0][0] === 1 && Math.abs(A.DE[0][1] - 10 / 110) < 1e-4 && A.DE[1][0] === 0 && A.DE[2][0] === 0 && JSON.stringify(A.skipped) === '["2026-11-22","2026-11-23"]' && A.since === '2026-11-20' && st['2026-11-20'].v === 2,
    `Wochenausblick v 2: alte Ausgabe ohne v ausgelassen, Tage mit −70 % und +30 % Fahrzeugstunden als Datenausfall (${A.skipped.join(', ')}), +1 Tag ±${(A.DE[0][1] * 100).toFixed(1)} %`); }
// Kombination ohne KI (28.11.2026): Niveau je Fahrzeugart aus der Wertung des Vortags, Chronos-Bit gelöscht, bestes Modell ohne KI
{ const E = await import('../lib/pulse-forecast-ens.js'), lv = E.klassikLevel({ scooter: [0.1, 0.2, 950, 1150], bike: [0.1, 0.2, 100, 100] }), X = E.ensBases({ muP: [1, 2], mu1: [1, 2], muQ: [1, 2], muH: [1, 2], muC: [5, NaN] });
  const r = E.ensRest(X), mu = E.applyLevel([10, 10, 10], (j) => ['a|x|scooter', 'b|y|bike', 'c|z|car'][j], lv);
  const ev = Object.fromEntries(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'].map(d => [d, { trainDays: 10, models: { klassik: { wapeGD: 0.15, wapeGH: 0.15 }, adaptive: { wapeGD: 0.16, wapeGH: 0.16 }, chronos: { wapeGD: 0.13, wapeGH: 0.13 } } }])), A = FC.aiFreeChoice(ev, 'chronos');
  assert(Math.abs(lv.get('scooter') - Math.sqrt(1000 / 1200)) < 1e-9 && lv.get('bike') === 1 && r.ok[0] === (X.ok[0] & 15) && !(r.ok[0] & 16) && X.ok[0] & 16 && Math.abs(mu[0] - 10 * Math.sqrt(1000 / 1200)) < 1e-9 && mu[2] === 10 && A.model === 'klassik' && A.score === 0.15 && A.activeScore === 0.13,
    `ohne KI: Niveau Roller ×${lv.get('scooter').toFixed(3)} (950 statt 1.150 erwartet, k 50, halb), ohne Chronos-Bit, bestes ${A.model} ${A.score} gegen chronos ${A.activeScore}`); }
// Semesterferien (semfrei, 27.11.2026): gepflegte Liste mit Beleg je Eintrag; erster Fall = Erfassungsbeginn in FEATURE_SINCE
{ const { readFileSync } = await import('node:fs'), CX = await import('../lib/pulse-context.js'), doc = JSON.parse(readFileSync(new URL('../data/vorlesungszeiten.json', import.meta.url), 'utf8'));
  const chk = CX.checkCurated(doc), first = chk.ok.map(e => e.von).sort()[0], L = CX.ctxLookup([], chk.ok), i = CX.CTX_KEYS.indexOf('semfrei');
  assert(chk.bad.length === 0 && chk.ok.length === doc.ereignisse.length && chk.ok.every(e => /^https:\/\//.test(e.quelle) && e.gebiet.ags.every(a => /^\d{8}$/.test(a))) && first === FC.FEATURE_SINCE.semfrei,
    `Vorlesungszeiten: ${chk.ok.length} Einträge mit Beleg, erster vorlesungsfreier Tag ${first} = FEATURE_SINCE.semfrei ${FC.FEATURE_SINCE.semfrei}`);
  assert(i >= 0 && FC.EFFECTS.includes('semfrei') && L('08416041', '2026-12-24', 10)[i] === 1 && L('08416041', '2026-12-01', 10)[i] === 0 && L('08416041', '2027-03-01', 9)[i] === 1 && L('08415000', '2026-12-24', 10)[i] === 0,
    'semfrei: Tübingen in der Weihnachtspause und den Semesterferien, nicht im Semester, nicht im Nachbarort');
  const P = FC.ctxProgress(null, 'semfrei', '2026-11-27');
  assert(P.share === 0 && P.from === '2026-12-19' && P.eta === '2026-12-20', `Fortschritt semfrei: ab ${P.from}, frühestens ${P.eta}`); }

// Brückentage (bruecke, 27.11.2026 nachts): aus dem Feiertagskalender je Land, erster Fall = FEATURE_SINCE.bruecke
{ const E = await import('../lib/pulse-econ.js'), CX = await import('../lib/pulse-context.js'), b = E.bridgeEntries(null, '2026-11-01', '2027-12-31'), chk = CX.checkCurated({ ereignisse: b });
  const L = CX.ctxLookup([], chk.ok), i = CX.CTX_KEYS.indexOf('bruecke');
  assert(chk.bad.length === 0 && b.map(e => e.von).join() === '2027-05-07,2027-05-28' && b[0].von === FC.FEATURE_SINCE.bruecke && b[1].gebiet.laender.includes('BW') && !b[1].gebiet.laender.includes('BE')
    && L('08416041', '2027-05-28', 9)[i] === 1 && L('11000000', '2027-05-28', 9)[i] === 0 && L('11000000', '2027-05-07', 9)[i] === 1 && L('08416041', '2027-05-06', 9)[i] === 0,
    `Brückentage 2026/27: ${b.map(e => `${e.von} (${e.gebiet.laender.length} Länder)`).join(', ')}; Fronleichnam-Brücke nicht in Berlin`); }


// Datenausfälle zum Anzeigen (lib/pulse-forecast-outage.js dataGaps, 6.12.2026): ganztägig (Feed im Fehler, kein Wert) und stundenweise,
// gegen dieselbe Stunde der Tage davor; kleine Anbieter, unbeobachtete Stunden (heute nach dem Lauf) und Schwankungen unter der Hälfte nicht
{
  const day = (i) => `2026-12-${String(i).padStart(2, '0')}`, full = (v) => new Array(24).fill(v);
  const docs = Array.from({ length: 8 }, (_, i) => {
    const d = i + 1, obsP = d === 8 ? full(60).map((x, h) => (h < 14 ? 60 : 0)) : full(60), groups = { 'A|Rad|bike': { vmin: full(100 * 60) }, 'B|Klein|scooter': { vmin: full(10 * 60) }, 'A|Roller|scooter': { vmin: full(40 * 60) } };
    if (d === 6) delete groups['A|Rad|bike']; // ganzer Tag ohne Werte
    if (d === 7) for (const h of [10, 11, 12]) groups['A|Rad|bike'].vmin[h] = 20 * 60; // drei Stunden bei 20 %
    if (d === 8) groups['A|Roller|scooter'].vmin = full(25 * 60); // 62 %: kein Ausfall
    return { day: day(d), obsP, groups };
  });
  const g = FC.dataGaps(docs, { today: day(8) }), pick = (d, sc, op) => g.find(x => x.day === day(d) && x.scope === sc && x.op === op);
  const d6 = pick(6, 'DE', 'Rad'), d7 = pick(7, 'A', 'Rad');
  assert(d6?.mask === 0xffffff && d6.vh === 2400 && d6.share === 1 && pick(6, 'A', 'Rad')?.mask === 0xffffff, `ganztägiger Ausfall (keine Werte): alle 24 Stunden, 2.400 Fahrzeugstunden, Land und Gemeinde (${JSON.stringify(d6)})`);
  assert(d7?.mask === (7 << 10) && d7.vh === 240 && d7.share === 0.8, `stundenweise: 10–12 Uhr mit 20 % → 240 Fahrzeugstunden fehlen, Anteil 0,8 (${JSON.stringify(d7)})`);
  assert(!g.some(x => x.op === 'Klein') && !g.some(x => x.op === 'Roller') && !g.some(x => x.day <= day(3)), 'nicht: Anbieter unter 20 Fahrzeugen, Rückgang auf 62 %, Tage ohne drei Bezugstage');
  assert(!FC.dataGaps(docs, { today: day(7) }).some(x => x.day === day(8)), 'Tage nach heute zählen nicht');
  // anhaltender Ausfall (RegioRad Stuttgart seit 2.12.2026): Bezug aus den Tagen davor mit ersetzten Ausfallstunden, sonst wäre er ab Tag 4 weg
  const long = Array.from({ length: 12 }, (_, i) => ({ day: day(i + 1), obsP: full(60), groups: i >= 4 ? {} : { 'A|Rad|bike': { vmin: full(100 * 60) } } }));
  const gl = FC.dataGaps(long, { today: day(12) }).filter(x => x.scope === 'DE');
  assert(gl.length === 8 && gl.every(x => x.mask === 0xffffff) && gl[0].day === day(5) && gl[7].day === day(12), `anhaltender Ausfall bleibt sichtbar: Tage 5–12 ganztags (${gl.map(x => x.day.slice(8)).join(',')})`);
  // 8.12.2026: am laufenden Tag fehlt eine Gruppe ohne Fahrt im veröffentlichten Stand – zeigt der letzte Lauf die Flotte, ist es keine Lücke
  const early = docs.map(d => (d.day === day(8) ? { ...d, groups: { 'A|Roller|scooter': d.groups['A|Roller|scooter'] } } : d));
  const pres = (n) => new Map([['A|Rad', n], ['DE|Rad', n]]);
  assert(!FC.dataGaps(early, { today: day(8), present: pres(95) }).some(x => x.day === day(8) && x.op === 'Rad') && FC.dataGaps(early, { today: day(8), present: pres(10) }).some(x => x.day === day(8) && x.scope === 'A' && x.op === 'Rad')
    && FC.dataGaps(early, { today: day(8) }).some(x => x.day === day(8) && x.op === 'Rad') && FC.dataGaps(early, { today: day(8), present: pres(95) }).some(x => x.day === day(6) && x.op === 'Rad'),
    'heute: fehlende Gruppe mit Flotte im letzten Lauf keine Lücke, ohne Flotte schon; frühere Tage unberührt');
  const small = early.map(d => (d.day === day(8) ? { ...d, vminSmall: { 'A|Rad|bike': full(95 * 60) } } : d));
  assert(!FC.dataGaps(small, { today: day(8) }).some(x => x.day === day(8) && x.op === 'Rad'), 'heute: Bestand der Kleinstgruppe (vminSmall) zählt – keine Lücke auch ohne Abgleich mit dem letzten Lauf');
}
console.log(`\n${ok} ok, ${bad} Fehler`); if (bad) process.exitCode = 1;
