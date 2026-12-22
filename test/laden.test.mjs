// Ladepunkte (22.12.2026, lib/pulse-laden.js): Regionalschlüssel → AGS, Leistungsklassen, Stamm, Lage, Profil je Wochenstunde, Prognose
import * as LD from '../lib/pulse-laden.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const TZ = 'Europe/Berlin';

assert(LD.agsOfArs('081110000000') === '08111000' && LD.agsOfArs('059780024024') === '05978024', 'AGS aus Regionalschlüssel (Stuttgart, Lünen)');
assert(LD.agsOfArs('0811') === null && LD.agsOfArs(null) === null, 'kaputter Schlüssel → null');

const ac = { connectors: [{ power_type: 'AC_3_PHASE', max_electric_power: 22000 }] };
const dc = { connectors: [{ power_type: 'DC', max_electric_power: 50000 }, { power_type: 'AC_3_PHASE', max_electric_power: 43000 }] };
const hpc = { connectors: [{ power_type: 'DC', max_electric_power: 300000 }] };
assert(LD.classOf(ac) === 'ac' && LD.classOf(dc) === 'dc' && LD.classOf(hpc) === 'hpc' && LD.classOf({}) === 'ac', 'Klassen AC, DC, HPC (ab 150 kW)');

const src = LD.openRealtime([{ uid: 'a', realtime_status: 'ACTIVE', attribution_license: 'cc-zero' }, { uid: 'b', realtime_status: 'ACTIVE', attribution_license: null },
  { uid: 'c', realtime_status: 'DISABLED', attribution_license: 'cc-by/4.0' }, { uid: 'd', realtime_status: 'ACTIVE', attribution_license: 'cc-by/4.0', attribution_contributor: 'EnBW AG' }]);
assert(src.map(s => s.uid).join() === 'a,d' && src[1].by === 'EnBW AG', 'nur Echtzeit-Quellen mit offener Lizenz');

const loc = (ars, evses) => ({ official_region_code: ars, evses });
let stamm = LD.addLocations(null, [
  loc('081110000000', [{ uid: 1, ...ac }, { uid: 2, ...ac }, { uid: 3, ...ac }, { uid: 4, ...ac }, { uid: 5, ...ac }, { uid: 6, ...hpc }]),
  loc('081150003003', [{ uid: 7, ...dc }]),
  loc('', [{ uid: 8, ...ac }]),
]);
assert(Object.keys(stamm.evse).length === 7 && stamm.evse['#7'].join() === '08115003,dc', 'Stamm: Ladepunkte mit Gemeinde und Klasse, ohne Schlüssel nicht');
stamm = LD.addLocations(stamm, [loc('081110000000', [{ uid: 5, presence: 'REMOVED', ...ac }])]);
assert(!stamm.evse['#5'] && Object.keys(stamm.evse).length === 6, 'entfernter Ladepunkt fällt heraus');
const dup = LD.addLocations(null, [loc('081110000000', [{ uid: 10, evse_id: 'DE*EBW*E1*1', ...hpc }]), loc('081110000000', [{ uid: 11, evse_id: 'DEEBWE11', ...hpc }])]);
assert(Object.keys(dup.evse).join() === 'DEEBWE11', 'dieselbe EVSE-ID aus zwei Quellen einmal (Sternchen und Groß/klein egal)');
const S = LD.stock(stamm);
assert(S['08111000'].ac === 4 && S['08111000'].hpc === 1 && S['08115003'].dc === 1, 'Bestand je Gemeinde und Klasse');

const T = LD.tally(stamm, [{ uid: 1, status: 'CHARGING' }, { uid: 2, status: 'OUTOFORDER' }, { uid: 1, status: 'CHARGING' }, { uid: 99, status: 'CHARGING' }, { uid: 6, status: 'BLOCKED' }, { uid: 3, status: 'UNKNOWN' }]);
assert(T['08111000'].ac.join() === '4,1,1,1' && T['08111000'].hpc.join() === '1,1,0,0', 'Lage: belegt, gestört, unbekannt; doppelte und fremde zählen nicht');
assert(LD.rate(T['08111000'].ac) === null, 'Quote erst ab 4 betriebsbereiten Ladepunkten');
assert(Math.abs(LD.rate([12, 3, 2, 2]) - 3 / 8) < 1e-9, 'Quote = belegt ÷ (Bestand − gestört − unbekannt)');
assert(LD.summary(T).ac.join() === '4,1,1,1' && LD.summary(T).hpc.join() === '1,1,0,0', 'Summen über alle Gemeinden');
assert(LD.LADEN.statuses.join() === 'CHARGING,BLOCKED,RESERVED,OUTOFORDER,INOPERATIVE,UNKNOWN', 'abgefragt wird alles außer frei');

// Wochenstunde in Ortszeit: Montag 21.12.2026 10:30 Berlin = 09:30 UTC → Stunde 10
const mon10 = Date.UTC(2026, 11, 21, 9, 30);
assert(LD.hourOfWeek(mon10, TZ) === 10 && LD.hourOfWeek(Date.UTC(2026, 11, 27, 22, 30), TZ) === 167, 'Wochenstunde in Ortszeit (Mo 10 Uhr = 10, So 23:30 = 167)');

