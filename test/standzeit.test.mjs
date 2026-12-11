// Standzeit-Prognose je Fahrzeug (11.12.2026, S-2: lib/pulse-ops-standzeit.js, scripts/collect/standzeit.mjs)
import { mkdtemp, readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import * as SZ from '../lib/pulse-ops-standzeit.js';
import { standzeitRun } from '../scripts/collect/standzeit.mjs';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

// Raten je Zelle und Band: Fahrtbeginne ÷ Fahrzeugstunden, zum Mittel der Gemeinde gezogen (k = 6 Fahrzeugstunden)
const row = (s4, p4) => { const r = new Array(28).fill(0); r[4 + 4] = s4; r[10 + 4] = p4; return r; };
const doc = { day: '2026-12-10', bandRuns: [0, 0, 0, 0, 12, 0], bandMin: [0, 0, 0, 0, 240, 0], munis: { A: { '19504:2614': row(10, 60), '19500:2600': row(0, 120) } } };
const R = SZ.rentRates([doc], 'A'), city = 10 / 60, x = (10 + 6 * city) / (20 + 6), y = (0 + 6 * city) / (40 + 6);
assert(R && Math.abs(R.city[4] - city) < 1e-9 && Math.abs(R.cells.get('19504:2614')[4] - x) < 1e-9 && Math.abs(R.cells.get('19500:2600')[4] - y) < 1e-9 && R.city[0] === 0 && SZ.rentRates([doc], 'B') === null,
  `Standzeit: Raten je Zelle (${R && R.cells.get('19504:2614')[4].toFixed(3)}) und Gemeinde (${city.toFixed(3)})`);
const at = Date.parse('2026-12-11T14:00:00Z'), c2 = SZ.rentChance(R, 48.76, 9.149, at, 2), cu = SZ.rentChance(R, 50, 10, at, 2), cf = SZ.rentChance(R, 48.76, 9.149, at, 2, 0.5), night = SZ.rentChance(R, 48.76, 9.149, Date.parse('2026-12-11T00:00:00Z'), 2);
assert(Math.abs(c2.p - (1 - Math.exp(-2 * x))) < 1e-9 && Math.abs(cu.p - (1 - Math.exp(-2 * city))) < 1e-9 && Math.abs(cf.p - (1 - Math.exp(-x))) < 1e-9 && night.p === 0 && SZ.rentChance(null, 0, 0, at, 4) === null,
  `Standzeit: Chance in 2 Std. (15–17 Uhr) ${c2.p.toFixed(3)}, unbekannte Zelle = Gemeinde, Faktor halbiert die Rate, nachts ohne Messung 0`);
assert([0, 359, 360, 1440, 2880, 4320, null].map(SZ.standzeitCls).join() === '0,0,1,2,2,3,0', 'Standzeit-Klassen: unter 6 h, 6–24 h, 1–3 Tage, länger');
const F = SZ.learnFactors({ 0: [200, 100, 60], 1: [50, 10, 5], 3: [300, 30, 299] });
assert(Math.abs(F[0] - +(-Math.log(0.7) / 0.5).toFixed(3)) < 1e-9 && F[1] === null && F[2] === null && F[3] === SZ.STZ.maxF && SZ.factorOf({ factors: F }, 0) === F[0] && SZ.factorOf(null, 0) === 1 && SZ.factorOf({ factors: F }, 400) === 1,
  `Standzeit-Faktoren: Momentenschätzer, unter 100 ohne Wert, gedeckelt (${F})`);
const L = [{ id: 'a', rent4: 0.5, idleMin: 0 }, { id: 'b', rent4: 0.1, idleMin: 0 }, { id: 'c', rent4: null, idleMin: 2880 }, { id: 'd', rent4: null, idleMin: 0 }].sort(SZ.staleFirst);
assert(L.map(v => v.id).join() === 'c,d,b,a', `Ladenhüter zuerst: ohne Prognose vorn nach Standzeit, dann nach Chance (${L.map(v => v.id)})`);
assert([{ rent4: 0.5 }, { rent4: 0.1 }].sort(SZ.staleFirst)[0].rent4 === 0.1 && [{ idleMin: 0 }, { idleMin: 60 }].sort(SZ.staleFirst)[0].idleMin === 60, 'Ladenhüter zuerst: geringste Chance, ohne Prognose längste Standzeit');

// Sammler: vormerken, nach 4 Std. nachsehen (bewegt, unbewegt, verschwunden), Quelle ohne Daten zählt nicht
{
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stz-')), logs = [], ctx = { TRACK_DIR: dir, log: (m) => logs.push(m) };
  const t0 = Date.parse('2026-12-11T13:00:00Z'), v = (id, src = 's1') => ({ operator: 'O', rawId: id, sourceId: src, ags: 'A', lat: 48.76, lon: 9.149, type: 'scooter' });
  const tr = { state: { v: { 'O|1': [0, 0, 0, 0, 0, 0, 0, 0, t0 - 3600e3], 'O|2': [0, 0, 0, 0, 0, 0, 0, 0, t0 - 3600e3], 'O|3': [0, 0, 0, 0, 0, 0, 0, 0, t0 - 3600e3], 'O|4': [0, 0, 0, 0, 0, 0, 0, 0, t0 - 3600e3] } } };
  const o = { cellsOf: () => [doc], tr, vkey: (op, id) => `${op}|${id}`, idleOk: (vv, e) => !!e };
  const r1 = await standzeitRun(ctx, { ...o, vehicles: [v('1'), v('2'), v('3'), v('4', 's2')], now: t0 });
  tr.state.v['O|1'][8] = t0 + 3600e3; // bewegt
  const r2 = await standzeitRun(ctx, { ...o, vehicles: [v('1'), v('2')], now: t0 + 4 * 3600e3 + 60e3 }); // 3 verschwunden (Quelle s1 liefert), 4: Quelle s2 fehlt
  const st = JSON.parse(gunzipSync(await readFile(path.join(dir, 'standzeit.json.gz'))).toString('utf8'));
  assert(r1?.factors?.length === 4 && r2 && st.sums[0][0] === 3 && st.sums[0][2] === 2 && st.ev[4][0] === 3 && st.pend.filter(x => x[4] === 12).length === 4 + 2 && st.pend.filter(x => x[4] === 4).length === 2 && r2.eval === null
    && /3 Vormerkungen nachgesehen/.test(logs[1]),
    `Standzeit-Sammler: 3 nachgesehen (bewegt, unbewegt, verschwunden = bewegt), Quelle ohne Daten nicht; 12-Std.-Vormerkungen offen (${JSON.stringify(st.sums)} · ${logs[1]})`);
  // je Anbieter und Band (12.12.2026, N-8): Vormerkungen tragen Anbieter und Klassenfaktor; Summen je 'O|Band', Prüfwerte je Anbieter erst ab 200
  const b0 = SZ.bandAt(t0);
  assert(st.pend.every(x => x[9] === 'O' && x[10] === 1) && st.ob[`O|${b0}`]?.[0] === 3 && st.ob[`O|${b0}`][2] === 2 && st.evOp.O?.[0] === 3 && r2.evalOps === null && JSON.stringify(r2.opBand) === '{}',
    `Standzeit-Sammler je Anbieter und Band: ${JSON.stringify(st.ob)} · ${JSON.stringify(st.evOp)}`);
  assert(await standzeitRun({ TRACK_DIR: null, log: () => {} }, { ...o, vehicles: [], now: t0 }) === null, 'Standzeit-Sammler: ohne privaten Cache kein Lernen (Schlüssel der Verfolgung)');
}

// Korrektur je Anbieter und Band (12.12.2026, N-8): Momentenschätzer auf die wirksame Rate, begrenzt; Faktor = Klasse × Korrektur des Bands bei Prognosebeginn
{ const ob = SZ.learnOpBand({ 'Lime|2': [200, 100, 80], 'Tier|2': [50, 10, 40], 'Bolt|1': [300, 30, 299] }), at = Date.parse('2026-12-11T13:00:00Z'), b = SZ.bandAt(at);
  const d = { factors: [2, null, null, null], opBand: { [`Lime|${b}`]: 1.5 } };
  assert(Math.abs(ob['Lime|2'] - +(-Math.log(0.6) / 0.5).toFixed(3)) < 1e-9 && !('Tier|2' in ob) && ob['Bolt|1'] === SZ.STZ.obMax
    && SZ.factorOf(d, 0, 'Lime', at) === 3 && SZ.factorOf(d, 0, 'Tier', at) === 2 && SZ.factorOf(d, 0) === 2 && SZ.factorOf(d, 0, 'Lime', at + 12 * 3600e3) === (SZ.bandAt(at + 12 * 3600e3) === b ? 3 : 2),
    `Standzeit-Korrektur je Anbieter und Band: ${JSON.stringify(ob)}`); }

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
