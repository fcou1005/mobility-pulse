// S6.5 Akku-Prognose: Zeitabschnitte bis 8 Uhr, Poisson-Rest, Prognose je Fahrzeug und Zone, Lernen aus Läufen, Selbstprüfung je Nacht,
// Rückblick auf die goldenen Tage (simulierte Flotte mit bekannter Entladung und bekanntem Verbrauch je Fahrt) und die Sammler-Phase.
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import * as A from '../lib/pulse-akku.js';
import * as L from '../lib/pulse-akku-learn.js';
import * as SV from '../lib/pulse-schema.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };
const near = (a, b, e) => Math.abs(a - b) <= e;
const berlin = (s) => Date.parse(s); // ISO mit Versatz

// ---------- Zeitabschnitte und Poisson ----------
{
  const a = A.slotsUntil(berlin('2026-11-14T21:00:00+01:00'));
  assert(a.target === berlin('2026-11-15T08:00:00+01:00') && near(a.slots.reduce((x, s) => x + s.h, 0), 11, 1e-9) && a.slots[0].hour === 21 && a.slots.at(-1).hour === 7, 'Abschnitte: 21 Uhr → morgen 8 Uhr = 11 Stunden, Ortsstunden 21 … 7');
  const d = A.slotsUntil(berlin('2027-03-27T21:00:00+01:00'));
  assert(d.target === berlin('2027-03-28T08:00:00+02:00') && near(d.slots.reduce((x, s) => x + s.h, 0), 10, 1e-9), 'Abschnitte: Nacht der Zeitumstellung hat 10 Stunden');
  const m = A.slotsUntil(berlin('2026-11-14T07:30:00+01:00'));
  assert(near(m.slots.reduce((x, s) => x + s.h, 0), 0.5, 1e-9) && m.slots[0].h === 0.5, 'Abschnitte: 7:30 Uhr → 8 Uhr heute (halbe Stunde)');
  assert(near(A.poissonTail(2, 1), 1 - Math.exp(-2), 1e-12) && A.poissonTail(0, 1) === 0 && A.poissonTail(3, 0) === 1 && near(A.poissonTail(2, 3), 1 - Math.exp(-2) * 5, 1e-12), 'Poisson: P(N ≥ k)');
}
// ---------- Prognose je Fahrzeug ----------
{
  const { slots } = A.slotsUntil(berlin('2026-11-14T21:00:00+01:00'));
  const g = { drain: 0.5, trip: 5, rate: new Array(24).fill(0) };
  const f = A.forecastVehicle(25, g, slots), f24 = A.forecastVehicle(24, g, slots);
  assert(near(f.p, 0.5, 1e-9) && near(f24.p, 1, 1e-9) && near(f.morning, 19.5, 1e-9) && f.cross === berlin('2026-11-15T07:00:00+01:00'), `ohne Fahrten: gemeldet 25 % (wahr 24,5–25,5) − 5,5 = 19–20 → zur Hälfte gemeldet ≤ 19; 24 % sicher darunter; ab etwa 7 Uhr (${new Date(f.cross).toISOString()})`);
  assert(near(A.underProb(21, 1.08, 0, 0), 0.08, 1e-9) && A.underProb(20, 1.08, 0, 0) === 1 && A.underProb(30, 0, 0, 5) === 0, 'Rundung: 21 % mit 1,08 Punkten Entladung nur zu 8 % gemeldet unter 20');
  const f2 = A.forecastVehicle(40, g, slots);
  assert(f2.p === 0 && f2.cross == null, 'ohne Fahrten: 40 % bleibt darüber');
  const g3 = { drain: 0.5, trip: 5, rate: new Array(24).fill(0.1) }; // 1,1 Fahrten erwartet
  const f3 = A.forecastVehicle(29, g3, slots, { rides: true }), f4 = A.forecastVehicle(30, g3, slots, { rides: true }), f5 = A.forecastVehicle(29, g3, slots); // Abstand 9: eine Fahrt reicht; Abstand 10: eine Fahrt zur Hälfte
  assert(near(f3.p, 1 - Math.exp(-1.1), 1e-9) && f3.p > 0.5 && near(f4.p, Math.exp(-1.1) * 1.1 * 0.5 + (1 - Math.exp(-1.1) * 2.1), 1e-9), `mit Fahrten: 29 % → P = ${f3.p.toFixed(3)} (mindestens eine Fahrt), 30 % → ${f4.p.toFixed(3)}`);
  assert(f5.p === 0 && near(f5.morning, 23.5, 1e-9), 'Vorgabe: Fahrzeug bleibt stehen, Fahrten zählen nicht');
  const doc = { low: 20, targetHour: 8, groups: { 'Dott|scooter': [0.5, 5, 'gruppe', 'art', ...new Array(24).fill(0)] } };
  const veh = [
    { lat: 48.7758, lon: 9.1829, operator: 'Dott', type: 'scooter', battery: 24 }, { lat: 48.7759, lon: 9.1830, operator: 'Dott', type: 'scooter', battery: 25 },
    { lat: 48.7758, lon: 9.1829, operator: 'Dott', type: 'scooter', battery: 15 }, { lat: 48.79, lon: 9.20, operator: 'Dott', type: 'scooter', battery: 80 },
    { lat: 48.79, lon: 9.20, operator: 'Dott', type: 'scooter', battery: 22, disabled: true }, { lat: 48.79, lon: 9.20, operator: 'Voi', type: 'scooter', battery: 22 },
    { lat: 48.79, lon: 9.20, operator: 'Dott', type: 'scooter', battery: null },
  ];
  const ff = A.fleetForecast(veh, doc, berlin('2026-11-14T21:00:00+01:00'));
  assert(ff.known === 4 && ff.nowLow === 1 && ff.morning === 2 && ff.zones.length === 1 && ff.zones[0].morning === 2 && ff.zones[0].nowLow === 1, 'Bestand: gesperrt, ohne Ladestand und ohne Modell zählen nicht; Zone mit 1 jetzt + 2 bis 8 Uhr');
  const am = A.atMorning(veh, doc, berlin('2026-11-14T21:00:00+01:00'));
  assert(am[0].battery === 19 && am[0].batteryNow === 24 && am[3].battery === 75 && am[5] === veh[5], 'Tauschplanung: Ladestand um 8 Uhr statt jetzt, ohne Modell unverändert');
  assert(A.scores({ tp: 7, fp: 3, fn: 1, tn: 9 }).precision === 0.7 && A.scores({ tp: 7, fp: 3, fn: 1, tn: 9 }).recall === 7 / 8, 'Trefferquote und Abdeckung');
}
// ---------- Simulierte Flotte: lernt Entladung und Verbrauch, Selbstprüfung je Nacht ----------
// Voi mit stabilen Kennungen (bleibt bei der Fahrt im Feed), Dott mit rotierenden Kennungen und Ausblendung unter 14 %. Entladung 0,5 Punkte
// je Stunde, 5 Punkte je Fahrt, Fahrten je Fahrzeugstunde nachts 0,01, tagsüber 0,08. Voi tauscht nachts (2–5 Uhr) einen Teil der leeren Akkus.
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function simulate(days, startIso, { day = 0.5, night = 0.5, lowX = 1 } = {}) { // lowX: Faktor auf die Entladung unter 30 % // Entladung je Stunde tagsüber und nachts (20–8 Uhr)
  const t0 = berlin(startIso), runs = [], step = 15 * 60e3, fleet = [];
  let id = 0; const key = () => `k${(id++).toString(36)}`;
  for (let i = 0; i < 600; i++) fleet.push({ op: i < 300 ? 'Voi' : 'Dott', key: key(), lat: 48.76 + rnd() * 0.04, lon: 9.15 + rnd() * 0.06, bat: 15 + rnd() * 85, away: 0 });
  for (let t = t0; t < t0 + days * 86400e3; t += step) {
    const h = A.clockOf(t)[0], rate = h >= 0 && h < 6 ? 0.01 : 0.08;
    for (const v of fleet) {
      v.bat -= (h >= 20 || h < 8 ? night : day) * (v.bat < 30 ? lowX : 1) * step / 3600e3;
      if (v.away > 0) { v.away--; continue; }
      if (v.bat > 15 && rnd() < rate * step / 3600e3) { v.bat -= 4 + rnd() * 2; v.lat += (rnd() - 0.5) * 0.02; v.lon += (rnd() - 0.5) * 0.03; if (v.op === 'Dott') { v.away = 1; v.key = key(); } }
      if (v.op === 'Voi' && v.bat < 18 && h >= 2 && h < 5 && rnd() < 0.05) v.bat = 95 + rnd() * 5;
      if (v.bat < 3) v.bat = 95; // Betreiber lädt irgendwann
    }
    const rows = (op) => fleet.filter(v => v.op === op && v.away === 0 && !(op === 'Dott' && v.bat < 14)).map(v => [v.key, +v.lat.toFixed(5), +v.lon.toFixed(5), Math.round(v.bat), 0, 'scooter', op.toLowerCase(), null]);
    runs.push({ at: t, groups: { 'Voi|08111000': rows('Voi'), 'Dott|08111000': rows('Dott') } });
  }
  return runs;
}
{
  const runs = simulate(5, '2026-11-09T12:00:00+01:00');
  const bt = L.backtestGolden(runs);
  const ok = bt.nights.filter(n => !n.late);
  assert(bt.floors.Dott >= 13 && bt.floors.Dott <= 15 && bt.floors.Voi == null, `Untergrenze der Ausblendung erkannt (Dott ${bt.floors.Dott}, Voi keine)`);
  assert(ok.length >= 4, `Selbstprüfung: ${ok.length} Nächte geprüft`);
  assert(bt.total.precision >= 0.7, `Trefferquote über ${bt.total.nights} Nächte ${(bt.total.precision * 100).toFixed(1)} % (≥ 70 %), Abdeckung ${(bt.total.recall * 100).toFixed(1)} %, Regel „unter 25 %“ ${(bt.total.base.precision * 100).toFixed(1)} %`);
  assert(bt.total.hidden > 0 && bt.total.swapped > 0, `ausgeblendete zählen als unter 20 % (${bt.total.hidden}), getauschte zählen nicht (${bt.total.swapped})`);
  { const T = bt.total, sum = (k) => T.stay[k] + T.moved[k], binN = ok.reduce((a, n) => a + Object.values(n.bins).flatMap(o => Object.values(o)).reduce((x, b) => x + b[0] + b[2], 0), 0);
    assert(T.stay.nights === T.nights && sum('tp') === T.tp && sum('fn') === T.fn && sum('fp') === T.fp && T.moved.tp + T.moved.fp + T.moved.fn + T.moved.tn > 0 && binN === T.tp + T.fp + T.fn + T.tn,
      `Selbstprüfung getrennt: am Ort ${T.stay.tp}/${T.stay.tp + T.stay.fn} erkannt (Abdeckung ${(T.stay.recall * 100).toFixed(0)} %), gefahren ${T.moved.tp + T.moved.fp + T.moved.fn + T.moved.tn} (davon ${T.moved.fn} übersehen); Zählung je Abend-Ladestand vollständig`);
    assert(T.stay.recall >= T.recall, `ohne Fahrten deckt die Prognose am Ort mehr ab (${(T.stay.recall * 100).toFixed(0)} % ≥ ${(T.recall * 100).toFixed(0)} %)`); }
  // Lernen: dieselben Läufe Schritt für Schritt
  const st = L.emptyAkkuState(); let prev = null, prevAt = null;
  for (const r of runs) {
    const cur = new Map(); for (const [g, rows] of Object.entries(r.groups)) { const op = g.split('|')[0]; for (const x of rows) cur.set(x[0], { lat: x[1], lon: x[2], bat: x[3], dis: false, res: false, missing: false, ty: 'scooter', op, ags: '08111000' }); }
    L.learnStep(st, prev, cur, { prevAt, now: r.at, floors: { Dott: 14 } }); prev = cur; prevAt = r.at;
  }
  const M = L.modelsOf(st), mv = M('08111000', 'Voi', 'scooter'), md = M('08111000', 'Dott', 'scooter');
  assert(near(mv.drain, 0.5, 0.12) && near(md.drain, 0.5, 0.12) && mv.basisDrain === 'gruppe', `Entladung gelernt (Voi ${mv.drain.toFixed(2)}, Dott ${md.drain.toFixed(2)} Punkte je Stunde; Rundung auf ganze Prozent)`);
  assert(near(mv.trip, 5.5, 1.2) && mv.basisTrip === 'gruppe' && md.basisTrip === 'art' && near(md.trip, mv.trip, 1e-9), `Verbrauch je Fahrt: Voi aus stabilen Kennungen ${mv.trip.toFixed(1)}, Dott (rotierend) übernimmt den Wert der Art`);
  assert(mv.rate[3] < 0.03 && mv.rate[14] > 0.04 && md.rate[14] > 0.04, `Fahrten je Fahrzeugstunde: nachts ${mv.rate[3].toFixed(3)}, nachmittags ${mv.rate[14].toFixed(3)} (Voi), ${md.rate[14].toFixed(3)} (Dott)`);
  const packed = L.packModel(mv);
  assert(packed.length === 55 && packed[2] === 'gruppe' && near(packed[28], mv.drain, 0.15), 'Modell gepackt: drain, trip, Herkunft ×2, 24 Raten, 24 Stundenwerte der Entladung, 3 Faktoren nach Ladestand');
}
{ // Nacht kälter (Rückblick Dott Stuttgart 13.–15.11.2026: nachts ~0,33 statt 0,16 Punkte je Stunde): Profil je Stunde lernen, Prognose am Ort trifft
  const runs = simulate(5, '2026-11-09T12:00:00+01:00', { day: 0.15, night: 0.35 }), bt = L.backtestGolden(runs), last = bt.nights.filter(n => !n.late).slice(-2);
  const st = L.emptyAkkuState(); let prev = null, prevAt = null;
  for (const r of runs) { const cur = new Map(); for (const [g, rows] of Object.entries(r.groups)) { const op = g.split('|')[0]; for (const x of rows) cur.set(x[0], { lat: x[1], lon: x[2], bat: x[3], dis: false, res: false, missing: false, ty: 'scooter', op, ags: '08111000' }); } L.learnStep(st, prev, cur, { prevAt, now: r.at }); prev = cur; prevAt = r.at; }
  const m = L.modelsOf(st)('08111000', 'Voi', 'scooter'), stay = L.totalOf(last).stay;
  assert(near(m.drainH[2], 0.35, 0.08) && near(m.drainH[14], 0.15, 0.06) && m.drain > 0.18 && m.drain < 0.3, `Entladung je Stunde gelernt: 2 Uhr ${m.drainH[2].toFixed(2)}, 14 Uhr ${m.drainH[14].toFixed(2)}, Mittel ${m.drain.toFixed(2)}`);
  assert(stay.recall >= 0.85 && stay.precision >= 0.8, `nachts kälter: am Ort ${stay.tp} von ${stay.tp + stay.fn} erkannt (${(stay.recall * 100).toFixed(0)} %), Treffer ${(stay.precision * 100).toFixed(0)} % in den letzten zwei Nächten`);
  const g = { drain: m.drain, drainH: m.drainH }, { slots } = A.slotsUntil(Date.parse('2026-11-14T19:05:00Z')), flat = A.forecastVehicle(23, { drain: m.drain }, slots), prof = A.forecastVehicle(23, g, slots);
  assert(prof.morning < flat.morning - 1 && prof.p > flat.p, `23 % um 20 Uhr: morgens ${prof.morning.toFixed(1)} % mit Stundenprofil statt ${flat.morning.toFixed(1)} % mit dem Mittel`);
}
// ---------- Entladung nach Ladestand: unter 30 % doppelt so schnell (Rückblick Dott Stuttgart: 20–23 % am Abend fallen fast alle, 24 % keiner) ----------
{
  seed = 11;
  const runs = simulate(5, '2026-11-09T12:00:00+01:00', { day: 0.17, night: 0.17, lowX: 2 }), bt = L.backtestGolden(runs), last = bt.nights.filter(n => !n.late).slice(-2);
  const p = bt.profile['Voi|scooter'], stay = L.totalOf(last).stay;
  assert(p && p.drainB[0] > 1.5 && p.drainB[0] < 2.3 && p.drainB[2] < 1 && p.bandHours[0] > 100, `Faktor je Band gelernt: unter 30 % ${p?.drainB[0].toFixed(2)}, ab 50 % ${p?.drainB[2].toFixed(2)}`);
  assert(stay.recall >= 0.85 && stay.precision >= 0.8, `unter 30 % schneller: am Ort ${stay.tp} von ${stay.tp + stay.fn} erkannt (${(stay.recall * 100).toFixed(0)} %), Treffer ${(stay.precision * 100).toFixed(0)} %`);
  const { slots } = A.slotsUntil(berlin('2026-11-14T20:05:00+01:00')), g = { drain: 0.17, drainH: new Array(24).fill(0.17) };
  const flat = A.forecastVehicle(23, g, slots), band = A.forecastVehicle(23, { ...g, drainB: [2, 1, 0.8] }, slots), mid = A.forecastVehicle(31, { ...g, drainB: [2, 1, 0.8] }, slots);
  assert(flat.p < 0.5 && band.p >= 0.5 && near(band.morning, 23 - 2 * 0.17 * 11.92, 0.1) && near(mid.morning, 31 - (1 / 0.17) * 0.17 - 2 * 0.17 * (11.92 - 1 / 0.17), 0.3), `23 % um 20 Uhr: ohne Band p ${flat.p.toFixed(2)}, mit Band ${band.p.toFixed(2)}; 31 % wechselt unterwegs das Band (morgens ${mid.morning.toFixed(1)} %)`);
  assert(A.groupModel({ groups: { 'a|scooter': new Array(52).fill(0) } }, 'a', 'scooter').drainB === null, 'Format 1.2 ohne Bänder: Faktor 1');
}
// ---------- Autos: keine Prognose (Nacht 14./15.11.2026: 4 von 56 Vorhersagen für stadtmobil getroffen, sie laden an Stationen) ----------
{
  const doc = { groups: { 'Dott|scooter': [0.15, 4, 'gruppe', 'gruppe', ...new Array(24).fill(0), ...new Array(24).fill(0.15)], 'stadtmobil|car': [0.27, 4, 'gruppe', 'startwert', ...new Array(24).fill(0), ...new Array(24).fill(0.27)] } };
  const now = berlin('2026-11-15T20:30:00+01:00'), veh = (operator, type) => ({ operator, type, battery: 21, lat: 48.78, lon: 9.18, disabled: false, reserved: false });
  assert(A.noForecast('car') && !A.noForecast('scooter') && !A.noForecast('ebike') && !A.noForecast('moped') && A.groupModel(doc, 'stadtmobil', 'car') === null && A.groupModel(doc, 'Dott', 'scooter') != null, 'Autos: kein Gruppenmodell, Roller und Räder weiter');
  const f = A.fleetForecast([veh('Dott', 'scooter'), veh('stadtmobil', 'car')], doc, now);
  assert(f.known === 1 && f.items.length === 1 && f.items[0].v.operator === 'Dott', `Autos: nicht in der Flottenprognose (bekannt ${f.known}, Vorhersagen ${f.items.length})`);
  const st = L.emptyAkkuState(), cur = new Map([['a', { lat: 48.78, lon: 9.18, bat: 21, dis: false, res: false, missing: false, ty: 'car', op: 'stadtmobil', ags: '08111000' }], ['b', { lat: 48.78, lon: 9.18, bat: 21, dis: false, res: false, missing: false, ty: 'scooter', op: 'Dott', ags: '08111000' }]]);
  const fc = L.storeForecast(st, cur, now, L.modelsOf(st));
  assert(fc && Object.keys(fc.items).length === 1 && fc.items.b && !fc.items.a, 'Autos: nicht in der abgelegten Abendprognose (und damit nicht in der Selbstprüfung)');
}
if (process.env.AKKU_PHASE !== "0") // ---------- Sammler-Phase: Zustand privat, Dateien je Gemeinde und Bewertung ----------
{
  const { run } = await import('../scripts/collect/28-akku.mjs');
  const DATA = await mkdtemp(path.join(tmpdir(), 'akku-data-')), TRACK_DIR = await mkdtemp(path.join(tmpdir(), 'akku-track-'));
  const runs = simulate(2, '2026-11-12T12:00:00+01:00');
  // goldene Tage (privat) für den Rückblick
  await mkdir(path.join(TRACK_DIR, 'golden'), { recursive: true });
  const byDay = {}; for (const r of runs) { const d = new Date(r.at + 3600e3).toISOString().slice(0, 10); (byDay[d] ??= []).push(JSON.stringify({ at: r.at, fields: [], groups: r.groups })); }
  for (const [d, lines] of Object.entries(byDay)) await writeFile(path.join(TRACK_DIR, 'golden', `${d}.jsonl.gz`), gzipSync(lines.join('\n') + '\n'));
  const vehiclesOf = (r) => Object.entries(r.groups).flatMap(([g, rows]) => rows.map(x => ({ operator: g.split('|')[0], rawId: x[0], lat: x[1], lon: x[2], batteryPct: x[3], disabled: false, reserved: false, type: 'scooter', ags: '08111000', sourceId: x[6] })));
  const logs = []; let prevSnap = null, prevAt = null;
  for (const r of runs.slice(-6)) {
    const vehicles = vehiclesOf(r);
    await run({ DATA, TRACK_DIR, now: r.at, log: (...m) => logs.push(m.join(' ')), dv: { vehicles }, vkey: (op, id) => `${op}:${id}`, sourceOut: [{ operator: 'Dott', batteryFloor: { hides: true, p005: 14 } }], akkuPrev: prevSnap ? { snap: prevSnap, at: prevAt } : null });
    prevSnap = L.snapFromVehicles(vehicles, (op, id) => `${op}:${id}`); prevAt = r.at;
  }
  const doc = JSON.parse(await readFile(path.join(DATA, 'akku', '08111000.json'), 'utf8'));
  const ev = JSON.parse(await readFile(path.join(DATA, 'akku', 'bewertung.json'), 'utf8'));
  assert(doc.schemaVersion === SV.SCHEMA.akku && doc.ags === '08111000' && doc.groups['Dott|scooter']?.length === 55 && doc.zones.rows.length > 0 && doc.totals.known > 0, `akku/<AGS>.json: Modell je Anbieter|Art und ${doc.zones.rows.length} Zonen`);
  assert(!JSON.stringify(doc).includes('Dott:k') && !JSON.stringify(ev).includes('Dott:k'), 'keine Fahrzeugkennungen in den veröffentlichten Dateien');
  assert(ev.backtest && ev.backtest.nights.length >= 1 && ev.backtest.total.precision != null, `Bewertung: Rückblick auf die goldenen Tage (${ev.backtest.nights.length} Nacht, Treffer ${(ev.backtest.total.precision * 100).toFixed(0)} %)`);
  const st = JSON.parse((await import('node:zlib')).gunzipSync(await readFile(path.join(TRACK_DIR, 'akku-state.json.gz'))).toString('utf8'));
  assert(st.version === L.AKKU_STATE_V && Object.keys(st.g).length >= 1, 'Zustand privat im Track-Verzeichnis');
}

