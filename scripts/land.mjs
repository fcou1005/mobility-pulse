#!/usr/bin/env node
// Ein Land außerhalb Deutschlands mit dem vollen Sammler (28.11.2026): node scripts/land.mjs <CC> [--deadline <ms seit 1970>]
// Eigener Datenstand DATA_DIR/laender/<CC>/ (gleiche Dateien wie die Wurzel für Deutschland: latest.json, history/, events/, Prognose …) und eigener
// Verfolgungszustand TRACK_DIR/laender/<CC>/. Vorbereitung je Land: Quellenkatalog (scripts/build-catalog.mjs mit CATALOG_COUNTRY), Gemeindegrenzen
// aus geoBoundaries (lib/pulse-land.js, gepackt im Verfolgungszustand), Feiertage (calendar.json). Danach scripts/collect.mjs mit MP_LAND=<CC>
// (Zeitzone des Landes, lib/pulse-zone.js) und abgeschalteten Quellen, die es nur für Deutschland gibt. Am Ende alte Tagesdateien weg
// (LAND.keepDays) und eine Zusammenfassung als letzte Zeile auf stdout (scripts/collect/31-welt.mjs liest sie).
// Umgebung: DATA_DIR, TRACK_DIR (Wurzeln des deutschen Laufs), LAND_CSV (systems.csv), LAND_GB (geoBoundaries-API; leer = keine Grenzen laden),
// LAND_HOLIDAYS=0 (keine Feiertage laden), LAND_WEATHER (Open-Meteo-Basis; leer = kein Wetter), LAND_NICE (Standard 10).
import { readFile, writeFile, mkdir, readdir, rm, stat, copyFile, rename, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as L from '../lib/pulse-land.js';
import * as W from '../lib/pulse-welt.js';
import * as P from '../lib/pulse-land-pop.js';
import * as SV from '../lib/pulse-schema.js';
import { LAND_ZONES } from '../lib/pulse-zone.js';
import { fetchLimited } from '../lib/pulse-core.js';
import { WORKS_LAND } from '../lib/pulse-works-land.js';
import { FOOTBALL } from '../lib/pulse-sport-land.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const cc = String(process.argv[2] || '').toUpperCase(), di = process.argv.indexOf('--deadline'), deadline = di > 0 ? +process.argv[di + 1] : Date.now() + 600e3;
if (!Object.hasOwn(LAND_ZONES, cc) || cc === 'DE') { console.error(`[land] unbekanntes Land: ${cc}`); process.exit(2); }
const t0 = Date.now(), now = t0, UA = 'mobility-pulse/1.0 (+https://github.com/fcou1005/mobility-pulse)';
const DATA = path.join(path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data')), 'laender', cc);
const TRACK = path.join(path.resolve(process.env.TRACK_DIR || path.join(ROOT, 'track-state')), 'laender', cc);
const log = (/** @type {any[]} */ ...a) => console.error(`[land ${cc}]`, ...a);
const rdJson = async (/** @type {string} */ f) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return null; } };
const put = async (/** @type {string} */ f, /** @type {any} */ v) => { await mkdir(path.dirname(f), { recursive: true }); const tmp = `${f}.tmp`; await writeFile(tmp, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v)); await rename(tmp, f); };
const ageMs = async (/** @type {string} */ f) => { try { return now - (await stat(f)).mtimeMs; } catch { return Infinity; } };
const getJson = async (/** @type {string} */ url, timeout = 60000, max = 50e6) => JSON.parse(await fetchLimited(url, { timeout, max, headers: { 'user-agent': UA, accept: 'application/json' } }));
await mkdir(DATA, { recursive: true }); await mkdir(TRACK, { recursive: true });
const prevLatest = await rdJson(path.join(DATA, 'latest.json'));
const meta = (await rdJson(path.join(DATA, 'land.json'))) || {};
const errors = [];

