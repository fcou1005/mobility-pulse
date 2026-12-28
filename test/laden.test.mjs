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

// Status aus dem DATEX-Sammelabruf (24.12.2026): je Ladepunkt Standort-Kennung, Ladepunkt-Kennung, Status
const dx = (/** @type {Array<[string, string, string]>} */ rows) => ({ payload: { aegiEnergyInfrastructureStatusPublication: { energyInfrastructureSiteStatus: rows.map(([site, ref, value]) => (
  { reference: { idG: site }, energyInfrastructureStationStatus: [{ refillPointStatus: [{ aegiRefillPointStatus: { reference: { idG: ref }, status: { value } } }] }] })) } } });
const E = LD.statusEntries(dx([['s', 'a', 'outOfOrder'], ['s', 'b', 'charging']]));
assert(E.length === 2 && E[0].site === 's' && E[0].ref === 'a' && E[0].status === 'OUTOFORDER' && E[1].status === 'CHARGING', 'DATEX: Einträge mit Kennungen, Status großgeschrieben');
assert(LD.statusEntries({}) === null && LD.statusEntries(null) === null, 'fremde Antwort → null');

const at = (/** @type {string} */ ars, /** @type {string} */ site, /** @type {any[]} */ evses) => ({ official_region_code: ars, original_id: site, evses, city: 'Ort', address: `Weg ${site}`, coordinates: { lat: 48.7, lon: 9.1 } });
const m = LD.addLocations(null, [at('081110000000', 'siteA', [{ uid: 1, original_uid: 'x1', evse_id: 'DE*A*1', ...ac }, { uid: 2, original_uid: 'x2', ...ac }, { uid: 3, original_uid: 'DE*A*3', evse_id: 'DE*A*3', ...ac },
  { uid: 4, original_uid: 'x4', ...ac }, { uid: 5, original_uid: 'x5', ...ac }, { uid: 6, original_uid: 'x6', ...hpc }, { uid: 7, original_uid: 'x7', ...ac }, { uid: 8, original_uid: 'x8', ...ac }])]);
const st1 = (/** @type {string} */ site, /** @type {string} */ ref, /** @type {string} */ status) => ({ site, ref, status });
const T = LD.tally(m, [st1('siteA', 'x1', 'CHARGING'), st1('siteA', 'x2', 'OUTOFORDER'), st1('siteA', 'x1', 'CHARGING'), st1('siteB', 'x4', 'CHARGING'), st1('siteA', 'fremd', 'CHARGING'),
  st1('siteA', 'x6', 'BLOCKED'), st1('siteA', 'DE*A*3', 'UNKNOWN'), st1('siteA', 'x4', 'AVAILABLE'), st1('siteA', 'x7', 'REMOVED'), st1('siteA', 'x8', 'PLANNED')]);
assert(T.g['08111000'].ac.join() === '5,1,1,1' && T.g['08111000'].hpc.join() === '1,1,0,0', `Lage: über Standort und Ladepunkt zugeordnet, doppelte und fremde nicht, entfernte und geplante nicht im Bestand (${JSON.stringify(T.g)})`);
assert(T.matched === 7 && T.total === 10, `verschiedene zugeordnete Ladepunkte und Einträge gesamt (${T.matched}/${T.total})`);
assert(LD.rate(T.g['08111000'].hpc) === null, 'Quote erst ab 4 betriebsbereiten Ladepunkten');
assert(Math.abs(LD.rate([12, 3, 2, 2]) - 3 / 8) < 1e-9, 'Quote = belegt ÷ (Bestand − gestört − unbekannt)');
assert(LD.summary(T.g).ac.join() === '5,1,1,1' && LD.summary(T.g).hpc.join() === '1,1,0,0', 'Summen über alle Gemeinden');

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

