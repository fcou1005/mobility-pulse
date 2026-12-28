// Tankstellen in Frankreich: Strom lesen, Tagesveränderung, Preisprognose (28.12.2026)
import * as T from '../lib/pulse-tanken.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const near = (a, b, t = 1e-4) => Math.abs(a - b) <= t, now = Date.UTC(2026, 11, 28, 12), at = '2026-12-28T09:00:00+00:00';
const raw = (id, p, o = {}) => ({ id, latitude: '4885000', longitude: '235000', ville: 'Paris', cp: '75012', code_departement: '75', pop: 'R', adresse: 'Rue', gazole_prix: p, gazole_maj: at, ...o });
{ const S = T.stations([raw(1, 1.6), raw(2, 1.7, { gazole_maj: '2026-11-01T00:00:00+00:00' }), raw(3, 1.8, { gazole_rupture_type: 'temporaire' }), raw(4, 1.6, { latitude: '0' }), raw(5, 16)], now);
  assert(S.map(s => s.id).join() === '1,3' && S[1].aus[0] === 'gazole' && S[0].p.gazole[0] === 1.6, 'alte und unmögliche Preise fallen weg, leere Säulen bleiben als leer');
  const B = T.byDep(S)['75']; assert(B[0][T.PUMP.p][0] === 1.6 && B[1][T.PUMP.p][0] === -1 && B[0][T.PUMP.p][1] === 0, 'je Département mit Preis, leer, führt er nicht');
  assert(T.priceSummary(S).gazole.leer === 1 && !T.priceSummary(S).e85, 'Überblick nur für Sorten mit Preis'); }
{ const mk = (p, extra = []) => T.stations([...Array.from({ length: 60 }, (_, i) => raw(i, p)), ...extra], now);
  let v = T.advance(null, mk(1.6), '2026-12-26'); assert(v.d.gazole.join() === '0', 'erster Tag ohne Vergleich');
  v = T.advance(v, mk(1.62), '2026-12-27'); v = T.advance(v, mk(1.63, [raw(99, 2.9)]), '2026-12-27'); assert(near(v.d.gazole[1], 0.03) && v.tage.length === 2, 'laufender Tag gegen den letzten Stand von gestern; neue Stationen verzerren nicht');
  v = T.advance(v, mk(1.63), '2026-12-28'); assert(near(v.d.gazole[2], 0) && v.tage.at(-1) === '2026-12-28', 'neuer Tag beginnt beim letzten Stand'); }
{ const up = T.outlookPrice(Array(20).fill(0.01)); assert(up.length === 14 && near(up[0], 0.0085) && up[13] > up[6] && up[13] < 0.01 * 0.85 / 0.15 && T.advice(up) === 'jetzt' && T.advice(up.map(x => -x)) === 'warten' && T.advice([0, 0, 0]) === 'egal', 'Bewegung setzt sich gedämpft fort, daraus der Rat');
  assert(T.outlookPrice([]).every(x => x === 0), 'ohne Verlauf bleibt der Preis'); }
{ const d = []; let m = 0; for (let i = 0; i < 260; i++) { m = 0.85 * m + 0.004 * Math.sin(i * 2.3) * (i % 7 === 0 ? 3 : 1); d.push(m); } const h = T.hindcast(d); assert(h[1].n > 150 && h[1].mae < h[1].naiv && h[1].p80 >= h[1].mae, `Rückblick: ${h[1].mae} gegen ${h[1].naiv}`); }
console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