// 1. Quellenkatalog (alle 6 Stunden neu; fällt ein Verzeichnis aus, hält build-catalog die Quellen aus dem Vorlauf)
const SOURCES = path.join(TRACK, 'sources.json');
const CATALOG_RULES_AT = Date.parse('2026-11-28T19:45:00Z'); // Katalog-Regeln geändert (CityBikes-Doppel): älteren Katalog sofort neu bauen
if (await ageMs(SOURCES) > 6 * 3600e3 || now - (await ageMs(SOURCES)) < CATALOG_RULES_AT) {
  const env = { ...process.env, CATALOG_COUNTRY: cc, CATALOG_OUT: SOURCES, CATALOG_CACHE: path.join(TRACK, 'cache'), CATALOG_PREV: existsSync(SOURCES) ? SOURCES : '', CATALOG_SYSTEMS_CSV: process.env.LAND_CSV || path.join(ROOT, 'data', 'cache', 'systems.csv') };
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-catalog.mjs')], { env, encoding: 'utf8', timeout: 240e3 }); // einmal je Woche mit Probe der Direktfeeds
  if (r.status !== 0) { errors.push(`Katalog: ${(r.stderr || '').trim().split('\n').pop() || r.status}`); log('Katalog fehlgeschlagen', r.stderr?.slice(-400)); }
}
if (!existsSync(SOURCES)) { log('kein Quellenkatalog – Abbruch'); console.log(JSON.stringify({ land: cc, ok: false, error: errors.join('; ') || 'kein Quellenkatalog' })); process.exit(1); }
await copyFile(SOURCES, path.join(DATA, 'sources.json'));

// 2. Feiertage → calendar.json (einmal je Tag; Japan: Kabinettsamt, sonst OpenHolidays, wo das Land dort geführt wird)
const CAL = path.join(DATA, 'calendar.json');
if (process.env.LAND_HOLIDAYS !== '0' && (await ageMs(CAL) > 20 * 3600e3 || !(await rdJson(CAL))?.national)) { // ohne national: Kalender vor den Schulferien (29.11.2026)
  const mid = Date.now(), iso = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10), from = iso(mid - 400 * 86400e3), to = iso(mid + 400 * 86400e3);
  try {
    let days = null, source = '';
    if (cc === 'JP') { days = W.holidaysJapan(await fetchLimited(W.HOLIDAY_SOURCES.jp, { timeout: 30000, max: 2e6, headers: { 'user-agent': UA } })); source = `Cabinet Office Japan (${W.HOLIDAY_SOURCES.jp})`; }
    else if (W.OPENHOLIDAYS.includes(cc)) { days = W.holidaysOpen(await getJson(`${W.HOLIDAY_SOURCES.openholidays}/PublicHolidays?countryIsoCode=${cc}&languageIsoCode=EN&validFrom=${from}&validTo=${to}`, 30000, 5e6)); source = 'OpenHolidays API (ODbL), landesweite Feiertage'; }
    else { const ys = [...new Set([from, to, iso(mid)].map(d => d.slice(0, 4)))].sort(), all = []; for (const y of ys) { const j = await getJson(`${W.HOLIDAY_SOURCES.nager}/api/v3/PublicHolidays/${y}/${cc}`, 30000, 2e6); if (Array.isArray(j)) all.push(...j); }
      days = W.holidaysNager(all, cc); source = `Nager.Date (MIT, ${W.HOLIDAY_SOURCES.nager}), landesweite Feiertage${cc === 'GB' ? ' (England)' : ''}`; } // Länder ohne OpenHolidays (29.11.2026)
    // Schulferien (OpenHolidays, wo geführt): Fehler lassen die Feiertage stehen
    let school = []; if (W.OPENHOLIDAYS.includes(cc)) try { school = W.schoolDaysOpen(await getJson(`${W.HOLIDAY_SOURCES.openholidays}/SchoolHolidays?countryIsoCode=${cc}&languageIsoCode=EN&validFrom=${from}&validTo=${to}`, 30000, 10e6)); if (school.length) source += ', Schulferien (Tag, an dem mindestens die Hälfte der Gebiete Ferien hat)'; } catch (e) { log(`Schulferien: ${/** @type {any} */ (e).message}`); }
    if (days?.length) { await put(CAL, L.calendarDoc(days, { from, to, at: now, source, school })); log(`Feiertage: ${days.length}, Schulferientage: ${school.length}`); }
  } catch (e) { errors.push(`Feiertage: ${/** @type {any} */ (e).message}`); }
}