// LD-3 (24.12.2026): Treffer der Prognose – Vorhersage für +1 und +6 Std. merken, beim Erreichen der Stunde mit der Messung vergleichen
{
  const g = (busy) => ({ x: { ac: [20, busy, 0, 0] } }), h0 = Date.UTC(2026, 11, 21, 8, 5);
  const P1 = { x: { ac: [0.5, 0.6, 0.6, 0.6, 0.6, 0.7] } };
  let C = LD.checkForecast(null, g(8), P1, h0);
  assert(C.pend.length === 2 && C.sum['1'].join() === '0,0,0', `zwei Vorhersagen vorgemerkt (+1 und +6 Std.), noch nichts verglichen (${C.pend.length})`);
  C = LD.checkForecast(C, g(12), {}, h0 + 3600e3);
  assert(C.sum['1'][0] === 1 && Math.abs(C.sum['1'][1] - 0.1) < 1e-9 && Math.abs(C.sum['1'][2] - 0.2) < 1e-9, `nach 1 Std.: Prognose 0,5 gegen 0,6 gemessen, „wie jetzt“ 0,4 (${C.sum['1']})`);
  C = LD.checkForecast(C, g(14), {}, h0 + 8 * 3600e3);
  assert(C.pend.length === 0 && C.sum['6'][0] === 0, 'verpasste Stunde: Vormerkung verfällt ohne Wertung');
  assert(LD.checkScore({ sum: { 1: [200, 20, 30], 6: [5, 1, 1] } })['1'].mae === 0.1 && LD.checkScore({ sum: { 1: [200, 20, 30], 6: [5, 1, 1] } })['1'].naiv === 0.15 && !LD.checkScore({ sum: { 6: [5, 1, 1] } })['6'], 'veröffentlicht ab 100 Vergleichen: mittlerer Abstand, daneben „wie jetzt“');
}

// Anzeige: veraltete Lage nicht zeigen, vergangene Prognose-Stunden weglassen
const t0 = Date.UTC(2026, 11, 21, 9, 30), H = 3600e3;
assert(LD.fresh(t0, t0 + 5 * H) && !LD.fresh(t0, t0 + 7 * H) && !LD.fresh(undefined, t0), 'Lage älter als 6 Stunden gilt als veraltet');
const up = LD.upcoming([0.1, 0.2, 0.3, 0.4], t0, t0 + 2 * H, 2);
assert(up.map(u => u.rate).join() === '0.3,0.4' && up[0].at === Date.UTC(2026, 11, 21, 12), 'Prognose ab der nächsten vollen Stunde nach jetzt');
assert(LD.upcoming([0.1, 0.2], t0, t0, 6).map(u => u.at).join() === [Date.UTC(2026, 11, 21, 10), Date.UTC(2026, 11, 21, 11)].join() && LD.upcoming(undefined, t0, t0, 6).length === 0, 'frische Lage: ab der Stunde danach; ohne Prognose leer');

