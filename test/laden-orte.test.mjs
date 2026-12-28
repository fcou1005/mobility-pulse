// Ladestationen: Standorte mit Stand jetzt und Prognose aus dem deutschen Tagesverlauf (lib/pulse-laden-orte.js), 28.12.2026
import * as LD from '../lib/pulse-laden.js';
import * as LO from '../lib/pulse-laden-orte.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const near = (a, b, t = 0.002) => a != null && Math.abs(a - b) <= t, H = 3600e3, TZ = 'Europe/Berlin';
const mo = Date.UTC(2026, 11, 7, 9), sa = Date.UTC(2026, 11, 12, 9); // Mo. 7.12. und Sa. 12.12.2026, 10 Uhr Ortszeit
const empty = () => new Array(168).fill(null);

// deutscher Verlauf: eigene Wochenstunde ab 2 Messungen, sonst gleiche Uhrzeit an Tagen gleicher Art
{ const de = empty(); de[10] = [0.2, 1]; de[24 + 10] = [0.4, 1]; de[5 * 24 + 10] = [0.1, 1]; const p = { g: { DE: { hpc: de } } };
  assert(near(LO.nationalAt(p, 'hpc', mo, TZ), 0.3) && near(LO.nationalAt(p, 'hpc', mo + 48 * H, TZ), 0.3), 'Werktag: Mittel der Werktage, auch ohne eigenen Mittwoch');
  assert(near(LO.nationalAt(p, 'hpc', sa + 24 * H, TZ), 0.1), 'Sonntag nimmt den Samstag, nicht den Werktag');
  de[10] = [0.25, 2]; assert(near(LO.nationalAt(p, 'hpc', mo, TZ), 0.25), 'ab zwei Messungen zählt die Wochenstunde selbst');
  assert(LO.nationalAt(p, 'hpc', mo + H, TZ) === null && LO.nationalAt({}, 'hpc', mo, TZ) === null, 'ohne Messung null'); }

// Ausblick: Verlauf + Niveau + abklingende Abweichung
{ const de = empty().map((_, i) => [i % 24 >= 12 ? 0.4 : 0.2, 3]), city = de.map(x => [x[0] + 0.1, 1]), p = { g: { DE: { ac: de }, '08111000': { ac: city } } };
  const o = LO.offsetOf(p, '08111000', 'ac'); assert(near(o, 0.1 * 168 / 174) && LO.offsetOf(p, '01001000', 'ac') === null, `Niveau der Stadt ${o?.toFixed(3)}`);
  const f = LO.outlook(p, '08111000', 'hpc', mo, TZ, null, 6); assert(f.every(v => v === null), 'Klasse ohne Verlauf: keine Zahl');
  const mix = (m, now, i, c = 'ac') => { const k = LO.ORTE.keep[c] ** i; return (1 - k) * m + k * now; }; // „wie jetzt“ verliert von Stunde zu Stunde an Gewicht
  const u = LO.outlook(p, '08111000', 'ac', mo, TZ, 0.2 + o, 6); assert(u.length === 6 && near(u[0], 0.2 + o) && near(u[1], mix(0.4 + o, 0.2 + o, 2)) && near(u[5], mix(0.4 + o, 0.2 + o, 6)), `folgt dem Tagesverlauf: ${u}`);
  const g = LO.outlook(p, '08111000', 'ac', mo, TZ, 0.2 + o + 0.3, 6); assert(near(g[0], mix(0.2 + o + 0.24, 0.5 + o, 1)) && near(g[5], mix(0.4 + o + 0.3 * 0.8 ** 6, 0.5 + o, 6)), 'Abweichung von jetzt klingt ab');
  assert(Math.abs(g[0] - (0.5 + o)) < 0.02 && g[5] < g[1], 'eine Stunde voraus nah an jetzt (28.12.2026: sonst schlechter als „wie jetzt“)');
  const x = LO.outlook(p, '01001000', 'ac', mo, TZ, 0.4, 3); assert(near(x[0], mix(0.2 + 0.1 + 0.08, 0.4, 1)) && x.every(v => v >= 0 && v <= 1), 'Gemeinde ohne Profil: halbe Abweichung gilt als Niveau');
  const raw = [0.2, 0.4, 0.4]; assert(LO.outlookFrom(raw, 0.2, 0.4, 'ac').every((v, i) => near(v, x[i])), 'im Browser dasselbe aus dem deutschen Ausblick');
  assert(LO.outlook({ g: {} }, '01001000', 'ac', mo, TZ, 0.4, 2).join() === ',', 'ohne deutschen Verlauf keine Zahl');
  const own = { g: { DE: { ac: de }, a: { ac: de.map(() => [0.9, 8]) } } }; assert(LO.outlook(own, 'a', 'ac', mo, TZ, 0.9, 1)[0] > 0.85, 'viele eigene Messungen setzen sich durch');
  const L = { sum: { ac: [100, 20, 0, 0] }, g: { a: { ac: [10, 4, 0, 0] }, b: { ac: [2, 1, 0, 0] }, c: { ac: [10, 1, 0, 0] } }, prog: { DE: { ac: [0.2, 0.4, 0.4] }, c: { ac: [0.11] } } };
  assert(LO.outlookOf(L, 'a', 'ac').every((v, i) => near(v, x[i])) && LO.outlookOf(L, 'b', 'ac') === undefined && LO.outlookOf(L, 'c', 'ac')[0] === 0.11 && LO.outlookOf(L, 'zz', 'ac') === undefined, 'outlookOf: eigene Prognose, sonst abgeleitet, zu kleine Orte keine'); }

