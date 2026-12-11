// Taktlücken je Haltestelle (11.12.2026, ÖPNV-9: lib/pulse-oepnv-luecken.js)
import * as LU from '../lib/pulse-oepnv-luecken.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

// Station A: alle 10 Min. 6:00–19:50, dann 20:40, 21:40, 23:10 (Lücken 19:50–20:40, 20:40–21:40, 21:40–23:10, 23:10–24:00, 5:00–6:00 > 30 Min.)
// Station B: nur stündlich (nicht dicht); Fahrten enden an Station C (zählt nicht als Abfahrt)
const startsA = []; for (let m = 6 * 60; m < 20 * 60; m += 10) startsA.push(m); startsA.push(20 * 60 + 40, 21 * 60 + 40, 23 * 60 + 10);
const startsB = []; for (let h = 6; h < 22; h++) startsB.push(h * 60);
const tStart = [...startsA, ...startsB].map(m => m * 60), nA = startsA.length, nB = startsB.length;
const P = { trips: nA + nB, days: 14, svc: [0b1, 0b10], tSvc: [...new Array(nA).fill(0), ...new Array(nB).fill(1)], tPat: [...new Array(nA).fill(0), ...new Array(nB).fill(1)],
  pOff: [0, 2, 4], pQ: [0, 2, 1, 2], pDt: [0, 300, 0, 300], tStart };
const ix = { ags: ['08111000'], st: { a: [0, 0, 0], name: ['Hauptbahnhof', 'Dorfplatz', 'Endhalt'], lat: [48.78, 48.8, 48.79], lon: [9.18, 9.2, 9.19] } };
{
  const g0 = LU.stationGaps(startsA), gB = LU.stationGaps(startsB), G = LU.planGaps(P, ix, [0, 1, null]).get('08111000') || [];
  assert(g0.dichte === 6 && JSON.stringify(g0.gaps) === JSON.stringify([[300, 360], [1190, 1240], [1240, 1300], [1300, 1390], [1390, 1440]]) && gB === null
    && G.length === 5 && G.every(r => r[0] === 'Hauptbahnhof' && r[3] === 0) && G[0][4] === 1300 && G[0][5] === 1390 && !G.some(r => r[0] === 'Endhalt'),
    `Taktlücken: dicht bediente Haltestelle (6 je Std.) mit 5 Lücken über 30 Min., stündliche Haltestelle und Endhalt nicht; längste zuerst (${JSON.stringify(G.map(r => [r[4], r[5]]))})`);
  assert(JSON.stringify(LU.repDays(14, 3, (i) => [0, 0, 0, 0, 0, 1, 2][i % 7], new Set([3]))) === JSON.stringify([4, 5, 6]), 'Fahrplantag je Tagesart: erster ab heute, auffällige Tage übersprungen');
  const veh = [{ lat: 48.781, lon: 9.18 }, { lat: 48.7811, lon: 9.1801, disabled: true }, { lat: 48.79, lon: 9.18 }], cnt = LU.nearCounter(veh, [{ lat: 48.7805, lon: 9.1805, bookable: 3 }, { lat: 48.78, lon: 9.18, bookable: 5, hasVehicleList: true }]);
  const st = LU.emptyLue(), gaps = new Map([['08111000', G]]);
  const o1 = LU.observe(st, gaps, 0, 1320, cnt, '2026-12-11'), o2 = LU.observe(st, gaps, 0, 1330, () => 0, '2026-12-11'), o3 = LU.observe(st, gaps, 0, 1350, cnt, '2026-12-11'), o4 = LU.observe(st, gaps, 1, 1320, cnt, '2026-12-11');
  const D = LU.lueDoc(st, '08111000', G, ['2026-12-11', '2026-12-12', null]), r = D.rows.find(x => x[4] === 1300);
  LU.pruneLue(st, '2026-12-12');
  assert(cnt(48.78, 9.18) === 4 && o1 === 1 && o2 === 1 && o3 === 1 && o4 === 0 && r[7] === 3 && r[8] === 0.67 && r[9] === 2.7 && D.rows.find(x => x[4] === 300)[8] === null && !Object.keys(st.k).length,
    `Sharing in der Lücke: 4 verfügbare in 300 m (gesperrt und Stationen mit Fahrzeugliste nicht), 2 von 3 Läufen mit Sharing, ⌀ 2,7; unbeobachtet null; alter Zustand raus (${JSON.stringify(r)})`);
}

// Sammler-Teil (scripts/collect/luecken.mjs): Lücken einmal je Fahrplantag gerechnet, danach aus dem Zustand; Beobachtung je Lauf
{
  const { lueRun } = await import('../scripts/collect/luecken.mjs'), os = await import('node:os'), fsp = await import('node:fs/promises'), dir = await fsp.mkdtemp(`${os.tmpdir()}/mp-lue-`);
  const P2 = { ...P, day0: '2026-12-11', builtAt: 1 }, now = Date.parse('2026-12-11T21:00:00Z'), logs = []; // 22:00 Ortszeit, Freitag → Mo–Fr
  const ctx = { TRACK_DIR: dir, allVehicles: [{ lat: 48.7801, lon: 9.1801 }], allStations: [], log: (s) => logs.push(s) };
  const of1 = await lueRun(ctx, { plan: { P: P2 }, ix, skip: new Set(), now, sfx: '' });
  const st1 = JSON.parse((await import('node:zlib')).gunzipSync(await fsp.readFile(`${dir}/oepnv-luecken.json.gz`)).toString('utf8'));
  const of2 = await lueRun(ctx, { plan: { P: P2 }, ix, skip: new Set(), now: now + 20 * 60e3, sfx: '' }); // gleicher Schlüssel: Lücken aus dem Zustand
  const d1 = of1('08111000'), d2 = of2('08111000'), r2 = d2.rows.find(r => r[4] === 1300);
  assert(d1.rows.length === 5 && st1.gaps.by.length === 1 && r2[7] === 2 && /2 in diesem Lauf|1 in diesem Lauf/.test(logs.join(' ')) && of1('99999999') === null,
    `Sammler: Lücken je Gemeinde, im Zustand gemerkt, Läufe in der Lücke gezählt (${JSON.stringify(r2)}; ${logs.at(-1)})`);
  await fsp.rm(dir, { recursive: true, force: true });
}

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