// 3. Gemeindegrenzen (geoBoundaries gbOpen): alle refreshDays neu, vorzeitig bei vielen Fahrzeugen ohne Gemeinde (höchstens einmal je Tag)
const GRENZEN = path.join(TRACK, 'grenzen.json.gz'), REG = path.join(DATA, 'schluessel.json'), gb = process.env.LAND_GB ?? L.LAND.gbApi;
const tried = meta.boundaries?.triedAt || 0, gAge = await ageMs(GRENZEN), share = L.unassignedShare(prevLatest), pickOld = (meta.boundaries?.pick || 1) < L.LAND.pickVersion || (!!L.LEVEL[/** @type {keyof typeof L.LEVEL} */ (cc)] && !!meta.boundaries?.level && meta.boundaries.level !== L.LEVEL[/** @type {keyof typeof L.LEVEL} */ (cc)])
  || (L.MERGE[/** @type {keyof typeof L.MERGE} */ (cc)]?.v || 0) !== (meta.boundaries?.mergeV || 0); // Großstädte zusammengelegt (lib/pulse-land.js MERGE)
if (gb && (gAge > L.LAND.refreshDays * 86400e3 || (pickOld && existsSync(GRENZEN)) || (share > L.LAND.unassignedRefresh && now - tried > 86400e3 && gAge > 86400e3)) && (!existsSync(GRENZEN) || (pickOld && !meta.boundaries?.error) || now - tried > 6 * 3600e3)) {
  meta.boundaries = { ...(meta.boundaries || {}), triedAt: now };
  try {
    const list = await getJson(`${gb}/${L.ISO3[cc]}/ALL/`, 60000, 5e6), arr = Array.isArray(list) ? list : [list];
    const m = L.pickLevel(arr, { cc }), m1 = arr.find((/** @type {any} */ x) => x?.boundaryType === 'ADM1');
    if (!m) throw new Error(`keine passende Ebene (${arr.map((/** @type {any} */ x) => `${x?.boundaryType}:${x?.admUnitCount}`).join(', ')})`);
    const fc = await getJson(m.simplifiedGeometryGeoJSON || m.gjDownloadURL, 240000, 400e6);
    let adm1 = null; if (m1 && m1 !== m) { try { adm1 = await getJson(m1.simplifiedGeometryGeoJSON || m1.gjDownloadURL, 120000, 100e6); } catch (e) { log(`Regionen: ${/** @type {any} */ (e).message}`); } }
    // Flächen für zusammengelegte Städte (MERGE: Bezirke einer Ebene, NUTS 3 von GISCO); Fehler lassen die Stadt geteilt
    const need = L.mergeNeeds(cc), containers = /** @type {Record<string, any>} */ ({});
    for (const lv of need.levels) { const e = arr.find((/** @type {any} */ x) => x?.boundaryType === lv); if (e) try { containers[lv] = e === m ? fc : await getJson(e.simplifiedGeometryGeoJSON || e.gjDownloadURL, 120000, 100e6); } catch (err) { log(`Stadtflächen ${lv}: ${/** @type {any} */ (err).message}`); } }
    if (need.nuts) try { containers.NUTS3 = await getJson(process.env.LAND_NUTS3 || L.LAND.nuts3, 180000, 150e6); } catch (err) { log(`Stadtflächen NUTS 3: ${/** @type {any} */ (err).message}`); }
    const reg = (await rdJson(REG)) || { version: 1, land: cc };
    const info = L.levelInfo(m);
    const doc = L.boundariesFrom(fc, adm1, reg, { attribution: `geoBoundaries (gbOpen ${info?.level}, ${info?.license || 'offene Lizenz'}${info?.source ? `, Quelle: ${info.source}` : ''}), www.geoboundaries.org`, license: info?.license || null, source: info?.url || null, cc, containers });
    if (doc.merged?.length) log(`Städte zusammengelegt: ${doc.merged.map((/** @type {any} */ x) => `${x.name} ${x.parts}${x.why ? ` (${x.why})` : ''}`).join(', ')}`);
    if (!doc.features.length) throw new Error('keine Flächen in der Datei');
    await put(GRENZEN, gzipSync(JSON.stringify(doc))); await put(REG, SV.withSchema('land', { ...reg, version: 1, land: cc, at: now }));
    meta.boundaries = { source: 'geoBoundaries', ...info, features: doc.features.length, regions: Object.keys(reg.regions || {}).length, at: now, triedAt: now, error: null, pick: L.LAND.pickVersion, mergeV: L.MERGE[/** @type {keyof typeof L.MERGE} */ (cc)]?.v || 0,
      levels: arr.map((/** @type {any} */ x) => `${x?.boundaryType}:${x?.admUnitCount}`).join(' ') };
    log(`Grenzen: ${doc.features.length} Gemeinden (${info?.level}), ${Object.keys(reg.regions || {}).length} Regionen`);
  } catch (e) { const msg = /** @type {any} */ (e).message; meta.boundaries = { ...(meta.boundaries || {}), error: msg }; errors.push(`Grenzen: ${msg}`); log(`Grenzen nicht geladen: ${msg}`); }
}

