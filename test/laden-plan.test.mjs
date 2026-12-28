// Ladestationen planen: Niveau je Standort, Strecken, Ausbau-Bedarf, Ladestopps, Register und französische Basis (28.12.2026)
import { readFileSync } from 'node:fs';
import * as P from '../lib/pulse-laden-plan.js';
import * as R from '../lib/pulse-register.js';
import * as I from '../lib/pulse-irve.js';
import { tally, checkForecast, CHECK } from '../lib/pulse-laden.js';
import { sitesByLand } from '../lib/pulse-laden-orte.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const near = (a, b, t = 0.002) => a != null && Math.abs(a - b) <= t, F = P.FAST, TZ = 'Europe/Berlin', H = 3600e3, mo = Date.UTC(2026, 11, 7, 9);
const flat = { g: { DE: { hpc: Array(168).fill([0.2, 5]), dc: Array(168).fill([0.1, 5]) } } };
const site = (km, hpc, o = {}) => { const s = [50, 8 + km / (111.2 * Math.cos(50 * Math.PI / 180)), 'S' + km, 0, '06', hpc, 0, 300, 0, 0, 0, null]; for (const [k, v] of Object.entries(o)) s[F[k]] = v; return s; };

// Niveau je Standort
{ const row = (busy, unknown = 0) => [50, 8, 'a', 0, '06412000', 0, 0, 0, 0, 4, busy, 0, unknown], by = (b, u) => ({ '06': { o: [row(b, u)], ids: ['x'] } });
  let L = null; for (let i = 0; i < 40; i++) L = P.siteLevels(L, by(4), flat, mo + i * 24 * H, TZ);
  assert(near(P.levelOf(L.L.x), 40 * 4 * 0.8 / (160 + P.PLAN.kSite)) && L.L.x[2] === 40 && L.L.x[3] === 40, `ständig voller Standort: Niveau ${P.levelOf(L.L.x)}, 40 von 40 Stunden voll`);
  assert(P.siteLevels(L, by(0), flat, L.h * H, TZ) === L, 'höchstens einmal je Stunde');
  const u = P.siteLevels(L, by(0, 4), flat, mo + 1000 * H, TZ); assert(u.L.x.join() === L.L.x.join(), 'ohne Meldung ändert sich nichts');
  assert(P.siteLevels(null, by(1), flat, mo + 12 * H, TZ).L.x[2] === 0 && P.levelOf(undefined) === 0, 'nachts zählt „voll“ nicht mit'); }
assert(near(P.fullChance(0.4, 1), 0.4) && P.fullChance(0.4, 8) < 0.07 && P.fullChance(1, 8) === 1, 'mehr Ladepunkte, seltener alles voll');

// Register und Echtzeit zusammen
{ const S = P.fastSites([[50, 8, 'A-Str. 1', 'EnBW', '06', 0, 0, 4, 300], [50.1, 8, 'nur AC', 'X', '06', 5, 0, 0, 22]], { '06': { op: ['ENBW', 'Neu'], ids: ['x', 'y'], o: [[50.0003, 8, 'a', 0, '06', 0, 0, 0, 0, 4, 1, 1, 0], [51, 9, 'b', 1, '06', 0, 0, 0, 0, 2, 2, 0, 0]] } }, { L: { x: [6, 60, 30, 3] } });
  assert(S.o.length === 2 && S.o[0].slice(5).join() === '4,0,300,3,1,0.05,0.1' && S.o[1][F.hpc] === 2 && S.op.length === 2, `ein Standort aus zwei Quellen, der zweite nur in der Echtzeit (${S.o[0].slice(5)})`);
  assert(near(P.siteRate(S.o[0], [0.3, 0.5], 0.2, 2), 0.5 + 0.05 + (1 / 3 - 0.25) * 0.6 * 0.49) && P.siteRate(S.o[0], undefined, null, 1) === null, 'Prognose je Standort: Land + Niveau + Abweichung von jetzt'); }