const big = { x: { ac: /** @type {[number, number, number, number]} */ ([20, 5, 0, 0]) } };
let P = LD.updateProfile(null, big, mon10, TZ);
assert(P.g.x.ac[10].join() === '0.25,1', 'erste Messung der Wochenstunde');
const P1 = LD.updateProfile(P, { x: { ac: [20, 15, 0, 0] } }, mon10 + 10 * 60e3, TZ);
assert(P1.g.x.ac[10].join() === '0.25,1', 'höchstens eine Messung je Stunde');
P = LD.updateProfile(P, { x: { ac: [20, 15, 0, 0] } }, mon10 + 7 * 864e5, TZ);
assert(P.g.x.ac[10].join() === '0.5,2', 'zweite Messung: Mittelwert');
P = LD.updateProfile(P, { x: { ac: [20, 15, 0, 0] } }, mon10 + 14 * 864e5, TZ);
assert(Math.abs(P.g.x.ac[10][0] - 0.583) < 1e-9 && P.g.x.ac[10][1] === 3, 'dann gleitend (Gewicht max(alpha, 1/n))');

// Prognose um Mo 9:30: Profil der Stunden 9–11 belastbar, aktuelle Quote liegt 0,2 über dem Profil der Stunde 9
const arr = new Array(168).fill(null); arr[9] = [0.3, 5]; arr[10] = [0.3, 5]; arr[11] = [0.4, 5]; arr[12] = [0.5, 1];
const F = LD.forecast({ g: { x: { ac: arr } } }, 'x', 'ac', Date.UTC(2026, 11, 21, 8, 30), TZ, 0.5, 3), near = (a, b) => Math.abs(a - b) < 1e-9;
assert(near(F[0].rate, 0.4) && near(F[1].rate, 0.45) && F[0].at === Date.UTC(2026, 11, 21, 9), 'Prognose: Profil plus abklingende Abweichung, ab der nächsten vollen Stunde');
assert(F[2].rate === null && F[2].n === 1, 'zu wenige Messungen → keine Prognose');
assert(LD.forecast(null, 'x', 'ac', mon10, TZ, 0.5, 2).every(f => f.rate === null), 'ohne Profil keine Prognose');

// Phase „laden“ gegen einen nachgestellten Dienst: Stamm seitenweise, Lage, Datei, höchstens ein Versuch je Stunde, 429 mit zweitem Versuch
{
  const http = await import('node:http'), { mkdtemp, readFile, rm } = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  let n429 = 1, hits = 0;
  const L = [loc('081110000000', [{ uid: 1, evse_id: 'DE*A*1', ...ac }, { uid: 2, evse_id: 'DE*A*2', ...ac }, { uid: 3, evse_id: 'DE*A*3', ...ac }, { uid: 4, evse_id: 'DE*A*4', ...ac }, { uid: 5, evse_id: 'DE*A*5', ...ac }]),
    loc('081110000000', [{ uid: 6, evse_id: 'DE*A*6', ...hpc }])];
  const srv = http.createServer((req, res) => {
    hits++; const u = new URL(req.url, 'http://x'), off = +(u.searchParams.get('offset') || 0), lim = +(u.searchParams.get('limit') || 1000);
    if (u.pathname.endsWith('/sources')) { if (n429-- > 0) { res.writeHead(429); res.end('{}'); return; } res.end(JSON.stringify({ items: [{ uid: 'datex2_x', name: 'X', realtime_status: 'ACTIVE', attribution_license: 'cc-by/4.0', attribution_contributor: 'X AG' }, { uid: 'y', name: 'Y', realtime_status: 'ACTIVE', attribution_license: null }] })); return; }
    if (u.pathname.endsWith('/locations')) { const items = L.slice(off, off + 1); res.end(JSON.stringify({ items, total_count: L.length, next_path: off + 1 < L.length ? 'x' : null })); return; }
    if (u.pathname.endsWith('/evses')) { const all = [{ uid: 1, evse_id: 'DE*A*1', status: 'CHARGING' }, { uid: 2, evse_id: 'DE*A*2', status: 'CHARGING' }, { uid: 6, evse_id: 'DE*A*6', status: 'OUTOFORDER' }]; res.end(JSON.stringify({ items: all.slice(off, off + lim), total_count: all.length, next_path: null })); return; }
    res.writeHead(404); res.end('{}');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', () => r(null)));
  const port = /** @type {any} */ (srv.address()).port, DATA = await mkdtemp(path.join(os.tmpdir(), 'laden-'));
  process.env.LADEN_URL = `http://127.0.0.1:${port}/v1/`; process.env.LADEN_PAUSE_MS = '0'; process.env.LADEN_RETRY_MS = '60';
  const { run } = await import('../scripts/collect/32-laden.mjs'), logs = [], now = Date.UTC(2026, 11, 21, 9, 30);
  const ctx = { DATA, now, log: (/** @type {any[]} */ ...a) => logs.push(a.join(' ')), UA: 'test' };
  await run(ctx);
  const out = JSON.parse(await readFile(path.join(DATA, 'laden/lage.json'), 'utf8'));
  assert(out.schemaVersion === '1.0' && out.stamm.ladepunkte === 6 && out.stamm.quellenFertig === 1 && out.quellen.map(q => q.uid).join() === 'datex2_x', `Phase: Stamm aus zwei Seiten, nur offene Quelle (${logs.join(' | ')})`);
  assert(out.g['08111000'].ac.join() === '5,2,0,0' && out.g['08111000'].hpc.join() === '1,0,1,0', 'Phase: Lage je Klasse');
  const h0 = hits; await run({ ...ctx, now: now + 30 * 60e3 });
  assert(hits === h0, 'Phase: höchstens ein Versuch je Stunde');
  await run({ ...ctx, now: now + 61 * 60e3 }); assert(hits > h0, 'Phase: nach einer Stunde wieder');
  srv.close(); await rm(DATA, { recursive: true, force: true });
}

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