// 3b. Einwohner je Gemeinde (lib/pulse-land-pop.js, 29.11.2026): Europa aus LAU 2021 (Eurostat GISCO) über den Namen, Japan aus Wikidata über die Lage;
// monatlich und nach neuen Grenzen, nach einem Fehlschlag frühestens nach 6 Stunden wieder. properties.pop der Grenzen → Gemeinden mit Einwohnerzahl
{
  const pm = meta.pop || {}, due = pm.v !== P.POP.v || !!pm.wdError || now - (pm.at || 0) > P.POP.refreshDays * 86400e3 || (meta.boundaries?.at || 0) > (pm.at || 0);
  if (process.env.LAND_POP !== '0' && existsSync(GRENZEN) && due && (now - (pm.triedAt || 0) > (pm.wdError ? 3600e3 : 6 * 3600e3) || pm.triedV !== P.POP.v)) { // neue Fassung: gleich
    meta.pop = { ...pm, triedAt: now, triedV: P.POP.v };
    try {
      const fc = JSON.parse(gunzipSync(await readFile(GRENZEN)).toString('utf8')), wd = /** @type {any} */ (P.POP.wdClasses)[cc];
      let r = null, source = '', wdError = null;
      const wdGet = async () => getJson(`${process.env.LAND_POP_WD || P.POP.wikidata}?format=json&query=${encodeURIComponent(P.wdQuery(wd))}`, 120000, 60e6);
      if (P.POP.wdOnly.includes(cc)) { r = P.popByPoints(fc, await wdGet()); source = P.POP.wdSource; }
      else {
        const rows = P.lauRows(await fetchLimited(process.env.LAND_POP_CSV || P.POP.lauCsv, { timeout: 120000, max: 40e6, headers: { 'user-agent': UA } }), cc); if (!rows.length && !wd) throw new Error('Land nicht in LAU 2021');
        r = P.popByName(fc, rows, cc); source = rows.length ? P.POP.lauSource : '';
        // Gemeinden ohne Namenstreffer: Wikidata über die Lage (Fehler lassen den LAU-Stand stehen)
        if (wd && r.matched + r.merged < r.total) try { const w = P.popByPoints(fc, await wdGet(), { onlyMissing: true }); r = { ...r, wikidata: w.matched, pop: r.pop + w.pop }; source = [source, P.POP.wdSource].filter(Boolean).join('; '); } catch (e) { wdError = /** @type {any} */ (e).message; log(`Einwohner (Wikidata): ${wdError} – in einer Stunde erneut`); }
      }
      // Kreisschlüssel für MeteoAlarm (Polen: TERC aus Wikidata), Fehler lassen die Einwohner stehen
      const kq = /** @type {any} */ (P.POP.kreis)[cc]; let kreis = null;
      if (kq) try { kreis = P.kreisByPoints(fc, await getJson(`${process.env.LAND_POP_WD || P.POP.wikidata}?format=json&query=${encodeURIComponent(kq)}`, 120000, 30e6)); log(`Kreisschlüssel: ${kreis.set} von ${kreis.total} Gemeinden (${kreis.points} Punkte)`); } catch (e) { log(`Kreisschlüssel: ${/** @type {any} */ (e).message}`); }
      await put(GRENZEN, gzipSync(JSON.stringify(fc)));
      meta.pop = { v: P.POP.v, source, at: now, triedAt: now, triedV: P.POP.v, ...r, error: null, wdError };
      log(`Einwohner: ${r.matched + r.merged + (r.wikidata || 0)} von ${r.total} Gemeinden (${r.merged} zusammengelegt, ${r.wikidata || 0} aus Wikidata${r.renamed ? `, ${r.renamed} Namen aus der LAU berichtigt` : ''}), zusammen ${r.pop}`);
    } catch (e) { const msg = /** @type {any} */ (e).message; meta.pop = { ...meta.pop, error: msg }; log(`Einwohner nicht geladen: ${msg}`); }
  }
}