// Strecken
const line = [50, 8, 50, 8 + 200 / (111.2 * Math.cos(50 * Math.PI / 180))], RT = { id: 'a-b', von: 'A', nach: 'B', km: 200, min: 120, bab: ['A1'], linie: line };
{ const S = [site(20, 8, { known: 8, busy: 4 }), site(120, 4), site(150, 2), [50.1, 9, 'fern', 0, '06', 9, 0, 300, 0, 0, 0, null]], h = P.alongLine(P.measured(line, 200), S);
  assert(h.map(x => x.i).join() === '0,1,2' && near(h[1].km, 120, 0.2), 'nur Standorte an der Strecke, nach Kilometer');
  const c = P.corridor(RT, S); assert(near(c.luecke[0], 20, 0.2) && near(c.luecke[1], 120, 0.2) && c.punkte === 14 && c.abschnitte.length === 4 && c.abschnitte[0].slice(2, 6).join() === '1,8,8,4' && c.abschnitte[1][3] === 0, `Lücke ${c.luecke}, Abschnitte à 50 km`); }

// Ladestopps
{ const S = [site(40, 4), site(90, 8), site(100, 8), site(150, 8)], h = P.alongLine(P.measured(line, 200), S), rate = (v) => (s) => (s[2] === 'S90' ? v : 0.1), o = { range: 200, start: 80 };
  const t = P.planStops(RT, h, S, o, rate(0.1)); assert(t && t.stops.length === 1 && t.soc === 10 && t.stops[0].soc >= 10 && t.stops[0].to <= 80 && t.total > 120, `ein Stopp, Ankunft mit ${t?.soc} %, ${t?.total} Min.`);
  assert(P.planStops(RT, h, S, { range: 400, start: 100 }, rate(0)).stops.length === 0, 'reicht der Akku, kein Stopp');
  assert(P.planStops(RT, h.slice(0, 1), S, { range: 120, start: 80 }, rate(0)) === null, 'zu große Lücke: kein Plan statt eines falschen');
  const only = [S[1], S[2]], ho = P.alongLine(P.measured(line, 200), only); assert(P.planStops(RT, ho, only, o, rate(0.97)).stops[0].i === 1 && P.planStops(RT, ho, only, o, rate(0.97)).stops.length === 1, 'voraussichtlich voller Standort wird gemieden');
  const weak = [site(95, 8, { kw: 50 }), site(100, 8)], hw = P.alongLine(P.measured(line, 200), weak); assert(P.planStops(RT, hw, weak, o, rate(0.1)).stops[0].i === 1, 'schneller Lader vor langsamem'); }

// Ausbau
{ const g = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`0${i}`, ['O' + i, 10000]])), st = Object.fromEntries(Object.keys(g).map(a => [a, [10, 0, 4]])); st['00'] = [2, 0, 4];
  const prof = { g: { '01': { hpc: Array(168).fill([0.8, 2]) } } }, N = P.needs(g, st, prof), r = Object.fromEntries(N.g.map(x => [x[0], x])), C = P.NEED;
  assert(r['00'][C.fAc] === 8 && r['00'][C.fHpc] === 0 && r['01'][C.fHpc] === 4 && r['01'][C.pHpc] === 0.8 && r['02'].slice(C.fAc).join() === '0,0,0', 'Bedarf aus Versorgung (AC) und aus Auslastung (HPC)');
  assert(P.peakOf([[0.9, 1]]) === null && P.peakOf(undefined) === null, 'Spitzenstunde erst ab zwei Messungen'); }

