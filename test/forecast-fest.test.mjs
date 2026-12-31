// Weihnachten bis Neujahr (lib/pulse-forecast-fest.js) und Messlöcher (holeMasks), 28.12.2026
import * as FC from '../lib/pulse-forecast.js';
import * as CH from '../lib/pulse-chronos.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const { W, F, S, H } = FC.CLS;

// Faktor: gewöhnliche Tage 1, Feiertage darunter, Räder stärker als Roller, Mopeds und Autos nie
assert(FC.festFactor('2026-12-15', 9, W, 'bike') === 1 && FC.festFactor('2026-07-24', 9, W, 'bike') === 1 && FC.festFactor('2027-01-12', 9, W, 'scooter') === 1, 'gewöhnliche Tage: Faktor 1');
for (const d of ['2026-12-24', '2026-12-25', '2026-12-26', '2027-01-01']) { const b = FC.festFactor(d, 16, H, 'bike'), s = FC.festFactor(d, 16, H, 'scooter'), e = FC.festFactor(d, 16, H, 'ebike');
  assert(b < 0.75 && b < e && e < s && s <= 1, `${d} 16 Uhr: Rad ${b} < E-Bike ${e.toFixed(2)} < Roller ${s.toFixed(2)} ≤ 1`); }
assert(FC.festFactor('2026-12-25', 16, H, 'moped') === 1 && FC.festFactor('2026-12-25', 16, H, 'car') === 1, 'E-Roller (Moped) und Autos: 1');
assert(FC.festFactor('2026-12-29', 8, F, 'bike') === FC.festFactor('2026-12-29', 8, W, 'bike') && FC.festFactor('2026-12-29', 8, W, 'bike') < FC.festFactor('2026-12-29', 13, W, 'bike'), 'zwischen den Jahren: Berufsverkehr fehlt, Ferien wie Werktag');
assert(FC.festFactor('2027-01-01', 2, H, 'bike') > 1 && FC.festFactor('2027-01-01', 8, H, 'bike') < 0.5, 'Neujahr: Nacht über, Morgen weit unter einem Sonntag');
assert(FC.festFactor('2027-12-25', 16, H, 'bike') === FC.festFactor('2026-12-25', 16, H, 'bike'), 'gilt jedes Jahr');
// Ende der Tabelle (31.12.2026): am 5.1. halbe Rad-Fahrten, am 6.1. plötzlich volle → Ausblick sprang von 100.000 auf 141.000 und 157.000
{ const f = (d, c) => FC.festFactor(d, 8, c, 'bike'), ref = f('2027-01-05', F);
  assert(ref < 0.5 && f('2027-01-06', F) === ref && f('2027-01-06', W) === ref && f('2027-01-06', H) !== ref, '6.1.: Werktag ohne Feiertag wie der 5.1., Dreikönig wie bisher');
  assert(f('2027-01-07', F) === ref && f('2027-01-08', F) === ref && f('2027-01-07', W) === 1 && f('2027-01-08', W) === 1 && f('2027-01-11', F) === 1,
    '7./8.1.: nur wo noch Ferien sind; wer wieder Schule hat, zählt voll'); }
assert(FC.festFactor('2026-12-25', 16, H, 'bike', 'JP') === 1, 'nur Deutschland (Zählstellen München, eigene Zahlen 2026)');