// Abendgrenze je Anbieter (29.12.2026): aus den geprüften Nächten gelernt, nur wo sie besser trifft als das Modell
{
  const night = (i, o = {}) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, byOp: { D: { tp: 20, fp: 2, fn: 40, tn: 900 }, G: { tp: 60, fp: 0, fn: 0, tn: 900 } }, bins: { D: { 20: [20, 19, 0, 0], 21: [20, 16, 0, 0], 22: [20, 13, 0, 0], 23: [20, 10, 1, 1], 24: [20, 2, 0, 0], 30: [40, 0, 0, 0] }, G: { 20: [60, 60, 0, 0], 21: [30, 0, 0, 0] } }, ...o });
  const N = Array.from({ length: 12 }, (_, i) => night(i)), c = L.eveningCuts(N);
  assert(c.D === 23 && c.G == null && !Object.keys(L.eveningCuts(N.slice(0, 5))).length, `Grenze ${JSON.stringify(c)}: D bis 23 %, G bleibt beim Modell, zu wenige Nächte: keine`);
  const at = Date.parse('2026-12-20T20:05:00+01:00'), st = L.emptyAkkuState(), v = (bat, op = 'D') => ({ lat: 48.78, lon: 9.18, bat, dis: false, res: false, missing: false, ty: 'scooter', op, ags: '08111000' });
  L.storeForecast(st, new Map([['a', v(23)], ['b', v(24)], ['c', v(23, 'X')]]), at, L.modelsOf(st), { cuts: { D: 23 } });
  assert(st.fc.items.a[6] === 1 && st.fc.items.b[6] === 0 && st.fc.items.c.length === 6, 'Abend: Vorhersage nach der Grenze, ohne Grenze nach dem Modell');
  const e = L.evaluateForecast(st, new Map([['a', v(18)], ['b', v(22)], ['c', v(22, 'X')]]), Date.parse('2026-12-21T08:05:00+01:00'));
  assert(e.byOp.D.tp === 1 && e.byOp.D.fp === 0 && e.modell.tp === 1 && e.byOpM.D.tn === 1, 'Morgen: Grenze und Modell werden getrennt gezählt');
  const g = { drain: 0, trip: 0, basisDrain: 0, basisTrip: 0 }, doc = { cuts: { D: 24 }, groups: { 'D|scooter': [0, 0, 0, 0, ...new Array(24).fill(0)] } }, veh = (b) => ({ lat: 48.78, lon: 9.18, operator: 'D', type: 'scooter', battery: b, disabled: false, reserved: false });
  const n = (iso) => A.fleetForecast([veh(20), veh(22), veh(24), veh(26)], doc, Date.parse(iso)).morning;
  assert(n('2026-12-20T20:00:00+01:00') === 3 && n('2026-12-21T02:00:00+01:00') === 2 && n('2026-12-20T14:00:00+01:00') === 0, `Disposition: Grenze sinkt bis 8 Uhr auf 20 %, tagsüber gilt das Modell (${[n('2026-12-20T20:00:00+01:00'), n('2026-12-21T02:00:00+01:00'), n('2026-12-20T14:00:00+01:00')]})`);
}

// Akku-Schwelle je Anbieter (11.12.2026, S-6, lib/pulse-akku-schwelle.js): ab welchem Ladestand der Feed sperrt
{
  const AS = await import('../lib/pulse-akku-schwelle.js'), veh = [], add = (op, bat, dis, n, ty = 'scooter') => { for (let i = 0; i < n; i++) veh.push({ op, bat, dis, ty }); };
  add('V', 3, true, 20); add('V', 7, true, 15); add('V', 12, true, 12); add('V', 12, false, 3); add('V', 17, false, 20); add('V', 60, false, 100);
  add('L', 3, false, 20); add('L', 30, false, 100); add('K', 5, true, 50); add('K', 40, false, 20, 'car');
  const r = AS.lockThresholds(veh);
  assert(r.V.pct === 15 && r.V.locked === 47 && r.L.pct === null && !r.K && r.V.bins[2].join() === '15,15,12',
    `Akku-Schwelle: V sperrt bis 15 % (0–15 % überwiegend gesperrt, 15–20 % frei), L blendet aus statt zu sperren, unter 100 Fahrzeugen und Autos nicht (${JSON.stringify([r.V.pct, r.L.pct])})`);
}