// Register der Bundesnetzagentur
{ const gem = JSON.parse(readFileSync(new URL('../data/gemeinden-ew.json', import.meta.url), 'utf8')).g, find = R.communeFinder(gem);
  assert(Object.keys(gem).length > 10900 && find('Stuttgart', 48.78, 9.18) === '08111000' && find('Hamburg', 53.46, 9.98) === '02000000' && find('Hirschberg', 49.5, 8.65) === '08226107' && find('Gibtsnicht', 48.52, 9.05) === '08416041', 'Gemeinde aus Ort und Lage');
  const csv = '\ufeffBetreiber;Anzeigename (Karte);Inbetriebnahmedatum;Straße;Hausnummer;Ort;Breitengrad;Längengrad;Steckertypen1;Nennleistung Stecker1;Steckertypen2;Nennleistung Stecker2\r\n"A; B";Marke;01.05.2026;Weg;1;Stuttgart;48,78;9,18;"AC Typ 2 Steckdose; AC Schuko";22;DC Fahrzeugkupplung Typ Combo 2 (CCS);300\r\nC;Marke;02.05.2026;Weg;1;Stuttgart;48,78;9,18;AC Typ 2 Steckdose;22;;\r\n';
  const q = R.registerSites(I.csvRows(csv, ';'), find); assert(q.sites.length === 1 && q.sites[0].slice(2).join() === 'Weg 1,Marke,08111000,2,0,1,300' && q.zubau['2026-05'].join() === '2,0,1', `Register: ${q.sites[0]}`);
  assert(R.stockOf(q.sites)['08111000'].join() === '2,0,1' && R.growth({ '2026-05': [2, 0, 1], '2025-05': [1, 0, 0] }, '2026-12', [100, 10, 20]).in12.join() === '102,10,21', 'Bestand und Ausblick auf 12 Monate'); }

// Frankreich
{ const now = Date.UTC(2026, 11, 28, 12), st = [{ id_pdc_itinerance: 'FR*A*1', id_station_itinerance: 'S', nom_station: 'Gare', nom_enseigne: 'Izivia', code_insee_commune: '75112', puissance_nominale: '300', prise_type_combo_ccs: 'true', consolidated_longitude: '2.37', consolidated_latitude: '48.84' }];
  st.push({ ...st[0], id_pdc_itinerance: 'FRA2', prise_type_combo_ccs: 'false', puissance_nominale: '22000' }, { ...st[0], id_pdc_itinerance: 'FRA3' }, { ...st[0] });
  const dy = [{ id_pdc_itinerance: 'FRA1', etat_pdc: 'en_service', occupation_pdc: 'occupe', horodatage: '2026-12-28 11:00:00+00:00' }, { id_pdc_itinerance: 'FR*A*2', etat_pdc: 'en_service', occupation_pdc: 'occupe', horodatage: '2026-12-20 11:00:00+00:00' }], E = I.irveEntries(dy, now);
  const S = I.irveStamm(st, new Set(E.map(e => e.ref))), T = tally(S, E), B = sitesByLand(S, E);
  assert(T.g['75056'].hpc.join() === '1,1,0,0' && T.g['75056'].ac.join() === '1,0,0,1' && S.register.length === 1 && S.register[0].slice(5).join() === '1,0,2,300', 'Paris: Ladepunkte mit Echtzeit zählen, alte „belegt“-Meldung gilt als unbekannt, Register kennt alle');
  assert(B['75'].o.length === 1 && B['75'].ids.length === 1 && I.communeOf('2a004') === '2A004' && I.communeOf('1001') === '01001' && I.communeOf('') === null, 'Standorte je Département, Gemeindeschlüssel'); }
{ const f = I.communeByPlace({ '84007': ['Avignon', 90000, 0, 43.94, 4.83], '84092': ['Le Pontet', 17000, 0, 43.964, 4.861], '13066': ['Noves', 6000, 0, 43.87, 4.9] });
  assert(f('139, Avenue Pierre Sémard 84130 LE PONTET', 43.945, 4.84) === '84092' && f('Parking', 43.945, 4.84) === '84007' && f('x', 50, 1) === null, 'Frankreich: Gemeinde aus Adresse und Lage'); }
{ const c = checkForecast({ sum: { 1: [500, 50, 20] }, pend: [] }, { a: { ac: [10, 1, 0, 0] } }, { a: { ac: Array(12).fill(0.1) } }, mo); assert(c.v === CHECK.v && c.sum[1][0] === 0 && c.pend.length === 3, 'Vergleiche der alten Rechnung zählen nicht mehr mit'); }
{ const J = JSON.parse(readFileSync(new URL('../data/laderouten.json', import.meta.url), 'utf8')); assert(J.routen.length >= 40 && J.routen.every(r => r.linie.length % 2 === 0 && r.km > 50 && Math.abs(P.measured(r.linie).at(-1)[2] / r.km - 1) < 0.06), `${J.routen.length} Strecken, Linie passt zur Länge`); }

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