// im Modell: gleiche Nachfrage, am 25.12. um den Faktor kleiner → der Tag verzieht das Gelernte nicht, und die Prognose trifft ihn
{ const key = '09162000|Call a Bike|bike', mk = (day, cl) => ({ day, cls: () => cl, era: 0, complete: true, hourMin: new Array(24).fill(60),
    groups: { [key]: { start: Array.from({ length: 24 }, (_, h) => 40 * FC.festFactor(day, h, cl, 'bike')), vmin: new Array(24).fill(6000) } } });
  const days = [mk('2026-12-13', H), mk('2026-12-20', H), mk('2026-12-25', H), mk('2026-12-27', H)], R = FC.buildRows(days);
  const row = (d, h) => { for (let i = 0; i < R.n; i++) if (R.day[i] === d && R.hr[i] === h) return i; return -1; };
  assert(near(R.e[row(2, 16)], 100 * FC.festFactor('2026-12-25', 16, H, 'bike')) && near(R.f[row(2, 16)], FC.festFactor('2026-12-25', 16, H, 'bike')) && R.e[row(0, 16)] === 100, 'buildRows: Fahrzeugstunden × Faktor, Faktor in R.f');
  const tr = [row(0, 16), row(2, 16)], p = FC.predictProfile(R, tr, [row(1, 16), row(2, 16)], R, NaN);
  assert(near(p[0], 40, 1e-6) && near(p[1], R.y[row(2, 16)], 1e-6), 'Profil: Sonntag bleibt 40, 25.12. trifft');
  const Fu = FC.buildFuture(R, [{ day: '2027-01-01', h: 8, cls: () => H }], () => 100);
  assert(near(Fu.e[0], 100 * FC.festFactor('2027-01-01', 8, H, 'bike')) && near(Fu.f[0], FC.festFactor('2027-01-01', 8, H, 'bike')), 'buildFuture: ebenso, Faktor in F.f');
  // Selbstprüfung: angenommene Fahrzeugstunden = Vortage (100) → Abweichung der Flotte 0, nicht der Feiertagsfaktor
  const ev = FC.evaluateDays(R, [3], { dayName: (i) => days[i].day, expoBefore: (d) => FC.lastExposure(days, d), days })[3];
  assert(ev && ev.expoErr === 0 && ev.models.profile.wapeGH < 0.001, `Selbstprüfung: Flotte ohne Abweichung (${ev?.expoErr}), Profil trifft (${ev?.models.profile.wapeGH})`);
}

// Hybrid: Niveau vom Bezugstag ohne dessen Feiertagsfaktor (25.12. → Sonntag 27.12. und umgekehrt)
{ const key = '09162000|X|bike', D = ['2026-12-20', '2026-12-25', '2027-01-10'], days = D.map(day => ({ day, cls: () => H, era: 0, complete: true, hourMin: new Array(24).fill(60),
    groups: { [key]: { start: Array.from({ length: 24 }, (_, h) => 40 * FC.festFactor(day, h, H, 'bike')), vmin: new Array(24).fill(6000) } } })), R = FC.buildRows(days);
  const te = []; for (let i = 0; i < R.n; i++) if (R.day[i] === 2) te.push(i);
  const rows = te.map(i => ({ g: R.g[i], h: R.hr[i], ags: '09162000', cls: H, f: R.f[i] })), out = FC.hybridAdjust(R, days, 2, rows, te.map(() => 40));
  assert(out.every(x => near(x, 40, 1e-6)), `Hybrid nach dem 25.12.: Sonntag bleibt 40 (${out[16].toFixed(1)})`);
  const t1 = []; for (let i = 0; i < R.n; i++) if (R.day[i] === 1) t1.push(i);
  const o1 = FC.hybridAdjust(R, days, 1, t1.map(i => ({ g: R.g[i], h: R.hr[i], ags: '09162000', cls: H, f: R.f[i] })), t1.map(i => 40 * R.f[i]));
  assert(o1.every((x, j) => near(x, R.y[t1[j]], 1e-6)), 'Hybrid am 25.12. nach einem Sonntag trifft'); }

// neue Fassung der Selbstprüfung: jüngste Tage neu gerechnet, ältere Wertungen bleiben (sonst fehlten dem Vorsprung-Test zwei Wochen)
assert(JSON.stringify(Object.keys(FC.keepEvals({ evalVersion: 8, evals: { a: 1 } }))) === '["a"]' && Object.keys(FC.keepEvals({ evalVersion: 7, evals: { a: 1 } })).length === 0 && Object.keys(FC.keepEvals({ evalVersion: FC.EVAL_VERSION, evals: { a: 1 } })).length === 1 && Object.keys(FC.keepEvals(null)).length === 0, 'keepEvals: Fassung 8 und gleiche bleiben, ältere nicht');