// 4. Sammler (eigener Prozess, niedrigere Priorität als der deutsche Lauf; nach der Frist beendet). Protokoll in TRACK/sammler.log.
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, LANG: process.env.LANG, GITHUB_SHA: process.env.GITHUB_SHA, GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
  // Wetter: Open-Meteo (CC BY 4.0, ohne Schlüssel) in 1°-Zellen höchstens alle 3 Stunden; LAND_WEATHER leer = aus
  WEATHER_URL: process.env.LAND_WEATHER ?? 'https://api.open-meteo.com', WEATHER_API: 'openmeteo', WEATHER_EVERY_MIN: '180', WEATHER_CELL: '1',
  DATA_DIR: DATA, TRACK_DIR: TRACK, SOURCES_FILE: SOURCES, BOUNDARIES: existsSync(GRENZEN) ? GRENZEN : path.join(TRACK, 'keine-grenzen.json'), MP_LAND: cc,
  HISTORY_DAYS: String(L.LAND.historyDays), CONCURRENCY: process.env.LAND_CONCURRENCY || '6', SPLIT_MIN_FLEET: '50', FEED_MIN_FLEET: '50', STATION_TRIPS: '1', // Leihräder an Stationen ohne Fahrzeugliste: Fahrten aus der Stationsbilanz (lib/pulse-track-run.js)
  WARN_LAND: process.env.LAND_WARN === '0' ? '' : cc, // Wetterwarnungen von MeteoAlarm, wo das Land dort geführt wird (lib/pulse-warn-land.js)
  MEMORY_SEED_DIR: path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data')), // Vorwissen der deutschen Prognose für Wetter und Dunkelheit (lib/pulse-forecast-seed.js)
  SKIP_CONTEXT: '1', // Umgebung aus OpenStreetMap (Overpass) nur für Deutschland: 32 Länder je Lauf wären zu viele Abfragen
  // nur für Deutschland: aus (Feiertage kommen aus Schritt 2, Grenzwerte und Zonen gibt es nur in data/ für deutsche Gemeinden)
  // ÖPNV nur, wo ein offener Echtzeit-Feed ohne Schlüssel besteht (lib/pulse-land.js OEPNV_LAND). Fahrplan der Live-Karte seit 2.12.2026 in allen Ländern
  // (Norwegen zuerst, Bau 10,6 s für 9,4 Mio. Halte): gebaut alle PL.PLAN.days − renewBefore Tage, nach Fehlschlag frühestens nach checkEveryH; plan: false = aus
  ...(L.OEPNV_LAND[cc]?.feeds && process.env.LAND_OEPNV !== '0' ? { OEPNV: '', OEPNV_FEEDS: JSON.stringify(L.OEPNV_LAND[cc].feeds), OEPNV_PLAN: L.OEPNV_LAND[cc].plan === false ? '0' : '' } : {}), // mehrere Netze (Frankreich)
  ...(L.OEPNV_LAND[cc] && !L.OEPNV_LAND[cc].feeds && process.env.LAND_OEPNV !== '0' ? { OEPNV: '', OEPNV_URL: L.OEPNV_LAND[cc].rt, OEPNV_STATIC_URL: L.OEPNV_LAND[cc].static, OEPNV_RT_HEADERS: JSON.stringify(L.OEPNV_LAND[cc].headers || {}), OEPNV_SOURCE: L.OEPNV_LAND[cc].source, OEPNV_LICENSE: L.OEPNV_LAND[cc].license || '', OEPNV_PLAN: L.OEPNV_LAND[cc].plan === false ? '0' : '' } : L.OEPNV_LAND[cc]?.feeds && process.env.LAND_OEPNV !== '0' ? {} : { OEPNV: '0' }),
  // Sperrungen in Städten, wo eine offene Quelle besteht (lib/pulse-works-land.js, 30.11.2026: Niederlande); LAND_WORKS=0 = aus
  WORKS: Object.hasOwn(WORKS_LAND, cc) && process.env.LAND_WORKS !== '0' ? '' : '0', ...(process.env.WORKS_URL ? { WORKS_URL: process.env.WORKS_URL } : {}),
  ...(process.env.FOOTBALL_URL !== undefined ? { FOOTBALL_URL: process.env.FOOTBALL_URL } : {}), ...(process.env.FOOTBALL_WD !== undefined ? { FOOTBALL_WD: process.env.FOOTBALL_WD } : {}), // Heimspiele (scripts/collect/sport-land.mjs); leer = aus
  CALENDAR_URL: '', AUTOBAHN_URL: '', SPORT_URL: '', STRIKE_URL: '', TERMINE_URL: '', // gepflegte Kalender (data/veranstaltungskalender.json) seit 7.12.2026 auch hier: Einträge mit land
  // Veranstaltungsorte je Land aus Wikidata und ihre Termine über den Scanner (lib/pulse-venue-scan.js, 6.12.2026); LAND_WIKIDATA leer = aus
  WIKIDATA_URL: process.env.LAND_WIKIDATA ?? 'https://query.wikidata.org/sparql',
  // Chronos-2 je Land (Workflow „Chronos-2“, Job laender → tsfm/laender/<Land>/chronos.json); LAND_TSFM leer = aus
  TSFM_URL: process.env.LAND_TSFM ?? `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY || 'fcou1005/mobility-pulse'}/tsfm/laender/${cc}/chronos.json`,
  // Umfeld (29.11.2026): Versorgung mit den Einwohnern aus GHS-POP (Workflow „Geo“, Teil laender) und Fahrtenden je 50-m-Zelle; LAND_GEO=0 = aus
  GEO: process.env.LAND_GEO === '0' ? '0' : '', GEO_BASE: `${process.env.LAND_GEO_BASE || `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY || 'fcou1005/mobility-pulse'}/geo/`}laender/${cc}/`,
  TOKIO_URL: '', WELT: '0', GOLDEN: '', SHADOW: '0', ZONES_FILE: '', ZONE_WATCH: '', REFERENCE_FILE: path.join(TRACK, 'keine-referenz.json'), OPERATOR_CITIES_FILE: path.join(TRACK, 'keine-abdeckung.json'),
  ...(process.env.LAND_FETCH_TIMEOUT ? { FETCH_TIMEOUT: process.env.LAND_FETCH_TIMEOUT } : {}),
};
const logFile = await open(path.join(TRACK, 'sammler.log'), 'w');
const nice = process.env.LAND_NICE ?? '10', useNice = nice !== '0' && spawnSync('nice', ['-n', '0', 'true']).status === 0;
const [cmd, args] = useNice ? ['nice', ['-n', nice, process.execPath, path.join(ROOT, 'scripts', 'collect.mjs')]] : [process.execPath, [path.join(ROOT, 'scripts', 'collect.mjs')]];
const code = await new Promise((resolve) => {
  const p = spawn(cmd, args, { cwd: ROOT, env: /** @type {any} */ (env), stdio: ['ignore', logFile.fd, logFile.fd] });
  let killed = false;
  const tm = setTimeout(() => { killed = true; log('Frist erreicht – Sammler wird beendet'); p.kill('SIGTERM'); setTimeout(() => p.kill('SIGKILL'), 10e3).unref(); }, Math.max(5e3, deadline - Date.now()));
  p.on('close', (c) => { clearTimeout(tm); resolve(killed ? 'Frist' : c); });
});
await logFile.close();
// letzte Zeilen des Sammler-Protokolls (nur Zählwerte, keine Zugangsdaten: der Länder-Lauf bekommt keine Secrets) für land.json → log
let logTail = []; try { logTail = (await readFile(path.join(TRACK, 'sammler.log'), 'utf8')).trim().split('\n').filter(l => /^\[collect\]/.test(l)).slice(-40).map(l => l.slice(10, 250)); } catch { logTail = []; }
if (code !== 0) { let tail = ''; try { tail = (await readFile(path.join(TRACK, 'sammler.log'), 'utf8')).trim().split('\n').slice(-3).join(' | ').slice(-300); } catch { /* ohne Protokoll */ } errors.push(`Sammler: ${code === 'Frist' ? 'nach Frist beendet' : `Exit ${code}`}${tail ? ` (${tail})` : ''}`); }