// Anlauf: deutscher Verlauf aus vorhandenen Gemeinde-Profilen
{ const g = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`a${i}`, { ac: empty().map((_, h) => (h === 3 ? [i < 5 ? 0.6 : 0.1, 1] : null)) }])), s = LO.seedNational({ g });
  assert(near(s.g.DE.ac[3][0], 0.2) && s.g.DE.ac[4] === null && LO.seedNational(s) === s && !LO.seedNational({ g: { a: g.a0 } }).g.DE, 'seedNational: Mittel ab 20 Gemeinden, nur einmal'); }

// Standorte
const loc = (id, o = {}) => ({ source: 'q', original_id: id, address: 'Hauptstraße  1', city: 'Stuttgart', official_region_code: '081110000000', coordinates: { lat: 48.775846, lon: 9.182932 }, operator: { name: 'EnBW' }, evses: [], ...o });
const ev = (id, dc = 0) => ({ evse_id: `DE*A*${id}`, original_uid: `o${id}`, presence: 'PRESENT', connectors: [{ power_type: dc ? 'DC' : 'AC_3_PHASE', max_electric_power: dc || 22000 }] });
const L = [loc('S1', { evses: [ev(1), ev(2), ev(3, 300000)] }), loc('S2', { address: '', name: 'Parkhaus', operator: { name: 'ENBW' }, evses: [ev(4, 50000)] }), loc('S3', { official_region_code: '091620000000', city: 'München', operator: null, owner: { name: 'SWM' }, evses: [ev(5)] }), loc('S4', { coordinates: null, evses: [ev(6)] })];
const st = { ...LD.addLocations(null, L), ...LO.addSites(null, L) };
assert(Object.keys(st.s).length === 3 && st.o.DEA1 === LO.siteId(L[0]) && !st.o.DEA6, 'Standorte mit Koordinate, Ladepunkt zeigt auf seinen Standort');
const E = [['S1', 'o1', 'CHARGING'], ['S1', 'o2', 'AVAILABLE'], ['S1', 'o3', 'OUTOFORDER'], ['S2', 'o4', 'CHARGING'], ['S3', 'DE*A*5', 'REMOVED']].map(([site, ref, status]) => ({ site, ref, status }));
const B = LO.sitesByLand(st, E), S1 = B['08'].o.find(r => r[LO.SITE.name] === 'Hauptstraße 1'), S2 = B['08'].o.find(r => r[LO.SITE.name] === 'Parkhaus');
assert(B['08'].op.length === 1 && S1[3] === S2[3] && !B['09'], 'je Bundesland, Betreiber ohne Unterschied in der Schreibweise, abgebaute Ladepunkte weg');
assert(S1.slice(4).join() === '08111000,2,1,0,0,1,0,1,0' && S2.slice(4).join() === '08111000,0,0,1,1,0,0,0,0', `Stand je Standort (${S1.slice(4)} / ${S2.slice(4)})`);
const n1 = LO.siteNow(S1), n2 = LO.siteNow(S2); assert(n1.n === 3 && n1.free === 1 && n1.state === 'free' && n1.cls === 'hpc' && n2.state === 'full', 'frei, voll und größte Klasse');
assert(LO.siteNow([0, 0, '', 0, 'x', 1, 0, 0, 0, 0, 0, 0, 1]).state === 'unknown' && LO.siteNow([0, 0, '', 0, 'x', 1, 0, 0, 0, 0, 0, 1, 0]).state === 'broken', 'ohne Meldung unbekannt, alles gestört');
assert(LO.sitesByLand(st, [])['08'].o.every(r => LO.siteNow(r).state === 'unknown'), 'ohne Status gilt nichts als frei');
const O = LO.byOperator(B['08'].o, B['08'].op)[0]; assert(O.sites === 2 && O.n === 4 && O.busy === 2 && O.broken === 1, 'Betreiber-Summen');
assert(JSON.stringify(LO.operatorsAll({ '08': B['08'], '09': { op: ['enbw', 'X'], o: [[1, 1, 'a', 0, '09', 2, 1, 0, 0, 0, 0, 0, 0], [1, 1, 'b', 1, '09', 1, 0, 0, 0, 0, 0, 0, 0]] } })) === JSON.stringify([['EnBW', 3, 6, 3, 1, 0, 1], ['X', 1, 1, 0, 0, 0, 0]]), 'Betreiber über Bundesländer zusammengezählt');
const P = LO.places(st); assert(P['08111000'][0] === 'Stuttgart' && near(P['08111000'][1], 48.7758) && P['09162000'][0] === 'München', 'Ortsname und Mittelpunkt je Gemeinde');
const up = LO.addSites(st, [loc('S1', { evses: [{ ...ev(1), presence: 'REMOVED' }] })]); assert(!up.o.DEA1 && up.o.DEA2, 'entfernter Ladepunkt fällt heraus, die anderen bleiben');

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