// Chronos: Kontext ohne Feiertagseffekt, Ausgabe wieder mit; ohne Kennzeichen (alter Lauf) unverändert
{ const t0 = FC.localToUtcMs('2027-01-01', 0), doc = { version: 1, fest: 1, at: new Date(t0).toISOString(), from: t0, hours: 24, groups: { '09162000|X|bike': { m: new Array(24).fill(10), q10: new Array(24).fill(5), q90: new Array(24).fill(20) } }, back: { '2026-12-25': { from: FC.localToUtcMs('2026-12-25', 0), hours: 24, groups: { '09162000|X|bike': new Array(24).fill(10) } } } };
  const cal = null, o = CH.withFest(structuredClone(doc), cal), f = FC.festFactor('2027-01-01', 8, H, 'bike'), g = o.groups['09162000|X|bike'];
  assert(near(g.m[8], 10 * f, 0.051) && near(g.q10[8], 5 * f, 0.051) && near(g.q90[8], 20 * f, 0.051) && near(o.back['2026-12-25'].groups['09162000|X|bike'][16], 10 * FC.festFactor('2026-12-25', 16, H, 'bike'), 0.051), 'withFest: Mittel, Quantile und Rückschau × Faktor');
  const { fest, ...alt } = doc; assert(CH.withFest(structuredClone(alt), cal).groups['09162000|X|bike'].m[8] === 10, 'Lauf ohne Kennzeichen bleibt'); void fest;
  const run = { t: 0 }, docs = ['2026-12-24', '2026-12-25'].map(day => ({ day, runs: Array.from({ length: 73 }, (_, i) => [FC.localToUtcMs(day, 0) + i * 20 * 60e3, 20 * 60e3, 1, 'r']), groups: { '09162000|X|bike': { start: new Array(24).fill(10), vmin: new Array(24).fill(6000) } } })), now = FC.localToUtcMs('2026-12-26', 0); void run;
  const a = CH.chronosInput({ docs, now, fest: true }), b = CH.chronosInput({ docs, now }), i = 24 + 16;
  assert(near(a.groups[0].y[i], b.groups[0].y[i] / FC.festFactor('2026-12-25', 16, H, 'bike'), 0.06), 'chronosInput fest: Kontext durch den Faktor geteilt');
}

// Messlöcher: eine Stunde, in der ein Anbieter bundesweit fast nichts zählt, die Nachbarstunden aber schon
{ const shape = Array.from({ length: 24 }, (_, h) => (h < 6 ? 20 : 200)), docs = Array.from({ length: 8 }, (_, d) => ({ day: `2026-12-${String(d + 7).padStart(2, '0')}`, pVersion: 1,
    groups: Object.fromEntries(['08111000', '05315000'].flatMap(a => [[`${a}|Voi|scooter`, { startP: [...shape], start: [...shape] }], [`${a}|Klein|bike`, { startP: shape.map(x => x / 100), start: shape.map(x => x / 100) }]])) }));
  assert(FC.holeMasks(docs).list.length === 0, 'ohne Einbruch keine Löcher, auch nicht am Morgensprung');
  for (const k of Object.keys(docs[7].groups)) docs[7].groups[k].startP[13] = 2;
  const m = FC.holeMasks(docs);
  assert(m.masks['2026-12-14']['08111000|Voi|scooter'] === 1 << 13 && m.masks['2026-12-14']['05315000|Voi|scooter'] === 1 << 13 && m.masks['2026-12-14']['08111000|Klein|bike'] === 1 << 13, 'Loch um 13 Uhr bundesweit: gilt in allen Gemeinden auch für kleine Anbieter');
  assert(m.list.length === 2 && m.list.every(x => x[0] === '2026-12-14' && x[1] === 13) && m.list.map(x => x[2]).join() === 'Voi,*', `Liste: ${JSON.stringify(m.list)}`);
  // zwei Stunden hintereinander (15.12.2026, 13 und 14 Uhr)
  for (const k of Object.keys(docs[7].groups)) docs[7].groups[k].startP[14] = 1;
  assert(FC.holeMasks(docs).masks['2026-12-14']['08111000|Voi|scooter'] === ((1 << 13) | (1 << 14)), 'zwei Stunden in Folge');
  // ruhiger Tag (alles auf 40 %) ist kein Loch
  for (const k of Object.keys(docs[6].groups)) docs[6].groups[k].startP = shape.map(x => x * 0.4);
  assert(!FC.holeMasks(docs).masks['2026-12-13'], 'ein insgesamt ruhiger Tag ist kein Loch');
}
console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