// Phase „laden“ gegen einen nachgestellten Dienst: Stamm seitenweise, Lage mit einem Abruf, höchstens ein Versuch je Stunde, 429 mit
// zweitem Versuch, alter Stamm (v1, ohne Zuordnung) wird neu eingelesen
{
  const http = await import('node:http'), { mkdtemp, readFile, writeFile, mkdir, rm } = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  const { gzipSync, gunzipSync } = await import('node:zlib');
  let n429 = 1, hits = 0, full = true, brokenLoc = false, throttled = 0; const asked = /** @type {string[]} */ ([]), limits = /** @type {number[]} */ ([]);
  const L = [at('081110000000', 'S1', [1, 2, 3, 4, 5].map(i => ({ uid: i, original_uid: `o${i}`, evse_id: `DE*A*${i}`, ...ac }))), at('081110000000', 'S2', [{ uid: 6, original_uid: 'o6', evse_id: 'DE*A*6', ...hpc }])];
  const status = dx([['S1', 'o1', 'charging'], ['S1', 'o2', 'charging'], ['S1', 'o3', 'available'], ['S1', 'o4', 'available'], ['S1', 'o5', 'available'], ['S2', 'o6', 'outOfOrder']]);
  const srv = http.createServer((req, res) => {
    hits++; const u = new URL(req.url, 'http://x'), off = +(u.searchParams.get('offset') || 0); asked.push(u.pathname);
    if (u.pathname.endsWith('/sources')) { if (n429-- > 0) { res.writeHead(429); res.end('{}'); return; } res.end(JSON.stringify({ items: [{ uid: 'datex2_x', name: 'X', realtime_status: 'ACTIVE', attribution_license: 'cc-by/4.0', attribution_contributor: 'X AG' }, { uid: 'y', name: 'Y', realtime_status: 'ACTIVE', attribution_license: null }] })); return; }
    if (u.pathname.endsWith('/locations') && throttled) { throttled++; res.writeHead(429); res.end('{}'); return; }
    if (u.pathname.endsWith('/locations') && brokenLoc) { res.writeHead(500); res.end('{}'); return; }
    if (u.pathname.endsWith('/locations')) { limits.push(+(u.searchParams.get('limit') || 0)); const items = L.slice(off, off + 1); res.end(JSON.stringify({ items, total_count: L.length, next_path: off + 1 < L.length ? 'x' : null })); return; }
    if (u.pathname === '/datex/v3.5/json/realtime' && u.searchParams.get('source_uids') === 'datex2_x') { res.end(JSON.stringify(full ? status : dx([['S1', 'o1', 'charging']]))); return; }
    res.writeHead(404); res.end('{}');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', () => r(null)));
  const port = /** @type {any} */ (srv.address()).port, DATA = await mkdtemp(path.join(os.tmpdir(), 'laden-'));
  process.env.LADEN_URL = `http://127.0.0.1:${port}/v1/`; process.env.LADEN_PAUSE_MS = '0'; process.env.LADEN_RETRY_MS = '60'; process.env.LADEN_BUILD_MS = '1500';
  const { run } = await import('../scripts/collect/32-laden.mjs'), logs = [], now = Date.UTC(2026, 11, 21, 9, 30);
  const ctx = { DATA, now, log: (/** @type {any[]} */ ...a) => logs.push(a.join(' ')), UA: 'test' };
  // alter Stamm: als fertig vermerkt, aber ohne Zuordnung
  await mkdir(path.join(DATA, 'laden'), { recursive: true });
  await writeFile(path.join(DATA, 'laden/stamm.json.gz'), gzipSync(JSON.stringify({ v: 1, evse: { DEA1: ['08111000', 'ac'] }, src: { datex2_x: { offset: 2, done: true, since: null, full: now - 3600e3 } } })));
  await run(ctx);
  const out = JSON.parse(await readFile(path.join(DATA, 'laden/lage.json'), 'utf8'));
  const stm = JSON.parse(gunzipSync(await readFile(path.join(DATA, 'laden/stamm.json.gz'))).toString('utf8'));
  assert(stm.v === 3 && stm.ready === true && asked.filter(p => p.endsWith('/locations')).length === 2, `Phase: alter Stamm wird vollständig neu eingelesen (${logs.join(' | ')})`);
  // 24.12.2026: Seiten zu 1000 brauchten in Actions rund 70 s je Seite und liefen in die Drosselung; wenige große Seiten statt vieler kleiner
  assert(limits.length === 2 && limits.every(n => n >= 5000), `Phase: Stamm in großen Seiten (${limits.join()})`);
  assert(out.schemaVersion === '1.2' && out.stamm.ladepunkte === 6 && out.stamm.quellenFertig === 1 && out.quellen.map(q => q.uid).join() === 'datex2_x', 'Phase: Stamm aus zwei Seiten, nur offene Quelle');
  assert(out.g['08111000'].ac.join() === '5,2,0,0' && out.g['08111000'].hpc.join() === '1,0,1,0', `Phase: Lage je Klasse (${JSON.stringify(out.g)})`);
  assert(asked.filter(p => p.endsWith('/realtime')).length === 1 && !asked.some(p => p.endsWith('/evses')), 'Phase: ein Status-Abruf, kein Blättern');
  // Standorte (28.12.2026): je Bundesland mit Stand jetzt, Gemeindenamen; Koordinaten kommen aus der Standortliste
  const orte = JSON.parse(await readFile(path.join(DATA, 'laden/orte/08.json'), 'utf8')), gem = JSON.parse(await readFile(path.join(DATA, 'laden/gemeinden.json'), 'utf8'));
  assert(orte.schemaVersion === '1.2' && orte.fertig === true && orte.at === now && orte.o.length === 2 && orte.o.map(r => r.slice(4).join()).sort().join(' | ') === '08111000,0,0,0,0,1,0,1,0 | 08111000,5,2,0,0,0,0,0,0' && gem.g['08111000'][0] === 'Ort', `Phase: Standorte je Bundesland (${JSON.stringify(orte.o)})`);
  assert(out.prog.DE === undefined || Array.isArray(out.prog.DE.ac), 'Phase: deutscher Ausblick läuft mit');
  const h0 = hits; await run({ ...ctx, now: now + 30 * 60e3 });
  assert(hits === h0, 'Phase: höchstens ein Versuch je Stunde');
  full = false; await run({ ...ctx, now: now + 61 * 60e3 });
  const out2 = JSON.parse(await readFile(path.join(DATA, 'laden/lage.json'), 'utf8'));
  assert(hits > h0 && out2.at === now && logs.some(l => l.includes('unvollständig')), `Phase: nach einer Stunde wieder; lückenhafter Export wird nicht veröffentlicht (${logs.at(-1)})`);
  // 24.12.2026: solange der Stamm aufgebaut wird (noch keine Lage), nicht erst nach einer Stunde weitermachen
  {
    const D2 = await mkdtemp(path.join(os.tmpdir(), 'laden-')), c2 = { ...ctx, DATA: D2 };
    full = true; brokenLoc = true; await run(c2); const h1 = hits;
    await run({ ...c2, now: now + 10 * 60e3 }); const h2 = hits;
    await run({ ...c2, now: now + 20 * 60e3 }); const h3 = hits;
    brokenLoc = false; await run({ ...c2, now: now + 40 * 60e3 });
    const done = JSON.parse(await readFile(path.join(D2, 'laden/lage.json'), 'utf8'));
    await run({ ...c2, now: now + 60 * 60e3 }); const h4 = hits; await run({ ...c2, now: now + 80 * 60e3 });
    assert(h2 === h1 && h3 > h2 && done.stamm.quellenFertig === 1 && h4 === hits, `Phase: im Aufbau nach 20 Minuten weiter, danach wieder höchstens stündlich (${h1}/${h2}/${h3})`);
    await rm(D2, { recursive: true, force: true });
  }
  // fertiger Stamm der Fassung 2 (ohne Standorte): die Lage bleibt aktuell, auch solange die Standorte noch fehlen
  {
    const D3 = await mkdtemp(path.join(os.tmpdir(), 'laden-')), c3 = { ...ctx, DATA: D3 }, evse = Object.fromEntries([1, 2, 3, 4, 5].map(i => [`DEA${i}`, ['08111000', 'ac', LD.refOf('S1', `o${i}`)]]));
    await mkdir(path.join(D3, 'laden'), { recursive: true }); await writeFile(path.join(D3, 'laden/stamm.json.gz'), gzipSync(JSON.stringify({ v: 2, evse, src: { datex2_x: { offset: 2, done: true, since: null, full: now - 3600e3 } } })));
    brokenLoc = true; await run(c3); const l3 = JSON.parse(await readFile(path.join(D3, 'laden/lage.json'), 'utf8')), v3 = JSON.parse(await readFile(path.join(D3, 'laden/versuch.json'), 'utf8'));
    assert(l3.g['08111000'].ac.join() === '5,2,0,0' && v3.aufbau === true, 'Phase: Umstieg von Fassung 2 ohne Lücke in der Lage, Aufbau geht beim nächsten Lauf weiter');
    // Drosselung (28.12.2026): zwei Ablehnungen, dann Schluss mit dem Stamm; die Lage kommt trotzdem
    brokenLoc = false; throttled = 1; await run({ ...c3, now: now + 18 * 60e3 });
    assert(throttled === 3 && JSON.parse(await readFile(path.join(D3, 'laden/lage.json'), 'utf8')).at === now + 18 * 60e3, `Phase: gedrosselt höchstens zwei Versuche (${throttled - 1}), Lage trotzdem frisch`);
    throttled = 0; await run({ ...c3, now: now + 36 * 60e3 });
    assert(JSON.parse(await readFile(path.join(D3, 'laden/orte/08.json'), 'utf8')).o.length === 2, 'Phase: danach mit Standorten');
    await rm(D3, { recursive: true, force: true });
  }
  srv.close(); await rm(DATA, { recursive: true, force: true });
}

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