// 5. Alte Tagesdateien und -ordner weg (Langzeitreihen in train/, archive/, markt/ bleiben)
const KEEP = new Set(['train', 'train-cells', 'archive', 'markt', 'groups', 'auflagen']);
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: LAND_ZONES[cc] }).format(new Date(now));
let pruned = 0;
for (const e of await readdir(DATA, { withFileTypes: true })) {
  if (!e.isDirectory() || KEEP.has(e.name)) continue;
  const dir = path.join(DATA, e.name);
  for (const n of L.staleDayNames(await readdir(dir), today)) { await rm(path.join(dir, n), { recursive: true, force: true }); pruned++; }
}

// 6. land.json (Seite: Name, Zeitzone, Regionen, Quelle der Grenzen) und Zusammenfassung
const latest = await rdJson(path.join(DATA, 'latest.json')), reg = await rdJson(REG);
const fresh = latest && latest.at >= t0 - 60e3 ? latest : null;
const totals = Object.values(latest?.totals || {}), sum = (/** @type {string} */ k) => totals.reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (+x?.[k] || 0), 0);
const munis = Object.values(latest?.municipalities || {}).filter((/** @type {any} */ m) => Object.keys(m.operators || {}).length);
const ops = new Set(munis.flatMap((/** @type {any} */ m) => Object.keys(m.operators || {})));
const types = Object.fromEntries(Object.entries(latest?.totals || {}).map(([k, v]) => [k, +(/** @type {any} */ (v)?.available) || 0]).filter(([, v]) => +v > 0));
const byStatus = latest?.counts?.byStatus || {};
await put(path.join(DATA, 'land.json'), SV.withSchema('land', { version: 1, land: cc, zone: LAND_ZONES[cc], at: now, regions: reg?.regions || {}, features: { oepnv: !!L.OEPNV_LAND[cc] && process.env.LAND_OEPNV !== '0', works: Object.hasOwn(WORKS_LAND, cc) && process.env.LAND_WORKS !== '0', sport: Object.hasOwn(FOOTBALL.leagues, cc) && process.env.FOOTBALL_URL !== '', geo: existsSync(path.join(DATA, 'pop', 'index.json')) }, boundaries: meta.boundaries || null, pop: meta.pop || null, holidays: (await rdJson(CAL))?.source || null, keepDays: L.LAND.keepDays, ms: Date.now() - t0, errors, log: logTail }));
/** ÖPNV im Länder-Überblick: Quelle und Städte mit Halten heute (oepnv/index.json), null ohne Feed */
async function ptSummary() {
  const f = L.OEPNV_LAND[cc]; if (!f || process.env.LAND_OEPNV === '0') return null;
  const ix = await rdJson(path.join(DATA, 'oepnv', 'index.json'));
  return { source: f.source, cities: Object.values(ix?.cities || {}).filter((/** @type {any} */ r) => (r?.[1] || 0) > 0).length, at: ix?.at ?? null };
}
const summary = { land: cc, ok: !!fresh, at: latest?.at || null, ms: Date.now() - t0, listed: latest?.counts?.sources ?? null, live: (byStatus.live || 0) + (byStatus.delayed || 0), failed: (byStatus.error || 0) + (byStatus.gone || 0),
  avail: sum('available'), stations: +(latest?.counts?.stations ?? 0), cities: munis.length, ops: ops.size, types, pruned, pt: await ptSummary(), use: W.usageOf(await rdJson(path.join(DATA, 'events', 'daily-summary.json')), new Intl.DateTimeFormat('sv-SE', { timeZone: LAND_ZONES[cc] || 'UTC' }).format(new Date())), grenzen: meta.boundaries ? { level: meta.boundaries.level || null, units: meta.boundaries.features || null, error: meta.boundaries.error || null } : null,
  error: errors.length ? errors.join('; ').slice(0, 500) : null };
log(`fertig in ${Math.round(summary.ms / 1000)} s: ${summary.avail} Fahrzeuge, ${summary.cities} Gemeinden, ${summary.ops} Anbieter${errors.length ? ` – ${errors.join('; ').slice(0, 300)}` : ''}`);
console.log(JSON.stringify(summary));
process.exit(fresh ? 0 : 1);
